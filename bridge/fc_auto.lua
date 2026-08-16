--[[
  fc_auto.lua -- El Mister V3 career bridge (FC 26 / Live Editor)

  Autocontenido. Se copia a <LE>\lua\scripts\ y se ejecuta una vez por sesion
  (F9 -> Lua -> Execute). Arquitectura invertida: FC26 es solo el motor de
  juego; la app es la fuente de verdad de la gestion. Por eso este bridge tiene
  DOS canales:

  LECTURA (dumps)   -> <bridge>/dumps/<save_uid>/ (meta, club, players, market,
                       transfers, scouting, scout_market, youth, standings,
                       career, fixtures, stats). meta.json se escribe AL FINAL:
                       es la senal que dispara la ingesta del watcher.
                       minifaces (PNG) en <bridge>/faces/ solo en ejecucion
                       manual (bloquea el juego ~2s por jugador).
  ESCRITURA (cmds)  -> lee <bridge>/commands/*.json, ejecuta las acciones de
                       la app via la API de escritura del Live Editor y deja el
                       resultado en <bridge>/results/<id>.json

  El canal de escritura usa SOLO la API v1 documentada (edit/insert/delete de
  tablas + setters de manager):
    EditDBTableField, InsertDBTableRow, DeleteDBTableRow,
    SetUserTransferBudget (SetTransferBudget esta rota en FC26), SetPlayerMorale,
    SetPlayerForm, SetPlayerSharpness, SetPlayerFitness, TransferPlayer, LoanPlayer,
    ReleasePlayerFromTeam, TerminateLoan, DeletePresignedContract, CreatePlayer,
    DeletePlayer, AddPlayerToTransferList, AddPlayerToLoanList, RemovePlayerFromLists

  Formato de comando (<bridge>/commands/<id>.json):
    { "id": "cmd-...", "created_at": "...", "action": "...", "payload": {...} }

  Formato de resultado (<bridge>/results/<id>.json):
    { "id": "...", "applied_at": "...", "status": "ok"|"error",
      "message": "...", "echo": {action, payload} }

  Acciones soportadas:
    ping                         -> devuelve ok (proba el canal)
    set_transfer_budget          -> { value }
    set_player_morale            -> { playerid, value }
    set_player_form              -> { playerid, value }
    set_player_sharpness         -> { playerid, value }
    set_player_fitness           -> { playerid, value }
    set_field                    -> { table, where: {field:value,..}, field, value }
                                   (edita TODAS las filas que coincidan con where)
    insert_row                   -> { table, row: {...} }
    delete_row                   -> { table, where: {field:value,..} }
    transfer_player              -> { playerid, to_teamid, transfersum, wage,
                                      contract_months, from_teamid?, release_clause? }
    loan_player                  -> { playerid, to_teamid, months, loantobuy?, from_teamid? }
    release_player               -> { playerid }
    add_to_transfer_list         -> { playerid, teamid? }
    add_to_loan_list             -> { playerid, teamid? }
    remove_from_lists            -> { playerid, teamid? }

  El puente de carpetas se resuelve con fc_v3_paths.json (lo escribe el server en
  <LE>\lua\scripts\ y en la raiz del bridge): {scripts_dir, bridge_dir,
  faces_dir, faces_out_rel}.
--]]

local _VERSION = "0.4.0"

-- ---------------------------------------------------------------------------
-- Parametros del mercado global (patron del Career Scout de referencia).
-- ---------------------------------------------------------------------------

-- Pools de agentes libres en FC (teamid devuelto por GetTeamIdFromPlayerId).
local FREE_AGENTS_TEAM_IDS = { [111592] = true, [131368] = true }

-- PIDs >= este corte son jugadores generados por el modo carrera (regen).
local ORIGINAL_PID_CUTOFF = 460000

local MARKET_MIN_AGE = 14
local MARKET_MAX_AGE = 21
local MARKET_MIN_OVERALL = 1
local MARKET_MIN_POTENTIAL = 80
local MARKET_MIN_GROWTH = 1
local MARKET_MAX_WONDERKIDS = 300
local MARKET_MAX_FREE_AGENTS = 300

-- ---------------------------------------------------------------------------
-- Resolucion de rutas
-- ---------------------------------------------------------------------------

local function strip_quotes(s)
  return (tostring(s or ""):gsub("^%s*[\"']", ""):gsub("[\"']%s*$", ""))
end

local function script_dir()
  local src = debug.getinfo(1, "S").source or ""
  src = src:gsub("^@", "")
  local p = src:match("^(.*)[\\/][^\\/]*$")
  return p and p or "."
end

local SCRIPTS_DIR = script_dir()
local BRIDGE_DIR  = nil
local FACES_DIR   = nil
local FACES_OUT_REL = nil

-- V3 usa SU PROPIO directorio (ElMisterBridgeV3) y SU PROPIO archivo de rutas
-- (fc_v3_paths.json). NO lee fc_le_paths.json: ese es compartido con la V2 y
-- apunta a Documents\ElMisterBridge (sin el V3), lo que hacia que el bridge V3
-- buscara los comandos en la carpeta equivocada.
do
  local fallback = os.getenv("ELMISTER_BRIDGE_DIR")
  if not fallback or fallback == "" then
    fallback = (os.getenv("USERPROFILE") or os.getenv("HOME")) .. "\\Documents\\ElMisterBridgeV3"
  end
  BRIDGE_DIR = fallback:gsub("[\\/]+$", "") .. "\\"
end

-- fc_v3_paths.json se intenta leer desde varias ubicaciones porque script_dir()
-- no siempre resuelve la ruta fisica dentro del sandbox del Live Editor. El
-- server lo escribe tanto en <LE>\lua\scripts\ como en la raiz del bridge.
local function load_paths_from_file(p)
  local ok, f = pcall(io.open, p, "r")
  if not (ok and f) then return end
  local raw = f:read("*a"); f:close()
  local _, bd = raw:match('"bridge_dir"%s*:%s*"([^"]*)"')
  if bd and bd ~= "" then BRIDGE_DIR = bd:gsub("[\\/]+$", "") .. "\\" end
  local _, fd = raw:match('"faces_dir"%s*:%s*"([^"]*)"')
  if fd and fd ~= "" then FACES_DIR = fd:gsub("[\\/]+$", "") .. "\\" end
  local _, frel = raw:match('"faces_out_rel"%s*:%s*"([^"]*)"')
  if frel and frel ~= "" then FACES_OUT_REL = frel:gsub("[\\/]+$", "") end
end

do
  local candidates = {
    SCRIPTS_DIR .. "\\fc_v3_paths.json",
    BRIDGE_DIR .. "fc_v3_paths.json",
    BRIDGE_DIR .. "..\\fc_v3_paths.json",
  }
  local loaded = false
  for _, p in ipairs(candidates) do
    local before = BRIDGE_DIR
    load_paths_from_file(p)
    if BRIDGE_DIR ~= before then loaded = true end
    if FACES_OUT_REL then break end
  end
  if Log then pcall(Log, "[elmister-v3] paths: bridge_dir=" .. BRIDGE_DIR .. " (loaded_from_file=" .. tostring(loaded) .. ")") end
end
if not FACES_DIR then FACES_DIR = BRIDGE_DIR .. "faces\\" end

local COMMANDS_DIR = BRIDGE_DIR .. "commands\\"
local RESULTS_DIR  = BRIDGE_DIR .. "results\\"
local DONE_DIR     = BRIDGE_DIR .. "commands\\done\\"

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

local function logf(fmt, ...)
  local m = "[elmister-v3] " .. string.format(fmt, ...)
  if LOGGER and LOGGER.LogInfo then pcall(LOGGER.LogInfo, LOGGER, m) end
  if Log then pcall(Log, m) end
end

local function mkdir(p)
  local bare = p:gsub("\\$", "")
  os.execute('if not exist "' .. bare .. '" mkdir "' .. bare .. '" 2>nul')
end

-- Escritura atomica (tmp + rename), mismo patron que fc_career_base.
local function write_text(p, t)
  local tmp, bak = p .. ".tmp", p .. ".bak"
  local f = io.open(tmp, "w+"); if not f then return false end
  f:write(t); f:close()
  os.remove(bak)
  local old = io.open(p, "rb")
  if old then old:close(); if not os.rename(p, bak) then return false end end
  if not os.rename(tmp, p) then os.rename(bak, p); return false end
  os.remove(bak)
  return true
end

local function read_file(p)
  local f = io.open(p, "rb")
  if not f then return nil end
  local s = f:read("*a"); f:close()
  return s
end

-- Escapado JSON de strings.
local function jstr(s)
  return '"' .. tostring(s or ""):gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("[\n\r\t]", " ") .. '"'
end

-- Valor JSON: nil -> null, numero, booleano, string.
local function jval(v)
  if v == nil then return "null" end
  local t = type(v)
  if t == "number" then
    if v ~= v or v == math.huge or v == -math.huge then return "null" end
    if math.type and math.type(v) == "integer" then return tostring(v) end
    return string.format("%.6g", v)
  elseif t == "boolean" then
    return v and "true" or "false"
  elseif t == "string" then
    return jstr(v)
  else
    return "null"
  end
end

local function json_encode(tbl)
  local out = {}
  for k, v in pairs(tbl) do
    if type(k) == "string" then
      out[#out + 1] = jstr(k) .. ": " .. jval(v)
    end
  end
  return "{ " .. table.concat(out, ", ") .. " }"
end

-- Decoder JSON recursivo (subset suficiente para commands).
-- NOTA: Lua patterns NO tienen alternancia "|", por eso los strings se leen
-- caracter a caracter (manejando escapes \" \\ \/ \n \t \r \u) en vez de regex.
local function json_decode(str)
  local pos = 1
  local function skip_ws()
    while pos <= #str and str:sub(pos, pos):match("%s") do pos = pos + 1 end
  end
  local function read_quoted()
    -- asumimos str:sub(pos,pos) == '"'
    pos = pos + 1
    local out = {}
    while pos <= #str do
      local ch = str:sub(pos, pos)
      if ch == '"' then
        pos = pos + 1
        return table.concat(out)
      elseif ch == "\\" then
        local nx = str:sub(pos + 1, pos + 1)
        local map = { ['"'] = '"', ["\\"] = "\\", ["/"] = "/", b = "\b",
                      f = "\f", n = "\n", r = "\r", t = "\t" }
        if nx == "u" then
          out[#out + 1] = "?"
          pos = pos + 6
        else
          out[#out + 1] = map[nx] or nx
          pos = pos + 2
        end
      else
        out[#out + 1] = ch
        pos = pos + 1
      end
    end
    return nil
  end
  local function parse_value()
    skip_ws()
    local ch = str:sub(pos, pos)
    if ch == "{" then
      pos = pos + 1
      local obj = {}
      skip_ws()
      if str:sub(pos, pos) == "}" then pos = pos + 1; return obj end
      while true do
        skip_ws()
        if str:sub(pos, pos) ~= '"' then return nil end
        local k = read_quoted()
        if not k then return nil end
        skip_ws()
        if str:sub(pos, pos) ~= ":" then return nil end
        pos = pos + 1
        local v = parse_value()
        if v == nil then return nil end
        obj[k] = v
        skip_ws()
        local c = str:sub(pos, pos)
        pos = pos + 1
        if c == "}" then break end
        if c ~= "," then return nil end
      end
      return obj
    elseif ch == "[" then
      pos = pos + 1
      local arr = {}
      skip_ws()
      if str:sub(pos, pos) == "]" then pos = pos + 1; return arr end
      while true do
        local v = parse_value()
        if v == nil then return nil end
        arr[#arr + 1] = v
        skip_ws()
        local c = str:sub(pos, pos)
        pos = pos + 1
        if c == "]" then break end
        if c ~= "," then return nil end
      end
      return arr
    elseif ch == '"' then
      return read_quoted()
    elseif ch == "t" then pos = pos + 4; return true
    elseif ch == "f" then pos = pos + 5; return false
    elseif ch == "n" then pos = pos + 4; return nil
    else
      local rest = str:sub(pos)
      local num = rest:match("^-?%d+%.?%d*[eE]?[%+%-]?%d*")
      if not num then return nil end
      pos = pos + #num
      return tonumber(num)
    end
  end
  local ok, res = pcall(parse_value)
  if not ok then return nil end
  return res
end

local function os_iso()
  return os.date("!%Y-%m-%dT%H:%M:%SZ")
end

local function save_uid()
  if type(GetSaveUID) == "function" then
    local ok, v = pcall(GetSaveUID)
    if ok and type(v) == "string" and v ~= "" then return v end
  end
  return ""
end

-- ---------------------------------------------------------------------------
-- Helpers de DB (mismas primitivas que V2 + escritura)
-- ---------------------------------------------------------------------------

-- Lee un campo de una fila GetDBTableRows (celdas {value=...} o escalares).
local function gv(row, f)
  if not row then return nil end
  local c = row[f]
  if type(c) == "table" then return c.value end
  return c
end

local function gnum(row, f, dflt)
  local v = tonumber(gv(row, f))
  if v == nil then return dflt end
  return v
end

-- Serializa una tabla [{k=v},...] (array de objetos) a JSON.
local function arr_to_json(items)
  if #items == 0 then return "[]" end
  return "[\n" .. table.concat(items, ",\n") .. "\n]"
end

-- Ejecuta la API v1 si existe; devuelve (ok, value).
local function call(name, ...)
  if type(_G[name]) ~= "function" then return false, "API " .. name .. " no disponible" end
  local ok, res = pcall(_G[name], ...)
  if not ok then return false, tostring(res) end
  return true, res
end

local function has_api(name)
  return type(_G[name]) == "function"
end

-- Busca filas de GetDBTableRows que coincidan con TODOS los pares where.
local function find_rows(table_name, where)
  local ok, rows = call("GetDBTableRows", table_name)
  if not ok then return nil, tostring(rows) end
  if type(rows) ~= "table" then return nil, "GetDBTableRows no devolvio tabla" end
  local matched = {}
  for i = 1, #rows do
    local row = rows[i]
    local all = true
    for k, v in pairs(where or {}) do
      if tostring(gv(row, k)) ~= tostring(v) then all = false; break end
    end
    if all then matched[#matched + 1] = row end
  end
  return matched, nil
end

-- ---------------------------------------------------------------------------
-- Fecha del juego (GetCurrentDate + fallback CalendarManager de memoria)
-- ---------------------------------------------------------------------------

local function read_game_date()
  if type(GetCurrentDate) == "function" then
    local okd, d = pcall(GetCurrentDate)
    if okd and d then
      local yr, mon, day = tonumber(d.year) or 0, tonumber(d.month) or 0, tonumber(d.day) or 0
      if yr >= 2020 and mon >= 1 and day >= 1 then return yr, mon, day end
    end
  end
  local okr, MEMORY = pcall(require, 'imports/core/memory')
  if okr and MEMORY and type(GetPlugin) == "function" then
    local okp, comm = pcall(GetPlugin, 0x1297f047) -- FeFceGMCommServiceInterface
    if okp and comm and comm > 0 then
      local okw, yr2, mon2, day2 = pcall(function()
        local mms = MEMORY:ReadMultilevelPointer(comm, {0x20, 0x10})
        local mm = mms + (0x20 * 26) -- FCECareerModeCalendarManager
        if MEMORY:ReadInt(mm + 0x10) ~= 1 then return 0, 0, 0 end
        local cm = MEMORY:ReadMultilevelPointer(mm, {0x18, 0x0})
        if not cm or cm == 0 then return 0, 0, 0 end
        return (tonumber(MEMORY:ReadInt(cm + 0x3C)) or 0),
               (tonumber(MEMORY:ReadInt(cm + 0x38)) or 0),
               (tonumber(MEMORY:ReadInt(cm + 0x34)) or 0)
      end)
      if okw and yr2 and yr2 >= 2020 and mon2 >= 1 and day2 >= 1 then
        return yr2, mon2, day2
      end
    end
  end
  return 0, 0, 0
end

-- Fecha EA (dias desde 1/1/1583) -> ISO. Verificado contra birthdate y
-- fixturedate reales (150085 -> ~1993, 162084 -> ~2026).
local EA_OFFSET_DAYS = 141349 -- dias entre 1583-01-01 y 1970-01-01

local function ea_date_to_iso(ea_days)
  ea_days = tonumber(ea_days)
  if not ea_days or ea_days <= 0 then return "" end
  -- FC26 expone la fecha del fixture directamente como entero YYYYMMDD
  -- (ej. 20250726). Se convierte a ISO sin pasar por el calendario EA.
  if ea_days >= 19000101 then
    local y = math.floor(ea_days / 10000)
    local mo = math.floor((ea_days % 10000) / 100)
    local d = ea_days % 100
    if y >= 1900 and y <= 2100 and mo >= 1 and mo <= 12 and d >= 1 and d <= 31 then
      return string.format("%04d-%02d-%02d", y, mo, d)
    end
  end
  -- Fallback: dias EA (calendario interno) para valores fuera del rango YYYYMMDD.
  local unix = (ea_days - EA_OFFSET_DAYS) * 86400
  if unix < 0 then return "" end
  local ok, res = pcall(os.date, "%Y-%m-%d", unix)
  if not ok or type(res) ~= "string" then return "" end
  return res
end

local function ea_time_to_hm(ea_secs)
  ea_secs = tonumber(ea_secs)
  if not ea_secs or ea_secs < 0 then return "" end
  return string.format("%02d:%02d", math.floor(ea_secs / 3600), math.floor((ea_secs % 3600) / 60))
end

-- ---------------------------------------------------------------------------
-- Datos de identidad del club
-- ---------------------------------------------------------------------------

-- Deteccion de modo carrera robusta. IsInCM() puede devolver false en ciertas
-- pantallas/estados (partidos, menus, carreras de jugador) aunque el save este
-- cargado. Fallback: la tabla career_users solo existe con un save de CM activo.
local function in_cm()
  if type(IsInCM) == "function" then
    local ok, res = pcall(IsInCM)
    if ok and res then return true end
  end
  if type(GetDBTableRows) == "function" then
    local ok, rows = pcall(GetDBTableRows, "career_users")
    if ok and type(rows) == "table" and rows[1] then return true end
  end
  return false
end

local function user_teamid()
  if type(GetUserTeamID) == "function" then
    local ok, v = pcall(GetUserTeamID)
    if ok and tonumber(v) and tonumber(v) > 0 then return tonumber(v) end
  end
  local rows = (type(GetDBTableRows) == "function") and GetDBTableRows("career_users") or nil
  local u = rows and rows[1]
  return gnum(u, "clubteamid", -1)
end

-- Genero del club del usuario: 0 = masculino, 1 = femenino (tabla teams).
-- Fallback: genero dominante en la plantilla; ultimo recurso 0.
local function club_gender()
  local club = user_teamid()
  if club > 0 and type(GetDBTableRows) == "function" then
    local teams = GetDBTableRows("teams") or {}
    for i = 1, #teams do
      if gnum(teams[i], "teamid", -1) == club then
        local g = gnum(teams[i], "gender", nil)
        if g ~= nil then return g end
      end
    end
  end
  if type(GetDBTableRows) == "function" and type(GetTeamIdFromPlayerId) == "function" then
    local counts = { [0] = 0, [1] = 0 }
    local links = GetDBTableRows("teamplayerlinks") or {}
    local pidx = {}
    local prows = GetDBTableRows("players") or {}
    for i = 1, #prows do local pid = gnum(prows[i], "playerid", -1); if pid then pidx[pid] = prows[i] end end
    for i = 1, #links do
      if gnum(links[i], "teamid", -1) == club then
        local pid = gnum(links[i], "playerid", -1)
        local p = pid and pidx[pid]
        local g = p and gnum(p, "gender", nil)
        if g == 0 or g == 1 then counts[g] = counts[g] + 1 end
      end
    end
    if counts[1] > counts[0] then return 1 end
    if counts[0] > 0 then return 0 end
  end
  return 0
end

local function user_league_name()
  local u = (type(GetDBTableRows) == "function") and (GetDBTableRows("career_users") or {})[1]
  if not u then return "" end
  local lid = gnum(u, "leagueid", -1)
  if lid and lid > 0 and type(GetDBTableRows) == "function" then
    local leagues = GetDBTableRows("leagues") or {}
    for i = 1, #leagues do
      if gnum(leagues[i], "leagueid", -1) == lid then
        local n = tostring(gv(leagues[i], "leaguename") or "")
        if n ~= "" then return n end
      end
    end
  end
  return ""
end

local function team_name(tid)
  if type(GetTeamName) == "function" then
    local ok, n = pcall(GetTeamName, tid)
    if ok and n and n ~= "" then return tostring(n) end
  end
  if type(GetDBTableRows) == "function" then
    local rows = GetDBTableRows("teams") or {}
    for i = 1, #rows do
      if gnum(rows[i], "teamid", -1) == tid then
        return tostring(gv(rows[i], "teamname") or "")
      end
    end
  end
  return ""
end

local function player_name(pid)
  if type(GetPlayerName) == "function" then
    local ok, n = pcall(GetPlayerName, pid)
    if ok and n and tostring(n) ~= "" then return tostring(n) end
  end
  return tostring(pid)
end

-- Edad: GetPlayerAge nativo, fallback al calculo por birthdate.
local function player_age(pid, prow)
  if type(GetPlayerAge) == "function" then
    local ok, a = pcall(GetPlayerAge, pid)
    if ok and a and tonumber(a) and tonumber(a) > 0 then
      return math.floor(tonumber(a))
    end
  end
  local bdate = prow and gnum(prow, "birthdate", 0) or 0
  if bdate and bdate > 100000 then
    local gy, gm, gd = read_game_date()
    local byr = 1582.78 + (bdate / 365.2425)
    local age = (gy or 2026) - byr
    return math.max(15, math.min(45, math.floor(age)))
  end
  return nil
end

-- Nombre de nacionalidad: resuelve funciones runtime del tipo Get*Nationality*
-- y cae al id numerico si ninguna responde (mismo patron que el Career Scout).
local function nationality_name(nid)
  nid = tonumber(nid)
  if not nid or nid <= 0 then return "" end
  local candidates = {
    "GetNationalityName", "GetNationName", "GetCountryName", "GetCountryNameByID",
    "GetCountryNameById", "GetNationNameByID", "GetNationNameById",
  }
  for i = 1, #candidates do
    local fn = _G and _G[candidates[i]]
    if type(fn) == "function" then
      local ok, v = pcall(fn, nid)
      if ok and type(v) == "string" and v ~= "" then return v end
    end
  end
  return tostring(nid)
end

-- Estado de listado (transfer/loan) de un jugador. Con teamid=0 las APIs
-- nativas resuelven el club del jugador internamente. pcall por seguridad.
local function listed_state(pid)
  local t, l = false, false
  if type(IsPlayerTransferListed) == "function" then
    local ok, v = pcall(IsPlayerTransferListed, pid, 0)
    if ok then t = not not v end
  end
  if type(IsPlayerLoanListed) == "function" then
    local ok, v = pcall(IsPlayerLoanListed, pid, 0)
    if ok then l = not not v end
  end
  return t, l
end

-- ---------------------------------------------------------------------------
-- Ejecutores de accion (escritura). Devuelven (ok, message).
-- ---------------------------------------------------------------------------

local function act_ping(cmd)
  return true, "pong"
end

-- En FC26 SetTransferBudget/GetTransferBudget estan como stub (devuelven -1 y no
-- escriben). Las funciones que funcionan de verdad son SetUserTransferBudget /
-- GetUserTransferBudget. Usar User primero, con fallback a la generica.
local function act_set_transfer_budget(cmd)
  local v = tonumber(cmd.payload.value)
  if not v then return false, "payload.value requerido" end
  local api_name = "SetUserTransferBudget"
  if not has_api(api_name) then
    api_name = "SetTransferBudget"
    if not has_api(api_name) then return false, "SetUserTransferBudget/SetTransferBudget no disponibles" end
  end
  local ok, err = call(api_name, v)
  if not ok then return false, tostring(err) end
  return true, "presupuesto -> " .. tostring(v) .. " (" .. api_name .. ")"
end

local function act_set_player_number(cmd, api_name, label, min, max)
  local pid = tonumber(cmd.payload.playerid)
  local v = tonumber(cmd.payload.value)
  if not pid then return false, "payload.playerid requerido" end
  if not v then return false, "payload.value requerido" end
  if min and v < min then v = min end
  if max and v > max then v = max end
  if not has_api(api_name) then return false, api_name .. " no disponible" end
  local ok, err = call(api_name, pid, v)
  if not ok then return false, tostring(err) end
  return true, label .. "(" .. pid .. ") -> " .. tostring(v)
end

local function act_set_squad_conditions(cmd)
  local list = cmd.payload and cmd.payload.conditions
  if type(list) ~= "table" then return false, "payload.conditions (array) requerido" end
  local count = 0
  for i = 1, #list do
    local item = list[i]
    local pid = tonumber(item.playerid)
    if pid then
      if item.morale ~= nil and has_api("SetPlayerMorale") then
        local v = math.max(0, math.min(100, tonumber(item.morale) or 65))
        call("SetPlayerMorale", pid, v)
      end
      if item.form ~= nil and has_api("SetPlayerForm") then
        local v = math.max(0, math.min(100, tonumber(item.form) or 65))
        call("SetPlayerForm", pid, v)
      end
      if item.sharpness ~= nil and has_api("SetPlayerSharpness") then
        local v = math.max(0, math.min(100, tonumber(item.sharpness) or 65))
        call("SetPlayerSharpness", pid, v)
      end
      if item.fitness ~= nil and has_api("SetPlayerFitness") then
        local v = math.max(5, math.min(95, tonumber(item.fitness) or 90))
        call("SetPlayerFitness", pid, v)
      end
      count = count + 1
    end
  end
  return true, string.format("condiciones aplicadas a %d jugador/es", count)
end

local function act_set_field(cmd)
  local p = cmd.payload
  local tname = tostring(p.table or "")
  local field = tostring(p.field or "")
  local value = p.value
  if tname == "" or field == "" then return false, "payload.table y payload.field requeridos" end
  if not has_api("EditDBTableField") then return false, "EditDBTableField no disponible" end
  local rows, err = find_rows(tname, p.where)
  if not rows then return false, tostring(err) end
  if #rows == 0 then return false, "sin filas para " .. tname .. " con el where dado" end
  local edited = 0
  for i = 1, #rows do
    local row = rows[i]
    local cell = row[field]
    if not cell then return false, "campo '" .. field .. "' no existe en " .. tname end
    cell.value = tostring(value)
    local ok, rerr = call("EditDBTableField", cell)
    if not ok then return false, field .. ": " .. tostring(rerr) end
    edited = edited + 1
  end
  return true, tname .. "." .. field .. " = " .. tostring(value) .. " (" .. edited .. " fila/s)"
end

local function act_insert_row(cmd)
  local tname = tostring(cmd.payload.table or "")
  local row = cmd.payload.row
  if tname == "" or type(row) ~= "table" then return false, "payload.table y payload.row requeridos" end
  if not has_api("InsertDBTableRow") then return false, "InsertDBTableRow no disponible" end

  -- Sanitizar campos para cumplir con las restricciones del esquema de FC26
  if tname == "players" then
    if row.bodytypecode ~= nil and (tonumber(row.bodytypecode) or 0) < 1 then
      row.bodytypecode = 1
    end
    if row.playerid ~= nil and (tonumber(row.playerid) or 0) < 0 then
      row.playerid = 0
    end
  elseif tname == "teamplayerlinks" then
    local pos = tonumber(row.position) or 28
    if pos > 33 or pos < 0 then
      row.position = 28 -- Reserva válida en FC26 (rango 0..33)
    end
    if row.playerid ~= nil and (tonumber(row.playerid) or 0) < 0 then
      row.playerid = 0
    end
  elseif tname == "editedplayernames" then
    if row.playerid ~= nil and (tonumber(row.playerid) or 0) < 0 then
      row.playerid = 0
    end
  end

  local ok, created = call("InsertDBTableRow", tname, row)
  if not ok then return false, tostring(created) end
  local id = type(created) == "table" and gv(created, "playerid") or ""
  return true, tname .. " insertado (id " .. tostring(id) .. ")"
end

local function act_delete_row(cmd)
  local tname = tostring(cmd.payload.table or "")
  if tname == "" then return false, "payload.table requerido" end
  if not has_api("DeleteDBTableRow") then return false, "DeleteDBTableRow no disponible" end
  local rows, err = find_rows(tname, cmd.payload.where)
  if not rows then return false, tostring(err) end
  if #rows == 0 then return false, "sin filas para " .. tname .. " con el where dado" end
  local deleted = 0
  for i = 1, #rows do
    local ok, rerr = call("DeleteDBTableRow", tname, rows[i])
    if not ok then return false, tostring(rerr) end
    deleted = deleted + 1
  end
  return true, tname .. ": " .. deleted .. " fila/s borrada/s"
end

local function act_transfer_player(cmd)
  local p = cmd.payload
  local pid = tonumber(p.playerid)
  local to = tonumber(p.to_teamid)
  if not pid or not to then return false, "payload.playerid y payload.to_teamid requeridos" end
  if not has_api("TransferPlayer") then return false, "TransferPlayer no disponible" end
  if has_api("IsPlayerPresigned") then
    local okp, presigned = call("IsPlayerPresigned", pid)
    if okp and presigned and has_api("DeletePresignedContract") then call("DeletePresignedContract", pid) end
  end
  if has_api("IsPlayerLoanedOut") then
    local okl, loaned = call("IsPlayerLoanedOut", pid)
    if okl and loaned and has_api("TerminateLoan") then call("TerminateLoan", pid) end
  end
  local from = tonumber(p.from_teamid or 0)
  local release = tonumber(p.release_clause or -1)
  local ok, err = call("TransferPlayer", pid, to, tonumber(p.transfersum or 0), tonumber(p.wage or 0), tonumber(p.contract_months or 12), from, release)
  if not ok then return false, tostring(err) end
  return true, "TransferPlayer " .. pid .. " -> " .. to
end

local function act_loan_player(cmd)
  local p = cmd.payload
  local pid = tonumber(p.playerid)
  local to = tonumber(p.to_teamid)
  if not pid or not to then return false, "payload.playerid y payload.to_teamid requeridos" end
  if not has_api("LoanPlayer") then return false, "LoanPlayer no disponible" end
  if has_api("IsPlayerPresigned") then
    local okp, presigned = call("IsPlayerPresigned", pid)
    if okp and presigned and has_api("DeletePresignedContract") then call("DeletePresignedContract", pid) end
  end
  if has_api("IsPlayerLoanedOut") then
    local okl, loaned = call("IsPlayerLoanedOut", pid)
    if okl and loaned and has_api("TerminateLoan") then call("TerminateLoan", pid) end
  end
  local from = tonumber(p.from_teamid or 0)
  local ok, err = call("LoanPlayer", pid, to, tonumber(p.months or 12), tonumber(p.loantobuy or -1), from)
  if not ok then return false, tostring(err) end
  return true, "LoanPlayer " .. pid .. " -> " .. to
end

local function act_release_player(cmd)
  local pid = tonumber(cmd.payload.playerid)
  if not pid then return false, "payload.playerid requerido" end
  if not has_api("ReleasePlayerFromTeam") then return false, "ReleasePlayerFromTeam no disponible" end
  local ok, err = call("ReleasePlayerFromTeam", pid)
  if not ok then return false, tostring(err) end
  return true, "ReleasePlayerFromTeam " .. pid
end

local function act_list(cmd, api_name, label)
  local p = cmd.payload
  local pid = tonumber(p.playerid)
  if not pid then return false, "payload.playerid requerido" end
  if not has_api(api_name) then return false, api_name .. " no disponible" end
  local teamid = tonumber(p.teamid or 0)
  local ok, err = call(api_name, pid, teamid)
  if not ok then return false, tostring(err) end
  return true, label .. " " .. pid
end

local function act_set_lineup(cmd)
  local p = cmd.payload
  local teamid = tonumber(p.teamid)
  if not teamid then return false, "payload.teamid requerido" end
  if not has_api("EditDBTableField") then return false, "EditDBTableField no disponible" end

  local tables = {"cm_teamsheets", "mentalities"}
  local total_edited = 0
  for ti = 1, #tables do
    local tname = tables[ti]
    local rows, err = find_rows(tname, { teamid = teamid })
    if rows and #rows > 0 then
      for ri = 1, #rows do
        local row = rows[ri]
        if p.formation_value and row.sourceformationid then
          row.sourceformationid.value = tostring(p.formation_value)
          call("EditDBTableField", row.sourceformationid)
          total_edited = total_edited + 1
        end
        if type(p.xi) == "table" then
          for i = 1, math.min(11, #p.xi) do
            local cell = row["playerid" .. (i - 1)]
            if cell and p.xi[i] then
              cell.value = tostring(p.xi[i])
              call("EditDBTableField", cell)
              total_edited = total_edited + 1
            end
          end
        end
        if type(p.bench) == "table" then
          for i = 1, math.min(7, #p.bench) do
            local cell = row["playerid" .. (10 + i)]
            if cell and p.bench[i] then
              cell.value = tostring(p.bench[i])
              call("EditDBTableField", cell)
              total_edited = total_edited + 1
            end
          end
        end
        if p.captain_playerid and row.captainid then
          row.captainid.value = tostring(p.captain_playerid)
          call("EditDBTableField", row.captainid)
          total_edited = total_edited + 1
        end
      end
    end
  end

  -- Actualizar teamplayerlinks para que la interfaz y gestión de equipo de FC26 reflejen XI, banco y reservas
  local links, lerr = find_rows("teamplayerlinks", { teamid = teamid })
  if links and #links > 0 then
    local xi_map = {}
    local bench_map = {}
    local slot_codes = type(p.slot_codes) == "table" and p.slot_codes or {}

    if type(p.xi) == "table" then
      for i = 1, #p.xi do
        local pid = tonumber(p.xi[i])
        if pid then
          xi_map[pid] = slot_codes[i] or (i - 1)
        end
      end
    end

    if type(p.bench) == "table" then
      for i = 1, #p.bench do
        local pid = tonumber(p.bench[i])
        if pid then
          bench_map[pid] = 29 -- Suplente
        end
      end
    end

    for li = 1, #links do
      local link_row = links[li]
      local lpid = tonumber(gv(link_row, "playerid"))
      local pos_cell = link_row.position
      if lpid and pos_cell then
        local new_pos = nil
        if xi_map[lpid] ~= nil then
          new_pos = xi_map[lpid]
        elseif bench_map[lpid] ~= nil then
          new_pos = bench_map[lpid]
        else
          new_pos = 28 -- Reserva
        end

        if new_pos ~= nil and tostring(pos_cell.value) ~= tostring(new_pos) then
          pos_cell.value = tostring(new_pos)
          call("EditDBTableField", pos_cell)
          total_edited = total_edited + 1
        end
      end
    end
  end

  return true, string.format("set_lineup teamid=%d (%d campos actualizados)", teamid, total_edited)
end

local function act_edit_player(cmd)
  local p = cmd.payload
  local pid = tonumber(p.playerid)
  if not pid then return false, "payload.playerid requerido" end
  if not has_api("EditDBTableField") then return false, "EditDBTableField no disponible" end

  local rows, err = find_rows("players", { playerid = pid })
  if not rows or #rows == 0 then
    return false, "no se encontro playerid " .. tostring(pid) .. " en tabla players"
  end

  local player_row = rows[1]
  local edited = 0

  -- 1. Actualizar overallrating si viene especificado
  if p.overall ~= nil and player_row.overallrating then
    player_row.overallrating.value = tostring(math.max(1, math.min(99, tonumber(p.overall) or 60)))
    local ok, rerr = call("EditDBTableField", player_row.overallrating)
    if ok then edited = edited + 1 end
  end

  -- 2. Actualizar potential si viene especificado
  if p.potential ~= nil and player_row.potential then
    player_row.potential.value = tostring(math.max(1, math.min(99, tonumber(p.potential) or 60)))
    local ok, rerr = call("EditDBTableField", player_row.potential)
    if ok then edited = edited + 1 end
  end

  -- 3. Actualizar atributos detallados si vienen en p.attributes
  if type(p.attributes) == "table" then
    for attr_name, attr_val in pairs(p.attributes) do
      local cell = player_row[attr_name]
      if cell and attr_val ~= nil then
        cell.value = tostring(attr_val)
        local ok, rerr = call("EditDBTableField", cell)
        if ok then edited = edited + 1 end
      end
    end
  end

  return true, string.format("playerid %d editado (%d campos actualizados en DB)", pid, edited)
end

local ACTIONS = {
  ping                  = act_ping,
  set_transfer_budget   = act_set_transfer_budget,
  set_squad_conditions  = act_set_squad_conditions,
  set_player_morale     = function(c) return act_set_player_number(c, "SetPlayerMorale", "moral", 0, 100) end,
  set_player_form       = function(c) return act_set_player_number(c, "SetPlayerForm", "forma", 0, 100) end,
  set_player_sharpness  = function(c) return act_set_player_number(c, "SetPlayerSharpness", "sharpness", 0, 100) end,
  set_player_fitness    = function(c) return act_set_player_number(c, "SetPlayerFitness", "fitness", 5, 95) end,
  edit_player           = act_edit_player,
  set_field             = act_set_field,
  set_lineup            = act_set_lineup,
  insert_row            = act_insert_row,
  delete_row            = act_delete_row,
  transfer_player       = act_transfer_player,
  loan_player           = act_loan_player,
  release_player        = act_release_player,
  add_to_transfer_list  = function(c) return act_list(c, "AddPlayerToTransferList", "transfer-list") end,
  add_to_loan_list      = function(c) return act_list(c, "AddPlayerToLoanList", "loan-list") end,
  remove_from_lists     = function(c) return act_list(c, "RemovePlayerFromLists", "remove-de-listas") end,
}

-- ---------------------------------------------------------------------------
-- Procesador de comandos
-- ---------------------------------------------------------------------------

local function process_command(cmd)
  if type(cmd) ~= "table" then return false, "comando invalido" end

  local id = tostring(cmd.id or "unknown")
  local action = tostring(cmd.action or "")
  local handler = ACTIONS[action]

  local ok, message
  if not handler then
    ok, message = false, "accion desconocida: " .. action
  else
    ok, message = handler(cmd)
  end

  local result = {
    id = tostring(id),
    applied_at = os_iso(),
    status = ok and "ok" or "error",
    message = tostring(message or ""),
    echo = {
      action = action,
      payload = cmd.payload,
    },
  }

  mkdir(RESULTS_DIR)
  write_text(RESULTS_DIR .. id .. ".json", json_encode(result))
  logf("cmd %s [%s] %s -> %s", id, action, ok and "ok" or "error", tostring(message))
  return ok, message
end

local function run_commands()
  mkdir(COMMANDS_DIR)
  mkdir(RESULTS_DIR)
  mkdir(DONE_DIR)

  -- Manifest unico: <commandsDir>/pending.json con un array de comandos.
  -- Evita listar directorios (io.popen no funciona en el sandbox del LE).
  local raw = read_file(COMMANDS_DIR .. "pending.json")
  logf("run_commands: manifest=%s existe=%s", COMMANDS_DIR .. "pending.json", tostring(raw ~= nil and raw ~= ""))
  if not raw or raw == "" then return end

  local pending = json_decode(raw)
  logf("run_commands: decode type=%s n=%s", type(pending), type(pending) == "table" and tostring(#pending) or "?")
  if type(pending) ~= "table" or #pending == 0 then return end

  local processed = 0
  local remaining = {}
  for i = 1, #pending do
    local cmd = pending[i]
    local id = tostring(cmd.id or "")
    if id ~= "" then
      local ok, message = process_command(cmd)
      processed = processed + 1
      logf("cmd %s -> %s (%s)", id, ok and "ok" or "error", tostring(message or ""))
    end
  end
  if processed > 0 then
    logf("procesados %d comando/s", processed)
    -- Vaciar el manifest: el server consume los resultados por separado.
    write_text(COMMANDS_DIR .. "pending.json", "[]")
  end
end

-- ---------------------------------------------------------------------------
-- Exportadores (a <BRIDGE_DIR>dumps\<save_uid>\)
-- ---------------------------------------------------------------------------

local function dump_dir()
  local uid = save_uid()
  if uid == "" then return nil end
  local d = BRIDGE_DIR .. "dumps\\" .. uid .. "\\"
  mkdir(BRIDGE_DIR .. "dumps")
  mkdir(d)
  return d
end

local function export_meta(scope)
  local d = dump_dir()
  if not d then return end
  local u = (type(GetDBTableRows) == "function") and (GetDBTableRows("career_users") or {})[1]
  local club = gnum(u, "clubteamid", -1)
  local season = gnum(u, "currentseason", nil) or gnum(u, "seasoncount", 1)
  local gy, gm, gd = read_game_date()
  local iso_date = (gy and gy > 0) and string.format("%04d-%02d-%02d", gy, gm, gd) or ""
  local doc = string.format([[{
  "save_uid": %s,
  "user_teamid": %d,
  "club_name": %s,
  "league": %s,
  "season": %d,
  "game_date": %s,
  "exported_at": %s,
  "scope": %s
}]],
    jstr(save_uid()), club, jstr(team_name(club)), jstr(user_league_name()),
    season or 1, jstr(iso_date), jstr(os_iso()), jstr(scope))
  write_text(d .. "meta.json", doc)
end

local function export_club()
  local d = dump_dir()
  if not d then return end
  local u = (type(GetDBTableRows) == "function") and (GetDBTableRows("career_users") or {})[1]
  local club = gnum(u, "clubteamid", -1)
  if club < 0 then return end
  local tb, wb, rep = nil, nil, nil
  local club_worth, foundation_year, stadium_name, stadium_capacity = nil, nil, nil, nil
  local exp_domestic, exp_europe, exp_youth, exp_financial, exp_brand = nil, nil, nil, nil, nil
  local kits_data = {}

  if type(GetUserTransferBudget) == "function" then
    local ok, v = pcall(GetUserTransferBudget)
    if ok and tonumber(v) then tb = tonumber(v) end
  end
  if type(GetUserWageBudget) == "function" then
    local ok, v = pcall(GetUserWageBudget)
    if ok and tonumber(v) then wb = tonumber(v) end
  end

  if type(GetDBTableRows) == "function" then
    local teams = GetDBTableRows("teams") or {}
    local team_row = nil
    for i = 1, #teams do
      if gnum(teams[i], "teamid", -1) == club then
        team_row = teams[i]
        rep = gnum(teams[i], "domesticprestige", nil) or gnum(teams[i], "popularity", nil)
        club_worth = gnum(teams[i], "clubworth", nil)
        foundation_year = gnum(teams[i], "foundationyear", nil)
        exp_domestic = gnum(teams[i], "domesticexpectation", nil)
        exp_europe = gnum(teams[i], "europeexpectation", nil)
        exp_youth = gnum(teams[i], "youthrecruitmentexpectation", nil)
        exp_financial = gnum(teams[i], "businessexpectation", nil)
        exp_brand = gnum(teams[i], "fanchanceexpectation", nil)
        break
      end
    end

    local stad_id = team_row and gnum(team_row, "stadiumid", nil)
    if stad_id then
      local stadiums = GetDBTableRows("stadiums") or {}
      for i = 1, #stadiums do
        if gnum(stadiums[i], "stadiumid", -1) == stad_id then
          stadium_name = tostring(gv(stadiums[i], "stadiumname") or "")
          stadium_capacity = gnum(stadiums[i], "capacity", nil)
          break
        end
      end
    end

    -- Camisetas
    local teamkits = GetDBTableRows("teamkits") or {}
    for i = 1, #teamkits do
      if gnum(teamkits[i], "teamid", -1) == club then
        local ktype = gnum(teamkits[i], "kittype", -1)
        if ktype >= 0 and ktype <= 2 then
          kits_data[#kits_data + 1] = string.format([[{
            "type": %d,
            "jersey_color_1": %s,
            "jersey_color_2": %s,
            "jersey_color_3": %s,
            "shorts_color": %s
          }]], ktype,
            jval(gnum(teamkits[i], "jerseycolorprim", nil)),
            jval(gnum(teamkits[i], "jerseycolorsec", nil)),
            jval(gnum(teamkits[i], "jerseycolorter", nil)),
            jval(gnum(teamkits[i], "shortsprim", nil)))
        end
      end
    end
  end

  local doc = string.format([[{
  "teamid": %d,
  "name": %s,
  "league": %s,
  "transfer_budget": %s,
  "wage_budget": %s,
  "club_worth": %s,
  "foundation_year": %s,
  "reputation": %s,
  "stadium_name": %s,
  "stadium_capacity": %s,
  "expectations": {
    "domestic": %s,
    "europe": %s,
    "youth": %s,
    "financial": %s,
    "brand": %s
  },
  "kits": [ %s ]
}]],
    club, jstr(team_name(club)), jstr(user_league_name()),
    jval(tb), jval(wb), jval(club_worth), jval(foundation_year), jval(rep),
    jstr(stadium_name or "Estadio del Club"), jval(stadium_capacity or 58270),
    jval(exp_domestic), jval(exp_europe), jval(exp_youth), jval(exp_financial), jval(exp_brand),
    table.concat(kits_data, ", "))
  write_text(d .. "club.json", doc)
end

-- Plantilla del club gestionado. Incluye:
--   * jugadores con contrato del club (career_playercontract.teamid == club):
--     plantilla actual + cedidos a otros clubes (loaned_out).
--   * jugadores fisicamente en el club via teamplayerlinks (incluye cedidos
--     entrantes, cuyo contrato pertenece a otro club).
-- La flag loaned_out usa la API nativa IsPlayerLoanedOut cuando existe (mas
-- fiable que playerloans, que mezcla cedidos entrantes y salientes).
local function export_players()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end
  local club = user_teamid()
  if club < 0 then return end

  local links = GetDBTableRows("teamplayerlinks") or {}
  local links_by_pid = {}
  local at_club = {} -- playerid -> { pos, injury }
  for i = 1, #links do
    local l = links[i]
    local pid = gnum(l, "playerid", -1)
    local tid = gnum(l, "teamid", -1)
    if pid and pid > 0 and tid and tid > 0 then
      if not links_by_pid[pid] then
        links_by_pid[pid] = { teamid = tid, pos = gnum(l, "position", nil), injury = gnum(l, "injury", 0) }
      end
      if tid == club and not at_club[pid] then
        at_club[pid] = { pos = gnum(l, "position", nil), injury = gnum(l, "injury", 0) }
      end
    end
  end

  local crows = GetDBTableRows("career_playercontract") or {}
  local contract_by_pid = {}
  local owned = {}
  for i = 1, #crows do
    local c = crows[i]
    local pid = gnum(c, "playerid", -1)
    local tid = gnum(c, "teamid", -1)
    if pid and pid > 0 and tid and tid > 0 then
      if not contract_by_pid[pid] then
        contract_by_pid[pid] = { teamid = tid, wage = gnum(c, "wage", nil) }
      end
      if tid == club then
        owned[pid] = true
      end
    end
  end

  local pl_rows = {}
  if type(GetDBTableRows) == "function" then
    local ok1, r1 = pcall(GetDBTableRows, "playerloans")
    if ok1 and type(r1) == "table" and #r1 > 0 then
      pl_rows = r1
    else
      local ok2, r2 = pcall(GetDBTableRows, "career_playerloans")
      if ok2 and type(r2) == "table" then pl_rows = r2 end
    end
  end
  local loan_by_pid = {}
  for i = 1, #pl_rows do
    local lr = pl_rows[i]
    local pid = gnum(lr, "playerid", -1)
    local tid = gnum(lr, "teamid", -1)
    if pid and pid > 0 then
      loan_by_pid[pid] = {
        teamid = tid,
        loanenddate = gv(lr, "loanenddate"),
        loantobuy = gnum(lr, "loantobuy", -1),
      }
    end
  end

  local pidx, cidx = {}, {}
  local prows = GetDBTableRows("players") or {}
  for i = 1, #prows do local pid = gnum(prows[i], "playerid", -1); if pid then pidx[pid] = prows[i] end end
  for i = 1, #crows do local pid = gnum(crows[i], "playerid", -1); if pid then cidx[pid] = crows[i] end end

  -- Roster: todos los que tienen contrato del club o estan jugando en nuestro club.
  local roster, order = {}, {}
  for pid in pairs(owned) do
    roster[pid] = true
    order[#order + 1] = pid
  end
  for pid in pairs(at_club) do
    if not roster[pid] then
      roster[pid] = true
      order[#order + 1] = pid
    end
  end

  local items = {}
  for oi = 1, #order do
    local pid = order[oi]
    local p, c = pidx[pid], cidx[pid]
    local link = at_club[pid] or links_by_pid[pid]
    local is_at_our_club = (at_club[pid] ~= nil)
    local is_owned_by_us = (owned[pid] == true)

    local current_tid = nil
    if type(GetTeamIdFromPlayerId) == "function" then
      local ok, tid = pcall(GetTeamIdFromPlayerId, pid)
      if ok and tonumber(tid) and tonumber(tid) > 0 then
        current_tid = tonumber(tid)
      end
    end
    if not current_tid then
      if is_at_our_club then
        current_tid = club
      elseif links_by_pid[pid] and links_by_pid[pid].teamid and links_by_pid[pid].teamid > 0 then
        current_tid = links_by_pid[pid].teamid
      elseif p and gnum(p, "teamid", nil) and gnum(p, "teamid", nil) > 0 then
        current_tid = gnum(p, "teamid", nil)
      elseif is_owned_by_us then
        current_tid = club
      end
    end

    local is_native_loaned = false
    if type(IsPlayerLoanedOut) == "function" then
      local okl, val = pcall(IsPlayerLoanedOut, pid)
      if okl and val then is_native_loaned = true end
    end
    local is_in_loan_table = (loan_by_pid[pid] ~= nil)

    local is_loaned_in = false
    local is_loaned_out = false
    local loan_team_id = nil

    if is_owned_by_us then
      -- El jugador nos pertenece por contrato.
      -- Solo esta cedido fuera si su equipo actual es otro club distinto al nuestro
      -- o si la API nativa o tabla playerloans confirma que esta cedido fuera.
      if is_native_loaned or (current_tid and current_tid > 0 and current_tid ~= club and not FREE_AGENTS_TEAM_IDS[current_tid]) then
        is_loaned_out = true
        loan_team_id = (loan_by_pid[pid] and loan_by_pid[pid].teamid and loan_by_pid[pid].teamid > 0 and loan_by_pid[pid].teamid ~= club and loan_by_pid[pid].teamid)
          or (current_tid and current_tid ~= club and current_tid)
          or (links_by_pid[pid] and links_by_pid[pid].teamid ~= club and links_by_pid[pid].teamid)
          or (p and gnum(p, "teamid", nil) ~= club and gnum(p, "teamid", nil))
          or nil
      end
    else
      -- El jugador NO nos pertenece por contrato pero esta jugando en nuestro club -> CEDIDO IN.
      local parent_tid = (contract_by_pid[pid] and contract_by_pid[pid].teamid)
        or (loan_by_pid[pid] and loan_by_pid[pid].teamid and loan_by_pid[pid].teamid > 0 and loan_by_pid[pid].teamid ~= club and loan_by_pid[pid].teamid)
        or (p and gnum(p, "teamid", nil) and gnum(p, "teamid", nil) ~= club and gnum(p, "teamid", nil))
      if parent_tid and parent_tid > 0 and parent_tid ~= club then
        is_loaned_in = true
        loan_team_id = parent_tid
      elseif is_in_loan_table or is_native_loaned or (p and (gnum(p, "isloaned", 0) == 1 or gv(p, "loanenddate") ~= nil)) then
        is_loaned_in = true
        loan_team_id = parent_tid or (loan_by_pid[pid] and loan_by_pid[pid].teamid) or nil
      end
    end

    local loan_team_name = (loan_team_id and loan_team_id > 0) and team_name(loan_team_id) or ""

    local overall = p and gnum(p, "overallrating", nil) or nil
    local potential = p and gnum(p, "potential", nil) or nil
    local pos = link and link.pos
    if pos == nil or pos < 0 then pos = p and gnum(p, "preferredposition1", nil) or nil end
    local wage = c and gnum(c, "wage", nil) or nil
    local contract_end = p and gv(p, "contractvaliduntil") or nil
    if contract_end and tonumber(contract_end) and tonumber(contract_end) > 0 then
      contract_end = tostring(contract_end)
    else
      contract_end = nil
    end
    local age = player_age(pid, p)

    -- attributes: fila completa de players (sin playerid duplicado)
    local attrs = {}
    if p then
      for k, cell in pairs(p) do
        if k ~= "playerid" then
          local v = (type(cell) == "table") and cell.value or cell
          attrs[#attrs + 1] = jstr(k) .. ":" .. jval(v)
        end
      end
    end

    local tx, ln = listed_state(pid)
    items[#items + 1] = string.format([[
    {
      "playerid": %d,
      "name": %s,
      "age": %s,
      "position": %s,
      "overall": %s,
      "potential": %s,
      "nationality": %s,
      "value": null,
      "wage": %s,
      "contract_end": %s,
      "form": %s,
      "fitness": null,
      "sharpness": null,
      "morale": null,
      "injury": %s,
      "loaned_out": %s,
      "is_loaned_in": %s,
      "loan_team_id": %s,
      "loan_team_name": %s,
      "transfer_listed": %s,
      "loan_listed": %s,
      "team_id": %d,
      "team_name": %s,
      "skills": %s,
      "traits": %s,
      "playstyles": null,
      "attributes": {%s}
    }]],
      pid, jstr(player_name(pid)), jval(age), jval(pos),
      jval(overall), jval(potential),
      p and jval(gnum(p, "nationality", nil)) or "null",
      jval(wage), jval(contract_end),
      jval(nil),
      jval(link and link.injury and link.injury > 0 and tostring(link.injury) or nil),
      is_loaned_out and "true" or "false",
      is_loaned_in and "true" or "false",
      jval(loan_team_id), jstr(loan_team_name),
      tx and "true" or "false", ln and "true" or "false",
      club, jstr(team_name(club)),
      p and jstr(tostring(gv(p, "skillmoves") or "")) or "null",
      p and jstr(tostring(gv(p, "trait1") or "") .. "," .. tostring(gv(p, "trait2") or "")) or "null",
      table.concat(attrs, ","))
  end

  write_text(d .. "players.json", arr_to_json(items))
  logf("players: %d exported", #items)
end

-- Plantillas de TODOS los equipos del mundo (rivales de cualquier competicion
-- + browse completo para el mercado). Recorre la tabla players completa y
-- agrupa por equipo usando GetTeamIdFromPlayerId (mismo patron que
-- export_market). Formato compacto: sin atributos/skills para mantener el dump
-- ligero y el export rapido. Filtra por el genero del club del usuario para que
-- la app solo reciba jugadores fichables (mismo criterio que el mercado).
local function export_teams()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end
  if type(GetTeamIdFromPlayerId) ~= "function" then
    logf("teams: GetTeamIdFromPlayerId unavailable; skipping")
    return
  end
  local club = user_teamid()
  if club < 0 then return end
  local cgender = club_gender()

  local prows = GetDBTableRows("players") or {}
  local by_team = {} -- teamid -> { players = {...} }

  for i = 1, #prows do
    local p = prows[i]
    local pid = gnum(p, "playerid", -1)
    if pid and pid > 0 then
      local pg = gnum(p, "gender", nil)
      if pg == nil or pg == cgender then
        local overall = gnum(p, "overallrating", nil)
        local potential = gnum(p, "potential", nil)
        if overall and overall >= 1 and potential and potential >= 1 then
          local ok, tid = pcall(GetTeamIdFromPlayerId, pid)
          if ok and tonumber(tid) and tonumber(tid) > 0 then
            tid = tonumber(tid)
            if not by_team[tid] then by_team[tid] = { players = {} } end
            local tx, ln = listed_state(pid)
            local attrs = {}
            for k, cell in pairs(p) do
              if k ~= "playerid" then
                local v = (type(cell) == "table") and cell.value or cell
                attrs[#attrs + 1] = jstr(k) .. ":" .. jval(v)
              end
            end
            local row = string.format([[
      {
        "playerid": %d,
        "name": %s,
        "age": %s,
        "position": %s,
        "overall": %d,
        "potential": %d,
        "nationality": %s,
        "nationality_name": %s,
        "gender": %s,
        "contract_end": %s,
        "transfer_listed": %s,
        "loan_listed": %s,
        "height": %s,
        "weight": %s,
        "preferredfoot": %s,
        "weakfoot": %s,
        "skillmoves": %s,
        "pac": %s,
        "sho": %s,
        "pas": %s,
        "dri": %s,
        "def": %s,
        "phy": %s,
        "attributes": {%s}
      }]],
              pid, jstr(player_name(pid)), jval(player_age(pid, p)),
              jval(gnum(p, "preferredposition1", nil)), overall, potential,
              jval(gnum(p, "nationality", nil)), jstr(nationality_name(gnum(p, "nationality", nil))),
              jval(pg), jval(gnum(p, "contractvaliduntil", nil)),
              tx and "true" or "false", ln and "true" or "false",
              jval(gnum(p, "height", 180)), jval(gnum(p, "weight", 75)),
              jval(gnum(p, "preferredfoot", 1)), jval(gnum(p, "weakfootabilitytypecode", 3)),
              jval(gnum(p, "skillmoves", 3)),
              jval(gnum(p, "pacdiv", 60)), jval(gnum(p, "shohan", 60)),
              jval(gnum(p, "paskic", 60)), jval(gnum(p, "driref", 60)),
              jval(gnum(p, "defspe", 60)), jval(gnum(p, "phypos", 60)),
              table.concat(attrs, ","))
            by_team[tid].players[#by_team[tid].players + 1] = row
          end
        end
      end
    end
  end

  -- Orden estable: equipos por teamid, jugadores por OVR desc.
  local tids = {}
  for tid in pairs(by_team) do tids[#tids + 1] = tid end
  table.sort(tids)
  local items = {}
  for ti = 1, #tids do
    local tid = tids[ti]
    local t = by_team[tid]
    table.sort(t.players, function(a, b)
      local av = tonumber(a:match('"overall": (%d+)')) or 0
      local bv = tonumber(b:match('"overall": (%d+)')) or 0
      return av > bv
    end)
    items[#items + 1] = string.format([[{
  "teamid": %d,
  "team_name": %s,
  "players": [
%s
  ]
}]], tid, jstr(team_name(tid)), table.concat(t.players, ",\n"))
  end

  local doc = string.format([[{
  "save_uid": %s,
  "user_teamid": %d,
  "exported_at": %s,
  "teams": [
%s
  ]
}]], jstr(save_uid()), club, jstr(os_iso()), table.concat(items, ",\n"))
  write_text(d .. "teams.json", doc)
  logf("teams: %d teams exported", #tids)
end

-- Mercado global (Fase 3). Barrido del mundo con el patron del Career Scout:
-- contratos + teamplayerlinks + players, clasificando wonderkids y agentes
-- libres fuera de la propia plantilla. Lista pre-filtrada y acotada para no
-- volcar todo el mundo al dump. Tolerante a fallos (pcall en export_all).
local function export_market()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end
  local club = user_teamid()
  if club < 0 then return end
  if type(GetTeamIdFromPlayerId) ~= "function" then
    logf("market: GetTeamIdFromPlayerId unavailable; skipping")
    return
  end

  local pidx = {}
  local prows = GetDBTableRows("players") or {}
  for i = 1, #prows do local pid = gnum(prows[i], "playerid", -1); if pid then pidx[pid] = prows[i] end end

  -- El mercado se filtra por el genero del club del usuario (0=masc, 1=fem):
  -- en modo carrera solo se pueden fichar jugadores del mismo genero.
  local cgender = club_gender()

  local wonderkids, free_agents = {}, {}
  local seen = {}
  for pid, p in pairs(pidx) do
        if not seen[pid] then
          seen[pid] = true
          local pg = gnum(p, "gender", nil)
          if pg ~= nil and pg ~= cgender then
            -- jugador de genero distinto al club: se omite
          else
          local overall, potential = gnum(p, "overallrating", nil), gnum(p, "potential", nil)
          if overall and overall >= 1 and potential and potential >= 1 then
            local ok, teamid = pcall(GetTeamIdFromPlayerId, pid)
            if not ok or not tonumber(teamid) then teamid = -1 else teamid = tonumber(teamid) end
            local is_free = FREE_AGENTS_TEAM_IDS[teamid] == true
            local growth = potential - overall
            local is_wk = not is_free and teamid ~= club
                and growth >= MARKET_MIN_GROWTH
                and potential >= MARKET_MIN_POTENTIAL
            if (is_free or is_wk) and teamid ~= club then
              local age = player_age(pid, p)
              if age and (is_free or (age >= MARKET_MIN_AGE and age <= MARKET_MAX_AGE)) then
                local contract_end = gnum(p, "contractvaliduntil", 0)
                local attrs = {}
                for k, cell in pairs(p) do
                  if k ~= "playerid" then
                    local v = (type(cell) == "table") and cell.value or cell
                    attrs[#attrs + 1] = jstr(k) .. ":" .. jval(v)
                  end
                end
                local row = {
                  playerid = pid,
                  name = player_name(pid),
                  age = age,
                  position = gnum(p, "preferredposition1", nil),
                  overall = overall,
                  potential = potential,
                  growth = growth,
                  type = (pid >= ORIGINAL_PID_CUTOFF) and "GENERATED" or "ORIGINAL",
                  nationality = gnum(p, "nationality", nil),
                  nationality_name = "",
                  contract_end = (contract_end and contract_end > 0) and contract_end or nil,
                  club_name = is_free and "Free Agents" or team_name(teamid),
                  is_free_agent = is_free,
                  gender = pg,
                  height = gnum(p, "height", 180),
                  weight = gnum(p, "weight", 75),
                  preferredfoot = gnum(p, "preferredfoot", 1),
                  weakfoot = gnum(p, "weakfootabilitytypecode", 3),
                  skillmoves = gnum(p, "skillmoves", 3),
                  pac = gnum(p, "pacdiv", 60),
                  sho = gnum(p, "shohan", 60),
                  pas = gnum(p, "paskic", 60),
                  dri = gnum(p, "driref", 60),
                  def = gnum(p, "defspe", 60),
                  phy = gnum(p, "phypos", 60),
                  attributes = "{" .. table.concat(attrs, ",") .. "}",
                }
                if is_free then
                  free_agents[#free_agents + 1] = row
                else
                  wonderkids[#wonderkids + 1] = row
                end
              end
            end
          end
          end
        end
  end

  table.sort(wonderkids, function(a, b)
    if a.potential ~= b.potential then return a.potential > b.potential end
    if a.age ~= b.age then return a.age < b.age end
    if a.overall ~= b.overall then return a.overall > b.overall end
    return a.playerid < b.playerid
  end)
  table.sort(free_agents, function(a, b)
    if a.overall ~= b.overall then return a.overall > b.overall end
    if a.potential ~= b.potential then return a.potential > b.potential end
    if a.age ~= b.age then return a.age < b.age end
    return a.playerid < b.playerid
  end)
  while #wonderkids > MARKET_MAX_WONDERKIDS do table.remove(wonderkids) end
  while #free_agents > MARKET_MAX_FREE_AGENTS do table.remove(free_agents) end

  for i = 1, #wonderkids do wonderkids[i].nationality_name = nationality_name(wonderkids[i].nationality) end
  for i = 1, #free_agents do free_agents[i].nationality_name = nationality_name(free_agents[i].nationality) end

  local function row_json(r)
    return string.format([[{
      "playerid": %d,
      "name": %s,
      "age": %d,
      "position": %s,
      "overall": %d,
      "potential": %d,
      "growth": %d,
      "type": %s,
      "nationality": %s,
      "nationality_name": %s,
      "contract_end": %s,
      "club_name": %s,
      "is_free_agent": %s,
      "gender": %s,
      "height": %s,
      "weight": %s,
      "preferredfoot": %s,
      "weakfoot": %s,
      "skillmoves": %s,
      "pac": %s,
      "sho": %s,
      "pas": %s,
      "dri": %s,
      "def": %s,
      "phy": %s,
      "attributes": %s
    }]],
      r.playerid, jstr(r.name), r.age, jval(r.position),
      r.overall, r.potential, r.growth, jstr(r.type),
      jval(r.nationality), jstr(r.nationality_name),
      jval(r.contract_end), jstr(r.club_name), r.is_free_agent and "true" or "false",
      r.gender ~= nil and tostring(r.gender) or "null",
      jval(r.height), jval(r.weight), jval(r.preferredfoot), jval(r.weakfoot), jval(r.skillmoves),
      jval(r.pac), jval(r.sho), jval(r.pas), jval(r.dri), jval(r.def), jval(r.phy),
      r.attributes or "{}")
  end

  local function join_rows(rows)
    local out = {}
    for i = 1, #rows do out[#out + 1] = row_json(rows[i]) end
    return table.concat(out, ",\n")
  end

  local doc = string.format([[{
  "save_uid": %s,
  "user_teamid": %d,
  "exported_at": %s,
  "wonderkids": [
%s
  ],
  "free_agents": [
%s
  ]
}]],
    jstr(save_uid()), club, jstr(os_iso()), join_rows(wonderkids), join_rows(free_agents))
  write_text(d .. "market.json", doc)
  logf("market: %d wonderkids + %d free agents exported", #wonderkids, #free_agents)
end

-- Fichajes recientes (tabla transfers del juego). Feed para el hub de
-- transferencias: jugador, clubes vendedor/comprador e importe.
local TRANSFERS_MAX = 50

local function export_transfers()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end

  local trows = GetDBTableRows("transfers") or {}
  if #trows == 0 then
    logf("transfers: no rows; skipping")
    return
  end

  local pidx = {}
  local prows = GetDBTableRows("players") or {}
  for i = 1, #prows do local pid = gnum(prows[i], "playerid", -1); if pid then pidx[pid] = prows[i] end end

  local items = {}
  for i = 1, #trows do
    if #items >= TRANSFERS_MAX then break end
    local tr = trows[i]
    local pid = gnum(tr, "playerid", nil)
    local seller = gnum(tr, "sellingteamid", nil)
    local buyer = gnum(tr, "buyingteamid", nil)
    local amount = gnum(tr, "transferamount", nil)
    if pid and pid > 0 and (seller or buyer) then
      local p = pidx[pid]
      items[#items + 1] = string.format([[{
      "playerid": %d,
      "name": %s,
      "nationality": %s,
      "overall": %s,
      "position": %s,
      "seller_team_id": %s,
      "seller_team": %s,
      "buyer_team_id": %s,
      "buyer_team": %s,
      "amount": %s,
      "is_free": %s
    }]],
        pid, jstr(player_name(pid)),
        jval(p and gnum(p, "nationality", nil)),
        jval(p and gnum(p, "overallrating", nil)),
        jval(p and gnum(p, "preferredposition1", nil)),
        jval(seller and seller > 0 and seller or nil),
        jstr(seller and seller > 0 and team_name(seller) or (buyer and "Free Agents" or "")),
        jval(buyer and buyer > 0 and buyer or nil),
        jstr((buyer and buyer > 0 and team_name(buyer)) or (seller and "Free Agent" or "")),
        jval(amount and amount > 0 and amount or nil),
        (not buyer or buyer <= 0) and "true" or "false")
    end
  end

  if #items == 0 then
    logf("transfers: no usable rows")
    return
  end

  local doc = string.format([[{
  "save_uid": %s,
  "exported_at": %s,
  "transfers": [
%s
  ]
}]], jstr(save_uid()), jstr(os_iso()), table.concat(items, ",\n"))
  write_text(d .. "transfers.json", doc)
  logf("transfers: %d recent transfers exported", #items)
end

-- Red de ojeadores (Fase 5). Ojeadores contratados (career_scouts) y sus
-- misiones activas (career_scoutmission). regionid apunta a wtregions:
-- 1=North America, 2=South America, 3=Europe, 4=Africa, 5=Asia.
local SCOUT_REGIONS = { [1] = "North America", [2] = "South America", [3] = "Europe", [4] = "Africa", [5] = "Asia" }

local function mission_json(m)
  local positions = { m.preferred_positions[1], m.preferred_positions[2], m.preferred_positions[3], m.preferred_positions[4] }
  local has_pos = positions[1] ~= nil or positions[2] ~= nil or positions[3] ~= nil or positions[4] ~= nil
  local pos_json = "[]"
  if has_pos then
    local parts = {}
    for i = 1, 4 do
      if positions[i] ~= nil then parts[#parts + 1] = tostring(positions[i]) end
    end
    pos_json = "[" .. table.concat(parts, ", ") .. "]"
  end
  return string.format([[{
      "durationid": %s,
      "missioncost": %s,
      "nationality": %s,
      "nationality_name": %s,
      "returningdate": %s,
      "preferred_positions": %s
    }]],
    jval(m.durationid), jval(m.missioncost), jval(m.nationality),
    jstr(m.nationality_name), jval(m.returningdate), pos_json)
end

local function export_scouting()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end

  local srows = GetDBTableRows("career_scouts") or {}
  local mrows = GetDBTableRows("career_scoutmission") or {}

  -- Misiones indexadas por scoutid (un scout puede tener varias).
  local missions_by_scout = {}
  for i = 1, #mrows do
    local m = mrows[i]
    local sid = gnum(m, "scoutid", nil)
    if sid ~= nil then
      local nat = gnum(m, "nationality", nil)
      local entry = {
        durationid = gnum(m, "durationid", nil),
        missioncost = gnum(m, "missioncost", nil),
        nationality = nat,
        nationality_name = nationality_name(nat),
        returningdate = gnum(m, "returningdate", nil),
        preferred_positions = {
          gnum(m, "preferredposition1", nil),
          gnum(m, "preferredposition2", nil),
          gnum(m, "preferredposition3", nil),
          gnum(m, "preferredposition4", nil),
        },
      }
      missions_by_scout[sid] = missions_by_scout[sid] or {}
      missions_by_scout[sid][#missions_by_scout[sid] + 1] = entry
    end
  end

  local scouts = {}
  for i = 1, #srows do
    local s = srows[i]
    local sid = gnum(s, "scoutid", nil)
    local regionid = gnum(s, "regionid", nil)
    local nat = gnum(s, "nationality", nil)
    local missions = missions_by_scout[sid] or {}
    local ms = {}
    for j = 1, #missions do ms[#ms + 1] = mission_json(missions[j]) end
    scouts[#scouts + 1] = string.format([[{
      "scoutid": %s,
      "firstname": %s,
      "lastname": %s,
      "fullname": %s,
      "nationality": %s,
      "nationality_name": %s,
      "regionid": %s,
      "region_name": %s,
      "experience": %s,
      "knowledge": %s,
      "state": %s,
      "missions": [
%s
      ]
    }]],
      jval(sid),
      jstr(s and gv(s, "firstname") or ""),
      jstr(s and gv(s, "lastname") or ""),
      jstr(tostring(gv(s, "firstname") or "") .. " " .. tostring(gv(s, "lastname") or "")),
      jval(nat),
      jstr(nationality_name(nat)),
      jval(regionid),
      jstr(regionid and SCOUT_REGIONS[regionid] or ""),
      jval(gnum(s, "experience", nil)),
      jval(gnum(s, "knowledge", nil)),
      jval(gnum(s, "state", nil)),
      table.concat(ms, ",\n"))
  end

  if #scouts == 0 then
    logf("scouting: no scouts; skipping")
    return
  end

  local doc = string.format([[{
  "save_uid": %s,
  "exported_at": %s,
  "scouts": [
%s
  ]
}]], jstr(save_uid()), jstr(os_iso()), table.concat(scouts, ",\n"))
  write_text(d .. "scouting.json", doc)
  logf("scouting: %d scouts exported", #scouts)
end

-- ---------------------------------------------------------------------------
-- Mercado de reclutadores (Fase 5b). FC26 no persiste el pool de candidatos:
-- los genera al abrir el mercado usando las tablas de nombres reales. Para
-- replicarlo sin tocar memoria, generamos aqui 5 candidatos deterministas
-- (seed fija por save) con nombres reales del juego y stats plausibles.
-- El coste de la red se estima por estrellas (mejor reclutador = mas caro).
-- ---------------------------------------------------------------------------
local SCOUT_POOL_SIZE = 5

local function export_scout_market()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end

  local function names_from(table_name, field)
    local rows = GetDBTableRows(table_name) or {}
    local out = {}
    for i = 1, #rows do
      local n = tostring(gv(rows[i], field) or "")
      if n ~= "" then out[#out + 1] = n end
    end
    return out
  end
  local first_names = names_from("career_firstnames", "name") or names_from("career_firstnames", "firstname")
  local last_names = names_from("career_lastnames", "name") or names_from("career_lastnames", "lastname")

  -- Pool de nacionalidades probables (ids EA de naciones reales).
  local nations = { 52, 7, 14, 48, 3, 34, 22, 183, 81, 97, 108, 132 }
  local nat_names = {}
  for i = 1, #nations do nat_names[i] = nationality_name(nations[i]) end

  -- PRNG determinista a partir del save (stable entre exports).
  local seed = 0
  local uid = save_uid()
  for i = 1, #uid do
    seed = (seed * 31 + string.byte(uid, i)) % 2147483647
  end
  local function rnd()
    seed = (seed * 1103515245 + 12345) % 2147483647
    return seed / 2147483647
  end
  local function pick(list)
    if #list == 0 then return "" end
    return list[math.floor(rnd() * #list) + 1]
  end
  local function pick_from_curated()
    -- Nombres de ojeadores del universo FC cuando no hay nombres de DB.
    return pick({ "Marco", "Diego", "Nikola", "Milan", "Kamil", "Tom", "Erik", "Rui", "Branko", "Oscar" })
  end

  local hired = {}
  local srows = GetDBTableRows("career_scouts") or {}
  for i = 1, #srows do
    local f = tostring(gv(srows[i], "firstname") or "")
    local l = tostring(gv(srows[i], "lastname") or "")
    hired[f .. " " .. l] = true
  end

  local candidates = {}
  while #candidates < SCOUT_POOL_SIZE do
    local fname, lname
    if #first_names > 0 then fname = pick(first_names) else fname = pick_from_curated() end
    if #last_names > 0 then lname = pick(last_names) else lname = pick_from_curated() end
    if fname == "" or lname == "" then break end
    if not hired[fname .. " " .. lname] then
      hired[fname .. " " .. lname] = true
      local nidx = math.floor(rnd() * #nations) + 1
      local exp = math.random(0, 4)
      local know = math.random(0, 4)
      -- Coste de red estimado: base + bonus por estrellas.
      local cost = 100000 + (exp + know) * 450000
      candidates[#candidates + 1] = string.format([[{
      "firstname": %s,
      "lastname": %s,
      "fullname": %s,
      "nationality": %d,
      "nationality_name": %s,
      "experience": %d,
      "knowledge": %d,
      "network_cost": %d
    }]],
        jstr(fname), jstr(lname), jstr(fname .. " " .. lname),
        nations[nidx], jstr(nat_names[nidx]),
        exp, know, cost)
    end
  end

  if #candidates == 0 then
    logf("scout_market: no candidates; skipping")
    return
  end

  local doc = string.format([[{
  "save_uid": %s,
  "exported_at": %s,
  "candidates": [
%s
  ]
}]], jstr(uid), jstr(os_iso()), table.concat(candidates, ",\n"))
  write_text(d .. "scout_market.json", doc)
  logf("scout_market: %d candidates exported", #candidates)
end

-- Academia juvenil (Fase 4). Prospectos de career_youthplayers (cantera del
-- usuario) enlazados con la fila de players para atributos/posicion.
local function export_youth()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end

  local yrows = GetDBTableRows("career_youthplayers") or {}
  if #yrows == 0 then
    logf("youth: no career_youthplayers rows; skipping")
    return
  end

  local pidx = {}
  local prows = GetDBTableRows("players") or {}
  for i = 1, #prows do local pid = gnum(prows[i], "playerid", -1); if pid then pidx[pid] = prows[i] end end

  local items, seen = {}, {}
  for i = 1, #yrows do
    local pid = gnum(yrows[i], "playerid", -1)
    if pid and pid > 0 and not seen[pid] then
      seen[pid] = true
      local p = pidx[pid]
      local overall = p and gnum(p, "overallrating", nil) or nil
      local potential = p and gnum(p, "potential", nil) or nil
      if overall and overall >= 1 and potential and potential >= 1 then
        local teamid = -1
        if type(GetTeamIdFromPlayerId) == "function" then
          local ok, tid = pcall(GetTeamIdFromPlayerId, pid)
          if ok and tonumber(tid) then teamid = tonumber(tid) end
        end
        items[#items + 1] = string.format([[
    {
      "playerid": %d,
      "name": %s,
      "age": %s,
      "position": %s,
      "overall": %d,
      "potential": %d,
      "growth": %d,
      "nationality": %s,
      "nationality_name": %s,
      "team_id": %s,
      "team_name": %s,
      "gender": %s
    }]],
          pid, jstr(player_name(pid)), jval(player_age(pid, p)),
          jval(p and gnum(p, "preferredposition1", nil)),
          overall, potential, potential - overall,
          jval(p and gnum(p, "nationality", nil)),
          jstr(nationality_name(p and gnum(p, "nationality", nil))),
          jval(teamid > 0 and teamid or nil),
          jstr((teamid > 0 and team_name(teamid)) or "Academia"),
          p and (gnum(p, "gender", nil) ~= nil and tostring(gnum(p, "gender", nil)) or "null") or "null")
      end
    end
  end

  if #items == 0 then
    logf("youth: no usable academy prospects")
    return
  end
  local doc = string.format([[{
  "save_uid": %s,
  "exported_at": %s,
  "players": [
%s
  ]
}]], jstr(save_uid()), jstr(os_iso()), table.concat(items, ",\n"))
  write_text(d .. "youth.json", doc)
  logf("youth: %d academy prospects exported", #items)
end

-- ---------------------------------------------------------------------------
-- Minifaces (Player Capture System). Genera los PNG que la app muestra como
-- avatar de cada jugador. Solo se ejecuta en ejecucion manual (F9 -> Execute),
-- nunca en eventos automaticos, porque bloquea el juego ~2s por jugador.
--
-- Destino: <bridge>/faces/ (el server lo sirve en /faces/:playerid.png).
-- La API PlayerCaptureSetOutputDirectory pide una ruta RELATIVA al directorio
-- de instalacion del juego: la calcula el server (faces_out_rel) y la leemos
-- de fc_v3_paths.json. Incremental: solo encola jugadores sin PNG existente.
-- ---------------------------------------------------------------------------

local FACE_CAMERA = 1   -- 0 head&shoulders, 1 head, 2 body
local FACE_SIZE = 256
local FACE_TYPE = 0     -- 0 PNG, 1 DDS
local FACE_MAX_PER_RUN = 120 -- encola por tandas para no congelar demasiado

local function face_png_exists(pid)
  if not FACES_DIR then return true end
  local ok, f = pcall(io.open, FACES_DIR .. "p" .. pid .. ".png", "rb")
  if ok and f then f:close(); return true end
  local ok2, f2 = pcall(io.open, FACES_DIR .. "p" .. pid .. ".PNG", "rb")
  if ok2 and f2 then f2:close(); return true end
  return false
end

-- Conjunto de jugadores a capturar: plantilla del club + cantera + mercado.
-- Reutiliza las mismas fuentes que export_players/youth/market.
local function export_faces()
  if type(PlayerCaptureAddPlayer) ~= "function" then
    logf("faces: PlayerCaptureAddPlayer unavailable; skipping")
    return
  end
  local d = dump_dir()
  if not d then return end
  local club = user_teamid()
  if club < 0 then return end
  if not FACES_OUT_REL or FACES_OUT_REL == "" then
    logf("faces: faces_out_rel missing from fc_v3_paths.json; skipping")
    return
  end

  -- Teamid por jugador (GetTeamIdFromPlayerId; el pool de FA esta cubierto).
  local function teamid_of(pid)
    if type(GetTeamIdFromPlayerId) == "function" then
      local ok, tid = pcall(GetTeamIdFromPlayerId, pid)
      if ok and tonumber(tid) then return tonumber(tid) end
    end
    return club
  end

  -- 1) Plantilla del club: contratos + teamplayerlinks.
  local wanted = {} -- pid -> true
  local function add(pid)
    if pid and pid > 0 and not wanted[pid] then wanted[pid] = true end
  end
  local crows = GetDBTableRows("career_playercontract") or {}
  for i = 1, #crows do if gnum(crows[i], "teamid", -1) == club then add(gnum(crows[i], "playerid", -1)) end end
  local links = GetDBTableRows("teamplayerlinks") or {}
  for i = 1, #links do if gnum(links[i], "teamid", -1) == club then add(gnum(links[i], "playerid", -1)) end end

  -- 2) Cantera.
  local yrows = GetDBTableRows("career_youthplayers") or {}
  for i = 1, #yrows do add(gnum(yrows[i], "playerid", -1)) end

  -- 3) Mercado (misma regla que export_market, sin recortes de lista).
  local prows = GetDBTableRows("players") or {}
  for i = 1, #prows do
    local p = prows[i]
    local pid = gnum(p, "playerid", -1)
    if pid and pid > 0 and not wanted[pid] then
      local overall, potential = gnum(p, "overallrating", nil), gnum(p, "potential", nil)
      if overall and overall >= MARKET_MIN_OVERALL and potential and potential >= MARKET_MIN_POTENTIAL then
        local ok, teamid = pcall(GetTeamIdFromPlayerId, pid)
        if not ok or not tonumber(teamid) then teamid = -1 else teamid = tonumber(teamid) end
        local is_free = FREE_AGENTS_TEAM_IDS[teamid] == true
        local is_wk = not is_free and teamid ~= club
            and (potential - overall) >= MARKET_MIN_GROWTH
        if (is_free or is_wk) and teamid ~= club then
          local age = player_age(pid, p)
          if age and (is_free or (age >= MARKET_MIN_AGE and age <= MARKET_MAX_AGE)) then
            add(pid)
          end
        end
      end
    end
  end

  -- 4) Incremental: descartar los que ya tienen PNG.
  local queue = {}
  for pid in pairs(wanted) do
    if not face_png_exists(pid) then queue[#queue + 1] = pid end
  end
  if #queue == 0 then
    logf("faces: all %d wanted players already captured", #wanted)
    return
  end

  -- 5) Encolar (tanda) y capturar.
  local n = math.min(#queue, FACE_MAX_PER_RUN)
  pcall(PlayerCaptureSetOutputDirectory, FACES_OUT_REL)
  pcall(PlayerCaptureSetCamera, FACE_CAMERA)
  pcall(PlayerCaptureSetSize, FACE_SIZE, FACE_SIZE)
  pcall(PlayerCaptureSetType, FACE_TYPE)
  for i = 1, n do
    local pid = queue[i]
    local ok, err = pcall(PlayerCaptureAddPlayer, pid, teamid_of(pid))
    if not ok then logf("faces: add player %d failed: %s", pid, tostring(err)) end
  end
  local okc, errc = pcall(PlayerCaptureStart)
  if not okc then
    logf("faces: PlayerCaptureStart failed: %s", tostring(errc))
    return
  end
  logf("faces: captured %d/%d queued (%d remaining to do)", n, #queue, #queue - n)
end

-- Calendario desde memoria (FixtureList), con guard de geometria para no
-- crashear cuando el juego reconstruye el schedule (patron fc_bridge).
local _fx_seen = { list = 0, begin_ = 0, count = -1 }

local function export_fixtures(force)
  local d = dump_dir()
  if not d then return end
  local okr, MEMORY = pcall(require, 'imports/core/memory')
  if not okr or not MEMORY then return end
  if type(GetPlugin) ~= "function" then return end
  pcall(require, 'imports/services/enums')

  local okp, ifce = pcall(GetPlugin, ENUM_djb2IFCEInterface_CLSS)
  if not okp or not ifce or ifce == 0 then
    logf("fixtures: IFCEInterface plugin id ENUM_djb2IFCEInterface_CLSS missing")
    return
  end
  local FCEDataManager = MEMORY:ReadMultilevelPointer(ifce, {0x18, 0x10, 0x08, 0x00})
  if not FCEDataManager or FCEDataManager == 0 then return end
  local StandingsList = MEMORY:ReadPointer(FCEDataManager + 0x88)
  if not StandingsList or StandingsList == 0 then return end

  local function standings_by_index(idx)
    local mb = MEMORY:ReadPointer(StandingsList + 0x28)
    return MEMORY:ReadInt(mb + (0x18 * idx) + 0x04)
  end

  local FixtureList = MEMORY:ReadPointer(FCEDataManager + 0x60)
  if not FixtureList or FixtureList == 0 then return end
  local mBegin = MEMORY:ReadPointer(FixtureList + 0x28)
  local maxc = MEMORY:ReadInt(FixtureList + 0x1C) - 1
  if maxc < 0 or maxc > 20000 then return end

  -- Guard de reconstruccion: solo caminar una lista geometricamente estable.
  if _fx_seen.list ~= FixtureList or _fx_seen.begin_ ~= mBegin or _fx_seen.count ~= maxc then
    _fx_seen.list, _fx_seen.begin_, _fx_seen.count = FixtureList, mBegin, maxc
    if not force then
      logf("fixtures: schedule geometry changed -- deferring one tick")
      return
    end
    logf("fixtures: geometry changed but export FORCED (manual arm)")
  end

  local function comp_name(cid)
    if type(GetCompetitionNameByObjID) == "function" then
      local ok2, n = pcall(GetCompetitionNameByObjID, cid)
      if ok2 and n and n ~= "" then
        n = tostring(n)
        if not n:match("^COBJ") then return n end
      end
    end
    return ""
  end

  local items = {}
  for i = 0, maxc do
    local m = mBegin + (0x18 * i)
    if MEMORY:ReadBool(m + 0x14) then
      local cid = MEMORY:ReadShort(m + 0x08)
      local home_tid = standings_by_index(MEMORY:ReadShort(m + 0x0A))
      local away_tid = standings_by_index(MEMORY:ReadShort(m + 0x0C))
      local done = MEMORY:ReadBool(m + 0x13)
      local home_score = done and MEMORY:ReadChar(m + 0x0F) or nil
      local away_score = done and MEMORY:ReadChar(m + 0x11) or nil
      items[#items + 1] = string.format([[
    {
      "comp": %s,
      "comp_obj_id": %d,
      "home_team_id": %d,
      "away_team_id": %d,
      "home_team": %s,
      "away_team": %s,
      "home_score": %s,
      "away_score": %s,
      "date": %s,
      "time": %s,
      "completed": %s
    }]],
        jstr(comp_name(cid)), cid, home_tid, away_tid,
        jstr(team_name(home_tid)), jstr(team_name(away_tid)),
        jval(home_score), jval(away_score),
        jstr(ea_date_to_iso(MEMORY:ReadInt(m + 0x00))), jstr(""), done and "true" or "false")
    end
  end
  if #items == 0 then return end -- nunca pisotear un fichero bueno con uno vacio
  write_text(d .. "fixtures.json", arr_to_json(items))
  logf("fixtures: %d exported", #items)
end

-- GetPlayersStats -> stats.json (misma normalizacion que fc_bridge).
local function export_stats()
  local d = dump_dir()
  if not d then return end
  if type(GetPlayersStats) ~= "function" then return end
  local all = GetPlayersStats()
  if type(all) ~= "table" then return end

  local items = {}
  for i = 1, #all do
    local s = all[i]
    local pid = s.playerid
    local app = tonumber(s.app or 0) or 0
    if pid and tonumber(pid) > 0 and app > 0 then
      local compname = ""
      local cid = tonumber(s.compobjid or 0) or 0
      if type(GetCompetitionNameByObjID) == "function" and cid > 0 then
        local ok2, n = pcall(GetCompetitionNameByObjID, cid)
        if ok2 and n and not tostring(n):match("^COBJ") then compname = tostring(n) end
      end
      items[#items + 1] = string.format([[
    {
      "playerid": %d,
      "name": %s,
      "teamid": %d,
      "compobjid": %d,
      "comp": %s,
      "app": %d,
      "avg": %s,
      "goals": %d,
      "assists": %d,
      "yellow": %d,
      "red": %d,
      "clean_sheets": %d,
      "motm": %d
    }]],
        tonumber(pid), jstr(player_name(pid)), tonumber(s.teamid or -1),
        cid, jstr(compname), app,
        jval((app > 0) and ((tonumber(s.avg or 0) / app) / 10) or 0),
        tonumber(s.goals or 0), tonumber(s.assists or 0),
        tonumber(s.yellow or 0), tonumber(s.red or 0),
        tonumber(s.clean_sheets or 0), tonumber(s.motm or 0))
    end
  end
  if #items == 0 then return end
  write_text(d .. "stats.json", arr_to_json(items))
  logf("stats: %d rows exported", #items)
end

-- Clasificaciones reales por competicion desde la DB (leagueteamlinks + leagues).
-- Mismo enfoque que el season reporter y fc_dugout_export: cada fila de
-- leagueteamlinks tiene position/points/wins/draws/losses y goles. Emite TODAS
-- las competiciones disponibles (no solo la liga del usuario), incluidas las
-- de 0 partidos (pretemporada), y las agrupa por nombre de liga real.
local function export_standings(_force)
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end

  local ltl = GetDBTableRows("leagueteamlinks") or {}
  if #ltl == 0 then return end -- nunca pisotear un fichero bueno con uno vacio

  -- leagueid -> league name (de la tabla leagues).
  local league_names = {}
  local lg = GetDBTableRows("leagues") or {}
  for i = 1, #lg do
    local lid = gnum(lg[i], "leagueid", -1)
    local n = tostring(gv(lg[i], "leaguename") or "")
    if lid > 0 and n ~= "" then league_names[lid] = n end
  end

  -- Agrupa filas por nombre de liga (hay varias ligas/divisiones por id).
  local by_comp = {} -- [name] = { cid = n, rows = {...} }
  for i = 1, #ltl do
    local r = ltl[i]
    local lid = gnum(r, "leagueid", -1)
    if lid > 0 then
      local name = league_names[lid] or ("League " .. lid)
      local teamid = gnum(r, "teamid", -1)
      if teamid > 0 then
        local bucket = by_comp[name]
        if not bucket then bucket = { cid = lid, rows = {} } by_comp[name] = bucket end
        local won = gnum(r, "wins", 0)
        local drawn = gnum(r, "draws", 0)
        local lost = gnum(r, "losses", 0)
        local played = won + drawn + lost
        bucket.rows[#bucket.rows + 1] = {
          teamid = teamid,
          position = gnum(r, "currenttableposition", nil),
          played = played,
          won = won, drawn = drawn, lost = lost,
          gf = gnum(r, "homegf", 0) + gnum(r, "awaygf", 0),
          ga = gnum(r, "homega", 0) + gnum(r, "awayga", 0),
          pts = gnum(r, "points", 0),
        }
      end
    end
  end

  local names, keep = {}, {}
  for name, bucket in pairs(by_comp) do
    names[#names + 1] = name
    keep[name] = bucket
  end
  if #names == 0 then return end

  -- Ordena dentro de cada competicion por posicion (o pts/GD como fallback).
  local function cmp(a, b)
    if a.position and b.position then
      if a.position ~= b.position then return a.position < b.position end
    end
    if a.pts ~= b.pts then return a.pts > b.pts end
    if (a.gf - a.ga) ~= (b.gf - b.ga) then return (a.gf - a.ga) > (b.gf - b.ga) end
    if a.gf ~= b.gf then return a.gf > b.gf end
    return a.teamid < b.teamid
  end

  local items = {}
  for ni = 1, #names do
    local name = names[ni]
    local bucket = keep[name]
    table.sort(bucket.rows, cmp)
    for ri = 1, #bucket.rows do
      local r = bucket.rows[ri]
      items[#items + 1] = string.format([[
      {
        "comp": %s,
        "comp_obj_id": %d,
        "teamid": %d,
        "team_name": %s,
        "position": %s,
        "played": %d,
        "won": %d,
        "drawn": %d,
        "lost": %d,
        "gf": %d,
        "ga": %d,
        "pts": %d
      }]],
        jstr(name), bucket.cid, r.teamid, jstr(team_name(r.teamid)),
        jval(r.position), r.played, r.won, r.drawn, r.lost, r.gf, r.ga, r.pts)
    end
  end

  local doc = string.format([[{
  "save_uid": %s,
  "exported_at": %s,
  "competitions": [
%s
  ]
}]], jstr(save_uid()), jstr(os_iso()), table.concat(items, ",\n"))
  write_text(d .. "standings.json", doc)
  logf("standings: %d rows in %d competitions exported", #items, #names)
end

-- Estado de la carrera (junta directiva + objetivos). Lee tablas reales de FC26:
--   career_managerinfo     -> boardconfidence, losingstreak, seasonobjectiveresult1/2/3
--   career_managerhistory  -> jobsecurityscore (por fila de temporada del club)
--   objective              -> filas de objetivos propuestos por el consejo (dump generico)
-- Tolerante: si una tabla falta, solo se omiten esos campos.
local function export_career()
  local d = dump_dir()
  if not d then return end
  if type(GetDBTableRows) ~= "function" then return end
  local club = user_teamid()
  if club < 0 then return end

  local board_confidence, losing_streak = nil, nil
  local managerinfo = GetDBTableRows("career_managerinfo") or {}
  if managerinfo[1] then
    board_confidence = gnum(managerinfo[1], "boardconfidence", nil)
    losing_streak = gnum(managerinfo[1], "losingstreak", nil)
  end

  local job_security = nil
  local history = GetDBTableRows("career_managerhistory") or {}
  local secs = {}
  for i = 1, #history do
    if gnum(history[i], "teamid", -1) == club then
      local s = gnum(history[i], "jobsecurityscore", nil)
      if s then secs[#secs + 1] = s end
    end
  end
  if #secs > 0 then
    local acc = 0
    for i = 1, #secs do acc = acc + secs[i] end
    job_security = math.floor(acc / #secs)
  end

  -- Objetivos del consejo: volcado generico de la tabla `objective`.
  -- Sin esquema conocido a priori: cada fila -> todos sus campos como k:v.
  local objectives = {}
  local rows_ok, objrows = pcall(function() return GetDBTableRows("objective") end)
  rows_ok = rows_ok and type(objrows) == "table"
  if rows_ok then
    for ri = 1, #objrows do
      local kvs = {}
      for k, cell in pairs(objrows[ri]) do
        local v = (type(cell) == "table") and cell.value or cell
        if k ~= "objectiveid" or tonumber(v) ~= nil then
          kvs[#kvs + 1] = string.format("%s:%s", jstr(k), jval(tonumber(v) or tostring(v)))
        end
      end
      if #kvs > 0 then objectives[#objectives + 1] = "{" .. table.concat(kvs, ",") .. "}" end
    end
  end

  local doc = string.format([[{
  "save_uid": %s,
  "exported_at": %s,
  "board_confidence": %s,
  "job_security": %s,
  "losing_streak": %s,
  "objectives": [
%s
  ]
}]],
    jstr(save_uid()), jstr(os_iso()), jval(board_confidence), jval(job_security),
    jval(losing_streak), table.concat(objectives, ",\n"))
  write_text(d .. "career.json", doc)
  logf("career: confidence=%s jobsec=%s objectives=%d", tostring(board_confidence), tostring(job_security), #objectives)
end

-- ---------------------------------------------------------------------------
-- Orquestacion: dump completo. meta.json se escribe AL FINAL (trigger del watcher).
-- ---------------------------------------------------------------------------

-- Orquestacion: dump completo. Cada exportador es tolerante a fallos (pcall)
-- y meta.json se escribe AL FINAL SIEMPRE: es el trigger del watcher, asi una
-- tabla rota no impide que el resto del dump llegue a la app.
-- Niveles de export para optimizar la simulacion en FC26:
--   * "manual"     -> TODO (usa F9 -> Lua -> Execute). Incluye el mundo completo
--                     (teams/market) y faces. Es lo unico que recorre el mundo.
--   * "prematch"   -> liviano: solo lo que la app necesita antes de jugar el
--                     proximo partido (club, plantilla, calendario, meta).
--   * "completion" -> prematch + resultados: agregamos standings y stats para
--                     que la app vea los resultados tras el partido.
-- Durante el avance de dias (simulacion) NO se exporta nada: por eso el juego
-- simula rapido; los datos se refrescan al entrar al proximo partido.
local function export_all(scope)
  scope = scope or "manual"
  if not in_cm() then return false end
  local force = (scope == "manual")

  local is_full_world = (scope == "world" or scope == "full" or scope == "all")
  local run = {
    club = true,
    players = true,
    standings = true,
    career = true,
    fixtures = true,
    stats = true,
    teams = is_full_world,
    market = is_full_world,
    faces = is_full_world,
  }

  local ok_all = true
  local function safe(name, fn, ...)
    local ok, err = pcall(fn, ...)
    if not ok then
      ok_all = false
      logf("%s: FAILED: %s", name, tostring(err))
    end
    return ok
  end

  if run.club then safe("club", export_club) end
  if run.players then safe("players", export_players) end
  -- Fichajes del mundo, red de ojeadores, mercado de reclutadores y cantera ya
  -- NO se exportan: la app los simula ella misma (transferencias globales,
  -- rumores, redes de ojeadores y academia propia). export_transfers,
  -- export_scouting, export_scout_market y export_youth quedan desactivados.
  if run.standings then safe("standings", export_standings, force) end
  if run.career then safe("career", export_career) end
  if run.fixtures then safe("fixtures", export_fixtures, force) end
  if run.stats then safe("stats", export_stats) end
  if run.teams then safe("teams", export_teams) end
  if run.market then safe("market", export_market) end
  if run.faces then safe("faces", export_faces) end
  safe("meta", export_meta, scope) -- ultimo y siempre: senala dump completo
  return ok_all
end

-- ---------------------------------------------------------------------------
-- Eventos de carrera (LUA API v2). Solo exportamos en los momentos ligados a
-- un partido del usuario (pre y post match); durante el avance de dias la
-- simulacion queda expedita y no escribe nada.
-- ---------------------------------------------------------------------------

local EV_USER_MATCH_COMPLETED = 7
local EV_DAY_PASSED = 15
local EV_WEEK_PASSED = 16
local EV_POST_LOAD_PREPARE = 29
local EV_ABOUT_TO_ENTER_PREMATCH = 37
local EV_POST_MATCH_REPORTS_DISPLAYED = 39
local EV_ABOUT_TO_ENTER_A_MATCH = 42
local EV_ABOUT_TO_SIM_OVER_A_MATCH = 44

local _post_load_pending = false
local _match_pending = false
local _last_export = 0
local EXPORT_THROTTLE = 5 -- segundos

local _M = { _VERSION = _VERSION }

-- Eventos que marcan un partido del usuario:
--  * pre-partido: la app necesita datos frescos + aplicar comandos pendientes
--    (formacion, condiciones, etc.) antes de que el usuario juegue.
--  * post-partido: la app necesita los resultados (standings, stats) para
--    calcular condiciones y entrevistas.
-- Los eventos de avance de dia/semana (simulacion) NO exportan: eso acelera la
-- simulacion en FC26. Los datos se refrescan al entrar al proximo partido.
function _M.on_event(_em, event_id, _ev)
  if event_id == EV_POST_LOAD_PREPARE then
    _post_load_pending = true
    _match_pending = false
    return
  end

  local now = os.time()
  if now < _last_export then return end

  local is_prematch = event_id == EV_ABOUT_TO_ENTER_PREMATCH
      or event_id == EV_ABOUT_TO_ENTER_A_MATCH
      or event_id == EV_ABOUT_TO_SIM_OVER_A_MATCH
  local is_completion = event_id == EV_POST_MATCH_REPORTS_DISPLAYED
      or event_id == EV_USER_MATCH_COMPLETED

  if is_prematch or is_completion then
    if is_prematch then
      -- Escritura automatica: aplicar comandos pendientes de la app sin
      -- ejecutar el script a mano. Luego export liviano pre-partido.
      pcall(run_commands)
      pcall(export_all, "prematch")
    else
      pcall(export_all, "completion")
    end
    _last_export = now + EXPORT_THROTTLE
  end
end

function _M.export_now()
  local ok, res = pcall(export_all, "manual")
  if MessageBox then
    MessageBox("El Mister", ok and res and "Bridge exported. Dumps listos en la app." or "Export fallido (abre el modo carrera primero).")
  end
  return ok and res
end

-- Trampolin estable: registrado una vez, siempre lee _M.on_event actual.
function _ELMISTER_dispatch(em, event_id, ev)
  if _M and _M.on_event then _M.on_event(em, event_id, ev) end
end

if type(AddEventHandler) == "function" then
  pcall(AddEventHandler, "post__CareerModeEvent", _ELMISTER_dispatch)
end

-- ---------------------------------------------------------------------------
-- Main
-- ---------------------------------------------------------------------------

logf("El Mister V3 bridge %s (BRIDGE_DIR=%s)", _VERSION, BRIDGE_DIR)

-- 1. Procesar comandos pendientes de la app (escritura).
run_commands()

-- 2. Registrar el handler de eventos (una sola vez por sesion).
if not _G._ELMISTER_ARMED then
  _G._ELMISTER_ARMED = true
  pcall(AddEventHandler, "post__CareerModeEvent", _ELMISTER_dispatch)
end

-- 3. Exportar lectura si hay un modo carrera abierto.
if not in_cm() then
  logf("no CM activo: dumps omitidos (usa F9 -> Lua -> Execute dentro del modo carrera)")
else
  local ok, res = pcall(export_all, "manual")
  logf("export manual: %s", ok and res and "ok" or "parcial/fallido")
end

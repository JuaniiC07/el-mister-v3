--[[
  fc_auto.lua -- El Mister V3 career bridge (FC 26 / Live Editor)

  Autocontenido. Se copia a <LE>\lua\scripts\ y se ejecuta una vez por sesion
  (F9 -> Lua -> Execute). Arquitectura invertida: FC26 es solo el motor de
  juego; la app es la fuente de verdad de la gestion. Por eso este bridge tiene
  DOS canales:

  LECTURA (dumps)   -> <bridge>/dumps/<save_uid>/  (meta, club, players, ...)
                       disparado por el watcher del server al volver a ver.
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

  El puente de carpetas se resuelve con fc_le_paths.json (igual que V2).
--]]

local _VERSION = "0.2.0"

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

local function load_paths_from_file(p)
  local ok, f = pcall(io.open, p, "r")
  if not (ok and f) then return end
  local raw = f:read("*a"); f:close()
  local _, bd = raw:match('"bridge_dir"%s*:%s*"([^"]*)"')
  if bd and bd ~= "" then BRIDGE_DIR = bd:gsub("[\\/]+$", "") .. "\\" end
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
    if BRIDGE_DIR ~= before then loaded = true; break end
  end
  if Log then pcall(Log, "[elmister-v3] paths: bridge_dir=" .. BRIDGE_DIR .. " (loaded_from_file=" .. tostring(loaded) .. ")") end
end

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

local function os_iso()
  return os.date("!%Y-%m-%dT%H:%M:%SZ")
end

-- ---------------------------------------------------------------------------
-- JSON minimo (decoder simple para commands, encoder para results)
-- ---------------------------------------------------------------------------

local function jstr(s)
  return '"' .. tostring(s or ""):gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("[\n\r\t]", " ") .. '"'
end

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

-- ---------------------------------------------------------------------------
-- Helpers de DB (mismas primitivas que V2 + escritura)
-- ---------------------------------------------------------------------------

local function gv(row, f)
  if not row then return nil end
  local c = row[f]
  if type(c) == "table" then return c.value end
  return c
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
-- Ejecutores de accion. Devuelven (ok, message).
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

local ACTIONS = {
  ping                  = act_ping,
  set_transfer_budget   = act_set_transfer_budget,
  set_player_morale     = function(c) return act_set_player_number(c, "SetPlayerMorale", "moral", 0, 100) end,
  set_player_form       = function(c) return act_set_player_number(c, "SetPlayerForm", "forma", 0, 100) end,
  set_player_sharpness  = function(c) return act_set_player_number(c, "SetPlayerSharpness", "sharpness", 0, 100) end,
  set_player_fitness    = function(c) return act_set_player_number(c, "SetPlayerFitness", "fitness", 5, 95) end,
  set_field             = act_set_field,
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
-- Dumps de lectura (puente hacia el estado del juego)
-- ---------------------------------------------------------------------------

local function export_all()
  local uid = ""
  if has_api("GetSaveUID") then
    local ok, v = call("GetSaveUID")
    if ok then uid = tostring(v or "") end
  end
  if uid == "" then
    logf("no hay save de CM activo; omito dumps")
    return
  end

  local dump_dir = BRIDGE_DIR .. "dumps\\" .. uid .. "\\"
  mkdir(dump_dir)

  -- meta.json (senal para el watcher): identidad minima del save.
  local meta = {
    save_uid = uid,
    exported_at = os_iso(),
    version = _VERSION,
    in_cm = true,
  }
  write_text(dump_dir .. "meta.json", json_encode(meta))
  logf("dumps -> %s", dump_dir)
end

-- ---------------------------------------------------------------------------
-- Main
-- ---------------------------------------------------------------------------

logf("El Mister V3 bridge %s (BRIDGE_DIR=%s)", _VERSION, BRIDGE_DIR)

-- 1. Procesar comandos pendientes de la app (escritura).
run_commands()

-- 2. Exportar lectura (solo si hay save cargado y aun no se exporto en esta sesion).
if has_api("IsInCM") then
  local ok, in_cm = call("IsInCM")
  if ok and in_cm then export_all() end
end

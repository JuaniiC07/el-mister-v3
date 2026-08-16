-- El Mister V3: la app es la fuente de verdad de la gestion.
-- command_queue rastrea los comandos enviados al bridge (app -> juego).
-- command_results guarda la respuesta del bridge tras ejecutarse.
-- El resto de las tablas son la capa de lectura del estado del juego (dumps).

CREATE TABLE IF NOT EXISTS command_queue (
  id            TEXT PRIMARY KEY,
  action        TEXT NOT NULL,
  payload       TEXT NOT NULL,            -- JSON
  status        TEXT NOT NULL DEFAULT 'pending',  -- pending | applied | error
  message       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  applied_at    TEXT
);

CREATE TABLE IF NOT EXISTS command_results (
  id           TEXT PRIMARY KEY,
  action       TEXT NOT NULL,
  status       TEXT NOT NULL,             -- ok | error
  message      TEXT,
  echo         TEXT,                      -- JSON del comando original
  applied_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS saves (
  save_uid       TEXT PRIMARY KEY,
  user_teamid    INTEGER,
  club_name      TEXT,
  league         TEXT,
  season         INTEGER,
  game_date      TEXT,
  exported_at    TEXT,
  last_ingested  TEXT,
  complete       INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS players (
  save_uid      TEXT NOT NULL,
  playerid      INTEGER NOT NULL,
  name          TEXT,
  age           INTEGER,
  position      INTEGER,
  position_name TEXT,
  overall       INTEGER,
  potential     INTEGER,
  nationality   INTEGER,
  value         INTEGER,
  wage          INTEGER,
  contract_end  TEXT,
  form          INTEGER DEFAULT 50,
  fitness       INTEGER DEFAULT 75,
  sharpness     INTEGER DEFAULT 50,
  morale        INTEGER DEFAULT 65,
  injury        TEXT,
  loaned_out    INTEGER DEFAULT 0,
  transfer_listed INTEGER DEFAULT 0,
  loan_listed   INTEGER DEFAULT 0,
  team_id       INTEGER,
  team_name     TEXT,
  skills        TEXT,
  traits        TEXT,
  playstyles    TEXT,
  attributes    TEXT,          -- JSON completo de la fila players
  updated_at    TEXT,
  PRIMARY KEY (save_uid, playerid)
);

CREATE TABLE IF NOT EXISTS fixtures (
  save_uid      TEXT NOT NULL,
  comp          TEXT,
  comp_obj_id   INTEGER,
  home_team_id  INTEGER,
  away_team_id  INTEGER,
  home_team     TEXT,
  away_team     TEXT,
  home_score    INTEGER,
  away_score    INTEGER,
  date          TEXT,
  time          TEXT,
  completed     INTEGER DEFAULT 0,
  PRIMARY KEY (save_uid, date, home_team_id, away_team_id)
);

CREATE TABLE IF NOT EXISTS market_players (
  save_uid         TEXT NOT NULL,
  playerid         INTEGER NOT NULL,
  kind             TEXT NOT NULL,       -- 'wonderkid' | 'free_agent'
  name             TEXT,
  age              INTEGER,
  position         INTEGER,
  position_name    TEXT,
  overall          INTEGER,
  potential        INTEGER,
  growth           INTEGER,
  type             TEXT,                -- ORIGINAL | GENERATED
  nationality      INTEGER,
  nationality_name TEXT,
  contract_end     INTEGER,
  club_name        TEXT,
  gender           INTEGER,           -- 0=masculino, 1=femenino, NULL=desconocido
  height           INTEGER,
  weight           INTEGER,
  preferredfoot    INTEGER,
  weakfoot         INTEGER,
  skillmoves       INTEGER,
  pac              INTEGER,
  sho              INTEGER,
  pas              INTEGER,
  dri              INTEGER,
  def              INTEGER,
  phy              INTEGER,
  attributes       TEXT,
  PRIMARY KEY (save_uid, playerid, kind)
);

CREATE TABLE IF NOT EXISTS youth_players (
  save_uid         TEXT NOT NULL,
  playerid         INTEGER NOT NULL,
  name             TEXT,
  age              INTEGER,
  position         INTEGER,
  position_name    TEXT,
  overall          INTEGER,
  potential        INTEGER,
  growth           INTEGER,
  nationality      INTEGER,
  nationality_name TEXT,
  team_id          INTEGER,
  team_name        TEXT,
  gender           INTEGER,           -- 0=masculino, 1=femenino, NULL=desconocido
  PRIMARY KEY (save_uid, playerid)
);

-- Plantillas completas de TODOS los equipos (rivales de cualquier competicion
-- + browse global del mercado). kind='team' distingue estas filas de los
-- jugadores 'wonderkid'/'free_agent' de market_players.
CREATE TABLE IF NOT EXISTS team_players (
  save_uid         TEXT NOT NULL,
  teamid           INTEGER NOT NULL,
  team_name        TEXT,
  playerid         INTEGER NOT NULL,
  name             TEXT,
  age              INTEGER,
  position         INTEGER,
  position_name    TEXT,
  overall          INTEGER,
  potential        INTEGER,
  growth           INTEGER,
  nationality      INTEGER,
  nationality_name TEXT,
  gender           INTEGER,           -- 0=masculino, 1=femenino, NULL=desconocido
  contract_end     INTEGER,
  transfer_listed  INTEGER DEFAULT 0, -- en lista de transferencia
  loan_listed      INTEGER DEFAULT 0, -- en lista de cesión
  height           INTEGER,
  weight           INTEGER,
  preferredfoot    INTEGER,
  weakfoot         INTEGER,
  skillmoves       INTEGER,
  pac              INTEGER,
  sho              INTEGER,
  pas              INTEGER,
  dri              INTEGER,
  def              INTEGER,
  phy              INTEGER,
  attributes       TEXT,              -- JSON con desglose completo de 29 atributos de FC 26
  PRIMARY KEY (save_uid, teamid, playerid)
);

-- Entrevista post-partido: se genera automáticamente tras cada partido del usuario.
CREATE TABLE IF NOT EXISTS match_interviews (
  save_uid      TEXT NOT NULL,
  fixture_date  TEXT NOT NULL,
  home_team_id  INTEGER NOT NULL,
  away_team_id  INTEGER NOT NULL,
  result        TEXT NOT NULL,          -- 'win' | 'draw' | 'loss'
  my_score      INTEGER NOT NULL,
  rival_score   INTEGER NOT NULL,
  rival_name    TEXT,
  comp          TEXT,
  questions     TEXT NOT NULL,          -- JSON: array de { id, question, options[], morale_delta }
  answered      INTEGER DEFAULT 0,     -- 1 = respondida
  answered_at   TEXT,
  PRIMARY KEY (save_uid, fixture_date, home_team_id, away_team_id)
);

-- Marcador de partidos ya procesados por el engine de condiciones. Evita que
-- applyMatchResult se reaplique sobre el mismo resultado en syncs posteriores
-- (ej. el sync pre-partido que repite resultados ya ingeridos).
CREATE TABLE IF NOT EXISTS processed_matches (
  save_uid     TEXT NOT NULL,
  fixture_date TEXT NOT NULL,
  home_team_id INTEGER NOT NULL,
  away_team_id INTEGER NOT NULL,
  result       TEXT NOT NULL,          -- 'win' | 'draw' | 'loss'
  processed_at TEXT NOT NULL,
  PRIMARY KEY (save_uid, fixture_date, home_team_id, away_team_id)
);

-- Alineación táctica del club del usuario: XI (11), banco y formación elegida.
-- xi es JSON [playerid0..playerid10] en orden de slot; bench JSON de playerids.
-- Se exporta a FC26 antes del partido (cm_teamsheets / mentalities).
CREATE TABLE IF NOT EXISTS lineups (
  save_uid          TEXT NOT NULL,
  formation_value   INTEGER NOT NULL,          -- sourceformationid (LE VALUE)
  xi                TEXT NOT NULL,             -- JSON [playerid × 11]
  bench             TEXT NOT NULL,             -- JSON [playerid]
  captain_playerid  INTEGER,
  updated_at        TEXT NOT NULL,
  PRIMARY KEY (save_uid)
);

CREATE TABLE IF NOT EXISTS season_stats (
  save_uid      TEXT NOT NULL,
  playerid      INTEGER NOT NULL,
  comp_obj_id   INTEGER,
  comp          TEXT,
  app           INTEGER DEFAULT 0,
  avg           REAL,
  goals         INTEGER DEFAULT 0,
  assists       INTEGER DEFAULT 0,
  yellow        INTEGER DEFAULT 0,
  red           INTEGER DEFAULT 0,
  clean_sheets  INTEGER DEFAULT 0,
  motm          INTEGER DEFAULT 0,
  PRIMARY KEY (save_uid, playerid, comp_obj_id)
);

CREATE TABLE IF NOT EXISTS standings (
  save_uid     TEXT NOT NULL,
  comp_obj_id  INTEGER NOT NULL,
  comp         TEXT,
  teamid       INTEGER NOT NULL,
  team_name    TEXT,
  position     INTEGER,
  played       INTEGER DEFAULT 0,
  won          INTEGER DEFAULT 0,
  drawn        INTEGER DEFAULT 0,
  lost         INTEGER DEFAULT 0,
  gf           INTEGER DEFAULT 0,
  ga           INTEGER DEFAULT 0,
  pts          INTEGER DEFAULT 0,
  PRIMARY KEY (save_uid, comp_obj_id, teamid)
);

CREATE TABLE IF NOT EXISTS command_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT NOT NULL,
  kind        TEXT NOT NULL,
  payload     TEXT,
  status      TEXT DEFAULT 'queued',
  result      TEXT,
  updated_at  TEXT
);

-- Fichajes recientes del mundo (tabla transfers del juego). Se reemplazan en
-- cada export. amount en euros; is_free marca fichajes a coste cero.
CREATE TABLE IF NOT EXISTS transfers (
  save_uid        TEXT NOT NULL,
  playerid        INTEGER NOT NULL,
  name            TEXT,
  nationality     INTEGER,
  overall         INTEGER,
  position        INTEGER,
  position_name   TEXT,
  seller_team_id  INTEGER,
  seller_team     TEXT,
  buyer_team_id   INTEGER,
  buyer_team      TEXT,
  amount          INTEGER,
  is_free         INTEGER DEFAULT 0,
  PRIMARY KEY (save_uid, playerid)
);

-- Red de ojeadores: ojeadores contratados (career_scouts) y sus misiones
-- activas (career_scoutmission). Se reemplazan enteros en cada export.
CREATE TABLE IF NOT EXISTS scouts (
  save_uid         TEXT NOT NULL,
  scoutid          INTEGER NOT NULL,
  fullname         TEXT,
  nationality      INTEGER,
  nationality_name TEXT,
  regionid         INTEGER,
  region_name      TEXT,
  experience       INTEGER,
  knowledge        INTEGER,
  state            INTEGER,
  PRIMARY KEY (save_uid, scoutid)
);

CREATE TABLE IF NOT EXISTS scout_missions (
  save_uid            TEXT NOT NULL,
  scoutid             INTEGER NOT NULL,
  durationid          INTEGER,
  missioncost         INTEGER,
  nationality         INTEGER,
  nationality_name    TEXT,
  returningdate       INTEGER,
  preferred_positions TEXT,     -- JSON: [pos1..pos4]
  PRIMARY KEY (save_uid, scoutid, durationid)
);

-- Candidatos del mercado de reclutadores (generados por el bridge con nombres
-- reales del juego, deterministas por save). Se reemplazan en cada export.
CREATE TABLE IF NOT EXISTS scout_market (
  save_uid         TEXT NOT NULL,
  firstname        TEXT,
  lastname         TEXT,
  fullname         TEXT,
  nationality      INTEGER,
  nationality_name TEXT,
  experience       INTEGER,
  knowledge        INTEGER,
  network_cost     INTEGER,
  PRIMARY KEY (save_uid, fullname)
);

-- Modos carrera gestionables desde el menú principal. Una fila por save.
-- board_confidence/job_security se alimentan desde career.json (FC26) y pueden
-- ajustarse por la rueda de prensa; team_morale solo por la rueda de prensa.
CREATE TABLE IF NOT EXISTS careers (
  save_uid          TEXT PRIMARY KEY,
  club_name         TEXT,
  league            TEXT,
  season            INTEGER,
  game_date         TEXT,
  board_confidence  INTEGER,
  job_security      INTEGER,
  team_morale       INTEGER DEFAULT 65,
  objectives        TEXT,               -- JSON: objetivos propuestos por el consejo
  losing_streak     INTEGER DEFAULT 0,
  press_log         TEXT DEFAULT '[]',  -- JSON: respuestas de rueda de prensa
  onboarding_done   INTEGER DEFAULT 0,
  active            INTEGER DEFAULT 0,
  created_at        TEXT,
  updated_at        TEXT
);

-- Settings globales (key/value): active_save apunta a la carrera en uso.
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

-- Academia propia (filosofía GAFFER): prospectos generados por la app, no por
-- FC26. El usuario los entrena desde aquí y puede promoverlos al primer equipo,
-- momento en el que la app encola un insert_row en la tabla players de FC26.
-- Categorías inferiores (U15/U16/U18/U19/U21), personalidad y moral afectan al
-- crecimiento; las interacciones del entrenador se registran en academy_journal.
CREATE TABLE IF NOT EXISTS academy_players (
  id               TEXT PRIMARY KEY,
  save_uid         TEXT NOT NULL,
  firstname        TEXT,
  lastname         TEXT,
  name             TEXT,
  age              INTEGER,
  position         INTEGER,
  position_name    TEXT,
  overall          INTEGER,
  potential        INTEGER,
  growth           INTEGER,
  nationality      INTEGER,
  nationality_name TEXT,
  nationality_code TEXT,
  gender           INTEGER DEFAULT 0,
  status           TEXT DEFAULT 'academy',   -- academy | promoted | released
  category         TEXT DEFAULT 'U18',       -- U15 | U16 | U18 | U19 | U21
  personality      TEXT DEFAULT 'professional',
  personality_name TEXT DEFAULT 'Profesional',
  morale           INTEGER DEFAULT 60,       -- 0..100
  development      REAL DEFAULT 0,           -- progreso hacia el próximo +1 OVR
  attributes       TEXT DEFAULT '{}',        -- JSON con atributos PAC, SHO, PAS, DRI, DEF, PHY
  archetype        TEXT DEFAULT 'Promesa de Cantera',
  squad_number     INTEGER DEFAULT 29,
  form             INTEGER DEFAULT 6,
  fitness          INTEGER DEFAULT 100,
  sharpness        INTEGER DEFAULT 70,
  value            INTEGER DEFAULT 1500000,
  contract_exp     INTEGER DEFAULT 2029,
  height           INTEGER DEFAULT 180,
  weight           INTEGER DEFAULT 75,
  preferred_foot   INTEGER DEFAULT 1,
  weak_foot        INTEGER DEFAULT 3,
  skill_moves      INTEGER DEFAULT 3,
  skin_type        INTEGER DEFAULT 2,
  hair_color       INTEGER DEFAULT 1,
  hair_type        INTEGER DEFAULT 5,
  eye_color        INTEGER DEFAULT 1,
  fc_attributes    TEXT DEFAULT '{}',        -- 29 atributos detallados de FC26
  target_position  INTEGER,                  -- Posición objetivo de reentrenamiento
  target_position_name TEXT,                 -- Nombre de la posición objetivo (ED, DC, MCD, etc.)
  pos_training_progress REAL DEFAULT 0,      -- Progreso de adaptación a la nueva posición (0..100)
  promoted_at      TEXT,
  command_id       TEXT,
  player_pid       INTEGER,                  -- playerid real asignado en FC26 (>= 480001)
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Misiones de ojeo de cantera: campañas a regiones del mundo por 1, 2 o 3 meses.
CREATE TABLE IF NOT EXISTS youth_scout_missions (
  id            TEXT PRIMARY KEY,
  save_uid      TEXT NOT NULL,
  scout_name    TEXT NOT NULL,
  region        TEXT NOT NULL,
  profile_type  TEXT NOT NULL DEFAULT 'any',
  duration_days INTEGER NOT NULL DEFAULT 30,
  days_left     INTEGER NOT NULL DEFAULT 30,
  cost          INTEGER NOT NULL DEFAULT 25000,
  status        TEXT NOT NULL DEFAULT 'active', -- active | done | cancelled
  report_data   TEXT NOT NULL DEFAULT '[]',     -- JSON con prospectos ojeados
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at  TEXT
);

-- Cuerpo Técnico de Cantera (Entrenadores Sub-21, Sub-18, Sub-16 y Director de Metodología)
CREATE TABLE IF NOT EXISTS academy_coaches (
  id            TEXT PRIMARY KEY,
  save_uid      TEXT NOT NULL,
  category      TEXT NOT NULL,               -- 'U21' | 'U18' | 'U16'
  name          TEXT NOT NULL,
  role          TEXT NOT NULL,
  tactical_dev  INTEGER DEFAULT 75,
  motivation    INTEGER DEFAULT 75,
  specialty     TEXT DEFAULT 'Formación Integral',
  salary        INTEGER DEFAULT 2500,
  avatar        TEXT,
  reports       TEXT DEFAULT '[]',          -- JSON con informes periódicos del staff
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Chat interactivo directo entre el entrenador y cada canterano
CREATE TABLE IF NOT EXISTS academy_player_chat (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  save_uid    TEXT NOT NULL,
  player_id   TEXT NOT NULL,
  sender      TEXT NOT NULL,               -- 'coach' | 'player'
  text        TEXT NOT NULL,
  effect      TEXT DEFAULT '{}',           -- JSON { moraleDelta, text }
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Diario de la academia: interacciones del entrenador con cada juvenil y sus
-- efectos sobre moral/crecimiento/potencial (result en JSON).
CREATE TABLE IF NOT EXISTS academy_journal (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  save_uid    TEXT NOT NULL,
  player_id   TEXT NOT NULL,
  action      TEXT NOT NULL,          -- train | praise | motivate | discipline | rest | move | promote | release | pos_training
  category    TEXT,
  result      TEXT NOT NULL DEFAULT '{}',  -- JSON { morale?, dev?, potential?, text }
  game_date   TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Intel de ojeadores: cuánto sabemos de cada jugador del mercado. knowledge:
-- 0 = desconocido (solo nombre/edad/pos/nat), 1 = informe parcial (rango OVR/POT,
-- sin valor), 2 = informe completo (OVR/POT/valor/salario exactos).
CREATE TABLE IF NOT EXISTS scout_intel (
  save_uid      TEXT NOT NULL,
  kind          TEXT NOT NULL,        -- 'wonderkid' | 'free_agent'
  playerid      INTEGER NOT NULL,
  knowledge     INTEGER DEFAULT 0,    -- 0 | 1 | 2
  scoutid       INTEGER,
  scout_name    TEXT,
  pot_min       INTEGER,
  pot_max       INTEGER,
  ovr_min       INTEGER,
  ovr_max       INTEGER,
  value_est     INTEGER,
  value_exact   INTEGER,
  revealed_at   TEXT,
  updated_at    TEXT,
  PRIMARY KEY (save_uid, kind, playerid)
);

-- Red de ojeadores propia de la app (reemplaza a career_scouts del juego).
-- Máximo 3 ojeadores. Trabajan por zonas con misiones que duran días.
CREATE TABLE IF NOT EXISTS scouting_network (
  id               TEXT PRIMARY KEY,
  save_uid         TEXT NOT NULL,
  fullname         TEXT,
  nationality      INTEGER,
  nationality_name TEXT,
  nationality_code TEXT,
  region_name      TEXT DEFAULT '',
  experience       INTEGER DEFAULT 1,   -- 1-5
  knowledge        INTEGER DEFAULT 1,   -- 1-5 (criterio)
  status           TEXT DEFAULT 'idle', -- idle | scouting
  hired_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Misiones de ojeo: un ojeador en una zona durante N días. Al completarse se
-- genera el informe (scout_intel). Un ojeador solo puede tener una activa.
CREATE TABLE IF NOT EXISTS scouting_missions (
  id         TEXT PRIMARY KEY,
  save_uid   TEXT NOT NULL,
  scoutid    TEXT NOT NULL,
  zone       TEXT,                 -- SCOUT_ZONES (Europe, South America...)
  days_total INTEGER DEFAULT 7,
  days_left  INTEGER DEFAULT 7,
  cost       INTEGER DEFAULT 0,
  status     TEXT DEFAULT 'active', -- active | done
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Negociaciones de fichajes con agentes (inventados por la app). kind:
-- 'signing' = comprar a un jugador del mercado; 'incoming' = vender uno nuestro.
-- terms y log son JSON: la propuesta actual y el diálogo por turnos.
CREATE TABLE IF NOT EXISTS negotiations (
  id               TEXT PRIMARY KEY,
  save_uid         TEXT NOT NULL,
  kind             TEXT NOT NULL,           -- signing | incoming
  status           TEXT NOT NULL DEFAULT 'open',  -- open | accepted | cancelled | walked
  player_id        INTEGER,
  player_kind      TEXT,                    -- for signing: market kind ('wonderkid'|'free_agent')
  player_name      TEXT,
  player_overall   INTEGER,
  player_potential INTEGER,
  player_value     INTEGER,
  player_position  INTEGER,
  club_name        TEXT,                    -- club comprador (incoming) o 'Mercado'
  agent_name       TEXT,
  agent_personality TEXT,
  terms            TEXT NOT NULL DEFAULT '{}',  -- JSON { fee, wage, months, bonus, sell_on }
  log              TEXT NOT NULL DEFAULT '[]',  -- JSON [{ from: agent|you, text, tone?, terms? }]
  rounds           INTEGER DEFAULT 0,
  closed_reason    TEXT,
  command_id       TEXT,
  game_date        TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT
);

-- Eventos/oportunidades generados por la app a partir del estado real del
-- juego (junta, ofertas, mercado, ojeadores, vestuario, noticias). Cada fila
-- tiene opciones de decisión (JSON); decidir encola comandos vía el canal de
-- escritura o ajusta la carrera (careers). El juego simula las consecuencias.
CREATE TABLE IF NOT EXISTS events (
  id            TEXT PRIMARY KEY,
  save_uid      TEXT NOT NULL,
  kind          TEXT NOT NULL,             -- board | offer | market | scout | dressing | news
  fingerprint   TEXT NOT NULL,             -- hash del estado que lo origina (dedupe)
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  tone          TEXT NOT NULL DEFAULT 'muted',  -- accent|good|warn|bad|muted
  context       TEXT NOT NULL DEFAULT '{}',     -- JSON: datos del origen (playerid, teamid...)
  options       TEXT NOT NULL DEFAULT '[]',     -- JSON: [{id,label,effect:{kind,action,payload}|...}]
  status        TEXT NOT NULL DEFAULT 'open',   -- open | resolved | dismissed
  decided       TEXT,                           -- JSON: {option_id, label, result}
  game_date     TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at   TEXT,
  UNIQUE (save_uid, fingerprint)
);

-- Planificación y horarios de entrenamiento (FM24 Schedules & Units)
CREATE TABLE IF NOT EXISTS training_schedules (
  id              TEXT PRIMARY KEY,
  save_uid        TEXT NOT NULL,
  name            TEXT NOT NULL,
  preset_key      TEXT NOT NULL DEFAULT 'balanced_1_match',
  schedule_data   TEXT NOT NULL DEFAULT '{}',   -- JSON 7 días x 3 sesiones (S1, S2, ES)
  intensity_mode  TEXT NOT NULL DEFAULT 'normal', -- normal | high | light
  is_active       INTEGER DEFAULT 1,
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Planes de desarrollo de jugadores (EA FC / FM Development Plans)
CREATE TABLE IF NOT EXISTS player_development (
  save_uid        TEXT NOT NULL,
  playerid        INTEGER NOT NULL,
  plan_key        TEXT NOT NULL DEFAULT 'balanced', -- balanced | role_key
  role_name       TEXT NOT NULL DEFAULT 'Equilibrado',
  target_position TEXT,                             -- si entrena cambio de posición (ej. 'DFC', 'MCD')
  progress_xp     REAL NOT NULL DEFAULT 0,
  target_xp       REAL NOT NULL DEFAULT 100,
  eta_weeks       INTEGER NOT NULL DEFAULT 6,
  weekly_growth   REAL NOT NULL DEFAULT 1.0,
  target_attrs    TEXT NOT NULL DEFAULT '[]',       -- JSON lista de atributos primarios potenciados
  training_unit   TEXT NOT NULL DEFAULT 'auto',     -- auto | gk | def | mid | att
  workload        TEXT NOT NULL DEFAULT 'normal',   -- rest | light | normal | double
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (save_uid, playerid)
);

-- Reportes de entrenamiento generados por el cuerpo técnico
CREATE TABLE IF NOT EXISTS training_reports (
  id              TEXT PRIMARY KEY,
  save_uid        TEXT NOT NULL,
  game_date       TEXT,
  summary         TEXT NOT NULL,
  overall_rating  REAL DEFAULT 7.0,
  standouts       TEXT NOT NULL DEFAULT '[]',       -- JSON jugadores destacados
  concerns        TEXT NOT NULL DEFAULT '[]',       -- JSON alertas / sobrecarga
  improvements    TEXT NOT NULL DEFAULT '[]',       -- JSON subidas de atributos / OVR
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Preselección de fichajes / Shortlist (Lista de seguimiento de jugadores objetivo)
CREATE TABLE IF NOT EXISTS shortlist (
  save_uid        TEXT NOT NULL,
  playerid        INTEGER NOT NULL,
  player_kind     TEXT NOT NULL DEFAULT 'team',     -- 'team' | 'wonderkid' | 'free_agent'
  added_at        TEXT NOT NULL DEFAULT (datetime('now')),
  notes           TEXT,
  target_role     TEXT,
  PRIMARY KEY (save_uid, playerid)
);



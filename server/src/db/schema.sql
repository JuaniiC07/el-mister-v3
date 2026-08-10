-- El Mister V3: la app es la fuente de verdad de la gestion.
-- command_queue rastrea los comandos enviados al bridge (app -> juego).
-- command_results guarda la respuesta del bridge tras ejecutarse.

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
  save_uid     TEXT PRIMARY KEY,
  exported_at  TEXT,
  last_ingested TEXT
);

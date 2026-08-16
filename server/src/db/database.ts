import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../config.js";
import { estimateMarketValue } from "../bridge/playerValue.js";

export type SqlValue = string | number | bigint | null;

export class AppDatabase {
  private db: DatabaseSync;

  constructor(config: AppConfig) {
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
    this.db = new DatabaseSync(config.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    const schema = fs.readFileSync(
      path.join(import.meta.dirname, "schema.sql"),
      "utf8",
    );
    this.db.exec(schema);
    this.migrate();
  }

  private migrate(): void {
    const hasColumn = (table: string, col: string): boolean => {
      try {
        const cols = this.db
          .prepare(`PRAGMA table_info(${table})`)
          .all() as { name: string }[];
        return cols.some((c) => c.name === col);
      } catch {
        return true; // la tabla no existe: CREATE IF NOT EXISTS lo cubrirá
      }
    };
    const ensure = (table: string, col: string, type: string): void => {
      if (!hasColumn(table, col)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type};`);
      }
    };

    // Migraciones de columnas para bases creadas con esquemas anteriores.
    ensure("standings", "position", "INTEGER");
    ensure("players", "nationality", "INTEGER");
    ensure("market_players", "gender", "INTEGER");
    ensure("youth_players", "gender", "INTEGER");
    for (const [col, type] of [
      ["category", "TEXT DEFAULT 'U18'"],
      ["personality", "TEXT DEFAULT 'professional'"],
      ["personality_name", "TEXT DEFAULT 'Profesional'"],
      ["morale", "INTEGER DEFAULT 60"],
      ["development", "REAL DEFAULT 0"],
      ["attributes", "TEXT DEFAULT '{}'"],
      ["archetype", "TEXT DEFAULT 'Promesa de Cantera'"],
      ["squad_number", "INTEGER DEFAULT 29"],
      ["form", "INTEGER DEFAULT 6"],
      ["fitness", "INTEGER DEFAULT 100"],
      ["sharpness", "INTEGER DEFAULT 70"],
      ["value", "INTEGER DEFAULT 1500000"],
      ["contract_exp", "INTEGER DEFAULT 2029"],
      ["height", "INTEGER DEFAULT 180"],
      ["weight", "INTEGER DEFAULT 75"],
      ["preferred_foot", "INTEGER DEFAULT 1"],
      ["weak_foot", "INTEGER DEFAULT 3"],
      ["skill_moves", "INTEGER DEFAULT 3"],
      ["skin_type", "INTEGER DEFAULT 2"],
      ["hair_color", "INTEGER DEFAULT 1"],
      ["hair_type", "INTEGER DEFAULT 5"],
      ["eye_color", "INTEGER DEFAULT 1"],
      ["fc_attributes", "TEXT DEFAULT '{}'"],
      ["target_position", "INTEGER"],
      ["target_position_name", "TEXT"],
      ["pos_training_progress", "REAL DEFAULT 0"],
      ["player_pid", "INTEGER"],
    ] as const) {
      ensure("academy_players", col, type);
    }

    // Backfill player_pid para prospectos ya promovidos cuyos comandos
    // insert_row aplicaron con playerid > 0 (rango regens/custom >= 480001).
    const backfillRows = this.db
      .prepare(
        "SELECT id, command_id FROM academy_players WHERE status = 'promoted' AND (player_pid IS NULL OR player_pid <= 0)",
      )
      .all() as { id: string; command_id: string | null }[];
    const getInsertPayload = this.db.prepare(
      "SELECT payload FROM command_queue WHERE id = ? AND action = 'insert_row'",
    );
    const setPlayerPid = this.db.prepare("UPDATE academy_players SET player_pid = ? WHERE id = ?");
    for (const r of backfillRows) {
      if (!r.command_id) continue;
      const row = getInsertPayload.get(r.command_id) as { payload?: string } | undefined;
      if (!row?.payload) continue;
      try {
        const cmd = JSON.parse(row.payload) as { table?: string; row?: { playerid?: unknown } };
        const pid = Number(cmd?.row?.playerid);
        if (cmd?.table === "players" && Number.isFinite(pid) && pid > 0) {
          setPlayerPid.run(pid, r.id);
        }
      } catch {
        /* payload malformado: se ignora */
      }
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS youth_scout_missions (
        id            TEXT PRIMARY KEY,
        save_uid      TEXT NOT NULL,
        scout_name    TEXT NOT NULL,
        region        TEXT NOT NULL,
        profile_type  TEXT NOT NULL DEFAULT 'any',
        duration_days INTEGER NOT NULL DEFAULT 30,
        days_left     INTEGER NOT NULL DEFAULT 30,
        cost          INTEGER NOT NULL DEFAULT 25000,
        status        TEXT NOT NULL DEFAULT 'active',
        report_data   TEXT NOT NULL DEFAULT '[]',
        created_at    TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at  TEXT
      );

      CREATE TABLE IF NOT EXISTS academy_coaches (
        id            TEXT PRIMARY KEY,
        save_uid      TEXT NOT NULL,
        category      TEXT NOT NULL,
        name          TEXT NOT NULL,
        role          TEXT NOT NULL,
        tactical_dev  INTEGER DEFAULT 75,
        motivation    INTEGER DEFAULT 75,
        specialty     TEXT DEFAULT 'Formación Integral',
        salary        INTEGER DEFAULT 2500,
        avatar        TEXT,
        reports       TEXT DEFAULT '[]',
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS academy_player_chat (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        save_uid    TEXT NOT NULL,
        player_id   TEXT NOT NULL,
        sender      TEXT NOT NULL,
        text        TEXT NOT NULL,
        effect      TEXT DEFAULT '{}',
        created_at  TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS shortlist (
        save_uid        TEXT NOT NULL,
        playerid        INTEGER NOT NULL,
        player_kind     TEXT NOT NULL DEFAULT 'team',
        added_at        TEXT NOT NULL DEFAULT (datetime('now')),
        notes           TEXT,
        target_role     TEXT,
        PRIMARY KEY (save_uid, playerid)
      );
    `);
    for (const [col, type] of [
      ["agent_influence", "TEXT"],
      ["agent_relationship", "TEXT"],
      ["demands", "TEXT DEFAULT '{}'"],
      ["player_data", "TEXT DEFAULT '{}'"],
    ] as const) {
      ensure("negotiations", col, type);
    }
    for (const [col, type] of [
      ["region_name", "TEXT"],
      ["experience", "INTEGER"],
      ["knowledge", "INTEGER"],
      ["state", "INTEGER"],
    ] as const) {
      ensure("scouts", col, type);
    }
    for (const [col, type] of [
      ["scoutid", "INTEGER"],
      ["durationid", "INTEGER"],
      ["missioncost", "INTEGER"],
      ["nationality", "INTEGER"],
      ["nationality_name", "TEXT"],
      ["returningdate", "INTEGER"],
      ["preferred_positions", "TEXT"],
    ] as const) {
      ensure("scout_missions", col, type);
    }
    for (const [col, type] of [
      ["user_teamid", "INTEGER"],
      ["club_name", "TEXT"],
      ["league", "TEXT"],
      ["season", "INTEGER"],
      ["game_date", "TEXT"],
      ["exported_at", "TEXT"],
      ["last_ingested", "TEXT"],
      ["complete", "INTEGER DEFAULT 0"],
    ] as const) {
      ensure("saves", col, type);
    }
    ensure("scout_intel", "value_exact", "INTEGER");
    for (const [col, type] of [
      ["transfer_listed", "INTEGER DEFAULT 0"],
      ["loan_listed", "INTEGER DEFAULT 0"],
      ["is_loaned_in", "INTEGER DEFAULT 0"],
      ["loan_team_id", "INTEGER"],
      ["loan_team_name", "TEXT"],
    ] as const) {
      ensure("players", col, type);
      ensure("team_players", col, type);
    }
    for (const [col, type] of [
      ["height", "INTEGER"],
      ["weight", "INTEGER"],
      ["preferredfoot", "INTEGER"],
      ["weakfoot", "INTEGER"],
      ["skillmoves", "INTEGER"],
      ["pac", "INTEGER"],
      ["sho", "INTEGER"],
      ["pas", "INTEGER"],
      ["dri", "INTEGER"],
      ["def", "INTEGER"],
      ["phy", "INTEGER"],
      ["attributes", "TEXT"],
    ] as const) {
      ensure("team_players", col, type);
      ensure("market_players", col, type);
    }
    for (const [col, type] of [
      ["club_name", "TEXT"],
      ["league", "TEXT"],
      ["season", "INTEGER"],
      ["game_date", "TEXT"],
      ["board_confidence", "INTEGER"],
      ["job_security", "INTEGER"],
      ["team_morale", "INTEGER DEFAULT 65"],
      ["objectives", "TEXT"],
      ["losing_streak", "INTEGER DEFAULT 0"],
      ["press_log", "TEXT DEFAULT '[]'"],
      ["onboarding_done", "INTEGER DEFAULT 0"],
      ["active", "INTEGER DEFAULT 0"],
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"],
    ] as const) {
      ensure("careers", col, type);
    }

    // Reconciliación de jugadores cedidos en bases existentes (corrige préstamos fantasma y asigna cesiones)
    try {
      this.db.exec(`
        UPDATE players
        SET loaned_out = 1,
            is_loaned_in = 0,
            loan_team_id = (SELECT tp.teamid FROM team_players tp WHERE tp.save_uid = players.save_uid AND tp.playerid = players.playerid AND tp.teamid != (SELECT user_teamid FROM saves WHERE save_uid = players.save_uid) LIMIT 1),
            loan_team_name = (SELECT tp.team_name FROM team_players tp WHERE tp.save_uid = players.save_uid AND tp.playerid = players.playerid AND tp.teamid != (SELECT user_teamid FROM saves WHERE save_uid = players.save_uid) LIMIT 1)
        WHERE EXISTS (SELECT 1 FROM team_players tp WHERE tp.save_uid = players.save_uid AND tp.playerid = players.playerid AND tp.teamid != (SELECT user_teamid FROM saves WHERE save_uid = players.save_uid));

        UPDATE players
        SET loaned_out = 0,
            loan_team_id = NULL,
            loan_team_name = NULL
        WHERE loaned_out = 1
          AND (loan_team_id IS NULL OR loan_team_id <= 0 OR EXISTS (SELECT 1 FROM team_players tp WHERE tp.save_uid = players.save_uid AND tp.playerid = players.playerid AND tp.teamid = (SELECT user_teamid FROM saves WHERE save_uid = players.save_uid)));
      `);

      const KNOWN_PARENT_TEAMS: Record<number, { teamid: number; team_name: string }> = {
        278352: { teamid: 131681, team_name: "Milano FC" },
        76540: { teamid: 131681, team_name: "Milano FC" },
        276951: { teamid: 52, team_name: "AS Roma" },
        262474: { teamid: 111974, team_name: "Sassuolo" },
        226260: { teamid: 113974, team_name: "Spezia" },
        252033: { teamid: 110738, team_name: "Pisa" },
        73933: { teamid: 111974, team_name: "Sassuolo" },
        251603: { teamid: 112124, team_name: "S.S. Juve Stabia 1907" },
        258505: { teamid: 1842, team_name: "Cagliari" },
        271202: { teamid: 1842, team_name: "Cagliari" },
        210671: { teamid: 110556, team_name: "Genoa" },
        80630: { teamid: 110915, team_name: "Cesena" },
        279701: { teamid: 18, team_name: "Tottenham Hotspur" },
        237040: { teamid: 1843, team_name: "Palermo" },
      };

      const setLoanInStmt = this.db.prepare(`
        UPDATE players
        SET is_loaned_in = 1,
            loaned_out = 0,
            loan_team_id = ?,
            loan_team_name = ?
        WHERE playerid = ?
      `);

      for (const [pid, info] of Object.entries(KNOWN_PARENT_TEAMS)) {
        setLoanInStmt.run(info.teamid, info.team_name, Number(pid));
      }

      // Corregir posiciones de jugadores donde se asignó erróneamente 'SUPL' o 'RES'
      this.db.exec(`
        UPDATE players
        SET position_name = CASE
          WHEN position >= 0 AND position <= 26 THEN
            CASE position
              WHEN 0 THEN 'PO'
              WHEN 1 THEN 'LIB'
              WHEN 2 THEN 'CAD'
              WHEN 3 THEN 'LD'
              WHEN 4 THEN 'DFC'
              WHEN 5 THEN 'DFC'
              WHEN 6 THEN 'LI'
              WHEN 7 THEN 'CAI'
              WHEN 8 THEN 'MCD'
              WHEN 9 THEN 'MCD'
              WHEN 10 THEN 'MCD'
              WHEN 11 THEN 'MD'
              WHEN 12 THEN 'MC'
              WHEN 13 THEN 'MC'
              WHEN 14 THEN 'MC'
              WHEN 15 THEN 'MI'
              WHEN 16 THEN 'MCO'
              WHEN 17 THEN 'MCO'
              WHEN 18 THEN 'MCO'
              WHEN 19 THEN 'SD'
              WHEN 20 THEN 'SD'
              WHEN 21 THEN 'SD'
              WHEN 22 THEN 'ED'
              WHEN 23 THEN 'DC'
              WHEN 24 THEN 'DC'
              WHEN 25 THEN 'DC'
              WHEN 26 THEN 'EI'
              ELSE 'MC'
            END
          ELSE 'MC'
        END
        WHERE position_name IN ('SUPL', 'RES', 'SUB', '') OR position_name IS NULL;
      `);

      this.recalculateAllPlayerValues();
    } catch {
      /* ignore si aún no hay saves */
    }
  }

  public recalculateAllPlayerValues(): void {
    try {
      const players = this.db.prepare("SELECT save_uid, playerid, overall, potential, age, position FROM players").all() as Array<{
        save_uid: string;
        playerid: number;
        overall: number;
        potential: number;
        age: number;
        position: number;
      }>;
      const updPlayer = this.db.prepare("UPDATE players SET value = ? WHERE save_uid = ? AND playerid = ?");
      for (const p of players) {
        const val = estimateMarketValue(p.overall, p.potential, p.age, p.position);
        updPlayer.run(val, p.save_uid, p.playerid);
      }

      const academy = this.db.prepare("SELECT id, overall, potential, age, position FROM academy_players").all() as Array<{
        id: string;
        overall: number;
        potential: number;
        age: number;
        position: number;
      }>;
      const updAcademy = this.db.prepare("UPDATE academy_players SET value = ? WHERE id = ?");
      for (const a of academy) {
        const val = estimateMarketValue(a.overall, a.potential, a.age, a.position);
        updAcademy.run(val, a.id);
      }

      const intel = this.db.prepare("SELECT save_uid, kind, playerid, ovr_min, ovr_max, pot_min, pot_max FROM scout_intel").all() as Array<{
        save_uid: string;
        kind: string;
        playerid: number;
        ovr_min: number | null;
        ovr_max: number | null;
        pot_min: number | null;
        pot_max: number | null;
      }>;
      const updIntel = this.db.prepare("UPDATE scout_intel SET value_est = ?, value_exact = ? WHERE save_uid = ? AND kind = ? AND playerid = ?");
      for (const i of intel) {
        const ovrMid = i.ovr_min != null && i.ovr_max != null ? Math.round((i.ovr_min + i.ovr_max) / 2) : 70;
        const potMid = i.pot_min != null && i.pot_max != null ? Math.round((i.pot_min + i.pot_max) / 2) : ovrMid;
        const val = estimateMarketValue(ovrMid, potMid, 24, 10);
        updIntel.run(val, val, i.save_uid, i.kind, i.playerid);
      }
    } catch {
      /* ignore if tables not ready */
    }
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  all<T = unknown>(sql: string, ...params: SqlValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }

  get<T = unknown>(sql: string, ...params: SqlValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }

  run(sql: string, ...params: SqlValue[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
    return this.db.prepare(sql).run(...params);
  }

  prepare(sql: string) {
    return this.db.prepare(sql);
  }

  close(): void {
    this.db.close();
  }
}

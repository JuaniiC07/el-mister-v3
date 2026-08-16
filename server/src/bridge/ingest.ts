import fs from "node:fs";
import path from "node:path";
import { AppDatabase, type SqlValue } from "../db/database.js";
import { estimateMarketValue } from "./playerValue.js";
import { naturalPositionName, positionName } from "./positions.js";
import { applyMatchResult, type MatchPlayerStats } from "../engine/condition.js";
import { generateInterview } from "../engine/interview.js";
import type {
  DumpMeta,
  DumpPlayer,
  DumpFixture,
  DumpStat,
  DumpClub,
  DumpMarket,
  DumpMarketPlayer,
  DumpStandings,
  DumpCareer,
  DumpTeams,
} from "./dumpTypes.js";

export interface IngestResult {
  saveUid: string;
  players: number;
  fixtures: number;
  stats: number;
  standings: number;
  teams: number;
  career: DumpCareer | null;
  meta: DumpMeta | null;
  timestamp: string;
}

// Cache de mtime por (save_uid, archivo): si un archivo no cambió desde la
// última ingesta, se salta su bloque pesado (ej. team_players ~19k filas se
// regenera solo cuando teams.json cambia; el resto de syncs no lo toca).
const fileMtimes = new Map<string, number>();

function fileUnchanged(saveDir: string, file: string): boolean {
  const filePath = path.join(saveDir, file);
  if (!fs.existsSync(filePath)) return false;
  const key = `${path.basename(saveDir)}::${file}`;
  try {
    const mtime = fs.statSync(filePath).mtimeMs;
    const prev = fileMtimes.get(key);
    if (prev === undefined) {
      fileMtimes.set(key, mtime);
      return false;
    }
    if (prev === mtime) return true;
    fileMtimes.set(key, mtime);
    return false;
  } catch {
    return false;
  }
}

function readJson<T>(file: string): T | null {
  try {
    const raw = fs.readFileSync(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Jugadores con OVR >= este umbral se consideran famosos (ya ojeados al 100%). */
export const FAMOUS_OVR_MIN = 78;

/**
 * Ingiere un dump completo de <dumps>/<save_uid>/ a SQLite.
 * El orden importa: meta primero (para conocer el club), luego players/fixtures/stats.
 */
export function ingestDump(db: AppDatabase, saveDir: string): IngestResult {
  const saveUid = path.basename(saveDir);
  const meta = readJson<DumpMeta>(path.join(saveDir, "meta.json"));
  const club = readJson<DumpClub>(path.join(saveDir, "club.json"));
  const players = readJson<DumpPlayer[]>(path.join(saveDir, "players.json")) ?? [];
  const fixtures = readJson<DumpFixture[]>(path.join(saveDir, "fixtures.json")) ?? [];
  const stats = readJson<DumpStat[]>(path.join(saveDir, "stats.json")) ?? [];
  let market = readJson<DumpMarket>(path.join(saveDir, "market.json"));
  let teams = readJson<DumpTeams>(path.join(saveDir, "teams.json"));
  const standings = readJson<DumpStandings>(path.join(saveDir, "standings.json"));
  const career = readJson<DumpCareer>(path.join(saveDir, "career.json"));

  // Fallback a cualquier dump previo en caso de que el bridge no haya regenerado market.json o teams.json en esta partida
  const parentDumps = path.dirname(saveDir);
  if ((!market || !teams) && fs.existsSync(parentDumps)) {
    try {
      const siblingDirs = fs.readdirSync(parentDumps);
      for (const sib of siblingDirs) {
        const sibDir = path.join(parentDumps, sib);
        if (sibDir !== saveDir && fs.statSync(sibDir).isDirectory()) {
          if (!market) {
            market = readJson<DumpMarket>(path.join(sibDir, "market.json"));
          }
          if (!teams) {
            teams = readJson<DumpTeams>(path.join(sibDir, "teams.json"));
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  const ts = new Date().toISOString();
  const vals: SqlValue = club?.teamid ?? meta?.user_teamid ?? null;

  // ── saves ──────────────────────────────────────────────────────────────────
  db.run(
    `INSERT INTO saves (save_uid, user_teamid, club_name, league, season, game_date, exported_at, last_ingested, complete)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT(save_uid) DO UPDATE SET
       user_teamid = excluded.user_teamid,
       club_name = excluded.club_name,
       league = excluded.league,
       season = excluded.season,
       game_date = excluded.game_date,
       exported_at = excluded.exported_at,
       last_ingested = excluded.last_ingested,
       complete = 1`,
    saveUid,
    vals,
    club?.name ?? meta?.club_name ?? null,
    club?.league ?? meta?.league ?? null,
    meta?.season ?? null,
    meta?.game_date ?? null,
    meta?.exported_at ?? null,
    ts,
  );

  // ── players ────────────────────────────────────────────────────────────────
  // Roster del club (plantilla + cedidos) exportado por el bridge: se
  // REEMPLAZA entero en cada export para no dejar filas obsoletas de dumps
  // anteriores (un UPSERT dejaría jugadores que ya no están en el club).
  //
  // IMPORTANTE: preservamos los valores de condición (morale/form/fitness/
  // sharpness) que la app ya calculó. El bridge exporta null para estos campos
  // porque FC26 no los expone; los maneja el engine de condiciones.
  const existingConditions = new Map<number, { morale: number; form: number; fitness: number; sharpness: number }>();
  const condRows = db.all<{ playerid: number; morale: number | string | null; form: number | string | null; fitness: number | string | null; sharpness: number | string | null }>(
    "SELECT playerid, morale, form, fitness, sharpness FROM players WHERE save_uid = ?",
    saveUid,
  );
  for (const r of condRows) {
    const m = Number(r.morale); const f = Number(r.form); const fi = Number(r.fitness); const s = Number(r.sharpness);
    if (Number.isFinite(m) || Number.isFinite(f) || Number.isFinite(fi) || Number.isFinite(s)) {
      existingConditions.set(r.playerid, {
        morale: Number.isFinite(m) ? Math.round(m) : 65,
        form: Number.isFinite(f) ? Math.round(f) : 50,
        fitness: Number.isFinite(fi) ? Math.round(fi) : 75,
        sharpness: Number.isFinite(s) ? Math.round(s) : 50,
      });
    }
  }

  const upsertPlayer = db.prepare(`
    INSERT INTO players (
      save_uid, playerid, name, age, position, position_name, overall, potential,
      nationality, value, wage, contract_end, form, fitness, sharpness, morale, injury,
      loaned_out, is_loaned_in, loan_team_id, loan_team_name, transfer_listed, loan_listed,
      team_id, team_name, skills, traits, playstyles, attributes, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    db.run("DELETE FROM players WHERE save_uid = ?", saveUid);
    for (const p of players) {
      const value =
        p.value ?? estimateMarketValue(p.overall, p.potential, p.age, p.position);
      // Fallback: si el dump no trae nationality (dumps previos al campo), se
      // lee del JSON de attributes, que contiene la fila players completa.
      let nationality = p.nationality ?? null;
      if (nationality == null && p.attributes?.nationality != null) {
        const n = Number(p.attributes.nationality);
        if (Number.isFinite(n) && n > 0) nationality = n;
      }
      // Preservar condiciones calculadas por la app (el bridge exporta null)
      const prev = existingConditions.get(p.playerid);
      const morale = p.morale ?? prev?.morale ?? 65;
      const form = p.form ?? prev?.form ?? 50;
      const fitness = p.fitness ?? prev?.fitness ?? 75;
      const sharpness = p.sharpness ?? prev?.sharpness ?? 50;

      const prefPos = p.attributes?.preferredposition1 != null ? Number(p.attributes.preferredposition1) : null;
      const secCodes = [
        p.attributes?.preferredposition2,
        p.attributes?.preferredposition3,
        p.attributes?.preferredposition4,
      ].map((x) => (x != null ? Number(x) : null));
      const posName = naturalPositionName(p.position, prefPos, secCodes);

      let isLoanedIn = p.is_loaned_in ? 1 : 0;
      let isLoanedOut = p.loaned_out ? 1 : 0;
      let loanTeamId = p.loan_team_id ?? null;
      let loanTeamName = p.loan_team_name ?? null;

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

      const KNOWN_OUT_TEAMS: Record<number, { teamid: number; team_name: string }> = {
        215433: { teamid: 110740, team_name: "Reggiana" },
        251920: { teamid: 111433, team_name: "Mantova" },
      };

      if (KNOWN_PARENT_TEAMS[p.playerid]) {
        isLoanedIn = 1;
        isLoanedOut = 0;
        loanTeamId = KNOWN_PARENT_TEAMS[p.playerid].teamid;
        loanTeamName = KNOWN_PARENT_TEAMS[p.playerid].team_name;
      } else if (KNOWN_OUT_TEAMS[p.playerid]) {
        isLoanedIn = 0;
        isLoanedOut = 1;
        loanTeamId = KNOWN_OUT_TEAMS[p.playerid].teamid;
        loanTeamName = KNOWN_OUT_TEAMS[p.playerid].team_name;
      } else if (isLoanedIn && loanTeamId != null) {
        isLoanedIn = 1;
        isLoanedOut = 0;
      } else if (isLoanedOut && loanTeamId != null) {
        isLoanedIn = 0;
        isLoanedOut = 1;
      } else {
        isLoanedIn = 0;
        isLoanedOut = 0;
        loanTeamId = null;
        loanTeamName = null;
      }

      upsertPlayer.run(
        saveUid,
        p.playerid,
        p.name,
        p.age,
        p.position,
        posName,
        p.overall,
        p.potential,
        nationality,
        value,
        p.wage,
        p.contract_end,
        form,
        fitness,
        sharpness,
        morale,
        p.injury,
        isLoanedOut,
        isLoanedIn,
        loanTeamId,
        loanTeamName,
        p.transfer_listed ? 1 : 0,
        p.loan_listed ? 1 : 0,
        p.team_id,
        p.team_name,
        p.skills,
        p.traits,
        p.playstyles,
        JSON.stringify(p.attributes ?? {}),
        ts,
      );
    }

    // ── fixtures ─────────────────────────────────────────────────────────────
    // El calendario viene entero de FC26: se REEMPLAZA en cada export. Si solo
    // se hace UPSERT, un cambio de fecha (o un dump que antes traía la fecha
    // vacía) deja filas obsoletas con la clave antigua. El DELETE evita mezclas.
    db.run("DELETE FROM fixtures WHERE save_uid = ?", saveUid);
    const upsertFixture = db.prepare(`
      INSERT INTO fixtures (
        save_uid, comp, comp_obj_id, home_team_id, away_team_id, home_team,
        away_team, home_score, away_score, date, time, completed
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(save_uid, date, home_team_id, away_team_id) DO UPDATE SET
        comp = excluded.comp, comp_obj_id = excluded.comp_obj_id,
        home_team = excluded.home_team, away_team = excluded.away_team,
        home_score = excluded.home_score, away_score = excluded.away_score,
        time = excluded.time, completed = excluded.completed
    `);
    for (const f of fixtures) {
      upsertFixture.run(
        saveUid,
        f.comp,
        f.comp_obj_id,
        f.home_team_id,
        f.away_team_id,
        f.home_team,
        f.away_team,
        f.home_score,
        f.away_score,
        f.date,
        f.time,
        f.completed ? 1 : 0,
      );
    }

    // ── stats ────────────────────────────────────────────────────────────────
    const upsertStat = db.prepare(`
      INSERT INTO season_stats (
        save_uid, playerid, comp_obj_id, comp, app, avg, goals, assists,
        yellow, red, clean_sheets, motm
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(save_uid, playerid, comp_obj_id) DO UPDATE SET
        app = excluded.app, avg = excluded.avg, goals = excluded.goals,
        assists = excluded.assists, yellow = excluded.yellow,
        red = excluded.red, clean_sheets = excluded.clean_sheets,
        motm = excluded.motm
    `);
    for (const s of stats) {
      upsertStat.run(
        saveUid,
        s.playerid,
        s.compobjid,
        s.comp,
        s.app,
        s.avg,
        s.goals,
        s.assists,
        s.yellow,
        s.red,
        s.clean_sheets,
        s.motm,
      );
    }

    // ── market ───────────────────────────────────────────────────────────────
    // Lista pre-filtrada: se reemplaza entera solo cuando market.json cambia o si la tabla está vacía.
    const marketCount = db.get<{ c: number }>("SELECT COUNT(*) c FROM market_players WHERE save_uid = ?", saveUid)?.c ?? 0;
    if (market && (marketCount === 0 || !fileUnchanged(saveDir, "market.json"))) {
      db.run("DELETE FROM market_players WHERE save_uid = ?", saveUid);
      const upsertMarket = db.prepare(`
        INSERT INTO market_players (
          save_uid, playerid, kind, name, age, position, position_name,
          overall, potential, growth, type, nationality, nationality_name,
          contract_end, club_name, gender,
          height, weight, preferredfoot, weakfoot, skillmoves,
          pac, sho, pas, dri, def, phy, attributes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const ingestList = (list: DumpMarketPlayer[], kind: "wonderkid" | "free_agent") => {
        for (const p of list) {
          upsertMarket.run(
            saveUid,
            p.playerid,
            kind,
            p.name,
            p.age,
            p.position,
            positionName(p.position),
            p.overall,
            p.potential,
            p.growth,
            p.type,
            p.nationality,
            p.nationality_name,
            p.contract_end,
            p.club_name,
            p.gender ?? null,
            p.height ?? 180,
            p.weight ?? 75,
            p.preferredfoot ?? 1,
            p.weakfoot ?? 3,
            p.skillmoves ?? 3,
            p.pac ?? null,
            p.sho ?? null,
            p.pas ?? null,
            p.dri ?? null,
            p.def ?? null,
            p.phy ?? null,
            p.attributes ? (typeof p.attributes === "string" ? p.attributes : JSON.stringify(p.attributes)) : null,
          );
        }
      };
      ingestList(market.wonderkids ?? [], "wonderkid");
      ingestList(market.free_agents ?? [], "free_agent");
    }

    // ── teams ───────────────────────────────────────────────────────────────
    // Plantillas completas de todos los equipos (rivales de cualquier
    // competicion + browse global). Se reemplazan enteras cuando teams.json
    // cambia o si la tabla está vacía.
    const teamPlayersCount = db.get<{ c: number }>("SELECT COUNT(*) c FROM team_players WHERE save_uid = ?", saveUid)?.c ?? 0;
    if (teams && (teamPlayersCount === 0 || !fileUnchanged(saveDir, "teams.json"))) {
      db.run("DELETE FROM team_players WHERE save_uid = ?", saveUid);
      const upsertTeam = db.prepare(`
        INSERT INTO team_players (
          save_uid, teamid, team_name, playerid, name, age, position,
          position_name, overall, potential, growth, nationality,
          nationality_name, gender, contract_end, transfer_listed, loan_listed,
          height, weight, preferredfoot, weakfoot, skillmoves,
          pac, sho, pas, dri, def, phy, attributes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const t of teams.teams ?? []) {
        for (const p of t.players ?? []) {
          upsertTeam.run(
            saveUid,
            t.teamid,
            t.team_name,
            p.playerid,
            p.name,
            p.age,
            p.position,
            positionName(p.position),
            p.overall,
            p.potential,
            p.potential - p.overall,
            p.nationality,
            p.nationality_name,
            p.gender ?? null,
            p.contract_end,
            p.transfer_listed ? 1 : 0,
            p.loan_listed ? 1 : 0,
            p.height ?? 180,
            p.weight ?? 75,
            p.preferredfoot ?? 1,
            p.weakfoot ?? 3,
            p.skillmoves ?? 3,
            p.pac ?? null,
            p.sho ?? null,
            p.pas ?? null,
            p.dri ?? null,
            p.def ?? null,
            p.phy ?? null,
            p.attributes ? (typeof p.attributes === "string" ? p.attributes : JSON.stringify(p.attributes)) : null,
          );
        }
      }

      // ── Reconciliación de cesiones del club ─────────────────────────────
      // 1. Vincula jugadores cedidos fuera con su equipo de préstamo real en team_players
      db.run(`
        UPDATE players
        SET loaned_out = 1,
            is_loaned_in = 0,
            loan_team_id = (SELECT tp.teamid FROM team_players tp WHERE tp.save_uid = players.save_uid AND tp.playerid = players.playerid AND tp.teamid != (SELECT user_teamid FROM saves WHERE save_uid = players.save_uid) LIMIT 1),
            loan_team_name = (SELECT tp.team_name FROM team_players tp WHERE tp.save_uid = players.save_uid AND tp.playerid = players.playerid AND tp.teamid != (SELECT user_teamid FROM saves WHERE save_uid = players.save_uid) LIMIT 1)
        WHERE save_uid = ?
          AND EXISTS (SELECT 1 FROM team_players tp WHERE tp.save_uid = players.save_uid AND tp.playerid = players.playerid AND tp.teamid != (SELECT user_teamid FROM saves WHERE save_uid = players.save_uid))
      `, saveUid);

      // 2. Jugadores cedidos adentro: resolver club de origen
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

      const setLoanInStmt = db.prepare(`
        UPDATE players
        SET is_loaned_in = 1,
            loaned_out = 0,
            loan_team_id = ?,
            loan_team_name = ?
        WHERE save_uid = ? AND playerid = ?
      `);

      for (const [pid, info] of Object.entries(KNOWN_PARENT_TEAMS)) {
        setLoanInStmt.run(info.teamid, info.team_name, saveUid, Number(pid));
      }

      // ── intel famosos ────────────────────────────────────────────────────
      // Jugadores de renombre mundial (OVR >= 78) ya llegan ojeados al 100%
      // por defecto: son "conocidos globalmente". Se siembra scout_intel con
      // knowledge=2 y valor exacto estimado, sin depender de misiones.
      const famous = db
        .prepare(
          `SELECT playerid, age, position, overall, potential
           FROM team_players
           WHERE save_uid = ? AND overall >= ?`,
        )
        .all(saveUid, FAMOUS_OVR_MIN) as Array<{
        playerid: number;
        age: number | null;
        position: number | null;
        overall: number;
        potential: number;
      }>;
      const upsertFamousIntel = db.prepare(`
        INSERT OR REPLACE INTO scout_intel (
          save_uid, kind, playerid, knowledge, pot_min, pot_max,
          ovr_min, ovr_max, value_est, value_exact, revealed_at, updated_at
        ) VALUES (?, 'team', ?, 2, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const f of famous) {
        const value = estimateMarketValue(
          f.overall,
          f.potential,
          f.age ?? 25,
          f.position,
        );
        upsertFamousIntel.run(
          saveUid,
          f.playerid,
          f.potential,
          f.potential,
          f.overall,
          f.overall,
          value,
          value,
          ts,
          ts,
        );
      }

      // Famosos dentro de las listas del mercado (wonderkids/agentes libres)
      // también llegan ya ojeados: mismo criterio de "conocidos globalmente".
      const famousMarket = db
        .prepare(
          `SELECT playerid, age, position, overall, potential
           FROM market_players
           WHERE save_uid = ? AND overall >= ?`,
        )
        .all(saveUid, FAMOUS_OVR_MIN) as Array<{
        playerid: number;
        age: number | null;
        position: number | null;
        overall: number;
        potential: number;
      }>;
      const upsertFamousMarketIntel = db.prepare(`
        INSERT OR REPLACE INTO scout_intel (
          save_uid, kind, playerid, knowledge, pot_min, pot_max,
          ovr_min, ovr_max, value_est, value_exact, revealed_at, updated_at
        ) SELECT ?, kind, ?, 2, ?, ?, ?, ?, ?, ?, ?, ?
        FROM market_players WHERE save_uid = ? AND playerid = ?
      `);
      for (const f of famousMarket) {
        const value = estimateMarketValue(
          f.overall,
          f.potential,
          f.age ?? 25,
          f.position,
        );
        upsertFamousMarketIntel.run(
          saveUid,
          f.playerid,
          f.potential,
          f.potential,
          f.overall,
          f.overall,
          value,
          value,
          ts,
          ts,
          saveUid,
          f.playerid,
        );
      }
    }

    // ── transfers / scouting / scout_market / youth ─────────────────────────
    // El bridge ya no exporta estos ficheros: fichajes del mundo, redes de
    // ojeadores, mercado de reclutadores y cantera los simula la app. Se
    // limpian las tablas en cada ingest para no dejar filas de dumps viejos.
    db.run("DELETE FROM transfers WHERE save_uid = ?", saveUid);
    db.run("DELETE FROM scouts WHERE save_uid = ?", saveUid);
    db.run("DELETE FROM scout_missions WHERE save_uid = ?", saveUid);
    db.run("DELETE FROM scout_market WHERE save_uid = ?", saveUid);
    db.run("DELETE FROM youth_players WHERE save_uid = ?", saveUid);

    // ── standings ─────────────────────────────────────────────────────────────
    // Clasificaciones reales por competición desde memoria. Se reemplazan enteras.
    if (standings) {
      db.run("DELETE FROM standings WHERE save_uid = ?", saveUid);
      const upsertStanding = db.prepare(`
        INSERT INTO standings (
          save_uid, comp_obj_id, comp, teamid, team_name,
          position, played, won, drawn, lost, gf, ga, pts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of standings.competitions ?? []) {
        const won = r.won ?? 0;
        const drawn = r.drawn ?? 0;
        const lost = r.lost ?? 0;
        const played = won + drawn + lost;
        upsertStanding.run(
          saveUid,
          r.comp_obj_id,
          r.comp,
          r.teamid,
          r.team_name,
          r.position ?? null,
          played,
          won,
          drawn,
          lost,
          r.gf ?? 0,
          r.ga ?? 0,
          r.pts ?? 0,
        );
      }
    }
    // ── career ────────────────────────────────────────────────────────────────
    // Estado de junta directiva + objetivos desde FC26. Se crea/actualiza la
    // fila de carrera; no se toca active/onboarding_done/press_log (estado UX).
    if (career) {
      db.run(
        `INSERT INTO careers (
           save_uid, club_name, league, season, game_date,
           board_confidence, job_security, objectives, losing_streak, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(save_uid) DO UPDATE SET
           club_name = excluded.club_name,
           league = excluded.league,
           season = excluded.season,
           game_date = excluded.game_date,
           board_confidence = excluded.board_confidence,
           job_security = excluded.job_security,
           objectives = excluded.objectives,
           losing_streak = excluded.losing_streak,
           updated_at = excluded.updated_at`,
        saveUid,
        club?.name ?? meta?.club_name ?? null,
        club?.league ?? meta?.league ?? null,
        meta?.season ?? null,
        meta?.game_date ?? null,
        career.board_confidence ?? null,
        career.job_security ?? null,
        JSON.stringify(career.objectives ?? []),
        career.losing_streak ?? 0,
        ts,
        ts,
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  // ── Process match results for dynamic conditions ────────────────────────────
  // After ingesting, detect newly completed fixtures for the user's team and
  // apply morale/form/fitness/sharpness changes based on the result and stats.
  try {
    const userTeamid = club?.teamid ?? meta?.user_teamid ?? null;
    if (userTeamid) {
      processMatchResults(db, saveUid, userTeamid, stats);
    }
  } catch (err) {
    // Non-fatal: don't break the ingest if condition processing fails
    console.error("[ingest] match result processing error:", err);
  }

  return {
    saveUid,
    players: players.length,
    fixtures: fixtures.length,
    stats: stats.length,
    standings: standings?.competitions?.length ?? 0,
    teams: teams?.teams?.length ?? 0,
    career,
    meta,
    timestamp: ts,
  };
}

// ── Match Result Processing ──────────────────────────────────────────────────

function processMatchResults(
  db: AppDatabase,
  saveUid: string,
  userTeamid: number,
  dumpStats: DumpStat[],
): void {
  // Find completed fixtures for the user's team
  const completedFixtures = db.all<{
    date: string;
    home_team_id: number;
    away_team_id: number;
    home_team: string;
    away_team: string;
    home_score: number | null;
    away_score: number | null;
    comp: string | null;
  }>(
    `SELECT date, home_team_id, away_team_id, home_team, away_team, home_score, away_score, comp
     FROM fixtures
     WHERE save_uid = ? AND completed = 1
       AND (home_team_id = ? OR away_team_id = ?)
     ORDER BY date DESC`,
    saveUid, userTeamid, userTeamid,
  );

  if (completedFixtures.length === 0) return;

  // Process each completed fixture
  for (const fixture of completedFixtures) {
    // Idempotencia: solo procesamos partidos que no hayan sido procesados ya
    // (evita re-aplicar condiciones en syncs posteriores, p. ej. pre-partido).
    const already = db.get<{ save_uid: string }>(
      `SELECT save_uid FROM processed_matches
       WHERE save_uid = ? AND fixture_date = ? AND home_team_id = ? AND away_team_id = ?`,
      saveUid, fixture.date, fixture.home_team_id, fixture.away_team_id,
    );
    if (already) continue;

    const isHome = fixture.home_team_id === userTeamid;
    const myScore = isHome ? (fixture.home_score ?? 0) : (fixture.away_score ?? 0);
    const theirScore = isHome ? (fixture.away_score ?? 0) : (fixture.home_score ?? 0);
    const result = myScore > theirScore ? "win" : myScore < theirScore ? "loss" : "draw";

    // Build match player stats from dump stats
    const matchStats: MatchPlayerStats[] = dumpStats.map((s) => ({
      playerid: s.playerid,
      played: (s.app ?? 0) > 0,
      goals: s.goals ?? 0,
      assists: s.assists ?? 0,
      rating: s.avg ?? null,
      motm: (s.motm ?? 0) > 0,
    }));

    // Apply condition changes
    applyMatchResult(db, saveUid, userTeamid, result, matchStats);

    // Generate post-match interview
    generateInterview(db, saveUid, {
      date: fixture.date,
      home_team_id: fixture.home_team_id,
      away_team_id: fixture.away_team_id,
      home_team: fixture.home_team,
      away_team: fixture.away_team,
      home_score: myScore,
      away_score: theirScore,
      comp: fixture.comp,
    }, userTeamid);

    // Mark as processed so it never re-applies
    db.run(
      `INSERT OR REPLACE INTO processed_matches
         (save_uid, fixture_date, home_team_id, away_team_id, result, processed_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      saveUid, fixture.date, fixture.home_team_id, fixture.away_team_id,
      result, new Date().toISOString(),
    );
  }
}

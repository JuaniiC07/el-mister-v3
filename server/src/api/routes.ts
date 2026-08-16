import { Router } from "express";
import { AppDatabase } from "../db/database.js";
import { AppConfig } from "../config.js";
import { findLatestDump, type BridgePaths } from "../bridge/paths.js";
import { nationInfo, nationName, nationRegion } from "../bridge/nations.js";
import { buildObjectives, type BoardObjective } from "../career/objectives.js";
import { PRESS_QUESTIONS } from "../career/press.js";
import { decideEvent, dismissEvent, listEvents } from "../engine/events.js";
import { simulateDays } from "../engine/simulate.js";
import { naturalPositionName, PREFERRED_POSITION_NAMES } from "../bridge/positions.js";
import { estimateMarketValue, estimateTransferFee, getPlayerValueBreakdown } from "../bridge/playerValue.js";
import {
  generateProspect,
  listAcademy,
  promoteProspect,
  releaseProspect,
  moveCategory,
  interactProspect,
  listJournal,
  listYouthMissions,
  startYouthMission,
  cancelYouthMission,
  signYouthCandidate,
  dismissYouthCandidate,
  startPositionTraining,
  cancelPositionTraining,
  listAcademyCoaches,
  hireAcademyCoach,
  listAcademyPlayerChat,
  sendAcademyPlayerChat,
  generateDetailedFcAttributes,
  generateAttributesForPosition,
  YOUTH_REGIONS,
  type AcademyCategory,
  type AcademyInteraction,
} from "../engine/academy.js";
import {
  listScoutCandidates,
  listNetwork,
  hireScout,
  startMission,
  cancelMission,
  tickScouting,
  intelForList,
  requireFullIntel,
  type ScoutZone,
} from "../engine/scouting.js";
import {
  startNegotiationSession,
  performNegotiationAction,
  acceptNegotiation,
  cancelNegotiation,
  listNegotiations,
  getNegotiation,
  type NegTerm,
} from "../engine/negotiation.js";
import {
  SESSION_CATALOG,
  TRAINING_PRESETS,
  DEVELOPMENT_PLANS,
  calculateScheduleMetrics,
  calculatePlayerEtaWeeks,
  executeTrainingSimulation,
  getCategoryForPosition,
  getPlansForPositionCategory,
  type WeekSchedule,
} from "../engine/training.js";
import type { CommandQueue } from "../commands/queue.js";
import type { DumpWatcher } from "../bridge/watcher.js";
import { applyManagerTalk, applyPressConference, exportConditionsToCommands, updateCareerStreak } from "../engine/condition.js";
import { getPendingInterview, answerInterview } from "../engine/interview.js";
import {
  FORMATIONS,
  getFormation,
  getLineup,
  saveLineup,
  lineupToCommandsForTeam,
} from "../engine/lineup.js";
import { fetchClubWikipedia } from "../media/clubWiki.js";
import fs from "node:fs";
import path from "node:path";

interface StandingRow {
  teamid: number;
  team_name: string;
  position?: number | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  pts: number;
}

const ACTIONS = new Set([
  "ping",
  "set_transfer_budget",
  "set_squad_conditions",
  "set_player_morale",
  "set_player_form",
  "set_player_sharpness",
  "set_player_fitness",
  "edit_player",
  "set_lineup",
  "set_field",
  "insert_row",
  "delete_row",
  "transfer_player",
  "loan_player",
  "release_player",
  "add_to_transfer_list",
  "add_to_loan_list",
  "remove_from_lists",
]);

// Clasificacion real exportada desde la DB (leagueteamlinks). Se prioriza
// sobre el calculo por fixtures cuando existe. Devuelve null si no hay datos.
function realStandings(db: AppDatabase, uid: string, comp: string): StandingRow[] | null {
  const rows = db.all<StandingRow>(
    "SELECT teamid, team_name, position, (won + drawn + lost) AS played, won, drawn, lost, gf, ga, pts FROM standings WHERE save_uid = ? AND comp = ?",
    uid,
    comp,
  );
  if (rows.length === 0) return null;
  return rows.sort((x, y) => {
    if (x.position != null && y.position != null) return x.position - y.position;
    return (
      (y.pts - x.pts) ||
      ((y.gf - y.ga) - (x.gf - x.ga)) ||
      (y.gf - x.gf) ||
      x.team_name.localeCompare(y.team_name)
    );
  });
}

function standingsFor(db: AppDatabase, uid: string, comp: string): StandingRow[] {
  return realStandings(db, uid, comp) ?? computeStandings(db, uid, comp).standings;
}

// Competiciones disponibles: prioriza las reales (standings.json) sobre fixtures.
function compsFor(db: AppDatabase, uid: string): { comp: string; total: number; played: number }[] {
  const real = db
    .all<{ comp: string; teams: number; max_played: number }>(
      `SELECT comp, COUNT(DISTINCT teamid) AS teams, MAX(won + drawn + lost) AS max_played
       FROM standings WHERE save_uid = ?
       GROUP BY comp ORDER BY comp ASC`,
      uid,
    )
    .map((c) => {
      const totalRounds = c.teams > 1 ? (c.teams - 1) * 2 : c.teams;
      return { comp: c.comp, total: totalRounds, played: c.max_played ?? 0 };
    });
  if (real.length > 0) return real;
  return db
    .all<{ comp: string; total: number; done: number }>(
      `SELECT comp, COUNT(*) AS total, SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) AS done
       FROM fixtures WHERE save_uid = ?
       GROUP BY comp ORDER BY comp ASC`,
      uid,
    )
    .map((c) => ({ comp: c.comp, total: c.total, played: c.done }));
}

function computeStandings(
  db: AppDatabase,
  uid: string,
  comp: string,
): { standings: StandingRow[]; league: string } {
  const rows = db.all<Record<string, unknown>>(
    "SELECT * FROM fixtures WHERE save_uid = ? AND comp = ? AND completed = 1",
    uid,
    comp,
  );
  const table = new Map<number, StandingRow>();
  const rowFor = (teamid: number, name: string): StandingRow => {
    let r = table.get(teamid);
    if (!r) {
      r = { teamid, team_name: name, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, pts: 0 };
      table.set(teamid, r);
    }
    return r;
  };
  for (const f of rows) {
    const h = rowFor(Number(f.home_team_id), String(f.home_team ?? ""));
    const a = rowFor(Number(f.away_team_id), String(f.away_team ?? ""));
    const hs = Number(f.home_score ?? 0);
    const as = Number(f.away_score ?? 0);
    h.played++; h.gf += hs; h.ga += as;
    a.played++; a.gf += as; a.ga += hs;
    if (hs > as) { h.won++; h.pts += 3; a.lost++; }
    else if (hs < as) { a.won++; a.pts += 3; h.lost++; }
    else { h.drawn++; a.drawn++; h.pts++; a.pts++; }
  }
  const standings = [...table.values()].sort(
    (x, y) =>
      (y.pts - x.pts) ||
      ((y.gf - y.ga) - (x.gf - x.ga)) ||
      (y.gf - x.gf) ||
      x.team_name.localeCompare(y.team_name),
  );
  return { standings, league: comp };
}

export function createApiRouter(
  db: AppDatabase,
  config: AppConfig,
  paths: BridgePaths,
  queue: CommandQueue,
  watcher?: DumpWatcher,
): Router {
  const router = Router();

  try {
    db.run("UPDATE standings SET played = (won + drawn + lost) WHERE played != (won + drawn + lost)");
  } catch (err) {
    console.error("[db] error updating standings played:", err);
  }

  // Carrera activa elegida por el usuario (settings), con fallback al dump más reciente.
  function activeSave(): string | undefined {
    const active = db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'active_save'");
    if (active?.value) {
      const dir = path.join(config.dumpsDir, active.value);
      if (fs.existsSync(dir)) return active.value;
    }
    return findLatestDump(config.dumpsDir) ?? undefined;
  }

  // ── Canal de escritura (app -> juego) ────────────────────────────────────

  router.get("/health", (_req, res) => {
    res.json({ ok: true, uptime: process.uptime() });
  });

  // Estado del canal de escritura (cola + resultados pendientes de consumir).
  router.get("/commands", (_req, res) => {
    res.json({ commands: queue.list(), stats: queue.stats() });
  });

  // Encola un comando para que el bridge lo ejecute en el juego.
  router.post("/commands", (req, res) => {
    const { action, payload } = (req.body ?? {}) as {
      action?: string;
      payload?: Record<string, unknown>;
    };
    if (!action || !ACTIONS.has(action)) {
      return res.status(400).json({ error: `accion invalida (validas: ${[...ACTIONS].join(", ")})` });
    }
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "payload requerido (objeto)" });
    }
    const cmd = queue.enqueue(action, payload);
    res.status(201).json(cmd);
  });

  // Consulta el estado de un comando específico.
  router.get("/commands/:id", (req, res) => {
    const cmd = queue.tryReadResult(req.params.id);
    const row = queue
      .list()
      .find((c) => c.id === req.params.id);
    if (!row) return res.status(404).json({ error: "comando no encontrado" });
    res.json({ ...row, result: cmd });
  });

  // Consume todos los resultados pendientes del bridge y devuelve los nuevos.
  router.post("/commands/results/consume", (_req, res) => {
    const consumed = queue.consumePendingResults();
    res.json({ consumed: consumed.length, results: consumed, stats: queue.stats() });
  });

  // ── Eventos / decisiones (app genera, juego simula) ──────────────────────

  // GET /api/events — bandeja de eventos del save activo (abiertos primero)
  router.get("/events", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ events: [], saveUid: null });
    res.json({ events: listEvents(db, uid), saveUid: uid });
  });

  // POST /api/events/:id/decide — aplicar una decisión (encola comando/carrera)
  router.post("/events/:id/decide", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no save" });
    const { option_id } = (req.body ?? {}) as { option_id?: string };
    if (!option_id) return res.status(400).json({ error: "option_id requerido" });
    try {
      const result = decideEvent(db, queue, uid, String(req.params.id), option_id);
      res.json(result);
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/events/:id/dismiss — descartar sin encolar nada
  router.post("/events/:id/dismiss", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no save" });
    try {
      res.json({ event: dismissEvent(db, uid, String(req.params.id)) });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // GET /api/meta — save activo + club
  router.get("/meta", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ save: null });
    const save = db.get<Record<string, unknown>>(
      "SELECT * FROM saves WHERE save_uid = ?",
      uid,
    );
    res.json({ save: save ?? null, saveUid: uid });
  });

  // GET /api/club — datos del club gestionado (presupuesto, reputación, historia de Wikipedia, finanzas reales)
  router.get("/club", async (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ club: null });
    let club: Record<string, unknown> | null = null;
    const clubFile = path.join(config.dumpsDir, uid, "club.json");
    if (fs.existsSync(clubFile)) {
      try {
        club = JSON.parse(fs.readFileSync(clubFile, "utf8")) as Record<string, unknown>;
      } catch {
        /* ignore malformed */
      }
    }
    if (!club) {
      club =
        db.get<Record<string, unknown>>(
          "SELECT user_teamid AS teamid, club_name AS name, league FROM saves WHERE save_uid = ?",
          uid,
        ) ?? null;
    }

    if (club) {
      // Calcular masa salarial real de la plantilla en DB
      const wageRow = db.get<{ total_wage: number; count: number }>(
        "SELECT COALESCE(SUM(wage), 0) AS total_wage, COUNT(*) AS count FROM players WHERE save_uid = ? AND team_id = (SELECT user_teamid FROM saves WHERE save_uid = ?)",
        uid,
        uid,
      );

      const totalWeeklyWage = wageRow?.total_wage || 380000;
      const rawClubName = String(club.name || "Club");
      const teamIdNum = club.teamid != null ? Number(club.teamid) : null;
      // Consultar base de datos histórica y fuentes online para el club
      let wiki = null;
      try {
        wiki = await fetchClubWikipedia(rawClubName, teamIdNum);
      } catch (err) {
        console.error("Error fetching club profile:", err);
      }

      const foundation_year =
        club.foundation_year || wiki?.foundationYear || 1900;
      const club_worth =
        club.club_worth || Math.round(totalWeeklyWage * 52 * 3.5) || 50000000;
      const stadium_name =
        club.stadium_name || wiki?.stadium?.name || "Estadio Municipal";
      const stadium_capacity =
        club.stadium_capacity || wiki?.stadium?.capacity || 35000;

      const expectations = club.expectations || {
        domestic: (wiki?.trophies?.national_leagues ?? 0) >= 5 ? "Luchar por el título de liga" : (wiki?.trophies?.national_leagues ?? 0) > 0 ? "Clasificar a competiciones continentales" : "Terminar en la mitad superior de la liga",
        europe: (wiki?.trophies?.international_trophies ?? 0) > 0 ? "Alcanzar fases finales" : "Fase de Grupos",
        youth: "Alto",
        financial: "Medio",
        brand: (wiki?.trophies?.national_leagues ?? 0) >= 10 ? "Muy Alto" : "Medio",
      };

      const trophies = wiki?.trophies ? {
        national_leagues: wiki.trophies.national_leagues,
        national_cups: wiki.trophies.national_cups,
        european_trophies: wiki.trophies.international_trophies,
        best_position: wiki.trophies.best_position,
      } : {
        national_leagues: 0,
        national_cups: 0,
        european_trophies: 0,
        best_position: "Competición regular en divisiones oficiales",
      };

      // Cálculos financieros dinámicos basados en presupuesto y salarios reales
      const transfer_budget = Number(club.transfer_budget) || Math.round(totalWeeklyWage * 45);
      const wage_budget = Number(club.wage_budget) || Math.round(totalWeeklyWage * 1.08);

      club = {
        ...club,
        foundation_year,
        club_worth,
        stadium_name,
        stadium_capacity,
        expectations,
        trophies,
        kits: wiki?.kits,
        transfer_budget,
        wage_budget,
        total_weekly_wage: totalWeeklyWage,
        wiki,
      };
    }

    res.json({ club, saveUid: uid });
  });

  // GET /api/squad — plantel del club usuario con stats
  router.get("/squad", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ squad: [] });
    const squad = db.all<Record<string, unknown>>(
      `SELECT p.*,
              COALESCE(SUM(s.app), 0) AS app,
              COALESCE(SUM(s.goals), 0) AS goals,
              COALESCE(SUM(s.assists), 0) AS assists,
              MAX(s.avg) AS avg,
              COALESCE(SUM(s.motm), 0) AS motm
       FROM players p
       LEFT JOIN season_stats s ON s.save_uid = p.save_uid AND s.playerid = p.playerid
       WHERE p.save_uid = ? AND p.team_id = (
         SELECT user_teamid FROM saves WHERE save_uid = ?
       )
       GROUP BY p.playerid
       ORDER BY p.position, p.overall DESC`,
      uid,
      uid,
    );
    const enriched = squad.map((p) => {
      let attrs: Record<string, unknown> = {};
      try { attrs = JSON.parse(String(p.attributes ?? "{}")); } catch {}
      const pref = attrs.preferredposition1 != null ? Number(attrs.preferredposition1) : null;
      const secCodes = [
        attrs.preferredposition2,
        attrs.preferredposition3,
        attrs.preferredposition4,
      ]
        .map((x) => (x != null ? Number(x) : null))
        .filter((x): x is number => x != null && x >= 0 && x <= 26);

      const posName = naturalPositionName(Number(p.position), pref, secCodes);

      const secPositions = Array.from(
        new Set(secCodes.filter((code) => code !== pref).map((code) => PREFERRED_POSITION_NAMES[code]).filter((x): x is string => !!x))
      );

      const isLoanedIn = Number(p.is_loaned_in ?? 0) === 1;
      const isLoanedOut = Number(p.loaned_out ?? 0) === 1 && !isLoanedIn && p.loan_team_id != null;

      return {
        ...p,
        position_name: posName,
        secondary_positions: secPositions,
        loaned_out: isLoanedOut ? 1 : 0,
        is_loaned_in: isLoanedIn ? 1 : 0,
        loan_team_id: p.loan_team_id ?? (attrs.originalteamid != null ? Number(attrs.originalteamid) : null),
        loan_team_name: p.loan_team_name ?? null,
        nationality_name: nationName(Number(p.nationality)),
        nationality_code: nationInfo(Number(p.nationality))?.iso2 ?? null,
      };
    });
    res.json({ squad: enriched, saveUid: uid });
  });

  // GET /api/squad/:teamid — plantilla completa de cualquier equipo (de
  // teams.json). Ordenada por posición y OVR desc para montar un XI probable.
  router.get("/squad/:teamid", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ squad: [], saveUid: null });
    const teamid = Number(req.params.teamid);
    if (!Number.isFinite(teamid)) return res.status(400).json({ error: "teamid inválido" });
    const squad = db.all<Record<string, unknown>>(
      `SELECT * FROM team_players
       WHERE save_uid = ? AND teamid = ?
       ORDER BY position, overall DESC, name ASC`,
      uid,
      teamid,
    );
    const enriched = squad.map((p) => ({
      ...p,
      nationality_code: nationInfo(Number(p.nationality))?.iso2 ?? null,
    }));
    res.json({ squad: enriched, saveUid: uid, teamid });
  });

  // GET /api/player/:id
  router.get("/player/:id", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no save" });
    const player = db.get<Record<string, unknown>>(
      "SELECT * FROM players WHERE save_uid = ? AND playerid = ?",
      uid,
      Number(req.params.id),
    );
    if (!player) {
      // Intentar buscar en academy_players por UUID o string
      const acPlayer = db.get<Record<string, unknown>>(
        "SELECT * FROM academy_players WHERE save_uid = ? AND id = ?",
        uid,
        String(req.params.id),
      );
      if (!acPlayer) {
        let externalPlayer = db.get<Record<string, unknown>>(
          "SELECT * FROM team_players WHERE save_uid = ? AND playerid = ?",
          uid,
          Number(req.params.id),
        );
        if (!externalPlayer) {
          externalPlayer = db.get<Record<string, unknown>>(
            "SELECT * FROM market_players WHERE save_uid = ? AND playerid = ?",
            uid,
            Number(req.params.id),
          );
        }
        if (!externalPlayer) return res.status(404).json({ error: "player not found" });

        const pos = Number(externalPlayer.position ?? 8);
        const overall = Number(externalPlayer.overall ?? 70);
        const potential = Number(externalPlayer.potential ?? overall);
        const age = Number(externalPlayer.age ?? 24);
        const nat = externalPlayer.nationality != null ? Number(externalPlayer.nationality) : null;
        const contractEnd = externalPlayer.contract_end != null ? String(externalPlayer.contract_end) : "2027";
        const teamId = externalPlayer.teamid != null ? Number(externalPlayer.teamid) : null;
        const teamName = String(externalPlayer.team_name ?? externalPlayer.club_name ?? "Agente Libre");

        let rawAttrs: Record<string, unknown> = {};
        if (externalPlayer.attributes) {
          try {
            rawAttrs = typeof externalPlayer.attributes === "string" ? JSON.parse(String(externalPlayer.attributes)) : (externalPlayer.attributes as Record<string, unknown>);
          } catch {
            rawAttrs = {};
          }
        }

        const height = String(rawAttrs.height ?? externalPlayer.height ?? "180");
        const weight = String(rawAttrs.weight ?? externalPlayer.weight ?? "75");
        const preferredfoot = String(rawAttrs.preferredfoot ?? externalPlayer.preferredfoot ?? "2");
        const weakfoot = String(rawAttrs.weakfootabilitytypecode ?? externalPlayer.weakfoot ?? "3");
        const skillmoves = String(rawAttrs.skillmoves ?? externalPlayer.skillmoves ?? "3");
        const internationalrep = String(rawAttrs.internationalrep ?? (overall >= 86 ? "4" : overall >= 80 ? "3" : "2"));

        const attributesMap: Record<string, string> = {
          preferredposition1: String(pos),
          preferredposition2: String(rawAttrs.preferredposition2 ?? ""),
          height,
          weight,
          preferredfoot,
          weakfootabilitytypecode: weakfoot,
          skillmoves,
          internationalrep,
        };

        for (const [k, v] of Object.entries(rawAttrs)) {
          if (v != null) {
            attributesMap[k] = String(v);
          }
        }

        if (externalPlayer.pac != null) attributesMap.pac = String(externalPlayer.pac);
        if (externalPlayer.sho != null) attributesMap.sho = String(externalPlayer.sho);
        if (externalPlayer.pas != null) attributesMap.pas = String(externalPlayer.pas);
        if (externalPlayer.dri != null) attributesMap.dri = String(externalPlayer.dri);
        if (externalPlayer.def != null) attributesMap.def = String(externalPlayer.def);
        if (externalPlayer.phy != null) attributesMap.phy = String(externalPlayer.phy);

        // Si no vienen atributos detallados en el dump, generar fallback realista por posición
        if (!attributesMap.acceleration && !attributesMap.pacdiv) {
          const { attributes: macroAttrs } = generateAttributesForPosition(pos, overall);
          const fcAttrsNums = generateDetailedFcAttributes(pos, overall, macroAttrs);
          for (const [k, v] of Object.entries(fcAttrsNums)) {
            if (!attributesMap[k]) attributesMap[k] = String(v);
          }
        }

        const breakdown = getPlayerValueBreakdown(overall, potential, age, pos, contractEnd);
        const estimatedWage = Math.max(1000, Math.round((breakdown.marketValue / 380) / 250) * 250);

        const stats = db.all<Record<string, unknown>>(
          "SELECT * FROM season_stats WHERE save_uid = ? AND playerid = ?",
          uid,
          Number(req.params.id),
        );

        return res.json({
          player: {
            playerid: Number(externalPlayer.playerid),
            name: String(externalPlayer.name),
            age,
            position: pos,
            position_name: externalPlayer.position_name ?? naturalPositionName(pos),
            overall,
            potential,
            nationality: nat,
            nationality_name: nationName(nat),
            nationality_code: nationInfo(nat)?.iso2 ?? null,
            nationality_region: nationRegion(nat),
            value: breakdown.marketValue,
            transfer_fee: breakdown.estimatedTransferFee,
            value_breakdown: breakdown,
            wage: estimatedWage,
            contract_end: contractEnd,
            form: 65,
            fitness: 95,
            sharpness: 75,
            morale: 65,
            loaned_out: Number(externalPlayer.loan_listed ?? 0) === 1 ? 1 : 0,
            is_loaned_in: 0,
            loan_team_id: null,
            loan_team_name: null,
            team_id: teamId,
            team_name: teamName,
            skills: null,
            traits: null,
            playstyles: null,
            is_external: true,
          },
          stats,
          attributes: attributesMap,
        });
      }

      const pos = Number(acPlayer.position ?? 8);
      const overall = Number(acPlayer.overall ?? 60);

      let macroAttrs: { pac: number; sho: number; pas: number; dri: number; def: number; phy: number };
      try {
        macroAttrs = JSON.parse(String(acPlayer.attributes ?? "{}"));
      } catch {
        macroAttrs = { pac: 60, sho: 60, pas: 60, dri: 60, def: 60, phy: 60 };
      }
      if (!macroAttrs.pac) {
        macroAttrs = generateAttributesForPosition(pos, overall).attributes;
      }

      let fcAttrsNums: Record<string, number> = {};
      try {
        fcAttrsNums = JSON.parse(String(acPlayer.fc_attributes ?? "{}"));
      } catch {
        fcAttrsNums = {};
      }
      if (!fcAttrsNums.acceleration) {
        fcAttrsNums = generateDetailedFcAttributes(pos, overall, macroAttrs);
        // Persistir en SQLite para futuras consultas
        db.run(
          "UPDATE academy_players SET fc_attributes = ? WHERE id = ?",
          JSON.stringify(fcAttrsNums),
          String(acPlayer.id),
        );
      }

      const attributesMap: Record<string, string> = {
        preferredposition1: String(pos),
        preferredposition2: "",
        height: String(acPlayer.height ?? 180),
        weight: String(acPlayer.weight ?? 75),
        preferredfoot: String(acPlayer.preferred_foot ?? 1),
        weakfootabilitytypecode: String(acPlayer.weak_foot ?? 3),
        skillmoves: String(acPlayer.skill_moves ?? 3),
        internationalrep: "1",
      };

      for (const [k, v] of Object.entries(fcAttrsNums)) {
        attributesMap[k] = String(v);
      }

      const saveRow = db.get<{ user_teamid: number; club_name: string }>(
        "SELECT user_teamid, club_name FROM saves WHERE save_uid = ?",
        uid,
      );

      return res.json({
        player: {
          playerid: 0,
          id: acPlayer.id,
          name: acPlayer.name,
          firstname: acPlayer.firstname,
          lastname: acPlayer.lastname,
          age: acPlayer.age,
          position: acPlayer.position,
          position_name: acPlayer.position_name,
          overall: acPlayer.overall,
          potential: acPlayer.potential,
          nationality: acPlayer.nationality,
          nationality_name: acPlayer.nationality_name,
          nationality_code: acPlayer.nationality_code,
          value: acPlayer.value,
          wage: 500,
          contract_end: String(acPlayer.contract_exp ?? 2029),
          form: acPlayer.form,
          fitness: acPlayer.fitness,
          sharpness: acPlayer.sharpness,
          morale: acPlayer.morale,
          loaned_out: 0,
          is_loaned_in: 0,
          loan_team_id: null,
          loan_team_name: null,
          team_id: saveRow?.user_teamid ?? 0,
          team_name: `${saveRow?.club_name ?? "Club"} (Cantera)`,
          skills: null,
          traits: null,
          playstyles: null,
          is_academy: true,
          archetype: acPlayer.archetype,
          category: acPlayer.category,
          personality_name: acPlayer.personality_name,
          height: acPlayer.height,
          weight: acPlayer.weight,
          preferred_foot: acPlayer.preferred_foot,
          weak_foot: acPlayer.weak_foot,
          skill_moves: acPlayer.skill_moves,
        },
        stats: [],
        attributes: attributesMap,
      });
    }
    const stats = db.all<Record<string, unknown>>(
      "SELECT * FROM season_stats WHERE save_uid = ? AND playerid = ?",
      uid,
      Number(req.params.id),
    );
    let attributes: Record<string, string> = {};
    try {
      attributes = JSON.parse(String(player.attributes ?? "{}"));
    } catch {
      /* ignore */
    }
    const isLoanedIn = Number(player.is_loaned_in ?? 0) === 1;
    const isLoanedOut = Number(player.loaned_out ?? 0) === 1 && !isLoanedIn && player.loan_team_id != null;

    const breakdown = getPlayerValueBreakdown(
      Number(player.overall),
      Number(player.potential),
      Number(player.age),
      Number(player.position),
      player.contract_end as string | number,
    );

    res.json({
      player: {
        ...player,
        value: breakdown.marketValue,
        transfer_fee: breakdown.estimatedTransferFee,
        value_breakdown: breakdown,
        loaned_out: isLoanedOut ? 1 : 0,
        is_loaned_in: isLoanedIn ? 1 : 0,
        loan_team_id: player.loan_team_id ?? (attributes.originalteamid != null ? Number(attributes.originalteamid) : null),
        loan_team_name: player.loan_team_name ?? null,
        nationality_name: nationName(Number(player.nationality)),
        nationality_code: nationInfo(Number(player.nationality))?.iso2 ?? null,
      },
      stats,
      attributes,
    });
  });

  // GET /api/fixtures — próximos y pasados del club usuario (o equipo especificado en query ?team_id=)
  router.get("/fixtures", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ fixtures: [] });
    const userTeam =
      (db.get<{ user_teamid: number }>(
        "SELECT user_teamid FROM saves WHERE save_uid = ?",
        uid,
      ) as { user_teamid: number } | undefined)?.user_teamid ?? -1;
    const targetTeam = req.query.team_id ? Number(req.query.team_id) : userTeam;
    const fixtures = db.all<Record<string, unknown>>(
      `SELECT * FROM fixtures
       WHERE save_uid = ? AND (home_team_id = ? OR away_team_id = ?)
       ORDER BY date ASC`,
      uid,
      targetTeam,
      targetTeam,
    );
    res.json({ fixtures, saveUid: uid });
  });

  // GET /api/stats — stats de temporada
  router.get("/stats", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ stats: [] });
    const stats = db.all<Record<string, unknown>>(
      "SELECT * FROM season_stats WHERE save_uid = ? ORDER BY goals DESC",
      uid,
    );
    res.json({ stats, saveUid: uid });
  });

  // GET /api/market — mercado global (wonderkids + agentes libres)
  router.get("/market", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ wonderkids: [], freeAgents: [], saveUid: null });
    const wonderkids = db.all<Record<string, unknown>>(
      `SELECT * FROM market_players WHERE save_uid = ? AND kind = 'wonderkid'
       ORDER BY potential DESC, age ASC, overall DESC`,
      uid,
    );
    const freeAgents = db.all<Record<string, unknown>>(
      `SELECT * FROM market_players WHERE save_uid = ? AND kind = 'free_agent'
       ORDER BY overall DESC, potential DESC, age ASC`,
      uid,
    );
    const enrichMarketPlayer = (rows: Record<string, unknown>[], isFree: boolean) =>
      rows.map((p) => {
        const val = estimateMarketValue(Number(p.overall), Number(p.potential), Number(p.age), Number(p.position));
        const fee = isFree ? 0 : estimateTransferFee(val, p.contract_end as string | number);
        const breakdown = getPlayerValueBreakdown(Number(p.overall), Number(p.potential), Number(p.age), Number(p.position), p.contract_end as string | number);
        return {
          ...p,
          value: val,
          transfer_fee: fee,
          is_expiring_soon: breakdown.isExpiringSoon,
          contract_months_remaining: breakdown.contractMonthsRemaining,
          nationality_name:
            (p.nationality_name && p.nationality_name !== String(p.nationality)) ||
            (p.nationality_name && p.nationality == null)
              ? p.nationality_name
              : nationName(Number(p.nationality)),
          nationality_code: nationInfo(Number(p.nationality))?.iso2 ?? null,
          nationality_region: nationRegion(Number(p.nationality)),
        };
      });
    res.json({
      wonderkids: enrichMarketPlayer(wonderkids, false),
      freeAgents: enrichMarketPlayer(freeAgents, true),
      saveUid: uid,
    });
  });

  // GET /api/transfers — fichajes recientes del mundo (feed del hub)
  router.get("/transfers", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ transfers: [], saveUid: null });
    const transfers = db.all<Record<string, unknown>>(
      `SELECT * FROM transfers WHERE save_uid = ?
       ORDER BY is_free ASC, amount DESC`,
      uid,
    );
    const enriched = transfers.map((t) => ({
      ...t,
      nationality_name: nationName(Number(t.nationality)),
      nationality_code: nationInfo(Number(t.nationality))?.iso2 ?? null,
    }));
    res.json({ transfers: enriched, saveUid: uid });
  });

  // ── PRESELECCIÓN (SHORTLIST / LISTA DE DESEOS) ───────────────────────────

  // GET /api/shortlist — lista de futbolistas preseleccionados
  router.get("/shortlist", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ players: [], saveUid: null });
    const rows = db.all<{ playerid: number; player_kind: string; added_at: string; notes: string | null }>(
      "SELECT * FROM shortlist WHERE save_uid = ? ORDER BY added_at DESC",
      uid,
    );

    const players = rows
      .map((r) => {
        const pid = Number(r.playerid);
        let p = db.get<Record<string, unknown>>(
          "SELECT * FROM team_players WHERE save_uid = ? AND playerid = ?",
          uid,
          pid,
        );
        if (!p) {
          p = db.get<Record<string, unknown>>(
            "SELECT * FROM market_players WHERE save_uid = ? AND playerid = ?",
            uid,
            pid,
          );
        }
        if (!p) {
          p = db.get<Record<string, unknown>>(
            "SELECT * FROM players WHERE save_uid = ? AND playerid = ?",
            uid,
            pid,
          );
        }
        if (!p) return null;

        const ovr = Number(p.overall ?? 70);
        const pot = Number(p.potential ?? ovr);
        const age = Number(p.age ?? 24);
        const pos = Number(p.position ?? 8);
        const contractEnd = p.contract_end != null ? String(p.contract_end) : null;
        const breakdown = getPlayerValueBreakdown(ovr, pot, age, pos, contractEnd);
        const nat = p.nationality != null ? Number(p.nationality) : null;

        return {
          playerid: pid,
          name: String(p.name ?? `Jugador #${pid}`),
          teamid: p.teamid != null ? Number(p.teamid) : null,
          team_name: String(p.team_name ?? p.club_name ?? "Agente Libre"),
          age,
          position: pos,
          position_name: p.position_name ? String(p.position_name) : naturalPositionName(pos),
          overall: ovr,
          potential: pot,
          growth: Math.max(0, pot - ovr),
          nationality: nat,
          nationality_name: nationName(nat),
          nationality_code: nationInfo(nat)?.iso2 ?? null,
          nationality_region: nationRegion(nat),
          contract_end: contractEnd,
          value: breakdown.marketValue,
          transfer_fee: breakdown.estimatedTransferFee,
          is_expiring_soon: breakdown.isExpiringSoon,
          added_at: r.added_at,
          notes: r.notes,
          player_kind: r.player_kind,
        };
      })
      .filter(Boolean);

    res.json({ players, saveUid: uid });
  });

  // GET /api/shortlist/ids — ids de futbolistas preseleccionados (rápido para la UI)
  router.get("/shortlist/ids", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ ids: [], saveUid: null });
    const rows = db.all<{ playerid: number }>("SELECT playerid FROM shortlist WHERE save_uid = ?", uid);
    res.json({ ids: rows.map((r) => Number(r.playerid)), saveUid: uid });
  });

  // POST /api/shortlist/toggle — alternar en/fuera de preselección
  router.post("/shortlist/toggle", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no save" });
    const { playerid, player_kind = "team" } = (req.body ?? {}) as {
      playerid?: number | string;
      player_kind?: string;
    };
    const pid = Number(playerid);
    if (!pid) return res.status(400).json({ error: "playerid requerido" });

    const exists = db.get<{ playerid: number }>(
      "SELECT playerid FROM shortlist WHERE save_uid = ? AND playerid = ?",
      uid,
      pid,
    );

    let inShortlist = false;
    if (exists) {
      db.run("DELETE FROM shortlist WHERE save_uid = ? AND playerid = ?", uid, pid);
      inShortlist = false;
    } else {
      db.run(
        "INSERT OR REPLACE INTO shortlist (save_uid, playerid, player_kind) VALUES (?, ?, ?)",
        uid,
        pid,
        String(player_kind),
      );
      inShortlist = true;
    }

    const count =
      db.get<{ count: number }>("SELECT COUNT(*) as count FROM shortlist WHERE save_uid = ?", uid)?.count ?? 0;

    res.json({ ok: true, in_shortlist: inShortlist, count, saveUid: uid });
  });

  // GET /api/scouting — red de ojeadores con sus misiones activas + mercado de
  // reclutadores. La "zona" de un ojeador se deriva de su misión activa: si no
  // tiene misión, no tiene zona (aunque la DB guarde un regionid de origen).
  router.get("/scouting", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ scouts: [], market: [], saveUid: null });
    const scouts = db.all<Record<string, unknown>>(
      `SELECT * FROM scouts WHERE save_uid = ? ORDER BY scoutid ASC`,
      uid,
    );
    const missions = db.all<Record<string, unknown>>(
      `SELECT * FROM scout_missions WHERE save_uid = ? ORDER BY scoutid ASC`,
      uid,
    );
    const byScout = new Map<number, Record<string, unknown>[]>();
    for (const m of missions) {
      const sid = Number(m.scoutid);
      if (!byScout.has(sid)) byScout.set(sid, []);
      byScout.get(sid)!.push({
        ...m,
        preferred_positions: (() => {
          try {
            return JSON.parse(String(m.preferred_positions ?? "[]")) as number[];
          } catch {
            return [];
          }
        })(),
      });
    }
    const enriched = scouts.map((s) => {
      const scoutMissions = byScout.get(Number(s.scoutid)) ?? [];
      const regionId = scoutMissions.length > 0 ? Number(s.regionid) : null;
      return {
        ...s,
        nationality_name:
          (s.nationality_name && s.nationality_name !== String(s.nationality)) ||
          (s.nationality_name && s.nationality == null)
            ? s.nationality_name
            : nationName(Number(s.nationality)),
        nationality_code: nationInfo(Number(s.nationality))?.iso2 ?? null,
        regionid: regionId,
        region_name: regionId != null ? String(s.region_name ?? "") : "",
        missions: scoutMissions,
      };
    });
    const market = db.all<Record<string, unknown>>(
      `SELECT * FROM scout_market WHERE save_uid = ? ORDER BY network_cost ASC`,
      uid,
    ).map((c) => ({
      ...c,
      nationality_name:
        (c.nationality_name && c.nationality_name !== String(c.nationality)) ||
        (c.nationality_name && c.nationality == null)
          ? c.nationality_name
          : nationName(Number(c.nationality)),
      nationality_code: nationInfo(Number(c.nationality))?.iso2 ?? null,
    }));
    res.json({ scouts: enriched, market, saveUid: uid });
  });

  // GET /api/league — tabla de la liga del usuario calculada de fixtures completados
  router.get("/league", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ standings: [], user_teamid: null, league: null, saveUid: null });
    const save = db.get<{ user_teamid: number; league: string | null }>(
      "SELECT user_teamid, league FROM saves WHERE save_uid = ?",
      uid,
    );
    if (!save?.league) return res.json({ standings: [], user_teamid: null, league: null, saveUid: uid });
    res.json({
      standings: standingsFor(db, uid, save.league),
      league: save.league,
      user_teamid: save.user_teamid,
      saveUid: uid,
    });
  });

  // GET /api/standings?comp=<competicion> — clasificación por competición (default: liga del usuario)
  router.get("/standings", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ comps: [], standings: [], user_teamid: null, league: null, saveUid: null });
    const save = db.get<{ user_teamid: number; league: string | null }>(
      "SELECT user_teamid, league FROM saves WHERE save_uid = ?",
      uid,
    );
    const comps = compsFor(db, uid);
    const league = (typeof req.query.comp === "string" && req.query.comp) || save?.league || null;
    const standings = league ? standingsFor(db, uid, league) : [];
    res.json({ comps, standings, user_teamid: save?.user_teamid ?? null, league, saveUid: uid });
  });

  // GET /api/youth — cantera juvenil (career_youthplayers)
  router.get("/youth", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ players: [], saveUid: null });
    const players = db.all<Record<string, unknown>>(
      `SELECT * FROM youth_players WHERE save_uid = ?
       ORDER BY potential DESC, age ASC, overall DESC`,
      uid,
    ).map((p) => ({
      ...p,
      nationality_name:
        (p.nationality_name && p.nationality_name !== String(p.nationality)) ||
        (p.nationality_name && p.nationality == null)
          ? p.nationality_name
          : nationName(Number(p.nationality)),
      nationality_code: nationInfo(Number(p.nationality))?.iso2 ?? null,
    }));
    res.json({ players, saveUid: uid });
  });

  // GET /api/saves — lista de saves conocidos
  router.get("/saves", (_req, res) => {
    const saves = db.all<Record<string, unknown>>(
      "SELECT save_uid, club_name, league, season, game_date, last_ingested, complete FROM saves ORDER BY last_ingested DESC",
    );
    res.json({ saves });
  });

  // GET /api/status — estado del bridge (carpetas, último dump)
  router.get("/status", (_req, res) => {
    const uid = activeSave();
    const dumpDir = uid ? path.join(config.dumpsDir, uid) : null;
    res.json({
      bridgeDir: config.bridgeDir,
      leScriptsDir: config.leScriptsDir,
      activeSave: uid,
      files: dumpDir && fs.existsSync(dumpDir)
        ? fs.readdirSync(dumpDir)
        : [],
    });
  });

  // GET /api/save — último dump de lectura disponible (estado del juego)
  router.get("/save", (_req, res) => {
    const latest = findLatestDump(config.dumpsDir);
    res.json({ dumpsDir: config.dumpsDir, latestSave: latest, saveUid: activeSave() ?? null });
  });

  // POST /api/sync — FRESH SYNC: re-ingesta el dump del save activo tal como
  // está en FC26 (jugadores, fixtures/calendario, stats, mercado, etc.) para
  // que la app refleje exactamente el estado actual del juego.
  router.post("/sync", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    if (!watcher) return res.status(503).json({ error: "watcher no disponible" });
    try {
      const result = watcher.ingestNow(uid);
      if (!result) {
        return res.status(404).json({ error: "dump no encontrado para " + uid });
      }
      // Actualizar racha ganadora/perdedora tras la nueva ingesta
      const teamid = db.get<{ user_teamid: number | null }>(
        "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
      )?.user_teamid;
      let streak = null;
      if (teamid) {
        try {
          streak = updateCareerStreak(db, uid, teamid);
        } catch { /* ignore */ }
      }
      res.json({ ok: true, ...result, streak });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  // GET /api/careers/streak — racha actual del equipo (victorias/derrotas consecutivas)
  router.get("/careers/streak", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ streak: null, saveUid: null });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.json({ streak: null, saveUid: uid });
    try {
      const streak = updateCareerStreak(db, uid, teamid);
      const career = db.get<{ losing_streak: number; winning_streak: number }>(
        "SELECT losing_streak, COALESCE(winning_streak, 0) as winning_streak FROM careers WHERE save_uid = ?",
        uid,
      );
      let status = "neutral";
      if (streak.winningStreak >= 5) status = "on_fire";
      else if (streak.winningStreak >= 3) status = "great_form";
      else if (streak.winningStreak >= 1) status = "good_form";
      else if (streak.losingStreak >= 5) status = "crisis";
      else if (streak.losingStreak >= 3) status = "bad_form";
      else if (streak.losingStreak >= 1) status = "struggling";
      res.json({
        streak: {
          ...streak,
          status,
          losing_streak: career?.losing_streak ?? streak.losingStreak,
          winning_streak: career?.winning_streak ?? streak.winningStreak,
        },
        saveUid: uid,
      });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  // POST /api/simulate — adelanta el calendario del save activo día a día. body: { days },
  // { to_next_match: true } o { to_date: 'YYYY-MM-DD' }. La app simula día a día
  // (ofertas, junta, academia, ojeadores, partidos) y se detiene si hay eventos o partido.
  router.post("/simulate", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { days, to_next_match, to_date, stop_at_events, stop_at_match } = (req.body ?? {}) as {
      days?: number;
      to_next_match?: boolean;
      to_date?: string;
      stop_at_events?: boolean;
      stop_at_match?: boolean;
    };
    try {
      let sim;
      const shouldStopEvents = stop_at_events !== false;
      const shouldStopMatch = stop_at_match !== false;

      if (to_date) {
        const from = db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date;
        const fromD = from ? new Date(from).getTime() : Date.now();
        const targetD = new Date(to_date).getTime();
        const diffDays = Math.max(1, Math.round((targetD - fromD) / 86_400_000));
        sim = simulateDays(db, config, uid, diffDays, shouldStopMatch, shouldStopEvents);
      } else if (to_next_match) {
        sim = simulateDays(db, config, uid, 90, true, shouldStopEvents);
      } else {
        sim = simulateDays(db, config, uid, Number(days) || 1, shouldStopMatch, shouldStopEvents);
      }
      res.json(sim);
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // ── Academia propia (prospectos generados por la app) ────────────────────

  // GET /api/academy — prospectos de la academia propia del save activo
  router.get("/academy", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ players: [], saveUid: null });
    const promoted = db.all<Record<string, unknown>>(
      "SELECT id, name, overall, potential, position_name, age, promoted_at, player_pid FROM academy_players WHERE save_uid = ? AND status = 'promoted' ORDER BY promoted_at DESC",
      uid,
    );
    res.json({ players: listAcademy(db, uid), promoted, saveUid: uid });
  });

  // GET /api/academy/missions — misiones de ojeo de cantera y regiones disponibles
  router.get("/academy/missions", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ missions: [], regions: YOUTH_REGIONS, saveUid: null });
    res.json({
      missions: listYouthMissions(db, uid),
      regions: YOUTH_REGIONS,
      saveUid: uid,
    });
  });

  // POST /api/academy/missions/start — inicia una nueva campaña de ojeo de cantera
  router.post("/academy/missions/start", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { scoutName, region, profileType, durationDays } = (req.body ?? {}) as {
      scoutName?: string;
      region?: string;
      profileType?: string;
      durationDays?: number;
    };
    if (!region) return res.status(400).json({ error: "region requerida" });
    try {
      const mission = startYouthMission(db, uid, {
        scoutName: scoutName || "Ojeador Jefe de Cantera",
        region,
        profileType: profileType || "any",
        durationDays: Number(durationDays) || 30,
      });
      res.status(201).json({ mission, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/missions/:id/cancel — cancela una misión de cantera
  router.post("/api/academy/missions/:id/cancel", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    try {
      cancelYouthMission(db, uid, String(req.params.id));
      res.json({ ok: true, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/missions/:id/sign — ficha un candidato del informe a la academia
  router.post("/academy/missions/:id/sign", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { candidateId } = (req.body ?? {}) as { candidateId?: string };
    if (!candidateId) return res.status(400).json({ error: "candidateId requerido" });
    try {
      const player = signYouthCandidate(db, uid, String(req.params.id), candidateId);
      res.status(201).json({ player, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/missions/:id/dismiss — descarta un candidato del informe
  router.post("/academy/missions/:id/dismiss", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { candidateId } = (req.body ?? {}) as { candidateId?: string };
    if (!candidateId) return res.status(400).json({ error: "candidateId requerido" });
    try {
      dismissYouthCandidate(db, uid, String(req.params.id), candidateId);
      res.json({ ok: true, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/generate — genera N prospectos nuevos (fallback)
  router.post("/academy/generate", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { count } = (req.body ?? {}) as { count?: number };
    const n = Math.max(1, Math.min(5, Number(count) || 1));
    const players = Array.from({ length: n }, () => generateProspect(db, uid));
    res.status(201).json({ players, saveUid: uid });
  });

  // POST /api/academy/:id/promote — sube un prospecto al primer equipo (encola
  // insert_row en FC26 para crear el jugador en el juego)
  router.post("/academy/:id/promote", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const club = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?",
      uid,
    );
    if (!club?.user_teamid) return res.status(400).json({ error: "sin club destino (exporta club.json)" });
    try {
      const player = promoteProspect(db, queue, uid, String(req.params.id), club.user_teamid);
      res.json({ player, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/:id/release — libera un prospecto (sale de la academia)
  router.post("/academy/:id/release", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    try {
      releaseProspect(db, uid, String(req.params.id));
      res.json({ ok: true, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/:id/move — mueve un juvenil entre categorías inferiores.
  // Regla dura: la edad debe caber en el rango de la categoría destino.
  router.post("/academy/:id/move", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { category } = (req.body ?? {}) as { category?: string };
    if (!category) return res.status(400).json({ error: "category requerido" });
    try {
      const player = moveCategory(db, uid, String(req.params.id), category as AcademyCategory);
      res.json({ player, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/:id/interact — interacción del entrenador con un juvenil
  // (train | praise | motivate | discipline | rest). Afecta moral y crecimiento.
  router.post("/academy/:id/interact", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { action } = (req.body ?? {}) as { action?: string };
    const valid: AcademyInteraction[] = ["train", "praise", "motivate", "discipline", "rest"];
    if (!action || !valid.includes(action as AcademyInteraction)) {
      return res.status(400).json({ error: `acción inválida (${valid.join(" | ")})` });
    }
    try {
      const r = interactProspect(db, uid, String(req.params.id), action as AcademyInteraction);
      res.json({ player: r.player, journal: r.journal, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // GET /api/academy/:id/journal — diario de interacciones de un juvenil
  router.get("/academy/:id/journal", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ entries: [], saveUid: null });
    res.json({ entries: listJournal(db, uid, String(req.params.id)), saveUid: uid });
  });

  // POST /api/academy/:id/position-training — inicia reentrenamiento hacia una nueva posición
  router.post("/academy/:id/position-training", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { targetPosition } = (req.body ?? {}) as { targetPosition?: number };
    if (targetPosition == null) return res.status(400).json({ error: "targetPosition requerido" });
    try {
      const player = startPositionTraining(db, uid, String(req.params.id), Number(targetPosition));
      res.json({ player, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/academy/:id/cancel-position-training — cancela el plan de reentrenamiento
  router.post("/academy/:id/cancel-position-training", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    try {
      const player = cancelPositionTraining(db, uid, String(req.params.id));
      res.json({ player, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // GET /api/academy/coaches — lista el cuerpo técnico de cantera y sus informes
  router.get("/academy/coaches", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ coaches: [], saveUid: null });
    res.json({ coaches: listAcademyCoaches(db, uid), saveUid: uid });
  });

  // POST /api/academy/coaches/:id/hire — modifica o contrata un entrenador de división
  router.post("/academy/coaches/:id/hire", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    try {
      const coach = hireAcademyCoach(db, uid, String(req.params.id), req.body ?? {});
      res.json({ coach, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // GET /api/academy/:id/chat — historial de mensajes de chat con el canterano
  router.get("/academy/:id/chat", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ messages: [], saveUid: null });
    res.json({ messages: listAcademyPlayerChat(db, uid, String(req.params.id)), saveUid: uid });
  });

  // POST /api/academy/:id/chat — envía un mensaje del entrenador al canterano y recibe respuesta
  router.post("/academy/:id/chat", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { text, promptKey } = (req.body ?? {}) as { text?: string; promptKey?: string };
    if (!text) return res.status(400).json({ error: "text requerido" });
    try {
      const result = sendAcademyPlayerChat(db, uid, String(req.params.id), text, promptKey);
      res.json({ ...result, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // ── Scouting propio de la app ─────────────────────────────────────────────

  // GET /api/scouting/network — red de ojeadores + candidatos a contratar
  router.get("/scouting/network", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ scouts: [], candidates: [], saveUid: null });
    res.json({
      scouts: listNetwork(db, uid),
      candidates: listScoutCandidates(db, uid),
      saveUid: uid,
    });
  });

  // POST /api/scouting/hire — contrata un ojeador del pool de candidatos
  router.post("/scouting/hire", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { fullname } = (req.body ?? {}) as { fullname?: string };
    if (!fullname) return res.status(400).json({ error: "fullname requerido" });
    try {
      const scout = hireScout(db, uid, fullname);
      res.status(201).json({ scout, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/scouting/mission — asigna una misión de ojeo a un ojeador
  router.post("/scouting/mission", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { scoutid, zone, days } = (req.body ?? {}) as { scoutid?: string; zone?: ScoutZone; days?: number };
    if (!scoutid || !zone) return res.status(400).json({ error: "scoutid y zone requeridos" });
    try {
      const mission = startMission(db, uid, scoutid, zone, Number(days) || 30);
      res.status(201).json({ mission, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/scouting/mission/cancel — cancela la misión activa de un ojeador
  router.post("/scouting/mission/cancel", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { scoutid } = (req.body ?? {}) as { scoutid?: string };
    if (!scoutid) return res.status(400).json({ error: "scoutid requerido" });
    cancelMission(db, uid, scoutid);
    res.json({ ok: true, saveUid: uid });
  });

  // GET /api/scouting/market — mercado con intel (OVR/POT/valor ocultos según
  // lo que se ha ojeado)
  router.get("/scouting/market", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ players: [], saveUid: null });
    const rows = db.all<Record<string, unknown>>(
      `SELECT playerid, kind, name, age, position, overall, potential, growth, nationality,
        contract_end, club_name, gender
       FROM market_players WHERE save_uid = ? ORDER BY potential DESC`,
      uid,
    );
    const byKind = new Map<string, number[]>();
    for (const r of rows) {
      const k = String(r.kind);
      if (!byKind.has(k)) byKind.set(k, []);
      byKind.get(k)!.push(Number(r.playerid));
    }
    const intelByKind = new Map<string, Map<number, unknown>>();
    for (const [k, ids] of byKind) intelByKind.set(k, intelForList(db, uid, k, ids));
    const players = rows.map((r) => {
        const intel = intelByKind.get(String(r.kind))?.get(Number(r.playerid)) ?? {
          knowledge: 0, pot_min: null, pot_max: null,
          ovr_min: null, ovr_max: null, value_est: null, value_exact: null,
        } as unknown;
        const k = (intel as { knowledge: number }).knowledge;
        return {
          ...r,
          knowledge: k,
          overall: k === 2 ? Number(r.overall) : null,
          overall_range: k >= 1 ? [(intel as { ovr_min: number | null }).ovr_min, (intel as { ovr_max: number | null }).ovr_max] : null,
          potential: k === 2 ? Number(r.potential) : null,
          potential_range: k >= 1 ? [(intel as { pot_min: number | null }).pot_min, (intel as { pot_max: number | null }).pot_max] : null,
          growth: k === 2 ? Number(r.growth) : null,
          value_est: k >= 1 ? (intel as { value_est: number | null }).value_est : null,
          value_exact: k === 2 ? (intel as { value_exact: number | null }).value_exact : null,
        };
      });
    res.json({ players, saveUid: uid });
  });

  // GET /api/market/world — browse global de TODOS los jugadores del juego
  // (plantillas completas desde teams.json), con filtros y redacción por
  // informe de ojeador (los famosos con OVR >= 78 ya vienen ojeados al 100%).
  router.get("/market/world", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ players: [], teams: [], saveUid: null });
    const q = String(req.query.q ?? "").trim().toLowerCase();
    const team = String(req.query.team ?? "").trim().toLowerCase();
    const pos = String(req.query.pos ?? "").trim().toUpperCase();
    const maxAge = req.query.maxAge != null && req.query.maxAge !== "" ? Number(req.query.maxAge) : null;
    const minOvr = req.query.minOvr != null && req.query.minOvr !== "" ? Number(req.query.minOvr) : null;
    const sort = String(req.query.sort ?? "overall").trim();
    const limit = Math.min(Number(req.query.limit ?? 400) || 400, 1000);

    const where = ["save_uid = ?"];
    const params: Array<string | number> = [uid];
    if (q) { where.push("LOWER(name) LIKE ?"); params.push(`%${q}%`); }
    if (team) { where.push("LOWER(team_name) LIKE ?"); params.push(`%${team}%`); }
    if (pos === "GK") { where.push("position = 0"); }
    else if (pos === "DEF") { where.push("position BETWEEN 1 AND 7"); }
    else if (pos === "MID") { where.push("position BETWEEN 8 AND 18"); }
    else if (pos === "FWD") { where.push("position BETWEEN 19 AND 26"); }
    if (maxAge != null && Number.isFinite(maxAge)) { where.push("age <= ?"); params.push(maxAge); }
    if (minOvr != null && Number.isFinite(minOvr)) { where.push("overall >= ?"); params.push(minOvr); }

    const orderBy =
      sort === "potential" ? "potential DESC, overall DESC"
      : sort === "age" ? "age ASC, overall DESC"
      : sort === "name" ? "name ASC"
      : "overall DESC, potential DESC";

    const rows = db.all<Record<string, unknown>>(
      `SELECT * FROM team_players WHERE ${where.join(" AND ")} ORDER BY ${orderBy} LIMIT ?`,
      ...params, limit,
    );

    const ids = rows.map((r) => Number(r.playerid));
    const intelMap = ids.length ? intelForList(db, uid, "team", ids) : new Map<number, unknown>();
    const players = rows.map((r) => {
      const intel = intelMap.get(Number(r.playerid)) ?? {
        knowledge: 0, pot_min: null, pot_max: null,
        ovr_min: null, ovr_max: null, value_est: null, value_exact: null,
      } as unknown;
      const k = (intel as { knowledge: number }).knowledge;
      return {
        playerid: r.playerid,
        name: r.name,
        teamid: r.teamid,
        team_name: r.team_name,
        age: r.age,
        position: r.position,
        position_name: r.position_name,
        overall: k === 2 ? Number(r.overall) : null,
        overall_range: k >= 1 ? [(intel as { ovr_min: number | null }).ovr_min, (intel as { ovr_max: number | null }).ovr_max] : null,
        potential: k === 2 ? Number(r.potential) : null,
        potential_range: k >= 1 ? [(intel as { pot_min: number | null }).pot_min, (intel as { pot_max: number | null }).pot_max] : null,
        growth: k === 2 ? Number(r.potential) - Number(r.overall) : null,
        nationality: r.nationality,
        nationality_name: nationName(Number(r.nationality)),
        nationality_code: nationInfo(Number(r.nationality))?.iso2 ?? null,
        contract_end: r.contract_end,
        knowledge: k,
        value_est: k >= 1 ? ((intel as { value_est: number | null }).value_est ?? estimateMarketValue(Number(r.overall), Number(r.potential), Number(r.age), Number(r.position))) : null,
        value_exact: k === 2 ? ((intel as { value_exact: number | null }).value_exact ?? estimateMarketValue(Number(r.overall), Number(r.potential), Number(r.age), Number(r.position))) : null,
        transfer_fee: k === 2 ? estimateTransferFee(estimateMarketValue(Number(r.overall), Number(r.potential), Number(r.age), Number(r.position)), r.contract_end as string | number) : null,
      };
    });

    const teamList = db.all<{ teamid: number; team_name: string }>(
      `SELECT DISTINCT teamid, team_name FROM team_players
       WHERE save_uid = ? AND teamid != (
         SELECT user_teamid FROM saves WHERE save_uid = ?
       )
       ORDER BY team_name ASC LIMIT 500`,
      uid, uid,
    );
    res.json({ players, teams: teamList, saveUid: uid });
  });


  // GET /api/negotiations — negociaciones del save (abiertas primero)
  router.get("/negotiations", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ negotiations: [], saveUid: null });
    res.json({ negotiations: listNegotiations(db, uid), saveUid: uid });
  });

  // GET /api/negotiations/:id — detalle de una negociación específica
  router.get("/negotiations/:id", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const negotiation = getNegotiation(db, String(req.params.id));
    if (!negotiation) return res.status(404).json({ error: "negociación no encontrada" });
    res.json({ negotiation, saveUid: uid });
  });

  // POST /api/negotiations/start — inicia una conversación/negociación (signing o renewal)
  router.post("/negotiations/start", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const {
      kind,
      playerid,
      playerKind,
      buyerName,
      buyerTeamId,
      offerFee,
      playerName,
      playerOverall,
      playerPosition,
      playerValue,
    } = (req.body ?? {}) as {
      kind?: "signing" | "renewal" | "incoming";
      playerid?: number;
      playerKind?: string;
      buyerName?: string;
      buyerTeamId?: number;
      offerFee?: number;
      playerName?: string;
      playerOverall?: number;
      playerPosition?: number;
      playerValue?: number;
    };
    if (!playerid) return res.status(400).json({ error: "playerid requerido" });
    const sessionKind = kind === "renewal" ? "renewal" : kind === "incoming" ? "incoming" : "signing";
    const save = db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid);

    // Si es incoming, verificar si el evento de oferta ya fue resuelto o si hay una negociación cerrada
    if (sessionKind === "incoming") {
      const closedEvent = db.get<{ id: string; status: string }>(
        "SELECT id, status FROM events WHERE save_uid = ? AND kind = 'offer' AND status != 'open' AND (context LIKE ? OR context LIKE ?)",
        uid,
        `%"playerid":${playerid}%`,
        `%"playerid":"${playerid}"%`,
      );
      if (closedEvent) {
        return res.status(400).json({ error: "Esta oferta ya ha sido cerrada o resuelta y no puede renegociarse." });
      }

      const closedNeg = db.get<{ id: string; status: string }>(
        "SELECT id, status FROM negotiations WHERE save_uid = ? AND player_id = ? AND kind = 'incoming' AND status != 'open' ORDER BY updated_at DESC LIMIT 1",
        uid,
        playerid,
      );
      if (closedNeg) {
        return res.status(400).json({ error: "La negociación de esta oferta ya finalizó y fue descartada." });
      }
    }

    try {
      const neg = startNegotiationSession(db, uid, {
        kind: sessionKind,
        playerId: playerid,
        playerKind: playerKind ?? (kind === "renewal" || kind === "incoming" ? "squad" : "market"),
        buyerName,
        buyerTeamId,
        offerFee,
        playerName,
        playerOverall,
        playerPosition,
        playerValue,
        gameDate: save?.game_date ?? null,
      });
      res.status(201).json({ negotiation: neg, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/negotiations/:id/action — ejecuta acción FM24 (offer, contest, stall, accept, walkaway)
  router.post("/negotiations/:id/action", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const save = db.get<{ user_teamid: number | null }>("SELECT user_teamid FROM saves WHERE save_uid = ?", uid);
    const club = readClub(uid);
    const { type, dialogueKey, terms } = (req.body ?? {}) as {
      type: "offer" | "contest" | "stall" | "accept" | "walkaway";
      dialogueKey?: string;
      terms?: NegTerm;
    };

    try {
      const negotiation = performNegotiationAction(
        db,
        uid,
        String(req.params.id),
        { type: type ?? "offer", dialogueKey, terms },
        save?.user_teamid ?? 0,
        club?.transfer_budget,
        queue,
      );
      res.json({ negotiation, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/negotiations/:id/offer — atajo para ofertas numéricas
  router.post("/negotiations/:id/offer", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const { fee, wage, months, bonus, sell_on, role } = (req.body ?? {}) as Record<string, unknown>;
    const save = db.get<{ user_teamid: number | null }>("SELECT user_teamid FROM saves WHERE save_uid = ?", uid);
    const club = readClub(uid);
    try {
      const negotiation = performNegotiationAction(
        db,
        uid,
        String(req.params.id),
        {
          type: "offer",
          terms: {
            fee: Number(fee ?? 0),
            wage: Number(wage ?? 0),
            months: Number(months ?? 36),
            bonus: Number(bonus ?? 0),
            sell_on: Number(sell_on ?? 0),
            role: role != null ? String(role) : undefined,
          },
        },
        save?.user_teamid ?? 0,
        club?.transfer_budget,
        queue,
      );
      res.json({ negotiation, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/negotiations/:id/accept — acepta la propuesta vigente
  router.post("/negotiations/:id/accept", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    const save = db.get<{ user_teamid: number | null }>("SELECT user_teamid FROM saves WHERE save_uid = ?", uid);
    const club = readClub(uid);
    try {
      const { negotiation, command } = acceptNegotiation(
        db,
        queue,
        uid,
        String(req.params.id),
        save?.user_teamid ?? 0,
        club?.transfer_budget,
      );
      res.json({ negotiation, command, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/negotiations/:id/cancel — retira la negociación
  router.post("/negotiations/:id/cancel", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });
    try {
      const negotiation = cancelNegotiation(db, uid, String(req.params.id));
      res.json({ negotiation, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // GET /api/contracts/overview — desglose completo de contratos del plantel
  router.get("/contracts/overview", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ squad: [], stats: null, saveUid: null });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;

    if (!teamid) return res.json({ squad: [], stats: null, saveUid: uid });

    const players = db.all<Record<string, unknown>>(
      `SELECT playerid, name, age, position, position_name, overall, potential,
              wage, contract_end, value, loaned_out, is_loaned_in, nationality
       FROM players WHERE save_uid = ? AND team_id = ?
       ORDER BY contract_end ASC, overall DESC`,
      uid, teamid,
    );

    const totalWage = players.reduce((sum, p) => sum + Number(p.wage ?? 0), 0);
    const expiring6m = players.filter((p) => {
      if (!p.contract_end) return false;
      const d = new Date(String(p.contract_end));
      const now = new Date();
      const diffMonths = (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
      return diffMonths <= 6;
    }).length;

    const expiring1y = players.filter((p) => {
      if (!p.contract_end) return false;
      const d = new Date(String(p.contract_end));
      const now = new Date();
      const diffMonths = (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
      return diffMonths > 6 && diffMonths <= 12;
    }).length;

    res.json({
      squad: players,
      stats: {
        totalWeeklyWage: totalWage,
        totalYearlyWage: totalWage * 52,
        expiring6Months: expiring6m,
        expiring1Year: expiring1y,
        totalPlayers: players.length,
      },
      saveUid: uid,
    });
  });

  // ── ENTRENAMIENTOS Y PLANES DE DESARROLLO (FM24 & EA FC) ─────────────────

  // GET /api/training/overview — Horario activo, métricas de carga y preset
  router.get("/training/overview", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ schedule: null, metrics: null, presets: TRAINING_PRESETS, catalog: SESSION_CATALOG, saveUid: null });

    const sched = db.get<{
      id: string;
      name: string;
      preset_key: string;
      schedule_data: string;
      intensity_mode: string;
    }>(
      "SELECT * FROM training_schedules WHERE save_uid = ? AND is_active = 1 LIMIT 1",
      uid,
    );

    let week: WeekSchedule;
    if (sched && sched.schedule_data && sched.schedule_data !== "{}") {
      try {
        week = JSON.parse(sched.schedule_data);
      } catch {
        week = TRAINING_PRESETS[0].week;
      }
    } else {
      week = TRAINING_PRESETS[0].week;
    }

    const metrics = calculateScheduleMetrics(week);
    const latestReport = db.get<Record<string, unknown>>(
      "SELECT * FROM training_reports WHERE save_uid = ? ORDER BY created_at DESC LIMIT 1",
      uid,
    );

    res.json({
      schedule: {
        id: sched?.id || `sched_${uid}`,
        name: sched?.name || TRAINING_PRESETS[0].name,
        preset_key: sched?.preset_key || TRAINING_PRESETS[0].key,
        week,
        intensity_mode: sched?.intensity_mode || "normal",
      },
      metrics,
      presets: TRAINING_PRESETS,
      catalog: SESSION_CATALOG,
      latestReport: latestReport ? {
        ...latestReport,
        standouts: JSON.parse(String(latestReport.standouts || "[]")),
        concerns: JSON.parse(String(latestReport.concerns || "[]")),
        improvements: JSON.parse(String(latestReport.improvements || "[]")),
      } : null,
      saveUid: uid,
    });
  });

  // POST /api/training/schedule — Guardar horario personalizado o aplicar preset
  router.post("/training/schedule", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });

    const { presetKey, week, name, intensityMode } = req.body as {
      presetKey?: string;
      week?: WeekSchedule;
      name?: string;
      intensityMode?: string;
    };

    let targetWeek = week;
    let targetName = name || "Horario Personalizado";
    let targetKey = presetKey || "custom";

    if (presetKey && !week) {
      const p = TRAINING_PRESETS.find((pr) => pr.key === presetKey);
      if (p) {
        targetWeek = p.week;
        targetName = p.name;
        targetKey = p.key;
      }
    }

    if (!targetWeek) {
      return res.status(400).json({ error: "week o presetKey requerido" });
    }

    db.prepare(`
      INSERT INTO training_schedules (id, save_uid, name, preset_key, schedule_data, intensity_mode, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        preset_key = excluded.preset_key,
        schedule_data = excluded.schedule_data,
        intensity_mode = excluded.intensity_mode,
        updated_at = datetime('now')
    `).run(
      `sched_${uid}`,
      uid,
      targetName,
      targetKey,
      JSON.stringify(targetWeek),
      intensityMode || "normal",
    );

    const metrics = calculateScheduleMetrics(targetWeek);
    res.json({
      ok: true,
      schedule: {
        id: `sched_${uid}`,
        name: targetName,
        preset_key: targetKey,
        week: targetWeek,
        intensity_mode: intensityMode || "normal",
      },
      metrics,
      saveUid: uid,
    });
  });

  // GET /api/training/development — Lista de jugadores y sus planes de desarrollo
  router.get("/training/development", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ players: [], plansCatalog: DEVELOPMENT_PLANS, saveUid: null });

    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;

    if (!teamid) return res.json({ players: [], plansCatalog: DEVELOPMENT_PLANS, saveUid: uid });

    const squad = db.all<{
      playerid: number;
      name: string;
      age: number;
      position: number;
      position_name: string;
      overall: number;
      potential: number;
      morale: number;
      form: number;
      fitness: number;
      sharpness: number;
      plan_key: string | null;
      role_name: string | null;
      target_position: string | null;
      progress_xp: number | null;
      target_xp: number | null;
      eta_weeks: number | null;
      weekly_growth: number | null;
      target_attrs: string | null;
      training_unit: string | null;
      workload: string | null;
    }>(
      `SELECT p.playerid, p.name, p.age, p.position, p.position_name, p.overall, p.potential,
              p.morale, p.form, p.fitness, p.sharpness,
              d.plan_key, d.role_name, d.target_position, d.progress_xp, d.target_xp,
              d.eta_weeks, d.weekly_growth, d.target_attrs, d.training_unit, d.workload
       FROM players p
       LEFT JOIN player_development d ON d.save_uid = p.save_uid AND d.playerid = p.playerid
       WHERE p.save_uid = ? AND p.team_id = ? AND p.loaned_out = 0
       ORDER BY p.overall DESC`,
      uid, teamid,
    );

    const enriched = squad.map((p) => {
      const posCat = getCategoryForPosition(p.position_name || p.position);
      const availablePlans = getPlansForPositionCategory(posCat);
      const activePlanKey = p.plan_key || availablePlans[0]?.key || "cb_balanced";
      const planDef = DEVELOPMENT_PLANS[activePlanKey] || availablePlans[0];

      const etaData = calculatePlayerEtaWeeks(
        p.age,
        p.overall,
        p.potential,
        p.morale,
        p.form,
        planDef?.growthMultiplier || 1.0,
        p.workload || "normal",
      );

      return {
        playerid: p.playerid,
        name: p.name,
        age: p.age,
        position: p.position,
        position_name: p.position_name,
        position_category: posCat,
        overall: p.overall,
        potential: p.potential,
        morale: p.morale,
        form: p.form,
        fitness: p.fitness,
        sharpness: p.sharpness,
        plan_key: activePlanKey,
        role_name: p.role_name || planDef?.name || "Equilibrado",
        target_position: p.target_position,
        progress_xp: p.progress_xp ?? 0,
        target_xp: p.target_xp ?? etaData.targetXp,
        eta_weeks: p.eta_weeks ?? etaData.etaWeeks,
        weekly_growth: p.weekly_growth ?? etaData.weeklyXp,
        target_attrs: p.target_attrs ? JSON.parse(p.target_attrs) : planDef?.targetAttrs || [],
        training_unit: p.training_unit || posCat.toLowerCase(),
        workload: p.workload || "normal",
        available_plans: availablePlans,
      };
    });

    res.json({
      players: enriched,
      plansCatalog: DEVELOPMENT_PLANS,
      saveUid: uid,
    });
  });

  // POST /api/training/development/:playerid — Asignar plan o cambio de posición
  router.post("/training/development/:playerid", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });

    const playerid = Number(req.params.playerid);
    const { planKey, targetPosition, workload } = req.body as {
      planKey?: string;
      targetPosition?: string | null;
      workload?: string;
    };

    const player = db.get<{
      playerid: number; age: number; overall: number; potential: number;
      morale: number; form: number; position_name: string; position: number;
    }>(
      "SELECT playerid, age, overall, potential, morale, form, position_name, position FROM players WHERE save_uid = ? AND playerid = ?",
      uid, playerid,
    );

    if (!player) return res.status(404).json({ error: "jugador no encontrado" });

    const posCat = getCategoryForPosition(player.position_name || player.position);
    const availablePlans = getPlansForPositionCategory(posCat);
    const planDef = planKey ? DEVELOPMENT_PLANS[planKey] : availablePlans[0];

    if (!planDef) return res.status(400).json({ error: "plan inválido" });

    const etaData = calculatePlayerEtaWeeks(
      player.age,
      player.overall,
      player.potential,
      player.morale,
      player.form,
      planDef.growthMultiplier,
      workload || "normal",
    );

    db.prepare(`
      INSERT INTO player_development (
        save_uid, playerid, plan_key, role_name, target_position,
        progress_xp, target_xp, eta_weeks, weekly_growth, target_attrs, training_unit, workload
      ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(save_uid, playerid) DO UPDATE SET
        plan_key = excluded.plan_key,
        role_name = excluded.role_name,
        target_position = excluded.target_position,
        target_xp = excluded.target_xp,
        eta_weeks = excluded.eta_weeks,
        weekly_growth = excluded.weekly_growth,
        target_attrs = excluded.target_attrs,
        workload = excluded.workload,
        updated_at = datetime('now')
    `).run(
      uid,
      playerid,
      planDef.key,
      planDef.name,
      targetPosition || null,
      etaData.targetXp,
      etaData.etaWeeks,
      etaData.weeklyXp,
      JSON.stringify(planDef.targetAttrs),
      posCat.toLowerCase(),
      workload || "normal",
    );

    res.json({
      ok: true,
      development: {
        playerid,
        plan_key: planDef.key,
        role_name: planDef.name,
        target_position: targetPosition || null,
        eta_weeks: etaData.etaWeeks,
        target_attrs: planDef.targetAttrs,
        workload: workload || "normal",
      },
      saveUid: uid,
    });
  });

  // POST /api/training/execute — Ejecutar sesión o semana completa de entrenamientos
  router.post("/training/execute", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(404).json({ error: "no hay save activo" });

    const { mode } = (req.body ?? {}) as { mode?: "week" | "day" };
    try {
      const result = executeTrainingSimulation(db, queue, uid, mode || "week");
      res.json({ ...result, saveUid: uid });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  // GET /api/training/reports — Historial de reportes del cuerpo técnico
  router.get("/training/reports", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ reports: [], saveUid: null });

    const reports = db.all<{
      id: string;
      game_date: string;
      summary: string;
      overall_rating: number;
      standouts: string;
      concerns: string;
      improvements: string;
      created_at: string;
    }>(
      "SELECT * FROM training_reports WHERE save_uid = ? ORDER BY created_at DESC LIMIT 20",
      uid,
    ).map((r) => ({
      ...r,
      standouts: JSON.parse(r.standouts || "[]"),
      concerns: JSON.parse(r.concerns || "[]"),
      improvements: JSON.parse(r.improvements || "[]"),
    }));

    res.json({ reports, saveUid: uid });
  });

  // ── Condiciones dinámicas ──────────────────────────────────────────────────

  // GET /api/conditions — condiciones actuales del plantel
  router.get("/conditions", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ players: [], saveUid: null });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.json({ players: [], saveUid: uid });
    const players = db.all<{
      playerid: number; name: string;
      morale: number; form: number; fitness: number; sharpness: number;
    }>(
      "SELECT playerid, name, morale, form, fitness, sharpness FROM players WHERE save_uid = ? AND team_id = ? AND loaned_out = 0",
      uid, teamid,
    );
    res.json({ players, saveUid: uid });
  });

  // POST /api/conditions/talk — hablar con un jugador (+10 morale)
  router.post("/conditions/talk", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const { playerid } = req.body as { playerid?: number };
    if (playerid == null) return res.status(400).json({ error: "playerid requerido" });
    try {
      applyManagerTalk(db, uid, playerid);
      const player = db.get<{ morale: number }>(
        "SELECT morale FROM players WHERE save_uid = ? AND playerid = ?", uid, playerid,
      );
      res.json({ ok: true, morale: player?.morale ?? null, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/conditions/press — conferencia de prensa (moral colectiva)
  router.post("/conditions/press", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const { tone } = req.body as { tone?: "good" | "bad" };
    if (tone !== "good" && tone !== "bad") return res.status(400).json({ error: "tone requerido (good|bad)" });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.status(400).json({ error: "no hay teamid" });
    try {
      applyPressConference(db, uid, teamid, tone);
      res.json({ ok: true, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/conditions/export — exportar condiciones actuales a FC26
  router.post("/conditions/export", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.status(400).json({ error: "no hay teamid" });
    try {
      const commands = exportConditionsToCommands(db, uid, teamid);
      const enqueued = queue.enqueueMany(commands);
      res.json({ ok: true, commands: enqueued.length, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/match/team-talk — arenga de vestuario previa al partido
  router.post("/match/team-talk", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const { speech_type } = (req.body ?? {}) as {
      speech_type?: "motivational" | "calm" | "aggressive" | "tactical" | "confidence";
    };
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.status(400).json({ error: "no hay teamid" });

    try {
      let moraleDelta = 4;
      let sharpnessDelta = 3;
      let feedback = "El vestuario asiente y sale con buena concentración.";

      if (speech_type === "motivational") {
        moraleDelta = 7;
        sharpnessDelta = 4;
        feedback = "¡Arenga electrizante! Los jugadores aplauden, se abrazan y salen enchufados al 100%.";
      } else if (speech_type === "aggressive") {
        moraleDelta = 3;
        sharpnessDelta = 7;
        feedback = "Mano dura y exigencia máxima. El equipo saldrá a morder cada balón.";
      } else if (speech_type === "calm") {
        moraleDelta = 5;
        sharpnessDelta = 2;
        feedback = "Trasmisión de calma y control. El grupo respira aliviado y enfocado.";
      } else if (speech_type === "tactical") {
        moraleDelta = 3;
        sharpnessDelta = 6;
        feedback = "Repaso táctico exhaustivo. Los futbolistas tienen claras sus marcas y coberturas.";
      } else if (speech_type === "confidence") {
        moraleDelta = 8;
        sharpnessDelta = 3;
        feedback = "Confianza plena en el talento del grupo. Los referentes asumen el liderazgo.";
      }

      db.run(
        `UPDATE players
         SET morale = MIN(100, MAX(0, morale + ?)),
             sharpness = MIN(100, MAX(0, sharpness + ?))
         WHERE save_uid = ? AND team_id = ? AND loaned_out = 0`,
        moraleDelta,
        sharpnessDelta,
        uid,
        teamid,
      );

      db.run(
        `UPDATE careers
         SET team_morale = MIN(100, MAX(0, team_morale + ?)),
             updated_at = ?
         WHERE save_uid = ?`,
        moraleDelta,
        new Date().toISOString(),
        uid,
      );

      const gameDate = db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date ?? null;
      try {
        db.run(
          `INSERT INTO events (id, save_uid, kind, fingerprint, title, body, tone, context, options, status, game_date)
           VALUES (?, ?, 'dressing', ?, 'Charla Técnica de Vestuario', ?, 'good', '{}', '[]', 'resolved', ?)`,
          crypto.randomUUID(),
          uid,
          `team_talk_${uid}_${gameDate || "pre"}_${Date.now()}`,
          feedback,
          gameDate,
        );
      } catch {
        /* ignore event log if duplicate */
      }

      res.json({
        ok: true,
        speech_type: speech_type || "motivational",
        morale_delta: moraleDelta,
        sharpness_delta: sharpnessDelta,
        feedback,
        saveUid: uid,
      });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/match/pre-press — respuesta en rueda de prensa previa al partido
  router.post("/match/pre-press", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const { tone, rival_name } = (req.body ?? {}) as {
      tone?: "confident" | "cautious" | "respectful" | "aggressive";
      rival_name?: string;
    };
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.status(400).json({ error: "no hay teamid" });

    try {
      let boardDelta = 3;
      let moraleDelta = 4;
      let note = "Declaración bien recibida por la prensa y la afición.";

      if (tone === "confident") {
        boardDelta = 5;
        moraleDelta = 6;
        note = `Discurso ambicioso. La afición se ilusiona con superar a ${rival_name || "el rival"}.`;
      } else if (tone === "respectful") {
        boardDelta = 4;
        moraleDelta = 4;
        note = `Respeto al rival sin ceder protagonismo. La directiva valora tu mesura.`;
      } else if (tone === "cautious") {
        boardDelta = 1;
        moraleDelta = 3;
        note = `Mensaje de prudencia: quitas presión a los jóvenes ante un rival peligroso.`;
      } else if (tone === "aggressive") {
        boardDelta = 2;
        moraleDelta = 7;
        note = `Declaraciones picantes que calientan el partido. El vestuario saldrá a dar el golpe.`;
      }

      db.run(
        `UPDATE players
         SET morale = MIN(100, MAX(0, morale + ?))
         WHERE save_uid = ? AND team_id = ? AND loaned_out = 0`,
        moraleDelta,
        uid,
        teamid,
      );

      db.run(
        `UPDATE careers
         SET board_confidence = MIN(100, MAX(0, board_confidence + ?)),
             team_morale = MIN(100, MAX(0, team_morale + ?)),
             updated_at = ?
         WHERE save_uid = ?`,
        boardDelta,
        moraleDelta,
        new Date().toISOString(),
        uid,
      );

      const gameDate = db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date ?? null;
      try {
        db.run(
          `INSERT INTO events (id, save_uid, kind, fingerprint, title, body, tone, context, options, status, game_date)
           VALUES (?, ?, 'news', ?, 'Rueda de Prensa Pre-Partido', ?, 'good', '{}', '[]', 'resolved', ?)`,
          crypto.randomUUID(),
          uid,
          `pre_press_${uid}_${gameDate || "pre"}_${Date.now()}`,
          note,
          gameDate,
        );
      } catch {
        /* ignore event log if duplicate */
      }

      res.json({
        ok: true,
        tone: tone || "confident",
        board_delta: boardDelta,
        morale_delta: moraleDelta,
        note,
        saveUid: uid,
      });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // ── Formación / Alineación (XI + banco) ────────────────────────────────

  // GET /api/lineup — alineación guardada + plantel del club + formaciones
  router.get("/lineup", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ lineup: null, squad: [], formations: FORMATIONS, saveUid: null });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    const lineup = getLineup(db, uid);
    const squad = teamid
      ? (db.all<Record<string, unknown>>(
          `SELECT playerid, name, age, position, position_name, overall, potential,
                  morale, form, fitness, sharpness, nationality, loaned_out, team_id, attributes
           FROM players WHERE save_uid = ? AND team_id = ? AND loaned_out = 0
           ORDER BY overall DESC, name ASC`,
          uid, teamid,
        ) as Array<Record<string, unknown>>).map((p) => {
          let attrs: Record<string, unknown> = {};
          try { attrs = JSON.parse(String(p.attributes ?? "{}")); } catch {}
          const pref = attrs.preferredposition1 != null ? Number(attrs.preferredposition1) : null;
          const secCodes = [
            attrs.preferredposition2,
            attrs.preferredposition3,
            attrs.preferredposition4,
          ]
            .map((x) => (x != null ? Number(x) : null))
            .filter((x): x is number => x != null && x >= 0 && x <= 26);

          const posName = naturalPositionName(Number(p.position), pref, secCodes);

          const secPositions = Array.from(
            new Set(secCodes.filter((code) => code !== pref).map((code) => PREFERRED_POSITION_NAMES[code]).filter((x): x is string => !!x))
          );

          const isLoanedIn = Number(p.is_loaned_in ?? 0) === 1;
          const isLoanedOut = Number(p.loaned_out ?? 0) === 1 && !isLoanedIn && p.loan_team_id != null;

          return {
            ...p,
            position_name: posName,
            secondary_positions: secPositions,
            loaned_out: isLoanedOut ? 1 : 0,
            is_loaned_in: isLoanedIn ? 1 : 0,
            loan_team_id: p.loan_team_id ?? (attrs.originalteamid != null ? Number(attrs.originalteamid) : null),
            loan_team_name: p.loan_team_name ?? null,
            nationality_name: nationName(Number(p.nationality)),
            nationality_code: nationInfo(Number(p.nationality))?.iso2 ?? null,
          };
        })
      : [];
    res.json({ lineup, squad, formations: FORMATIONS, saveUid: uid });
  });

  // POST /api/lineup — guardar la alineación elegida. body: { formation_value, xi[11], bench[], captain_playerid? }
  router.post("/lineup", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const { formation_value, xi, bench, captain_playerid } = req.body as {
      formation_value?: number;
      xi?: number[];
      bench?: number[];
      captain_playerid?: number | null;
    };
    try {
      const lineup = saveLineup(
        db, uid,
        Number(formation_value),
        (xi ?? []) as number[],
        (bench ?? []) as number[],
        captain_playerid ?? null,
      );

      // Auto-exportar a FC26 inmediatamente
      const teamid = db.get<{ user_teamid: number | null }>(
        "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
      )?.user_teamid;

      let exported = 0;
      if (teamid && lineup.xi.length === 11) {
        const commands = lineupToCommandsForTeam(lineup, teamid);
        const enqueued = queue.enqueueMany(commands);
        exported = enqueued.length;
      }

      res.json({ ok: true, lineup, exported, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // POST /api/lineup/export — encolar los comandos set_field para aplicar en FC26
  router.post("/lineup/export", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.status(400).json({ error: "no hay teamid" });
    const lineup = getLineup(db, uid);
    if (!lineup) return res.status(400).json({ error: "guardá primero una alineación" });
    if (!getFormation(lineup.formation_value)) return res.status(400).json({ error: "formación no soportada" });
    try {
      const commands = lineupToCommandsForTeam(lineup, teamid);
      const conditionCmds = exportConditionsToCommands(db, uid, teamid);
      const allCommands = [...commands, ...conditionCmds];
      const enqueued = queue.enqueueMany(allCommands);
      res.json({ ok: true, commands: enqueued.length, fields: commands.length, conditions: conditionCmds.length, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // ── Entrevista post-partido ──────────────────────────────────────────────

  // GET /api/interview/pending — entrevista pendiente más reciente
  router.get("/interview/pending", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ interview: null, saveUid: null });
    const interview = getPendingInterview(db, uid);
    res.json({ interview, saveUid: uid });
  });

  // POST /api/interview/answer — responder una pregunta
  router.post("/interview/answer", (req, res) => {
    const uid = activeSave();
    if (!uid) return res.status(400).json({ error: "no hay save activo" });
    const { fixture_date, home_team_id, away_team_id, question_id, option_id } = req.body as {
      fixture_date?: string;
      home_team_id?: number;
      away_team_id?: number;
      question_id?: string;
      option_id?: string;
    };
    if (!fixture_date || home_team_id == null || away_team_id == null || !question_id || !option_id) {
      return res.status(400).json({ error: "faltan campos requeridos" });
    }
    try {
      const result = answerInterview(db, uid, fixture_date, home_team_id, away_team_id, question_id, option_id);
      res.json({ ...result, saveUid: uid });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // GET /api/match/latest-result — obtiene el resultado del último partido disputado
  router.get("/match/latest-result", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ match: null, saveUid: null });
    const teamid = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
    )?.user_teamid;
    if (!teamid) return res.json({ match: null, saveUid: uid });

    const f = db.get<{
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
       WHERE save_uid = ? AND completed = 1 AND (home_team_id = ? OR away_team_id = ?)
       ORDER BY date DESC LIMIT 1`,
      uid, teamid, teamid,
    );

    if (!f || f.home_score == null || f.away_score == null) {
      return res.json({ match: null, saveUid: uid });
    }

    const isHome = f.home_team_id === teamid;
    const myScore = isHome ? f.home_score : f.away_score;
    const rivalScore = isHome ? f.away_score : f.home_score;
    const rivalName = isHome ? f.away_team : f.home_team;
    const result: "win" | "draw" | "loss" = myScore > rivalScore ? "win" : myScore < rivalScore ? "loss" : "draw";

    res.json({
      match: {
        fixture_date: f.date,
        home_team_id: f.home_team_id,
        away_team_id: f.away_team_id,
        home_team: f.home_team,
        away_team: f.away_team,
        home_score: f.home_score,
        away_score: f.away_score,
        my_score: myScore,
        rival_score: rivalScore,
        rival_name: rivalName,
        comp: f.comp,
        result,
      },
      saveUid: uid,
    });
  });

  // ── Menú principal / gestión de carreras ─────────────────────────────────

  function setting(key: string): string | null {
    return db.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value ?? null;
  }

  function setSetting(key: string, value: string): void {
    db.run(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      value,
    );
  }

  function careerFor(uid: string): Record<string, unknown> | null {
    return db.get<Record<string, unknown>>("SELECT * FROM careers WHERE save_uid = ?", uid) ?? null;
  }

  function saveFor(uid: string): Record<string, unknown> | null {
    return db.get<Record<string, unknown>>("SELECT * FROM saves WHERE save_uid = ?", uid) ?? null;
  }

  interface ClubJson {
    teamid?: number;
    name?: string;
    league?: string | null;
    transfer_budget?: number;
    wage_budget?: number;
    reputation?: number;
  }

  function readClub(uid: string): ClubJson | null {
    const clubFile = path.join(config.dumpsDir, uid, "club.json");
    if (!fs.existsSync(clubFile)) return null;
    try {
      return JSON.parse(fs.readFileSync(clubFile, "utf8")) as ClubJson;
    } catch {
      return null;
    }
  }

  function squadFacts(uid: string): { avgOvr: number | null; youngShare: number } {
    const squad = db.all<{ age: number; overall: number }>(
      `SELECT p.age, p.overall FROM players p
       WHERE p.save_uid = ? AND p.team_id = (
         SELECT user_teamid FROM saves WHERE save_uid = ?
       )`,
      uid,
      uid,
    );
    if (squad.length === 0) return { avgOvr: null, youngShare: 0 };
    const ovrs = squad.map((p) => Number(p.overall)).filter((v) => v > 0);
    const avgOvr = ovrs.length ? Math.round(ovrs.reduce((a, b) => a + b, 0) / ovrs.length) : null;
    const young = squad.filter((p) => Number(p.age) > 0 && Number(p.age) <= 23).length;
    return { avgOvr, youngShare: Math.round((young / squad.length) * 100) };
  }

  function objectivesFor(uid: string): BoardObjective[] {
    const career = careerFor(uid);
    let fc26: Record<string, unknown>[] = [];
    try {
      const raw = career?.objectives;
      if (typeof raw === "string") fc26 = JSON.parse(raw) as Record<string, unknown>[];
    } catch {
      /* ignore */
    }
    const club = readClub(uid);
    const squad = squadFacts(uid);
    return buildObjectives(fc26 as never, {
      club_name: club?.name ?? null,
      reputation: club?.reputation,
      transfer_budget: club?.transfer_budget,
      avgOvr: squad.avgOvr,
      youngShare: squad.youngShare,
      league: club?.league ?? null,
    });
  }

  /** Normaliza una carrera para la API (objetivos siempre presentes, press_log como array). */
  function apiCareer(uid: string): Record<string, unknown> | null {
    const c = careerFor(uid);
    if (!c) return null;
    let pressLog: Record<string, unknown>[] = [];
    try {
      pressLog = JSON.parse(String(c.press_log ?? "[]")) as Record<string, unknown>[];
    } catch {
      /* ignore */
    }
    return {
      save_uid: c.save_uid,
      club_name: c.club_name,
      league: c.league,
      season: c.season,
      game_date: c.game_date,
      board_confidence: c.board_confidence,
      job_security: c.job_security,
      team_morale: c.team_morale,
      objectives: objectivesFor(uid),
      press_log: pressLog,
      onboarding_done: Number(c.onboarding_done ?? 0) === 1,
      active: Number(c.active ?? 0) === 1,
      created_at: c.created_at,
      updated_at: c.updated_at,
    };
  }

  // GET /api/menu — carreras guardadas + estado del puente + guía de inicio
  router.get("/menu", (_req, res) => {
    const dumps = fs.existsSync(config.dumpsDir)
      ? fs
          .readdirSync(config.dumpsDir, { withFileTypes: true })
          .filter((e) => e.isDirectory() && fs.existsSync(path.join(config.dumpsDir, e.name, "meta.json")))
          .map((e) => e.name)
      : [];
    const active = activeSave() ?? null;

    const careers = dumps
      .map((uid) => {
        const c = apiCareer(uid) ?? {};
        const s = saveFor(uid) ?? {};
        const club = readClub(uid);
        const teamid = club?.teamid ?? (s.user_teamid as number | undefined) ?? null;
        return {
          save_uid: uid,
          club_name: c.club_name ?? s.club_name ?? club?.name ?? null,
          league: c.league ?? s.league ?? club?.league ?? null,
          season: c.season ?? s.season ?? null,
          game_date: c.game_date ?? s.game_date ?? null,
          teamid: teamid != null ? Number(teamid) : null,
          board_confidence: c.board_confidence ?? null,
          job_security: c.job_security ?? null,
          team_morale: c.team_morale ?? 65,
          objectives: c.objectives ?? [],
          onboarding_done: !!c.onboarding_done,
          has_career_file: !!c.save_uid,
          active: uid === active,
          last_ingested: s.last_ingested ?? null,
        };
      })
      .sort((a, b) => String(b.last_ingested ?? "").localeCompare(String(a.last_ingested ?? "")));

    res.json({ careers, activeSave: active });
  });

  // POST /api/careers/:uid/activate — elegir la carrera activa
  router.post("/careers/:uid/activate", (req, res) => {
    const uid = String(req.params.uid);
    if (!fs.existsSync(path.join(config.dumpsDir, uid))) {
      return res.status(404).json({ error: "carrera no encontrada" });
    }
    db.run("UPDATE careers SET active = 0");
    db.run("UPDATE careers SET active = 1 WHERE save_uid = ?", uid);
    setSetting("active_save", uid);
    res.json({ ok: true, save_uid: uid });
  });

  // GET /api/careers/active — carrera activa (para Home/Boardroom)
  router.get("/careers/active", (_req, res) => {
    const uid = activeSave();
    if (!uid) return res.json({ career: null, saveUid: null });
    res.json({ career: apiCareer(uid), saveUid: uid });
  });

  // GET /api/careers/:uid — detalle completo de una carrera (onboarding incluido)
  router.get("/careers/:uid", (req, res) => {
    const uid = String(req.params.uid);
    const c = apiCareer(uid);
    if (!c) return res.status(404).json({ error: "carrera no encontrada" });
    res.json({ career: c });
  });

  // POST /api/careers/:uid/start — arranca el onboarding (junta directiva).
  // Crea la fila si no existe y devuelve los objetivos propuestos por FC26.
  router.post("/careers/:uid/start", (req, res) => {
    const uid = String(req.params.uid);
    if (!fs.existsSync(path.join(config.dumpsDir, uid))) {
      return res.status(404).json({ error: "carrera no encontrada" });
    }
    const existing = careerFor(uid);
    if (!existing) {
      const s = saveFor(uid) as {
        club_name?: unknown;
        league?: unknown;
        season?: unknown;
        game_date?: unknown;
      } | null;
      const club = readClub(uid);
      const ts = new Date().toISOString();
      const sv = (v: unknown): string | null => (v == null ? null : String(v));
      db.run(
        `INSERT INTO careers (save_uid, club_name, league, season, game_date, team_morale, objectives, press_log, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 65, ?, ?, ?, ?)`,
        uid,
        sv(club?.name ?? s?.club_name),
        sv(club?.league ?? s?.league),
        sv(s?.season),
        sv(s?.game_date),
        JSON.stringify([]),
        JSON.stringify([]),
        ts,
        ts,
      );
    }
    const career = apiCareer(uid);
    const press = PRESS_QUESTIONS.map((q) => q.id);
    const answered = (career?.press_log as Record<string, unknown>[] | undefined)?.map((p) => p.question_id) ?? [];
    res.json({
      career,
      board: { objectives: career?.objectives ?? [], press_total: press.length },
      press: { total: press.length, answered: answered.filter((a) => press.includes(String(a))) },
    });
  });

  // POST /api/careers/:uid/accept-objectives — el usuario asume los objetivos
  router.post("/careers/:uid/accept-objectives", (req, res) => {
    const uid = String(req.params.uid);
    if (!careerFor(uid)) return res.status(404).json({ error: "carrera no encontrada" });
    db.run("UPDATE careers SET updated_at = ? WHERE save_uid = ?", new Date().toISOString(), uid);
    res.json({ ok: true });
  });

  // GET /api/careers/:uid/press — estado de la rueda de prensa (siguiente pregunta)
  router.get("/careers/:uid/press", (req, res) => {
    const uid = String(req.params.uid);
    const career = apiCareer(uid);
    if (!career) return res.status(404).json({ error: "carrera no encontrada" });
    const pressLog = career.press_log as Record<string, unknown>[];
    const nextId = PRESS_QUESTIONS.find((q) => !pressLog.some((p) => p.question_id === q.id));
    const next = nextId
      ? {
          id: nextId.id,
          context: nextId.context,
          question: nextId.question,
          options: nextId.options,
        }
      : null;
    res.json({
      board_confidence: career.board_confidence,
      team_morale: career.team_morale,
      answered: pressLog.length,
      total: PRESS_QUESTIONS.length,
      done: !next,
      question: next,
    });
  });

  // POST /api/careers/:uid/press — responde a una pregunta; aplica efectos
  router.post("/careers/:uid/press", (req, res) => {
    const uid = String(req.params.uid);
    const career = careerFor(uid);
    if (!career) return res.status(404).json({ error: "carrera no encontrada" });
    const { question_id, option } = req.body ?? {};
    const q = PRESS_QUESTIONS.find((x) => x.id === question_id);
    if (!q) return res.status(400).json({ error: "pregunta no válida" });
    const opt = q.options[Number(option)];
    if (!opt) return res.status(400).json({ error: "opción no válida" });

    let pressLog: Record<string, unknown>[] = [];
    try {
      pressLog = JSON.parse(String(career.press_log ?? "[]")) as Record<string, unknown>[];
    } catch {
      /* ignore */
    }
    if (pressLog.some((p) => p.question_id === question_id)) {
      return res.status(400).json({ error: "ya respondida" });
    }

    const clamp = (v: unknown, dflt: number): number => {
      const n = Number(v ?? dflt);
      return Math.max(0, Math.min(100, Math.round(n)));
    };
    const baseConf = clamp(career.board_confidence, 50);
    const baseMorale = clamp(career.team_morale, 65);
    const boardConfidence = clamp(baseConf + opt.board, 50);
    const teamMorale = clamp(baseMorale + opt.morale, 65);

    pressLog.push({ question_id, option, board_delta: opt.board, morale_delta: opt.morale, note: opt.note, at: new Date().toISOString() });
    db.run(
      "UPDATE careers SET board_confidence = ?, team_morale = ?, press_log = ?, updated_at = ? WHERE save_uid = ?",
      boardConfidence,
      teamMorale,
      JSON.stringify(pressLog),
      new Date().toISOString(),
      uid,
    );

    const remaining = PRESS_QUESTIONS.filter((x) => !pressLog.some((p) => p.question_id === x.id));
    const done = remaining.length === 0;
    res.json({
      effect: { board_delta: opt.board, morale_delta: opt.morale, note: opt.note },
      board_confidence: boardConfidence,
      team_morale: teamMorale,
      done,
      answered: pressLog.length,
      total: PRESS_QUESTIONS.length,
      next: done ? null : remaining[0].id,
    });
  });

  // POST /api/careers/:uid/finish — completa el onboarding y activa la carrera
  router.post("/careers/:uid/finish", (req, res) => {
    const uid = String(req.params.uid);
    if (!careerFor(uid)) return res.status(404).json({ error: "carrera no encontrada" });
    db.run(
      "UPDATE careers SET onboarding_done = 1, active = 1, updated_at = ? WHERE save_uid = ?",
      new Date().toISOString(),
      uid,
    );
    db.run("UPDATE careers SET active = 0 WHERE save_uid != ?", uid);
    setSetting("active_save", uid);
    res.json({ ok: true, save_uid: uid });
  });

  return router;
}

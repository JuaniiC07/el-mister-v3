// Motor de eventos: genera oportunidades/noticias a partir del estado REAL del
// juego (DB ingerida de los dumps). Cada evento lleva opciones de decisión;
// aceptar una decisión encola comandos (canal de escritura app -> juego) o
// ajusta la carrera (careers), y el juego simula las consecuencias.
//
// Diseño anti-spam: cada evento tiene un `fingerprint` derivado del estado que
// lo origina. Al insertar se ignora si (save_uid, fingerprint) ya existe, así
// el motor es idempotente: vuelve a ejecutarse en cada export y solo aparecen
// eventos cuando el estado del juego cambia (día nuevo, resultado, forma, ...).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AppDatabase } from "../db/database.js";
import { AppConfig } from "../config.js";
import { CommandQueue } from "../commands/queue.js";
import { estimateMarketValue } from "../bridge/playerValue.js";

export type EventKind = "board" | "offer" | "market" | "scout" | "dressing" | "news" | "contract";
export type EventTone = "accent" | "good" | "warn" | "bad" | "muted";

export type EventOptionEffect =
  | { kind: "none" }
  | {
      kind: "career";
      deltas: Partial<{ board_confidence: number; team_morale: number; job_security: number }>;
    }
  | { kind: "command"; action: string; payload: Record<string, unknown> };

export interface EventOption {
  id: string;
  label: string;
  effect: EventOptionEffect;
}

export interface EventSpec {
  kind: EventKind;
  fingerprint: string;
  title: string;
  body: string;
  tone: EventTone;
  context: Record<string, unknown>;
  options: EventOption[];
}

interface SquadRow {
  playerid: number;
  name: string;
  age: number;
  position: number;
  overall: number;
  value: number | null;
  wage: number | null;
  contract_end: string | null;
  morale: number | null;
  form: number | null;
  loaned_out: number;
  transfer_listed: number;
  loan_listed: number;
}

interface StandRow {
  teamid: number;
  team_name: string;
  position: number | null;
}

interface MarketRow {
  playerid: number;
  name: string;
  age: number;
  position: number | null;
  overall: number;
  potential: number;
  growth: number;
  type: string;
}

interface ScoutRow {
  scoutid: number;
  fullname: string;
}

interface CandidateRow {
  fullname: string;
  firstname: string;
  lastname: string;
  nationality: number;
  experience: number;
  knowledge: number;
  network_cost: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function money(v: number | null | undefined): string {
  if (v == null) return "—";
  const abs = Math.abs(v);
  if (abs >= 1_000_000) {
    const m = v / 1_000_000;
    return `${m.toFixed(m >= 10 ? 0 : 1).replace(".", ",")}M €`;
  }
  if (abs >= 1_000) return `${Math.round(v / 1000)}K €`;
  return `${v} €`;
}

/** Hash simple y determinista (FNV-1a) para elegir variantes estables. */
function hashUnit(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0xffffffff;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function userTeamId(db: AppDatabase, uid: string): number | null {
  const row = db.get<{ user_teamid: number }>(
    "SELECT user_teamid FROM saves WHERE save_uid = ?",
    uid,
  );
  return row?.user_teamid ?? null;
}

function careerRow(db: AppDatabase, uid: string): Record<string, unknown> | null {
  return db.get<Record<string, unknown>>("SELECT * FROM careers WHERE save_uid = ?", uid) ?? null;
}

function squadOf(db: AppDatabase, uid: string, teamid: number): SquadRow[] {
  return db.all<SquadRow>(
    `SELECT playerid, name, age, position, overall, value, wage, contract_end, morale, form, loaned_out,
            transfer_listed, loan_listed
     FROM players WHERE save_uid = ? AND team_id = ?
     ORDER BY overall DESC`,
    uid,
    teamid,
  );
}

function standingsOf(db: AppDatabase, uid: string, teamid: number, league: string): StandRow[] {
  return db.all<StandRow>(
    `SELECT teamid, team_name, position FROM standings
     WHERE save_uid = ? AND comp = ? AND teamid != ? AND position IS NOT NULL
     ORDER BY position ASC`,
    uid,
    league,
    teamid,
  );
}

function userPosition(db: AppDatabase, uid: string, teamid: number, league: string): number | null {
  const row = db.get<{ position: number }>(
    "SELECT position FROM standings WHERE save_uid = ? AND comp = ? AND teamid = ?",
    uid,
    league,
    teamid,
  );
  return row?.position ?? null;
}

function readClub(config: AppConfig, uid: string): {
  teamid?: number;
  transfer_budget?: number;
  wage_budget?: number;
  reputation?: number;
} | null {
  const f = path.join(config.dumpsDir, uid, "club.json");
  if (!fs.existsSync(f)) return null;
  try {
    return JSON.parse(fs.readFileSync(f, "utf8")) as {
      teamid?: number;
      transfer_budget?: number;
      wage_budget?: number;
      reputation?: number;
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Generadores
// ---------------------------------------------------------------------------

/** La Junta: presión por objetivos, racha negativa, o elogio por racha positiva. */
function boardEvent(db: AppDatabase, uid: string, teamid: number, league: string): EventSpec | null {
  const career = careerRow(db, uid);
  const pos = userPosition(db, uid, teamid, league);
  const streak = career?.losing_streak ? Number(career.losing_streak) : 0;
  const winStreak = career?.winning_streak ? Number(career.winning_streak) : 0;
  if (pos == null) return null;

  // Crisis: 3+ derrotas consecutivas
  if (streak >= 3) {
    const severity = streak >= 5 ? "El Club pide tu cabeza" : "La junta pide un cambio de rumbo";
    const body = streak >= 5
      ? `${streak} derrotas seguidas. La presión es insostenible. La junta ha convocado una reunión de emergencia y exige respuestas inmediatas.`
      : `${streak} derrotas consecutivas. La directiva ha convocado una reunión de urgencia y exige reaccionar cuanto antes.`;
    return {
      kind: "board",
      fingerprint: `board-streak-${Math.min(streak, 9)}-${pos}`,
      title: severity,
      body,
      tone: streak >= 5 ? "bad" : "bad",
      context: { streak, position: pos },
      options: [
        {
          id: "calm",
          label: "Pedir paciencia",
          effect: { kind: "career", deltas: { board_confidence: -5, team_morale: 5 } },
        },
        {
          id: "respond",
          label: "Prometer resultados",
          effect: { kind: "career", deltas: { board_confidence: 3, team_morale: -3 } },
        },
        { id: "quiet", label: "Trabajar en silencio", effect: { kind: "none" } },
      ],
    };
  }

  // Elogio: 3+ victorias consecutivas
  if (winStreak >= 3) {
    const bonusConf = winStreak >= 5 ? 10 : 5;
    return {
      kind: "board",
      fingerprint: `board-win-streak-${Math.min(winStreak, 9)}`,
      title: winStreak >= 5 ? `¡Racha histórica! ${winStreak} victorias seguidas` : `¡La junta reconoce tu trabajo!`,
      body: winStreak >= 5
        ? `${winStreak} victorias consecutivas. La directiva está encantada y te respalda públicamente. El club nunca había vivido un momento tan dulce.`
        : `${winStreak} victorias seguidas. La junta ha convocado una reunión para felicitarte y reforzar su confianza en el proyecto.`,
      tone: "good",
      context: { winStreak, position: pos },
      options: [
        {
          id: "thank",
          label: "Agradecer el apoyo públicamente",
          effect: { kind: "career", deltas: { board_confidence: bonusConf, team_morale: 5 } },
        },
        {
          id: "humble",
          label: "Ser humilde: queda mucho por hacer",
          effect: { kind: "career", deltas: { board_confidence: 3, team_morale: 8 } },
        },
        { id: "focus", label: "Centrarme en el siguiente partido", effect: { kind: "none" } },
      ],
    };
  }

  // Presión por posición: el objetivo típico de una liga baja es el top 10.
  if (pos > 10) {
    return {
      kind: "board",
      fingerprint: `board-pos-${pos}-${streak}`,
      title: "La junta está preocupada",
      body: `El equipo es ${pos}º en ${league}. La directiva recuerda que se espera competir en la zona alta de la tabla.`,
      tone: "warn",
      context: { position: pos },
      options: [
        {
          id: "promise",
          label: "Prometer una reacción",
          effect: { kind: "career", deltas: { board_confidence: 2 } },
        },
        {
          id: "ask",
          label: "Pedir más tiempo",
          effect: { kind: "career", deltas: { board_confidence: -5, team_morale: 5 } },
        },
        { id: "quiet", label: "Trabajar en silencio", effect: { kind: "none" } },
      ],
    };
  }
  return null;
}

/**
 * Oferta entrante por un jugador del plantel.
 * Cadencia base BAJA (≈1 de cada 3 días). Si hay jugadores en transfer/loan
 * list, se priorizan y la frecuencia sube (≈85% de los días).
 * Los listados para cesión generan petición de cesión (loan_player); los de
 * traspaso, oferta de compra.
 */
function offerEvent(
  db: AppDatabase,
  uid: string,
  teamid: number,
  league: string,
  gameDate: string | null,
): EventSpec | null {
  const daySeed = gameDate ?? "x";
  const squad = squadOf(db, uid, teamid).filter((p) => !p.loaned_out && p.value != null && p.value > 0);
  if (squad.length === 0) return null;
  const rivals = standingsOf(db, uid, teamid, league);
  if (rivals.length === 0) return null;

  const listed = squad.filter((p) => (p.transfer_listed || p.loan_listed) === 1);
  const pool = listed.length > 0 ? listed : squad.filter((p) => p.value! >= 100_000).slice(0, 8);
  if (pool.length === 0) return null;

  // Cadencia determinista por día: alta si hay listados, baja si no.
  const roll = hashUnit(`${uid}-${daySeed}-offer-roll`);
  const chance = listed.length > 0 ? 0.85 : 0.3;
  if (roll > chance) return null;

  const idx = Math.floor(hashUnit(`${uid}-${daySeed}-offer`) * pool.length);
  const player = pool[idx];

  const buyer = rivals[Math.min(rivals.length - 1, Math.floor(hashUnit(`${uid}-${daySeed}-buyer`) * rivals.length))];
  if (!buyer?.teamid || !buyer.team_name) return null;

  // Listado para cesión → petición de préstamo (sin importe).
  const isLoan = player.loan_listed === 1 && player.transfer_listed !== 1;
  const loan: Record<string, unknown> = {
    playerid: player.playerid,
    to_teamid: buyer.teamid,
    months: 12,
    loantobuy: -1,
    from_teamid: teamid,
  };
  if (isLoan) {
    return {
      kind: "offer",
      fingerprint: `offer-loan-${player.playerid}-${daySeed}`,
      title: `Petición de cesión: ${player.name}`,
      body: `${buyer.team_name} solicita la cesión de ${player.name} (${player.overall} OVR) por una temporada.`,
      tone: "accent",
      context: {
        playerid: player.playerid,
        player: player.name,
        buyer: buyer.team_name,
        buyer_teamid: buyer.teamid,
        loan: true,
        overall: player.overall,
        age: player.age,
        position: player.position,
        value: player.value,
        wage: player.wage,
      },
      options: [
        { id: "accept", label: "Ceder por 12 meses", effect: { kind: "command", action: "loan_player", payload: loan } },
        { id: "reject", label: "Rechazar", effect: { kind: "none" } },
      ],
    };
  }

  const factor = 1.05 + hashUnit(`${uid}-${daySeed}-${player.playerid}-fx`) * 0.35;
  const amount = Math.round((player.value! * factor) / 25_000) * 25_000;
  const counter = amount + Math.round(amount * 0.2);

  const buy: Record<string, unknown> = {
    playerid: player.playerid,
    to_teamid: buyer.teamid,
    transfersum: amount,
    wage: player.wage ?? 0,
    contract_months: 12,
  };

  return {
    kind: "offer",
    fingerprint: `offer-${player.playerid}-${amount}-${daySeed}`,
    title: `Oferta por ${player.name}`,
    body: `${buyer.team_name} presenta una oferta de ${money(amount)} por ${player.name} (${player.overall} OVR).`,
    tone: "accent",
    context: {
      playerid: player.playerid,
      player: player.name,
      buyer: buyer.team_name,
      buyer_teamid: buyer.teamid,
      amount,
      counter,
      loan: false,
      overall: player.overall,
      age: player.age,
      position: player.position,
      value: player.value,
      wage: player.wage,
    },
    options: [
      { id: "accept", label: `Aceptar (${money(amount)})`, effect: { kind: "command", action: "transfer_player", payload: buy } },
      {
        id: "counter",
        label: `Contraofertar (${money(counter)})`,
        effect: { kind: "command", action: "transfer_player", payload: { ...buy, transfersum: counter } },
      },
      { id: "reject", label: "Rechazar", effect: { kind: "none" } },
    ],
  };
}

interface ForeignListedRow {
  playerid: number;
  name: string;
  age: number | null;
  position: number | null;
  overall: number;
  potential: number;
  teamid: number;
  team_name: string;
  transfer_listed: number;
  loan_listed: number;
}

/**
 * Oportunidad por un jugador de otro club en transfer/loan list: llega al
 * inbox como oferta de fichaje. Solo se genera si existen listados ajenos
 * (si no, silencio total), con cadencia moderada.
 */
function foreignListedEvent(
  db: AppDatabase,
  uid: string,
  teamid: number,
  gameDate: string | null,
  budget: number | undefined,
): EventSpec | null {
  const daySeed = gameDate ?? "x";
  const listed = db.all<ForeignListedRow>(
    `SELECT playerid, name, age, position, overall, potential, teamid, team_name,
            transfer_listed, loan_listed
     FROM team_players
     WHERE save_uid = ? AND teamid != ? AND (transfer_listed = 1 OR loan_listed = 1)
       AND overall >= 65
     ORDER BY overall DESC
     LIMIT 60`,
    uid, teamid,
  );
  if (listed.length === 0) return null;

  // Cadencia moderada (~1 de cada 2 días); solo cuando hay listados ajenos.
  const roll = hashUnit(`${uid}-${daySeed}-foreign-listed-roll`);
  if (roll > 0.5) return null;

  const idx = Math.floor(hashUnit(`${uid}-${daySeed}-foreign-listed`) * listed.length);
  const p = listed[idx];
  const value = estimateMarketValue(p.overall, p.potential, p.age ?? 25, p.position) ?? 100_000;
  if (budget != null && value > budget) return null;
  const wage = clamp((p.overall ?? 65) * 100, 500, 100_000);

  const isLoan = p.loan_listed === 1 && p.transfer_listed !== 1;
  if (isLoan) {
    return {
      kind: "offer",
      fingerprint: `foreign-loan-${p.playerid}-${daySeed}`,
      title: `Cedible: ${p.name}`,
      body: `${p.team_name} ofrece en cesión a ${p.name} (${p.overall} OVR, ${p.potential} pot.). Refuerzo asequible para el vestuario.`,
      tone: "accent",
      context: { playerid: p.playerid, player: p.name, club: p.team_name, loan: true, value },
      options: [
        {
          id: "accept",
          label: "Solicitar cesión",
          effect: {
            kind: "command",
            action: "loan_player",
            payload: { playerid: p.playerid, to_teamid: teamid, months: 12, loantobuy: -1, from_teamid: p.teamid },
          },
        },
        { id: "pass", label: "Descartar", effect: { kind: "none" } },
      ],
    };
  }

  return {
    kind: "offer",
    fingerprint: `foreign-listed-${p.playerid}-${daySeed}`,
    title: `En el mercado: ${p.name}`,
    body: `${p.team_name} ha puesto a ${p.name} (${p.overall} OVR, ${p.potential} pot.) en la lista de traspasos. Valor estimado: ${money(value)}.`,
    tone: "accent",
    context: { playerid: p.playerid, player: p.name, club: p.team_name, value },
    options: [
      {
        id: "accept",
        label: `Fichar (${money(value)})`,
        effect: {
          kind: "command",
          action: "transfer_player",
          payload: { playerid: p.playerid, to_teamid: teamid, transfersum: value, wage, contract_months: 12 },
        },
      },
      { id: "pass", label: "Descartar", effect: { kind: "none" } },
    ],
  };
}

/** Oportunidad de mercado: un wonderkid asequible que refuerza el once. */
function marketEvent(
  db: AppDatabase,
  uid: string,
  teamid: number,
  budget: number | undefined,
  gameDate: string | null,
): EventSpec | null {
  if (budget == null || budget <= 0) return null;
  const pool = db.all<MarketRow>(
    `SELECT playerid, name, age, position, overall, potential, growth, type
     FROM market_players WHERE save_uid = ? AND kind = 'wonderkid'
     ORDER BY potential DESC, age ASC`,
    uid,
  );
  const affordable = pool
    .map((p) => ({
      p,
      value: estimateMarketValue(p.overall, p.potential, p.age, p.position) ?? Number.MAX_SAFE_INTEGER,
    }))
    .filter((x) => x.value <= budget * 0.9);
  if (affordable.length === 0) return null;

  const daySeed = gameDate ?? "x";
  const idx = Math.floor(hashUnit(`${uid}-${daySeed}-market`) * affordable.length);
  const { p, value } = affordable[idx];
  const wage = clamp((p.overall ?? 65) * 100, 500, 100_000);

  return {
    kind: "market",
    fingerprint: `market-${p.playerid}-${daySeed}`,
    title: `Oportunidad: ${p.name}`,
    body: `${p.name} (${p.age} años, ${p.potential} potencial) está disponible por ${money(value)}. Reforzaría la plantilla.`,
    tone: "good",
    context: { playerid: p.playerid, player: p.name, value, wage },
    options: [
      {
        id: "sign",
        label: `Fichar (${money(value)})`,
        effect: {
          kind: "command",
          action: "transfer_player",
          payload: { playerid: p.playerid, to_teamid: teamid, transfersum: value, wage, contract_months: 12 },
        },
      },
      { id: "pass", label: "Descartar", effect: { kind: "none" } },
    ],
  };
}

/** Academia: reclutador disponible para ampliar la red. */
function scoutEvent(db: AppDatabase, uid: string, teamid: number, gameDate: string | null): EventSpec | null {
  const scouts = db.all<ScoutRow>("SELECT scoutid, fullname FROM scouts WHERE save_uid = ?", uid);
  const candidates = db.all<CandidateRow>(
    "SELECT fullname, firstname, lastname, nationality, experience, knowledge, network_cost FROM scout_market WHERE save_uid = ? ORDER BY network_cost ASC",
    uid,
  );
  if (candidates.length === 0) return null;
  if (scouts.length >= 3) return null;
  const scoutids = new Set(scouts.map((s) => Number(s.scoutid)));
  let free = 0;
  while (scoutids.has(free)) free++;

  const daySeed = gameDate ?? "x";
  const idx = Math.floor(hashUnit(`${uid}-${daySeed}-scout`) * candidates.length);
  const c = candidates[idx];

  return {
    kind: "scout",
    fingerprint: `scout-${c.fullname}-${daySeed}`,
    title: `Reclutador disponible: ${c.fullname}`,
    body: `${c.fullname} (exp ${c.experience}, criterio ${c.knowledge}) ampliaría la red de ojeadores por ${money(c.network_cost)}.`,
    tone: "warn",
    context: { candidate: c.fullname, network_cost: c.network_cost },
    options: [
      {
        id: "hire",
        label: `Contratar (${money(c.network_cost)})`,
        effect: {
          kind: "command",
          action: "insert_row",
          payload: {
            table: "career_scouts",
            row: {
              scoutid: free,
              firstname: c.firstname,
              lastname: c.lastname,
              nationality: c.nationality,
              regionid: 0,
              experience: c.experience,
              knowledge: c.knowledge,
              state: 0,
            },
          },
        },
      },
      { id: "pass", label: "Dejar pasar", effect: { kind: "none" } },
    ],
  };
}

/** Vestuario: jugador descontento (morale bajo) o con contrato pronto a vencer. */
function dressingEvent(db: AppDatabase, uid: string, teamid: number, gameDate: string | null): EventSpec | null {
  const squad = squadOf(db, uid, teamid);
  const unhappy = squad
    .filter((p) => !p.loaned_out && p.morale != null && p.morale < 40)
    .sort((a, b) => a.morale! - b.morale!);

  const daySeed = gameDate ?? "x";

  // Prioridad 1: jugador muy descontento (morale < 40)
  if (unhappy.length > 0) {
    const player = unhappy[0];
    const moraleLevel = player.morale! < 20 ? "al límite" : "muy baja";
    return {
      kind: "dressing",
      fingerprint: `dressing-${player.playerid}-${Math.floor((player.morale ?? 0) / 10)}-${daySeed}`,
      title: `${player.name} está descontento`,
      body: `La moral de ${player.name} (${player.morale}%) está ${moraleLevel}. El vestuario empieza a notarlo en el día a día.`,
      tone: "warn",
      context: { playerid: player.playerid, player: player.name, morale: player.morale },
      options: [
        {
          id: "raise",
          label: "Subirle la moral",
          effect: { kind: "command", action: "set_player_morale", payload: { playerid: player.playerid, value: 75 } },
        },
        {
          id: "market",
          label: "Ponerle en el mercado",
          effect: { kind: "command", action: "add_to_transfer_list", payload: { playerid: player.playerid, teamid } },
        },
        { id: "ignore", label: "Ignorar", effect: { kind: "none" } },
      ],
    };
  }

  // Prioridad 2: jugador titular con contrato que vence pronto (< 5 meses)
  // Sólo se genera si no hay morale issues
  const now = gameDate ? new Date(gameDate) : new Date();
  const soonExpiring = squad.filter((p) => {
    if (p.loaned_out || !p.contract_end) return false;
    const exp = new Date(String(p.contract_end));
    if (isNaN(exp.getTime())) return false;
    const diffMs = exp.getTime() - now.getTime();
    const diffMonths = diffMs / (1000 * 60 * 60 * 24 * 30);
    return diffMonths > 0 && diffMonths <= 5 && p.overall >= 72;
  }).sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));

  if (soonExpiring.length > 0) {
    const player = soonExpiring[0];
    return {
      kind: "dressing",
      fingerprint: `dressing-contract-${player.playerid}-${daySeed.slice(0, 7)}`,
      title: `Contrato de ${player.name} vence pronto`,
      body: `${player.name} (${player.overall} OVR) tiene contrato hasta ${player.contract_end ?? "pronto"}. Si no renueva, podría salir gratis en el próximo mercado.`,
      tone: "warn",
      context: { playerid: player.playerid, player: player.name, overall: player.overall, contract_end: player.contract_end },
      options: [
        {
          id: "renew_now",
          label: "Renovar ahora",
          effect: { kind: "career", deltas: { team_morale: 5, board_confidence: 3 } },
        },
        {
          id: "wait",
          label: "Esperar y negociar después",
          effect: { kind: "none" },
        },
        {
          id: "sell",
          label: "Venderle antes de que expire",
          effect: { kind: "command", action: "add_to_transfer_list", payload: { playerid: player.playerid, teamid } },
        },
      ],
    };
  }

  return null;
}

/** Noticia de narrativa: último resultado del club con templates variados. */
function newsEvent(db: AppDatabase, uid: string, teamid: number, league: string, gameDate: string | null): EventSpec | null {
  const last = db.get<Record<string, unknown>>(
    `SELECT * FROM fixtures
     WHERE save_uid = ? AND completed = 1 AND (home_team_id = ? OR away_team_id = ?)
     ORDER BY date DESC, time DESC LIMIT 1`,
    uid,
    teamid,
    teamid,
  );
  if (!last) return null;
  const home = Number(last.home_team_id) === teamid;
  const mine = home ? Number(last.home_score ?? 0) : Number(last.away_score ?? 0);
  const theirs = home ? Number(last.away_score ?? 0) : Number(last.home_score ?? 0);
  const rival = String(home ? last.away_team : last.home_team);
  const diff = mine - theirs;

  // Elegir template narrativo según resultado y magnitud
  const seed = String(last.date) + String(last.home_team_id) + String(last.away_team_id);
  const h = hashUnit(seed);

  let result: string;
  let tone: EventTone;
  let body: string;

  if (diff > 0) {
    // Victoria
    tone = "good";
    result = `Victoria ${mine}–${theirs}`;
    if (diff >= 3) {
      // Goleada
      const templates = [
        `Contundente goleada ante ${rival}. El equipo desplegó su mejor versión y no dio ninguna opción al rival.`,
        `Exhibición de fútbol. ${mine}–${theirs} ante ${rival}, con autoridad y sin concesiones.`,
        `Tres puntos con señorío. El vestuario sale eufurico tras una exhibición sin fisuras contra ${rival}.`,
      ];
      body = templates[Math.floor(h * templates.length)];
    } else if (diff === 1) {
      // Victoria ajustada
      const templates = [
        `Victoria sufrida ante ${rival}. No fue bonito, pero los tres puntos son de los que valen doble.`,
        `${rival} no fue un rival fácil, pero la determinación del equipo marcó la diferencia. Victoria por la mínima.`,
        `Con el agua al cuello, el equipo sacó los tres puntos ante ${rival}. Carácter en el momento clave.`,
      ];
      body = templates[Math.floor(h * templates.length)];
    } else {
      // Victoria cómoda
      const templates = [
        `Buen partido y victoria merecida ante ${rival}. El equipo controló de principio a fin.`,
        `Sólida actuación del conjunto. Los tres puntos ante ${rival} llegan tras una tarde de trabajo colectivo.`,
        `El equipo no perdonó sus ocasiones y se lleva tres puntos valiosos frente a ${rival}.`,
      ];
      body = templates[Math.floor(h * templates.length)];
    }
  } else if (diff < 0) {
    // Derrota
    tone = "bad";
    result = `Derrota ${mine}–${theirs}`;
    if (diff <= -3) {
      // Goleada en contra
      const templates = [
        `Una tarde para olvidar. ${rival} fue superior en todo y el equipo no encontró respuesta al ${mine}–${theirs}.`,
        `Golpe duro. El equipo se derrumbó ante ${rival} y encajó una derrota que duele. Hay que reaccionar.`,
        `Humillación en el campo. ${rival} aprovechó cada error y el marcador refleja la diferencia.`,
      ];
      body = templates[Math.floor(h * templates.length)];
    } else {
      const templates = [
        `Derrota que duele ante ${rival}. El equipo no estuvo a su nivel y paga caro los errores defensivos.`,
        `${rival} fue más equipo hoy. Derrota justa que obliga a reflexionar de cara a los próximos partidos.`,
        `Resultado adverso ante ${rival}. La afición espera una respuesta en el siguiente encuentro.`,
      ];
      body = templates[Math.floor(h * templates.length)];
    }
  } else {
    // Empate
    tone = "muted";
    result = `Empate ${mine}–${theirs}`;
    const templates = [
      `Reparto de puntos con ${rival}. Un punto que sabe a poco después de las ocasiones generadas.`,
      `Empate sin brillo ante ${rival}. El equipo no encontró la clave para llevarse los tres puntos.`,
      `Las tablas ante ${rival}. Un resultado que mantiene la incertidumbre en la tabla.`,
    ];
    body = templates[Math.floor(h * templates.length)];
  }

  return {
    kind: "news",
    fingerprint: `news-result-${String(last.date)}-${String(last.home_team_id)}-${String(last.away_team_id)}`,
    title: `${result} vs ${rival}`,
    body: `${body} (${String(last.comp ?? league)})`,
    tone,
    context: { home: last.home_team, away: last.away_team, home_score: mine, away_score: theirs, rival, diff },
    options: [{ id: "read", label: "Leído", effect: { kind: "none" } }],
  };
}

/**
 * Alerta de contrato: detecta jugadores titulares (OVR >= 74) con contrato
 * que vence en menos de 3 meses. Sólo genera un evento por el jugador
 * más importante afectado.
 */
function contractAlertEvent(
  db: AppDatabase,
  uid: string,
  teamid: number,
  gameDate: string | null,
): EventSpec | null {
  const squad = squadOf(db, uid, teamid);
  const now = gameDate ? new Date(gameDate) : new Date();

  const critical = squad.filter((p) => {
    if (p.loaned_out || !p.contract_end) return false;
    const exp = new Date(String(p.contract_end));
    if (isNaN(exp.getTime())) return false;
    const diffMs = exp.getTime() - now.getTime();
    const diffMonths = diffMs / (1000 * 60 * 60 * 24 * 30);
    return diffMonths > 0 && diffMonths <= 3 && p.overall >= 74;
  }).sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));

  if (critical.length === 0) return null;

  const player = critical[0];
  const daySeed = (gameDate ?? "x").slice(0, 7); // mes como seed

  return {
    kind: "contract",
    fingerprint: `contract-alert-${player.playerid}-${daySeed}`,
    title: `¡Urgente! Contrato de ${player.name} vence en menos de 3 meses`,
    body: `${player.name} (${player.overall} OVR) tiene contrato hasta ${player.contract_end}. Si no se renueva, podrá salir gratis. Los rivales ya se interesan.`,
    tone: "bad",
    context: { playerid: player.playerid, player: player.name, overall: player.overall, contract_end: player.contract_end },
    options: [
      {
        id: "renew",
        label: "Renovar contrato",
        effect: { kind: "career", deltas: { board_confidence: 5, team_morale: 8 } },
      },
      {
        id: "sell",
        label: "Vender ahora (antes de perderle gratis)",
        effect: { kind: "command", action: "add_to_transfer_list", payload: { playerid: player.playerid, teamid } },
      },
      {
        id: "ignore",
        label: "Dejar que expire",
        effect: { kind: "career", deltas: { board_confidence: -8, team_morale: -5 } },
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// API del motor
// ---------------------------------------------------------------------------

/**
 * Genera e inserta eventos nuevos para un save. Idempotente: se descartan los
 * que ya existen (mismo fingerprint). Devuelve cuántos se insertaron.
 */
export function generateEvents(db: AppDatabase, config: AppConfig, uid: string): number {
  const teamid = userTeamId(db, uid);
  if (teamid == null) return 0;

  const save = db.get<{ league: string | null; game_date: string | null }>(
    "SELECT league, game_date FROM saves WHERE save_uid = ?",
    uid,
  );
  const league = save?.league ?? "";
  const gameDate = save?.game_date ?? null;
  const club = readClub(config, uid);

  const specs: EventSpec[] = [
    boardEvent(db, uid, teamid, league),
    offerEvent(db, uid, teamid, league, gameDate),
    foreignListedEvent(db, uid, teamid, gameDate, club?.transfer_budget),
    marketEvent(db, uid, teamid, club?.transfer_budget, gameDate),
    scoutEvent(db, uid, teamid, gameDate),
    dressingEvent(db, uid, teamid, gameDate),
    contractAlertEvent(db, uid, teamid, gameDate),
    newsEvent(db, uid, teamid, league, gameDate),
  ].filter((e): e is EventSpec => e != null);

  const exists = db.prepare("SELECT 1 FROM events WHERE save_uid = ? AND fingerprint = ?");
  const insert = db.prepare(
    `INSERT INTO events (id, save_uid, kind, fingerprint, title, body, tone, context, options, status, game_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
  );

  let inserted = 0;
  for (const spec of specs) {
    if (exists.get(uid, spec.fingerprint)) continue;
    insert.run(
      crypto.randomUUID(),
      uid,
      spec.kind,
      spec.fingerprint,
      spec.title,
      spec.body,
      spec.tone,
      JSON.stringify(spec.context),
      JSON.stringify(spec.options),
      gameDate,
    );
    inserted++;
  }
  return inserted;
}

/** Aplica una decisión sobre un evento: encola comando o ajusta la carrera. */
export function decideEvent(
  db: AppDatabase,
  queue: CommandQueue,
  uid: string,
  eventId: string,
  optionId: string,
): { event: Record<string, unknown>; command: unknown } {
  const row = db.get<Record<string, unknown>>(
    "SELECT * FROM events WHERE save_uid = ? AND id = ?",
    uid,
    eventId,
  );
  if (!row) throw new Error("evento no encontrado");
  if (row.status !== "open") throw new Error("evento ya resuelto");

  let options: EventOption[] = [];
  try {
    options = JSON.parse(String(row.options ?? "[]")) as EventOption[];
  } catch {
    options = [];
  }
  const option = options.find((o) => o.id === optionId);
  if (!option) throw new Error("opción no válida");

  let command: unknown = null;
  const effect = option.effect;
  if (effect.kind === "command") {
    command = queue.enqueue(effect.action, effect.payload);
  } else if (effect.kind === "career") {
    const career = careerRow(db, uid);
    const toNum = (v: unknown, dflt: number): number => {
      const n = Number(v);
      return Number.isFinite(n) ? n : dflt;
    };
    const board = clamp(toNum(career?.board_confidence, 50) + (effect.deltas.board_confidence ?? 0), 0, 100);
    const morale = clamp(toNum(career?.team_morale, 65) + (effect.deltas.team_morale ?? 0), 0, 100);
    const job = clamp(toNum(career?.job_security, 50) + (effect.deltas.job_security ?? 0), 0, 100);
    db.run(
      "UPDATE careers SET board_confidence = ?, team_morale = ?, job_security = ?, updated_at = ? WHERE save_uid = ?",
      board,
      morale,
      job,
      new Date().toISOString(),
      uid,
    );
  }

  const decided = { option_id: option.id, label: option.label };
  db.run(
    "UPDATE events SET status = 'resolved', decided = ?, resolved_at = ? WHERE id = ?",
    JSON.stringify(decided),
    new Date().toISOString(),
    eventId,
  );

  const updated = db.get<Record<string, unknown>>("SELECT * FROM events WHERE id = ?", eventId)!;
  return { event: parseEvent(updated), command };
}

/** Descartar un evento sin encolar nada. */
export function dismissEvent(db: AppDatabase, uid: string, eventId: string): Record<string, unknown> {
  const row = db.get<Record<string, unknown>>(
    "SELECT * FROM events WHERE save_uid = ? AND id = ?",
    uid,
    eventId,
  );
  if (!row) throw new Error("evento no encontrado");
  if (row.status !== "open") throw new Error("evento ya resuelto");
  db.run(
    "UPDATE events SET status = 'dismissed', decided = ?, resolved_at = ? WHERE id = ?",
    JSON.stringify({ label: "Descartado" }),
    new Date().toISOString(),
    eventId,
  );
  const updated = db.get<Record<string, unknown>>("SELECT * FROM events WHERE id = ?", eventId)!;
  return parseEvent(updated);
}

function parseEvent(row: Record<string, unknown>): Record<string, unknown> {
  const parse = (s: unknown, fallback: unknown) => {
    if (s == null) return fallback;
    try {
      return JSON.parse(String(s));
    } catch {
      return fallback;
    }
  };
  return {
    ...row,
    context: parse(row.context, {}),
    options: parse(row.options, []),
    decided: parse(row.decided, null),
  };
}

/** Lista de eventos de un save: abiertos primero, luego resueltos (últimos 25). */
export function listEvents(db: AppDatabase, uid: string): Record<string, unknown>[] {
  const rows = db.all<Record<string, unknown>>(
    `SELECT * FROM events WHERE save_uid = ?
     ORDER BY (status = 'open') DESC, created_at DESC
     LIMIT 50`,
    uid,
  );
  return rows.map(parseEvent);
}

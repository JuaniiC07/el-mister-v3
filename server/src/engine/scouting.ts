// Scouting de la app (filosofía GAFFER): la red de ojeadores es propia y
// trabaja por ZONAS con misiones que llevan tiempo. Sin ojeo no conoces las
// habilidades ni el precio de un jugador: el mercado aparece redactado hasta
// que un ojeador completa un informe (intel).

import crypto from "node:crypto";
import { AppDatabase } from "../db/database.js";
import { nationRegion } from "../bridge/nations.js";
import { estimateMarketValue } from "../bridge/playerValue.js";

// Zonas de scouting (regiones por nacionalidad). Se ordenan para el mapa.
export const SCOUT_ZONES = [
  "Europe",
  "South America",
  "North/Central America",
  "Africa",
  "Asia",
  "Oceania",
] as const;

export type ScoutZone = (typeof SCOUT_ZONES)[number];

export interface NetworkScout {
  id: string;
  fullname: string;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  region_name: string | null;
  experience: number; // 1-5
  knowledge: number; // 1-5
  status: "idle" | "scouting";
  active_mission: Mission | null;
}

export interface Mission {
  id: string;
  scoutid: string;
  zone: ScoutZone | null;
  days_total: number;
  days_left: number;
  cost: number;
  status: "active" | "done";
}

export interface ScoutCandidate {
  fullname: string;
  nationality: number;
  nationality_name: string;
  nationality_code: string | null;
  experience: number;
  knowledge: number;
  network_cost: number;
}

export interface ScoutReport {
  scout: NetworkScout | null;
  mission: Mission;
  discoveries: PlayerIntel[];
}

export interface PlayerIntel {
  playerid: number;
  kind: string;
  knowledge: number; // 0 | 1 | 2
  pot_min: number | null;
  pot_max: number | null;
  ovr_min: number | null;
  ovr_max: number | null;
  value_est: number | null;
  value_exact: number | null;
}

const FIRST_NAMES = [
  "Marco", "Pietro", "Dani", "Leo", "Andres", "Ruben", "Lukas", "Marten",
  "Eric", "Jamal", "Ravi", "Kenny", "Tomas", "Sergio", "Adrien", "Yannick",
  "Noa", "Emil", "Ciro", "Mikkel", "Alvaro", "Marek", "Dmitri", "Usman",
];

const LAST_NAMES = [
  "Fontaine", "Delgado", "Novak", "Adeyemi", "Ferreira", "Kovacevic",
  "Lombardi", "Meissner", "Vidal", "Ramos", "Kante", "Marchetti", "Osei",
  "Petersen", "Sousa", "Tadic", "Vermeulen", "Wagner", "Yilmaz", "Barbosa",
];

const NATS = [
  { id: 52, name: "Brasil", code: "br" },
  { id: 40, name: "Argentina", code: "ar" },
  { id: 45, name: "España", code: "es" },
  { id: 18, name: "Francia", code: "fr" },
  { id: 21, name: "Alemania", code: "de" },
  { id: 27, name: "Italia", code: "it" },
  { id: 14, name: "Inglaterra", code: "gb-eng" },
  { id: 38, name: "Portugal", code: "pt" },
  { id: 34, name: "Países Bajos", code: "nl" },
  { id: 7, name: "Bélgica", code: "be" },
  { id: 10, name: "Croacia", code: "hr" },
  { id: 55, name: "Uruguay", code: "uy" },
  { id: 58, name: "Colombia", code: "co" },
  { id: 100, name: "Nigeria", code: "ng" },
  { id: 97, name: "Marruecos", code: "ma" },
  { id: 103, name: "Ghana", code: "gh" },
  { id: 89, name: "México", code: "mx" },
  { id: 149, name: "Japón", code: "jp" },
  { id: 158, name: "Corea del Sur", code: "kr" },
];

function mulberry(seed: number) {
  return () => {
    seed += 0x6d2b79f5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(uid: string, salt: string): number {
  let h = 0;
  for (let i = 0; i < uid.length; i++) h = (Math.imul(h, 31) + uid.charCodeAt(i)) | 0;
  for (let i = 0; i < salt.length; i++) h = (Math.imul(h, 31) + salt.charCodeAt(i)) | 0;
  return (h >>> 0) || 1;
}

// ── Candidatos a reclutador ──────────────────────────────────────────────────
// Determinista por save (estable entre peticiones). Máximo 3 ojeadores en red.
export function listScoutCandidates(db: AppDatabase, uid: string): ScoutCandidate[] {
  const existing = db.all<Record<string, unknown>>(
    "SELECT * FROM scouting_network WHERE save_uid = ? ORDER BY experience DESC",
    uid,
  );
  const max = db.get<{ c: number }>(
    "SELECT COUNT(*) c FROM scouting_network WHERE save_uid = ?",
    uid,
  );
  const hiredCount = Number(max?.c ?? 0);
  if (hiredCount >= 3) return [];

  const rnd = mulberry(seedFrom(uid, `scout-candidates-v1`));
  const out: ScoutCandidate[] = [];
  const names = new Set<string>();
  let guard = 0;
  while (out.length < 6 - existing.length && guard++ < 60) {
    const first = FIRST_NAMES[Math.floor(rnd() * FIRST_NAMES.length)];
    const last = LAST_NAMES[Math.floor(rnd() * LAST_NAMES.length)];
    const full = `${first} ${last}`;
    if (names.has(full)) continue;
    names.add(full);
    const nat = NATS[Math.floor(rnd() * NATS.length)];
    const experience = 1 + Math.floor(rnd() * 5);
    const knowledge = 1 + Math.floor(rnd() * 5);
    // Mejor scout = más caro.
    const network_cost = (experience * 15 + knowledge * 15 + 20) * 1000;
    out.push({
      fullname: full,
      nationality: nat.id,
      nationality_name: nat.name,
      nationality_code: nat.code,
      experience,
      knowledge,
      network_cost,
    });
  }
  return out;
}

// ── Red de ojeadores ─────────────────────────────────────────────────────────
export function listNetwork(db: AppDatabase, uid: string): NetworkScout[] {
  const rows = db.all<Record<string, unknown>>(
    "SELECT * FROM scouting_network WHERE save_uid = ? ORDER BY experience DESC",
    uid,
  );
  const missions = db.all<Record<string, unknown>>(
    "SELECT * FROM scouting_missions WHERE save_uid = ? AND status = 'active' ORDER BY days_left ASC",
    uid,
  );
  const byScout = new Map<string, Mission[]>();
  for (const m of missions) {
    const sid = String(m.scoutid);
    if (!byScout.has(sid)) byScout.set(sid, []);
    byScout.get(sid)!.push(missionFromRow(m));
  }
  return rows.map((r) => ({
    id: String(r.id),
    fullname: String(r.fullname ?? ""),
    nationality: r.nationality != null ? Number(r.nationality) : null,
    nationality_name: String(r.nationality_name ?? ""),
    nationality_code: r.nationality_code != null ? String(r.nationality_code) : null,
    region_name: String(r.region_name ?? ""),
    experience: Number(r.experience ?? 0),
    knowledge: Number(r.knowledge ?? 0),
    status: (byScout.get(String(r.id))?.length ?? 0) > 0 ? "scouting" : "idle",
    active_mission: byScout.get(String(r.id))?.[0] ?? null,
  }));
}

function missionFromRow(r: Record<string, unknown>): Mission {
  return {
    id: String(r.id),
    scoutid: String(r.scoutid),
    zone: (r.zone as ScoutZone) ?? null,
    days_total: Number(r.days_total ?? 0),
    days_left: Number(r.days_left ?? 0),
    cost: Number(r.cost ?? 0),
    status: String(r.status ?? "active") as Mission["status"],
  };
}

export function hireScout(db: AppDatabase, uid: string, fullname: string): NetworkScout {
  const count = db.get<{ c: number }>("SELECT COUNT(*) c FROM scouting_network WHERE save_uid = ?", uid);
  if (Number(count?.c ?? 0) >= 3) throw new Error("red completa: máximo 3 ojeadores");
  const candidates = listScoutCandidates(db, uid);
  const c = candidates.find((x) => x.fullname === fullname);
  if (!c) throw new Error("candidato no disponible");
  const id = crypto.randomUUID();
  db.run(
    `INSERT INTO scouting_network (id, save_uid, fullname, nationality, nationality_name,
       nationality_code, region_name, experience, knowledge, status)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, 'idle')`,
    id,
    uid,
    c.fullname,
    c.nationality,
    c.nationality_name,
    c.nationality_code,
    c.experience,
    c.knowledge,
  );
  return listNetwork(db, uid).find((s) => s.id === id)!;
}

function rescindMission(db: AppDatabase, uid: string, scoutid: string): void {
  db.run(
    "UPDATE scouting_missions SET status = 'done', days_left = 0 WHERE save_uid = ? AND scoutid = ? AND status = 'active'",
    uid,
    scoutid,
  );
}

export function startMission(db: AppDatabase, uid: string, scoutid: string, zone: ScoutZone, days: number): Mission {
  const scout = db.get<Record<string, unknown>>(
    "SELECT * FROM scouting_network WHERE id = ? AND save_uid = ?",
    scoutid,
    uid,
  );
  if (!scout) throw new Error("ojeador no encontrado");
  const active = db.get<{ c: number }>(
    "SELECT COUNT(*) c FROM scouting_missions WHERE save_uid = ? AND scoutid = ? AND status = 'active'",
    uid,
    scoutid,
  );
  if (Number(active?.c ?? 0) > 0) throw new Error("el ojeador ya tiene una misión activa");
  if (!SCOUT_ZONES.includes(zone)) throw new Error("zona no válida");

  const d = Math.max(7, Math.min(120, Math.floor(days)));
  const cost = d * (900 + Number(scout.experience ?? 0) * 150);
  const id = crypto.randomUUID();
  db.run(
    `INSERT INTO scouting_missions (id, save_uid, scoutid, zone, days_total, days_left, cost, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
    id,
    uid,
    scoutid,
    zone,
    d,
    d,
    cost,
  );
  db.run("UPDATE scouting_network SET status = 'scouting' WHERE id = ?", scoutid);
  return missionFromRow(db.get<Record<string, unknown>>("SELECT * FROM scouting_missions WHERE id = ?", id)!);
}

export function cancelMission(db: AppDatabase, uid: string, scoutid: string): void {
  rescindMission(db, uid, scoutid);
  db.run("UPDATE scouting_network SET status = 'idle' WHERE id = ?", scoutid);
}

// ── Intel de jugadores ───────────────────────────────────────────────────────
// knowledge: 0 = sin informe, 1 = parcial (rangos), 2 = completo (valores
// exactos + valor de mercado).
export function intelFor(db: AppDatabase, uid: string, kind: string, playerid: number): PlayerIntel | null {
  const r = db.get<Record<string, unknown>>(
    "SELECT * FROM scout_intel WHERE save_uid = ? AND kind = ? AND playerid = ?",
    uid,
    kind,
    playerid,
  );
  return r ? intelFromRow(r) : null;
}

export function intelForList(db: AppDatabase, uid: string, kind: string, playerids: number[]): Map<number, PlayerIntel> {
  if (playerids.length === 0) return new Map();
  const placeholders = playerids.map(() => "?").join(",");
  const rows = db.all<Record<string, unknown>>(
    `SELECT * FROM scout_intel WHERE save_uid = ? AND kind = ? AND playerid IN (${placeholders})`,
    uid,
    kind,
    ...playerids,
  );
  const map = new Map<number, PlayerIntel>();
  for (const r of rows) {
    const i = intelFromRow(r);
    map.set(i.playerid, i);
  }
  return map;
}

function intelFromRow(r: Record<string, unknown>): PlayerIntel {
  return {
    playerid: Number(r.playerid),
    kind: String(r.kind),
    knowledge: Number(r.knowledge ?? 0),
    pot_min: r.pot_min != null ? Number(r.pot_min) : null,
    pot_max: r.pot_max != null ? Number(r.pot_max) : null,
    ovr_min: r.ovr_min != null ? Number(r.ovr_min) : null,
    ovr_max: r.ovr_max != null ? Number(r.ovr_max) : null,
    value_est: r.value_est != null ? Number(r.value_est) : null,
    value_exact: r.pot_min != null && r.pot_max != null && r.ovr_min != null && r.ovr_max != null && r.ovr_min === r.ovr_max && r.pot_min === r.pot_max
      ? r.value_exact != null ? Number(r.value_exact) : null
      : null,
  };
}

/**
 * Completa las misiones vencidas y genera los informes (llamado desde simulate).
 * El nivel de detalle depende del criterio del ojeador (knowledge 1-5):
 *  - knowledge >= 4: informe completo.
 *  - knowledge >= 3: OVR/POT exactos, sin valor.
 *  - resto: rangos.
 */
export function tickScouting(db: AppDatabase, uid: string, days: number): ScoutReport[] {
  const reports: ScoutReport[] = [];
  const missions = db.all<Record<string, unknown>>(
    "SELECT * FROM scouting_missions WHERE save_uid = ? AND status = 'active'",
    uid,
  );
  for (const m of missions) {
    const left = Math.max(0, Number(m.days_left ?? 0) - days);
    if (left > 0) {
      db.run("UPDATE scouting_missions SET days_left = ? WHERE id = ?", left, String(m.id));
      continue;
    }
    db.run(
      "UPDATE scouting_missions SET status = 'done', days_left = 0 WHERE id = ?",
      String(m.id),
    );
    db.run("UPDATE scouting_network SET status = 'idle' WHERE id = ?", String(m.scoutid));
    reports.push(generateReport(db, uid, String(m.id)));
  }
  return reports;
}

function generateReport(db: AppDatabase, uid: string, missionId: string): ScoutReport {
  const mission = missionFromRow(db.get<Record<string, unknown>>(
    "SELECT * FROM scouting_missions WHERE id = ?",
    missionId,
  )!);
  const scout = db.get<Record<string, unknown>>(
    "SELECT * FROM scouting_network WHERE id = ?",
    mission.scoutid,
  );
  const zone = mission.zone;
  const pool = db.all<Record<string, unknown>>(
    `SELECT playerid, kind, name, age, position, overall, potential, nationality
     FROM market_players WHERE save_uid = ? AND kind IN ('wonderkid','free_agent')
     ORDER BY potential DESC`,
    uid,
  );
  const inZone = pool.filter((p) => nationRegion(Number(p.nationality)) === zone);
  if (inZone.length === 0) {
    return { scout: null, mission, discoveries: [] };
  }

  const knowledge = Number(scout?.knowledge ?? 1);
  const exp = Number(scout?.experience ?? 1);
  // Cuántos jugadores descubre el informe.
  const count = Math.max(3, Math.min(6, 2 + exp + Math.floor(Math.random() * 3)));
  const candidates = [...inZone].sort(() => Math.random() - 0.5).slice(0, count);

  const ts = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO scout_intel (save_uid, kind, playerid, knowledge, scoutid, scout_name,
      pot_min, pot_max, ovr_min, ovr_max, value_est, value_exact, revealed_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(save_uid, kind, playerid) DO UPDATE SET
      knowledge = MAX(scout_intel.knowledge, excluded.knowledge),
      scoutid = excluded.scoutid, scout_name = excluded.scout_name,
      updated_at = excluded.updated_at
  `);

  const discoveries: PlayerIntel[] = [];
  for (const p of candidates) {
    const overall = Number(p.overall ?? 0);
    const potential = Number(p.potential ?? 0);
    const value = estimateMarketValue(overall, potential, Number(p.age ?? 18), Number(p.position ?? 8)) ?? 0;
    let level = 1;
    if (knowledge >= 4) level = 2;
    else if (knowledge === 3) level = 1; // aún sin valor exacto

    const potMin = potential - Math.ceil(10 / Math.max(1, knowledge));
    const potMax = potential + Math.ceil(10 / Math.max(1, knowledge));
    const ovrMin = overall - Math.ceil(10 / Math.max(1, knowledge));
    const ovrMax = overall + Math.ceil(10 / Math.max(1, knowledge));

    upsert.run(
      uid,
      String(p.kind),
      Number(p.playerid),
      level,
      mission.scoutid,
      String(scout?.fullname ?? ""),
      level === 2 ? potential : potMin,
      level === 2 ? potential : potMax,
      level === 2 ? overall : ovrMin,
      level === 2 ? overall : ovrMax,
      level === 2 ? value : Math.round(value * 0.8),
      level === 2 ? value : null,
      ts,
      ts,
    );
    discoveries.push(intelFor(db, uid, String(p.kind), Number(p.playerid))!);
  }
  const scoutFull = listNetwork(db, uid).find((s) => s.id === mission.scoutid) ?? null;
  return { scout: scoutFull, mission, discoveries };
}

// ── Informe completo de un jugador (para abrir negociación) ─────────────────
export function requireFullIntel(db: AppDatabase, uid: string, kind: string, playerid: number): PlayerIntel {
  const intel = intelFor(db, uid, kind, playerid);
  if (!intel || intel.knowledge < 2) {
    throw new Error("Sin informe completo: ojea al jugador antes de negociar.");
  }
  return intel;
}
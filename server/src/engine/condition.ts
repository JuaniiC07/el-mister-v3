// Motor de condiciones dinámicas de jugadores.
//
// Maneja morale, form, fitness y sharpness como atributos calculados
// por la app (FC26 no los exporta). Los valores se actualizan por:
//   - Resultados de partidos (victoria/empate/derrota)
//   - Rendimiento individual (goles, asistencias, nota)
//   - Paso de días (fitness recovery, sharpness decay)
//   - Conferencias de prensa
//   - Hablar con el jugador (manager talk)
//
// Antes de cada partido, se exportan los valores a FC26 via comandos.
//
// v2: rachas de resultados amplifican morale, drift más realista,
//     penalización de recuperación por edad, y tracking automático
//     de winning_streak / losing_streak en careers.

import { AppDatabase } from "../db/database.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

function clamp(v: number | string | null | undefined, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

interface PlayerCondition {
  playerid: number;
  name: string;
  morale: number;
  form: number;
  fitness: number;
  sharpness: number;
  loaned_out: number;
}

function squadConditions(db: AppDatabase, uid: string, teamid: number): PlayerCondition[] {
  const rows = db.all<{
    playerid: number; name: string;
    morale: number | string; form: number | string;
    fitness: number | string; sharpness: number | string;
    loaned_out: number;
  }>(
    "SELECT playerid, name, morale, form, fitness, sharpness, loaned_out FROM players WHERE save_uid = ? AND team_id = ?",
    uid, teamid,
  );
  return rows.map((r) => ({
    playerid: r.playerid,
    name: r.name,
    morale: Number(r.morale) || 65,
    form: Number(r.form) || 50,
    fitness: Number(r.fitness) || 75,
    sharpness: Number(r.sharpness) || 50,
    loaned_out: r.loaned_out,
  }));
}

function updateCondition(
  db: AppDatabase,
  uid: string,
  playerid: number,
  field: "morale" | "form" | "fitness" | "sharpness",
  value: number,
): void {
  db.run(
    `UPDATE players SET ${field} = ? WHERE save_uid = ? AND playerid = ?`,
    Math.round(value), uid, playerid,
  );
}

function updateManyConditions(
  db: AppDatabase,
  uid: string,
  updates: Array<{ playerid: number; field: string; value: number }>,
): void {
  for (const u of updates) {
    db.run(
      `UPDATE players SET ${u.field} = ? WHERE save_uid = ? AND playerid = ?`,
      Math.round(u.value), uid, u.playerid,
    );
  }
}

// ── Match Result ─────────────────────────────────────────────────────────────

export interface MatchPlayerStats {
  playerid: number;
  played: boolean;        // ¿Jugó el partido?
  goals: number;
  assists: number;
  rating: number | null;  // 1-10 scale from stats, null si no jugó
  motm: boolean;          // Man of the match
}

/**
 * Aplica los cambios de condición tras un partido.
 * @param result - "win" | "draw" | "loss"
 * @param stats - Estadísticas individuales de cada jugador
 */
export function applyMatchResult(
  db: AppDatabase,
  uid: string,
  teamid: number,
  result: "win" | "draw" | "loss",
  stats: MatchPlayerStats[],
): void {
  const squad = squadConditions(db, uid, teamid);
  const updates: Array<{ playerid: number; field: string; value: number }> = [];

  // Calcular racha actual ANTES del partido para amplificar efectos
  const recentResults = db.all<{ result: string }>(
    `SELECT CASE
       WHEN (home_team_id = ? AND home_score > away_score) THEN 'win'
       WHEN (away_team_id = ? AND away_score > home_score) THEN 'win'
       WHEN (home_team_id = ? AND home_score = away_score) THEN 'draw'
       WHEN (away_team_id = ? AND away_score = home_score) THEN 'draw'
       ELSE 'loss'
     END as result
     FROM fixtures
     WHERE save_uid = ? AND completed = 1
       AND (home_team_id = ? OR away_team_id = ?)
     ORDER BY date DESC, time DESC LIMIT 8`,
    teamid, teamid, teamid, teamid, uid, teamid, teamid,
  );

  // Racha previa al partido actual
  let currentLosingStreak = 0;
  let currentWinningStreak = 0;
  for (const r of recentResults) {
    if (r.result === "loss") { currentLosingStreak++; }
    else break;
  }
  for (const r of recentResults) {
    if (r.result === "win") { currentWinningStreak++; }
    else break;
  }

  // Base morale change para este resultado
  let moraleBase = result === "win" ? 8 : result === "draw" ? 3 : -10;

  // Amplificación por racha de derrotas: cada 2 partidos perdidos en racha, -2 extra
  if (result === "loss" && currentLosingStreak >= 2) {
    moraleBase -= Math.min(Math.floor(currentLosingStreak / 2) * 2, 8);
  }
  // Amplificación por racha de victorias: si van 3+ ganados, las victorias valen más
  if (result === "win" && currentWinningStreak >= 2) {
    moraleBase += Math.min(Math.floor(currentWinningStreak / 2) * 2, 6);
  }

  for (const p of squad) {
    if (p.loaned_out) continue;
    const s = stats.find((st) => st.playerid === p.playerid);
    const played = s?.played ?? false;

    // ── Morale ──
    let moraleDelta = 0;
    if (played) {
      moraleDelta = moraleBase;
      if (s?.goals) moraleDelta += Math.min(s.goals * 5, 15);
      if (s?.assists) moraleDelta += Math.min(s.assists * 3, 9);
      if (s?.motm) moraleDelta += 5;
      if (s?.rating && s.rating >= 7) moraleDelta += 3;
      if (s?.rating && s.rating < 5) moraleDelta -= 3;
    } else {
      // No convocado: la penalización es mayor si el equipo sigue perdiendo
      moraleDelta = result === "loss" ? -5 : -3;
    }
    if (moraleDelta !== 0) {
      updates.push({ playerid: p.playerid, field: "morale", value: clamp(p.morale + moraleDelta, 0, 100) });
    }

    // ── Form ──
    let formDelta = 0;
    if (played) {
      if (s?.rating && s.rating >= 7) formDelta += 10;
      else if (s?.rating && s.rating >= 6) formDelta += 5;
      else if (s?.rating && s.rating < 5) formDelta -= 8;
      else formDelta += 3; // jugó sin nota destacable

      if (s?.goals) formDelta += Math.min(s.goals * 8, 16);
      if (s?.assists) formDelta += Math.min(s.assists * 5, 10);
    } else {
      formDelta = -5;
    }
    if (formDelta !== 0) {
      updates.push({ playerid: p.playerid, field: "form", value: clamp(p.form + formDelta, 0, 100) });
    }

    // ── Fitness ──
    if (played) {
      const fitnessDelta = -12;
      updates.push({ playerid: p.playerid, field: "fitness", value: clamp(p.fitness + fitnessDelta, 5, 100) });
    }

    // ── Sharpness ──
    if (played) {
      const sharpDelta = 10;
      updates.push({ playerid: p.playerid, field: "sharpness", value: clamp(p.sharpness + sharpDelta, 0, 100) });
    } else {
      const sharpDelta = -5;
      updates.push({ playerid: p.playerid, field: "sharpness", value: clamp(p.sharpness + sharpDelta, 0, 100) });
    }
  }

  // Bonus por racha ganadora de 3+ (se aplica DESPUÉS del partido recién jugado)
  const newWinStreak = result === "win" ? currentWinningStreak + 1 : 0;
  if (result === "win" && newWinStreak >= 3) {
    for (const p of squad) {
      if (p.loaned_out) continue;
      const existing = updates.find((u) => u.playerid === p.playerid && u.field === "morale");
      const current = existing ? (existing.value as number) : p.morale;
      const bonusAmt = newWinStreak >= 5 ? 8 : 5; // Rachas largas valen más
      if (existing) {
        existing.value = clamp(current + bonusAmt, 0, 100);
      } else {
        updates.push({ playerid: p.playerid, field: "morale", value: clamp(p.morale + bonusAmt, 0, 100) });
      }
    }
  }

  updateManyConditions(db, uid, updates);
}

// ── Day Tick ─────────────────────────────────────────────────────────────────

/**
 * Ajusta fitness y sharpness con el paso de días.
 * Llamar en cada simulación de días.
 *
 * v2: penalización de recuperación por edad > 32; drift de morale ampliado
 * hasta valores < 55 (no solo < 30); velocidad de drift proporcional a la distancia.
 */
export function applyDayTick(
  db: AppDatabase,
  uid: string,
  teamid: number,
  daysPassed: number,
): void {
  // Leer también la edad de los jugadores para el factor de recuperación
  const rows = db.all<{
    playerid: number; name: string;
    morale: number | string; form: number | string;
    fitness: number | string; sharpness: number | string;
    loaned_out: number;
    age: number;
  }>(
    "SELECT playerid, name, morale, form, fitness, sharpness, loaned_out, age FROM players WHERE save_uid = ? AND team_id = ?",
    uid, teamid,
  );
  const squad = rows.map((r) => ({
    playerid: r.playerid,
    name: r.name,
    morale: Number(r.morale) || 65,
    form: Number(r.form) || 50,
    fitness: Number(r.fitness) || 75,
    sharpness: Number(r.sharpness) || 50,
    loaned_out: r.loaned_out,
    age: Number(r.age) || 25,
  }));

  const updates: Array<{ playerid: number; field: string; value: number }> = [];

  for (const p of squad) {
    if (p.loaned_out) continue;

    // Fitness: recovery +3/día, reducido por edad > 32
    // Jugadores > 32: -0.5 por año por encima de 32 (mín 1.0/día)
    const agePenalty = p.age > 32 ? Math.min((p.age - 32) * 0.5, 1.5) : 0;
    const fitnessRate = Math.max(1.0, 3 - agePenalty);
    const fitnessDelta = daysPassed * fitnessRate;
    if (fitnessDelta > 0) {
      updates.push({ playerid: p.playerid, field: "fitness", value: clamp(p.fitness + fitnessDelta, 5, 100) });
    }

    // Sharpness: decay -2/día (se mantiene si entrena o juega)
    const sharpDelta = daysPassed * -2;
    if (sharpDelta < 0) {
      updates.push({ playerid: p.playerid, field: "sharpness", value: clamp(p.sharpness + sharpDelta, 0, 100) });
    }

    // Morale drift: recuperación natural hacia 55 cuando está bajo
    // - < 30: sube +2/día hacia 50
    // - 30-54: sube +1/día hacia 55 (lento pero constante)
    // - >= 55: sin drift automático (lo controlan los resultados)
    if (p.morale < 30) {
      const drift = Math.min(daysPassed * 2, 50 - p.morale);
      if (drift > 0) {
        updates.push({ playerid: p.playerid, field: "morale", value: clamp(p.morale + drift, 0, 100) });
      }
    } else if (p.morale < 55) {
      const drift = Math.min(daysPassed * 1, 55 - p.morale);
      if (drift > 0) {
        updates.push({ playerid: p.playerid, field: "morale", value: clamp(p.morale + drift, 0, 100) });
      }
    }
  }

  updateManyConditions(db, uid, updates);
}

// ── Press Conference ─────────────────────────────────────────────────────────

/**
 * Aplica efecto de conferencia de prensa en la moral del plantel.
 * @param tone - "good" (respuesta positiva) o "bad" (respuesta negativa)
 */
export function applyPressConference(
  db: AppDatabase,
  uid: string,
  teamid: number,
  tone: "good" | "bad",
): void {
  const squad = squadConditions(db, uid, teamid);
  const delta = tone === "good" ? 5 : -5;
  const updates: Array<{ playerid: number; field: string; value: number }> = [];

  for (const p of squad) {
    if (p.loaned_out) continue;
    updates.push({ playerid: p.playerid, field: "morale", value: clamp(p.morale + delta, 0, 100) });
  }

  updateManyConditions(db, uid, updates);
}

// ── Manager Talk ─────────────────────────────────────────────────────────────

/**
 * Hablar individualmente con un jugador. Sube su moral.
 */
export function applyManagerTalk(
  db: AppDatabase,
  uid: string,
  playerid: number,
): void {
  const row = db.get<{ morale: number | string }>(
    "SELECT morale FROM players WHERE save_uid = ? AND playerid = ?",
    uid, playerid,
  );
  if (!row) return;
  const currentMorale = Number(row.morale) || 65;
  const newMorale = clamp(currentMorale + 10, 0, 100);
  updateCondition(db, uid, playerid, "morale", newMorale);
}

// ── Export to FC26 ───────────────────────────────────────────────────────────

export interface ConditionCommand {
  action: string;
  payload: Record<string, unknown>;
}

/**
 * Genera comandos para exportar las condiciones actuales a FC26.
 * Agrupa todo el plantel en UN SOLO comando batch 'set_squad_conditions'
 * para evitar colas de cientos de comandos lentos.
 */
export function exportConditionsToCommands(
  db: AppDatabase,
  uid: string,
  teamid: number,
): ConditionCommand[] {
  const squad = squadConditions(db, uid, teamid);
  const conditions = squad
    .filter((p) => !p.loaned_out)
    .map((p) => ({
      playerid: p.playerid,
      morale: p.morale,
      form: p.form,
      fitness: p.fitness,
      sharpness: p.sharpness,
    }));

  if (conditions.length === 0) return [];

  return [
    {
      action: "set_squad_conditions",
      payload: { conditions },
    },
  ];
}

// ── Streak Tracking ───────────────────────────────────────────────────────────

export interface StreakResult {
  winningStreak: number;
  losingStreak: number;
  drawStreak: number;
  lastFive: Array<"win" | "draw" | "loss">;
}

/**
 * Calcula la racha actual del equipo desde los fixtures completados y la
 * persiste en la tabla careers. Llama esto después de cada sync para que
 * boardEvent() y dressingEvent() tengan datos actualizados.
 *
 * - losing_streak: partidos perdidos consecutivos más recientes
 * - winning_streak: partidos ganados consecutivos más recientes (campo nuevo)
 */
export function updateCareerStreak(
  db: AppDatabase,
  uid: string,
  teamid: number,
): StreakResult {
  const recent = db.all<{ result: "win" | "draw" | "loss" }>(
    `SELECT CASE
       WHEN (home_team_id = ? AND home_score > away_score) THEN 'win'
       WHEN (away_team_id = ? AND away_score > home_score) THEN 'win'
       WHEN (home_team_id = ? AND home_score = away_score) THEN 'draw'
       WHEN (away_team_id = ? AND away_score = home_score) THEN 'draw'
       ELSE 'loss'
     END as result
     FROM fixtures
     WHERE save_uid = ? AND completed = 1
       AND (home_team_id = ? OR away_team_id = ?)
       AND home_score IS NOT NULL AND away_score IS NOT NULL
     ORDER BY date DESC, time DESC LIMIT 10`,
    teamid, teamid, teamid, teamid, uid, teamid, teamid,
  );

  const lastFive = recent.slice(0, 5).map((r) => r.result);

  let winningStreak = 0;
  let losingStreak = 0;
  let drawStreak = 0;

  for (const r of recent) {
    if (r.result === "win") {
      if (winningStreak === 0 && losingStreak === 0 && drawStreak === 0) winningStreak = 1;
      else if (winningStreak > 0) winningStreak++;
      else break;
    } else if (r.result === "loss") {
      if (winningStreak === 0 && losingStreak === 0 && drawStreak === 0) losingStreak = 1;
      else if (losingStreak > 0) losingStreak++;
      else break;
    } else {
      if (winningStreak === 0 && losingStreak === 0 && drawStreak === 0) drawStreak = 1;
      else if (drawStreak > 0) drawStreak++;
      else break;
    }
  }

  // Persiste en careers (losing_streak ya existe; winning_streak se añade via ALTER TABLE si no existe)
  try {
    db.run("ALTER TABLE careers ADD COLUMN winning_streak INTEGER DEFAULT 0");
  } catch {
    // Ya existe — ignorar
  }

  const careerExists = db.get<{ save_uid: string }>(
    "SELECT save_uid FROM careers WHERE save_uid = ?", uid,
  );

  if (careerExists) {
    db.run(
      "UPDATE careers SET losing_streak = ?, winning_streak = ?, updated_at = ? WHERE save_uid = ?",
      losingStreak,
      winningStreak,
      new Date().toISOString(),
      uid,
    );
  }

  return { winningStreak, losingStreak, drawStreak, lastFive };
}


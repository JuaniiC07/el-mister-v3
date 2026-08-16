// Simulación de días en la app (filosofía GAFFER: FC26 solo juega partidos,
// la gestión avanza aquí). Adelanta el game_date del save día a día y regenera
// eventos (ofertas, junta, mercado, academia, vestuario, ojeadores).
// Si ocurre un evento que requiere atención o se llega al día de partido,
// la simulación se detiene inmediatamente y redirige a la pantalla correspondiente.

import { AppDatabase } from "../db/database.js";
import { AppConfig } from "../config.js";
import { generateEvents } from "./events.js";
import { tickAcademyGrowth, tickYouthMissions, tickNaturalIntake } from "./academy.js";
import { tickScouting } from "./scouting.js";
import { applyDayTick } from "./condition.js";

export interface SimDayStep {
  date: string;
  eventsGenerated: number;
  interrupted: boolean;
  interruptReason?: "offer" | "board" | "scout" | "dressing" | "youth" | "match" | "target_date";
  interruptTitle?: string;
  interruptDescription?: string;
  targetRoute?: string;
}

export interface SimResult {
  saveUid: string;
  from: string | null;
  to: string | null;
  days: number;
  events: number;
  nextMatch: string | null;
  reachedMatch: boolean;
  academyLevels: number;
  scoutReports: number;
  interrupted: boolean;
  interruptReason?: "offer" | "board" | "scout" | "dressing" | "youth" | "match" | "target_date" | "completed";
  interruptTitle?: string;
  interruptDescription?: string;
  targetRoute?: string;
  interruptedEventId?: string;
  dailyLog: SimDayStep[];
}

/** Convierte YYYYMMDD o YYYY-MM-DD (o null) a un objeto Date (local, medianoche). */
export function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const iso = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
  const compact = String(s).match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return new Date(+compact[1], +compact[2] - 1, +compact[3]);
  return null;
}

/** Convierte Date a YYYY-MM-DD (ISO, igual que el dump del bridge). */
export function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Suma días a una fecha YYYYMMDD o YYYY-MM-DD. */
export function addDays(dateStr: string, days: number): string {
  const d = parseDate(dateStr) ?? new Date();
  d.setDate(d.getDate() + days);
  return fmtDate(d);
}

/** Devuelve la fecha (YYYY-MM-DD) del próximo partido no completado, o null. */
export function nextMatchDate(db: AppDatabase, uid: string, teamid: number): string | null {
  const row = db.get<{ date: string }>(
    `SELECT date FROM fixtures
     WHERE save_uid = ? AND (home_team_id = ? OR away_team_id = ?) AND completed = 0
     ORDER BY date ASC LIMIT 1`,
    uid,
    teamid,
    teamid,
  );
  return row?.date ?? null;
}

export function currentDate(db: AppDatabase, uid: string): string | null {
  return db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)
    ?.game_date ?? null;
}

export function setDate(db: AppDatabase, uid: string, gameDate: string): void {
  db.run(
    "UPDATE saves SET game_date = ?, last_ingested = ? WHERE save_uid = ?",
    gameDate,
    new Date().toISOString(),
    uid,
  );
  db.run(
    "UPDATE careers SET game_date = ?, updated_at = ? WHERE save_uid = ?",
    gameDate,
    new Date().toISOString(),
    uid,
  );
}

/**
 * Simulación DÍA A DÍA del calendario del save activo.
 * Itera día a día ejecutando los ticks de entrenamiento, cantera, ojeadores y
 * generación de eventos. Si surge una oferta, comunicado de junta, reporte de
 * reclutamiento, novedad de cantera o se llega a la fecha del partido,
 * la simulación se interrumpe de inmediato para darle el control al mánager.
 */
export function simulateDays(
  db: AppDatabase,
  config: AppConfig,
  uid: string,
  maxDays: number,
  stopAtMatch = true,
  stopAtEvents = true,
): SimResult {
  const teamid = db.get<{ user_teamid: number | null }>(
    "SELECT user_teamid FROM saves WHERE save_uid = ?",
    uid,
  )?.user_teamid ?? null;

  const startFrom = currentDate(db, uid);
  if (!startFrom) throw new Error("El save aún no tiene game_date inicializado");

  let current = startFrom;
  const targetMatch = teamid != null ? nextMatchDate(db, uid, teamid) : null;

  const totalMax = Math.max(1, Math.min(180, Math.floor(maxDays)));
  let daysSimulated = 0;
  let totalEvents = 0;
  let totalAcademyLevels = 0;
  let totalScoutReports = 0;
  let reachedMatch = false;
  let isInterrupted = false;
  let interruptReason: SimResult["interruptReason"] = "completed";
  let interruptTitle: string | undefined;
  let interruptDescription: string | undefined;
  let targetRoute: string | undefined;
  let interruptedEventId: string | undefined;
  const dailyLog: SimDayStep[] = [];

  for (let i = 0; i < totalMax; i++) {
    const nextDate = addDays(current, 1);

    // 1. Comprobar si ya estamos en día de partido o si el siguiente día lo es
    if (stopAtMatch && targetMatch) {
      if (current === targetMatch) {
        reachedMatch = true;
        isInterrupted = true;
        interruptReason = "match";
        interruptTitle = "¡Día de Partido Oficial!";
        interruptDescription = "El equipo tiene partido hoy. Entra a configurar la formación y alineación.";
        targetRoute = "/formacion";
        break;
      }

      if (nextDate === targetMatch) {
        // Avanzamos al día del partido y paramos
        current = nextDate;
        setDate(db, uid, current);
        if (teamid != null) applyDayTick(db, uid, teamid, 1);
        const acGrowth1 = tickAcademyGrowth(db, uid, 1);
        totalAcademyLevels += acGrowth1.leveledUp;
        totalScoutReports += tickScouting(db, uid, 1).length;
        const evCount = generateEvents(db, config, uid);
        totalEvents += evCount;
        daysSimulated++;

        reachedMatch = true;
        isInterrupted = true;
        interruptReason = "match";
        interruptTitle = "¡Día de Partido Oficial!";
        interruptDescription = "El calendario ha llegado a la fecha del próximo partido.";
        targetRoute = "/formacion";

        dailyLog.push({
          date: current,
          eventsGenerated: evCount,
          interrupted: true,
          interruptReason: "match",
          interruptTitle,
          interruptDescription,
          targetRoute,
        });
        break;
      }
    }

    // 2. Avanzar el día
    current = nextDate;
    setDate(db, uid, current);
    daysSimulated++;

    // 3. Ejecutar ticks de simulación diaria
    if (teamid != null) {
      applyDayTick(db, uid, teamid, 1);
    }
    const acGrowth = tickAcademyGrowth(db, uid, 1);
    totalAcademyLevels += acGrowth.leveledUp;
    const scReports = tickScouting(db, uid, 1);
    const youthReports = tickYouthMissions(db, uid, 1);
    const naturalYouth = tickNaturalIntake(db, uid, 1);
    totalScoutReports += scReports.length + youthReports.length;

    // 4. Capturar IDs de eventos previos para detectar solo los nuevos de este día
    const prevEventIds = new Set(
      db.all<{ id: string }>("SELECT id FROM events WHERE save_uid = ?", uid).map((r) => r.id)
    );
    const evCount = generateEvents(db, config, uid);
    totalEvents += evCount;

    // 5. Analizar eventos nuevos de este día que requieran interrupción
    const newEvents = db.all<{
      id: string;
      kind: string;
      title: string;
      body: string;
      tone: string;
    }>(
      "SELECT id, kind, title, body, tone FROM events WHERE save_uid = ? AND status = 'open' ORDER BY created_at DESC",
      uid,
    ).filter((e) => !prevEventIds.has(e.id));

    let dayInterrupted = false;
    let dayReason: SimDayStep["interruptReason"];
    let dayTitle: string | undefined;
    let dayDesc: string | undefined;
    let dayRoute: string | undefined;

    // A. Oferta de traspaso / cesión entrante
    const offerEv = newEvents.find((e) => e.kind === "offer");
    if (offerEv && stopAtEvents) {
      dayInterrupted = true;
      dayReason = "offer";
      dayTitle = offerEv.title;
      dayDesc = offerEv.body;
      dayRoute = "/inbox";
      interruptedEventId = offerEv.id;
    }
    // B. Misión de ojeo completada o informe de reclutadores
    else if ((scReports.length > 0 || youthReports.length > 0 || newEvents.some((e) => e.kind === "scout")) && stopAtEvents) {
      const scEv = newEvents.find((e) => e.kind === "scout");
      dayInterrupted = true;
      dayReason = "scout";
      dayTitle = scEv?.title ?? (youthReports.length > 0 ? "📋 ¡Informe de Cantera Completado!" : "🔍 Informe de Ojeadores");
      dayDesc = scEv?.body ?? "Tu ojeador ha completado la misión de cantera y hay jóvenes promesas para evaluar.";
      dayRoute = youthReports.length > 0 ? "/youth" : "/inbox";
      if (scEv) interruptedEventId = scEv.id;
    }
    // C. Nueva promesa o novedad en cantera
    else if ((naturalYouth || newEvents.some((e) => e.kind === "youth")) && stopAtEvents) {
      const yEv = newEvents.find((e) => e.kind === "youth");
      dayInterrupted = true;
      dayReason = "youth";
      dayTitle = yEv?.title ?? "🌟 Nueva Promesa en la Cantera Local";
      dayDesc = yEv?.body ?? "Se ha incorporado una joven promesa a la cantera.";
      dayRoute = "/youth";
      if (yEv) interruptedEventId = yEv.id;
    }
    // D. Noticia urgente de la Junta Directiva
    else if (newEvents.some((e) => e.kind === "board") && stopAtEvents) {
      const bEv = newEvents.find((e) => e.kind === "board")!;
      dayInterrupted = true;
      dayReason = "board";
      dayTitle = bEv.title;
      dayDesc = bEv.body;
      dayRoute = "/inbox";
      interruptedEventId = bEv.id;
    }
    // D. Asunto de Vestuario / Descontento
    else if (newEvents.some((e) => e.kind === "dressing") && stopAtEvents) {
      const dEv = newEvents.find((e) => e.kind === "dressing")!;
      dayInterrupted = true;
      dayReason = "dressing";
      dayTitle = dEv.title;
      dayDesc = dEv.body;
      dayRoute = "/inbox";
      interruptedEventId = dEv.id;
    }
    // E. Progresión destacada en la Cantera o Cambio de Posición
    else if ((acGrowth.leveledUp > 0 || acGrowth.posCompleted > 0) && stopAtEvents) {
      dayInterrupted = true;
      dayReason = "youth";
      dayTitle = acGrowth.posCompleted > 0 ? "¡Reentrenamiento Completado en Cantera!" : "Novedades en la Cantera";
      dayDesc = acGrowth.posCompleted > 0 ? "Un canterano ha completado su adaptación a la nueva posición." : "Uno o más juveniles han completado una fase de desarrollo formativo.";
      dayRoute = "/youth";
    }

    dailyLog.push({
      date: current,
      eventsGenerated: evCount,
      interrupted: dayInterrupted,
      interruptReason: dayReason,
      interruptTitle: dayTitle,
      interruptDescription: dayDesc,
      targetRoute: dayRoute,
    });

    if (dayInterrupted) {
      isInterrupted = true;
      interruptReason = dayReason;
      interruptTitle = dayTitle;
      interruptDescription = dayDesc;
      targetRoute = dayRoute;
      break;
    }
  }

  return {
    saveUid: uid,
    from: startFrom,
    to: current,
    days: daysSimulated,
    events: totalEvents,
    nextMatch: targetMatch,
    reachedMatch,
    academyLevels: totalAcademyLevels,
    scoutReports: totalScoutReports,
    interrupted: isInterrupted,
    interruptReason,
    interruptTitle,
    interruptDescription,
    targetRoute,
    interruptedEventId,
    dailyLog,
  };
}

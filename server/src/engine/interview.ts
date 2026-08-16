// Entrevista post-partido: genera preguntas basadas en el resultado del partido.
// Cada respuesta tiene un efecto en la moral del plantel.
// La entrevista se guarda en match_interviews para no repetirla.

import crypto from "node:crypto";
import { AppDatabase } from "../db/database.js";
import { applyPressConference, applyManagerTalk } from "./condition.js";

// ── Types ────────────────────────────────────────────────────────────────────

export interface InterviewOption {
  id: string;
  label: string;
  tone: "positive" | "neutral" | "negative";
  morale_delta: number;         // efecto en moral del plantel (+/-)
  board_delta: number;          // efecto en confianza de la directiva
}

export interface InterviewQuestion {
  id: string;
  question: string;
  options: InterviewOption[];
}

export interface MatchInterview {
  fixture_date: string;
  home_team: string;
  away_team: string;
  my_score: number;
  rival_score: number;
  result: "win" | "draw" | "loss";
  comp: string | null;
  questions: InterviewQuestion[];
}

// ── Question Banks ───────────────────────────────────────────────────────────

const WIN_QUESTIONS: InterviewQuestion[] = [
  {
    id: "win_how",
    question: "Gran victoria hoy. ¿Cómo valoras la actuación del equipo?",
    options: [
      { id: "dominant", label: "Fue una clase magistral. Dominamos de principio a fin.", tone: "positive", morale_delta: 5, board_delta: 3 },
      { id: "solid", label: "Equipo sólido. Cumplimos el plan a la perfección.", tone: "neutral", morale_delta: 3, board_delta: 2 },
      { id: "lucky", label: "Ganamos, pero tuvimos suerte. Hay cosas que mejorar.", tone: "negative", morale_delta: -2, board_delta: -1 },
    ],
  },
  {
    id: "win_goals",
    question: "¿Qué partido de los goleadores?",
    options: [
      { id: "stars", label: "Son estrellas. Cada gol fue una obra de arte.", tone: "positive", morale_delta: 8, board_delta: 2 },
      { id: "team_effort", label: "Fue trabajo de todo el equipo. Los mediocampistas crearon todo.", tone: "neutral", morale_delta: 4, board_delta: 1 },
      { id: "focus_defense", label: "Lo importante es que no nos marcaron. La defensa fue clave.", tone: "neutral", morale_delta: 2, board_delta: 1 },
    ],
  },
  {
    id: "win_next",
    question: "¿Crees que este resultado te da impulso para la próxima fecha?",
    options: [
      { id: "momentum", label: "Estamos en racha. Nadie nos para.", tone: "positive", morale_delta: 5, board_delta: 3 },
      { id: "one_game", label: "Un partido a la vez. Ya pensamos en el siguiente.", tone: "neutral", morale_delta: 2, board_delta: 1 },
      { id: "cautious", label: "No me adelanto. La temporada es larga.", tone: "negative", morale_delta: 0, board_delta: 0 },
    ],
  },
];

const DRAW_QUESTIONS: InterviewQuestion[] = [
  {
    id: "draw_feelings",
    question: "Empate hoy. ¿Qué sensación te queda?",
    options: [
      { id: "unlucky", label: "Pudimos ganar. Nos faltó definir.", tone: "positive", morale_delta: 2, board_delta: 1 },
      { id: "fair", label: "Empate justo. El rival también jugó bien.", tone: "neutral", morale_delta: 0, board_delta: 0 },
      { id: "disappointed", label: "Muy decepcionado. Dos puntos perdidos.", tone: "negative", morale_delta: -5, board_delta: -2 },
    ],
  },
  {
    id: "draw_improve",
    question: "¿Qué crees que falta para convertir esos empates en victorias?",
    options: [
      { id: "finishing", label: "La definición. Necesitamos más gol.", tone: "neutral", morale_delta: -2, board_delta: 0 },
      { id: "mentality", label: "Mentalidad ganadora. Hay que ser más agresivos.", tone: "negative", morale_delta: -3, board_delta: -1 },
      { id: "trust", label: "Confianza en el proyecto. Los resultados van a llegar.", tone: "positive", morale_delta: 4, board_delta: 2 },
    ],
  },
];

const LOSS_QUESTIONS: InterviewQuestion[] = [
  {
    id: "loss_what_happened",
    question: "Derrota hoy. ¿Qué pasó?",
    options: [
      { id: "bad_day", label: "Mal día. No fue nuestro partido.", tone: "neutral", morale_delta: -3, board_delta: -1 },
      { id: "outplayed", label: "El rival fue superior. Hay que reconocerlo.", tone: "negative", morale_delta: -8, board_delta: -3 },
      { id: "referee", label: "Decisiones arbitrales que nos perjudicaron.", tone: "positive", morale_delta: 2, board_delta: -2 },
    ],
  },
  {
    id: "loss_changes",
    question: "¿Cambiarías algo del planteamiento para el próximo partido?",
    options: [
      { id: "keep_plan", label: "No. El plan está bien, faltó ejecución.", tone: "positive", morale_delta: 5, board_delta: 2 },
      { id: "adjust", label: "Sí, voy a ajustar algunas cosas tácticas.", tone: "neutral", morale_delta: 0, board_delta: 1 },
      { id: "overhaul", label: "Hay que cambiar algo grande. No estamos funcionando.", tone: "negative", morale_delta: -5, board_delta: -3 },
    ],
  },
  {
    id: "loss_response",
    question: "¿Cómo vas a levantar al equipo después de esta derrota?",
    options: [
      { id: "talk", label: "Hablaré con cada jugador. Hay que ser unidos.", tone: "positive", morale_delta: 8, board_delta: 2 },
      { id: "training", label: "Entrenamiento duro esta semana. Sin excusas.", tone: "neutral", morale_delta: 2, board_delta: 1 },
      { id: "give_space", label: "Les daré espacio. Necesitan procesar la derrota.", tone: "negative", morale_delta: -2, board_delta: 0 },
    ],
  },
];

// ── Generator ────────────────────────────────────────────────────────────────

function pickQuestions(result: "win" | "draw" | "loss", count: number): InterviewQuestion[] {
  const bank = result === "win" ? WIN_QUESTIONS : result === "draw" ? DRAW_QUESTIONS : LOSS_QUESTIONS;
  // Shuffle and pick `count` questions
  const shuffled = [...bank].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, shuffled.length));
}

// ── API ──────────────────────────────────────────────────────────────────────

/**
 * Genera una entrevista post-partido y la guarda en la DB.
 * Llamar después de detectar un partido completado en el ingest.
 */
export function generateInterview(
  db: AppDatabase,
  uid: string,
  fixture: {
    date: string;
    home_team_id: number;
    away_team_id: number;
    home_team: string;
    away_team: string;
    home_score: number;
    away_score: number;
    comp: string | null;
  },
  userTeamid: number,
): MatchInterview | null {
  // Check if interview already exists
  const existing = db.get<{ save_uid: string }>(
    "SELECT save_uid FROM match_interviews WHERE save_uid = ? AND fixture_date = ? AND home_team_id = ? AND away_team_id = ?",
    uid, fixture.date, fixture.home_team_id, fixture.away_team_id,
  );
  if (existing) return null;

  const isHome = fixture.home_team_id === userTeamid;
  const myScore = isHome ? fixture.home_score : fixture.away_score;
  const rivalScore = isHome ? fixture.away_score : fixture.home_score;
  const result = myScore > rivalScore ? "win" : myScore < rivalScore ? "loss" : "draw";
  const rivalName = isHome ? fixture.away_team : fixture.home_team;

  // 2-3 questions per interview
  const questionCount = result === "loss" ? 3 : 2;
  const questions = pickQuestions(result, questionCount);

  // Save to DB
  db.run(
    `INSERT INTO match_interviews (save_uid, fixture_date, home_team_id, away_team_id, result, my_score, rival_score, rival_name, comp, questions)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    uid, fixture.date, fixture.home_team_id, fixture.away_team_id,
    result, myScore, rivalScore, rivalName, fixture.comp,
    JSON.stringify(questions),
  );

  return {
    fixture_date: fixture.date,
    home_team: fixture.home_team,
    away_team: fixture.away_team,
    my_score: myScore,
    rival_score: rivalScore,
    result,
    comp: fixture.comp,
    questions,
  };
}

/**
 * Responde una pregunta de la entrevista.
 * Aplica el efecto en moral del plantel y confianza de la directiva.
 */
export function answerInterview(
  db: AppDatabase,
  uid: string,
  fixtureDate: string,
  homeTeamId: number,
  awayTeamId: number,
  questionId: string,
  optionId: string,
): { question: InterviewQuestion; option: InterviewOption; teamid: number } {
  const interview = db.get<{ questions: string; result: string }>(
    "SELECT questions, result FROM match_interviews WHERE save_uid = ? AND fixture_date = ? AND home_team_id = ? AND away_team_id = ?",
    uid, fixtureDate, homeTeamId, awayTeamId,
  );
  if (!interview) throw new Error("entrevista no encontrada");

  const questions = JSON.parse(interview.questions) as InterviewQuestion[];
  const question = questions.find((q) => q.id === questionId);
  if (!question) throw new Error("pregunta no encontrada");

  const option = question.options.find((o) => o.id === optionId);
  if (!option) throw new Error("opción no encontrada");

  const teamid = db.get<{ user_teamid: number | null }>(
    "SELECT user_teamid FROM saves WHERE save_uid = ?", uid,
  )?.user_teamid;
  if (!teamid) throw new Error("no hay teamid");

  // Apply morale effect to squad
  if (option.morale_delta > 0) {
    // Positive: boost entire squad morale
    const squad = db.all<{ playerid: number }>(
      "SELECT playerid FROM players WHERE save_uid = ? AND team_id = ? AND loaned_out = 0",
      uid, teamid,
    );
    for (const p of squad) {
      const row = db.get<{ morale: number | string }>(
        "SELECT morale FROM players WHERE save_uid = ? AND playerid = ?", uid, p.playerid,
      );
      const current = Number(row?.morale) || 65;
      const newVal = Math.max(0, Math.min(100, Math.round(current + option.morale_delta)));
      db.run("UPDATE players SET morale = ? WHERE save_uid = ? AND playerid = ?", newVal, uid, p.playerid);
    }
  } else if (option.morale_delta < 0) {
    // Negative: drop entire squad morale
    const squad = db.all<{ playerid: number }>(
      "SELECT playerid FROM players WHERE save_uid = ? AND team_id = ? AND loaned_out = 0",
      uid, teamid,
    );
    for (const p of squad) {
      const row = db.get<{ morale: number | string }>(
        "SELECT morale FROM players WHERE save_uid = ? AND playerid = ?", uid, p.playerid,
      );
      const current = Number(row?.morale) || 65;
      const newVal = Math.max(0, Math.min(100, Math.round(current + option.morale_delta)));
      db.run("UPDATE players SET morale = ? WHERE save_uid = ? AND playerid = ?", newVal, uid, p.playerid);
    }
  }

  // Apply board confidence effect
  if (option.board_delta !== 0) {
    db.run(
      `UPDATE careers SET board_confidence = MAX(0, MIN(100, COALESCE(board_confidence, 50) + ?)),
       updated_at = ? WHERE save_uid = ?`,
      option.board_delta, new Date().toISOString(), uid,
    );
  }

  // Mark interview as answered
  db.run(
    "UPDATE match_interviews SET answered = 1, answered_at = ? WHERE save_uid = ? AND fixture_date = ? AND home_team_id = ? AND away_team_id = ?",
    new Date().toISOString(), uid, fixtureDate, homeTeamId, awayTeamId,
  );

  return { question, option, teamid };
}

/**
 * Obtiene la entrevista pendiente más reciente (no respondida).
 */
export function getPendingInterview(
  db: AppDatabase,
  uid: string,
): (MatchInterview & { home_team_id: number; away_team_id: number }) | null {
  const row = db.get<{
    fixture_date: string; home_team_id: number; away_team_id: number;
    my_score: number; rival_score: number; rival_name: string; comp: string;
    questions: string; result: string;
  }>(
    "SELECT fixture_date, home_team_id, away_team_id, my_score, rival_score, rival_name, comp, questions, result FROM match_interviews WHERE save_uid = ? AND answered = 0 ORDER BY fixture_date DESC LIMIT 1",
    uid,
  );
  if (!row) return null;

  return {
    fixture_date: row.fixture_date,
    home_team: "",
    away_team: row.rival_name ?? "",
    home_team_id: row.home_team_id,
    away_team_id: row.away_team_id,
    my_score: row.my_score,
    rival_score: row.rival_score,
    result: row.result as "win" | "draw" | "loss",
    comp: row.comp,
    questions: JSON.parse(row.questions) as InterviewQuestion[],
  };
}

import type { AppDatabase } from "../db/database.js";
import type { CommandQueue } from "../commands/queue.js";

// ── Tipos y sesiones de entrenamiento (Estilo FM24) ─────────────────────────

export type TrainingSessionKey =
  | "rest"
  | "recovery"
  | "team_bonding"
  | "match_review"
  | "overall"
  | "outfield"
  | "physical"
  | "possession"
  | "transition_press"
  | "transition_rest"
  | "attacking_patient"
  | "ground_defence"
  | "aerial_defence"
  | "defensive_shape"
  | "chance_conversion"
  | "attacking_overlap"
  | "set_pieces"
  | "match_tactics"
  | "match_focus"
  | "match";

export interface SessionImpactDef {
  key: TrainingSessionKey;
  name: string;
  category: "general" | "tactical" | "physical" | "defending" | "attacking" | "recovery" | "match";
  description: string;
  badgeColor: string; // Tailwind class
  injuryRisk: number; // -3 (mínimo) a +4 (alto)
  conditionDelta: number; // +4 a -5
  fatigueDelta: number; // -6 a +6
  sharpnessDelta: number; // +0 a +5
  moraleDelta: number; // -1 a +3
  cohesionDelta: number; // 0 a +3
  unitLoads: {
    gk: number; // 0 a 100
    def: number;
    mid: number;
    att: number;
  };
  primaryAttrs: string[];
}

export const SESSION_CATALOG: Record<TrainingSessionKey, SessionImpactDef> = {
  possession: {
    key: "possession",
    name: "Posesión y Control",
    category: "tactical",
    description: "Rondos de alta velocidad, juego de posición y conservación del balón bajo presión.",
    badgeColor: "bg-blue-500/20 text-blue-300 border-blue-500/30",
    injuryRisk: 1,
    conditionDelta: -1,
    fatigueDelta: 2,
    sharpnessDelta: 3,
    moraleDelta: 1,
    cohesionDelta: 2,
    unitLoads: { gk: 30, def: 75, mid: 95, att: 70 },
    primaryAttrs: ["shortpassing", "ballcontrol", "vision", "reactions"],
  },
  transition_press: {
    key: "transition_press",
    name: "Transición - Presión",
    category: "tactical",
    description: "Presión coordinada tras pérdida y repliegue intensivo.",
    badgeColor: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
    injuryRisk: 2,
    conditionDelta: -2,
    fatigueDelta: 3,
    sharpnessDelta: 4,
    moraleDelta: 0,
    cohesionDelta: 3,
    unitLoads: { gk: 20, def: 85, mid: 90, att: 80 },
    primaryAttrs: ["stamina", "interceptions", "aggression", "defensiveawareness"],
  },
  transition_rest: {
    key: "transition_rest",
    name: "Transición Defensiva",
    category: "tactical",
    description: "Temporización y organización de líneas ante contragolpes.",
    badgeColor: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
    injuryRisk: 1,
    conditionDelta: -1,
    fatigueDelta: 2,
    sharpnessDelta: 2,
    moraleDelta: 0,
    cohesionDelta: 2,
    unitLoads: { gk: 40, def: 90, mid: 70, att: 40 },
    primaryAttrs: ["defensiveawareness", "standingtackle", "interceptions"],
  },
  attacking_patient: {
    key: "attacking_patient",
    name: "Ataque Paciente",
    category: "attacking",
    description: "Búsqueda de espacios entre líneas y circulación paciente en campo rival.",
    badgeColor: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    injuryRisk: 1,
    conditionDelta: -1,
    fatigueDelta: 2,
    sharpnessDelta: 3,
    moraleDelta: 1,
    cohesionDelta: 2,
    unitLoads: { gk: 15, def: 50, mid: 90, att: 90 },
    primaryAttrs: ["shortpassing", "vision", "ballcontrol", "longpassing"],
  },
  attacking_overlap: {
    key: "attacking_overlap",
    name: "Desdoblamientos Ofensivos",
    category: "attacking",
    description: "Llegadas desde segunda línea y centros al área.",
    badgeColor: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    injuryRisk: 2,
    conditionDelta: -2,
    fatigueDelta: 3,
    sharpnessDelta: 3,
    moraleDelta: 1,
    cohesionDelta: 2,
    unitLoads: { gk: 10, def: 70, mid: 85, att: 90 },
    primaryAttrs: ["crossing", "sprintspeed", "acceleration", "stamina"],
  },
  chance_conversion: {
    key: "chance_conversion",
    name: "Conversión y Remate",
    category: "attacking",
    description: "Definición mano a mano, golpeo de volea y finalización en el área.",
    badgeColor: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    injuryRisk: 1,
    conditionDelta: -1,
    fatigueDelta: 2,
    sharpnessDelta: 4,
    moraleDelta: 2,
    cohesionDelta: 1,
    unitLoads: { gk: 60, def: 30, mid: 70, att: 100 },
    primaryAttrs: ["finishing", "shotpower", "volleys", "longshots"],
  },
  ground_defence: {
    key: "ground_defence",
    name: "Defensa Terrestre",
    category: "defending",
    description: "Entradas rasas, 1 vs 1 defensivo y coberturas.",
    badgeColor: "bg-purple-500/20 text-purple-300 border-purple-500/30",
    injuryRisk: 2,
    conditionDelta: -1,
    fatigueDelta: 2,
    sharpnessDelta: 3,
    moraleDelta: 0,
    cohesionDelta: 2,
    unitLoads: { gk: 50, def: 95, mid: 60, att: 25 },
    primaryAttrs: ["standingtackle", "slidingtackle", "defensiveawareness"],
  },
  aerial_defence: {
    key: "aerial_defence",
    name: "Defensa Aérea",
    category: "defending",
    description: "Despejes aéreos, duelo en salto y balones colgados.",
    badgeColor: "bg-purple-500/20 text-purple-300 border-purple-500/30",
    injuryRisk: 2,
    conditionDelta: -2,
    fatigueDelta: 3,
    sharpnessDelta: 3,
    moraleDelta: 0,
    cohesionDelta: 2,
    unitLoads: { gk: 70, def: 95, mid: 50, att: 30 },
    primaryAttrs: ["headingaccuracy", "jumping", "strength"],
  },
  defensive_shape: {
    key: "defensive_shape",
    name: "Bloque y Basculación",
    category: "defending",
    description: "Mantenimiento de distancias entre líneas y repliegue en bloque medio.",
    badgeColor: "bg-purple-500/20 text-purple-300 border-purple-500/30",
    injuryRisk: 1,
    conditionDelta: -1,
    fatigueDelta: 2,
    sharpnessDelta: 2,
    moraleDelta: 0,
    cohesionDelta: 3,
    unitLoads: { gk: 40, def: 90, mid: 75, att: 50 },
    primaryAttrs: ["defensiveawareness", "interceptions", "balance"],
  },
  set_pieces: {
    key: "set_pieces",
    name: "Jugadas a Balón Parado",
    category: "tactical",
    description: "Córners ofensivos y defensivos, faltas directas y penaltis.",
    badgeColor: "bg-pink-500/20 text-pink-300 border-pink-500/30",
    injuryRisk: 0,
    conditionDelta: 0,
    fatigueDelta: 1,
    sharpnessDelta: 2,
    moraleDelta: 1,
    cohesionDelta: 2,
    unitLoads: { gk: 60, def: 70, mid: 70, att: 70 },
    primaryAttrs: ["freekickaccuracy", "curve", "headingaccuracy", "penalties"],
  },
  match_tactics: {
    key: "match_tactics",
    name: "Táctica de Partido",
    category: "tactical",
    description: "Preparación del plan de partido y ajustes frente al rival.",
    badgeColor: "bg-cyan-500/20 text-cyan-300 border-cyan-500/30",
    injuryRisk: 0,
    conditionDelta: 0,
    fatigueDelta: 1,
    sharpnessDelta: 4,
    moraleDelta: 1,
    cohesionDelta: 4,
    unitLoads: { gk: 60, def: 85, mid: 85, att: 85 },
    primaryAttrs: ["vision", "reactions", "composure"],
  },
  match_focus: {
    key: "match_focus",
    name: "Activación Previa",
    category: "tactical",
    description: "Activación neuromuscular y concentración máxima antes del encuentro.",
    badgeColor: "bg-cyan-500/20 text-cyan-300 border-cyan-500/30",
    injuryRisk: 1,
    conditionDelta: 0,
    fatigueDelta: 1,
    sharpnessDelta: 4,
    moraleDelta: 1,
    cohesionDelta: 2,
    unitLoads: { gk: 70, def: 75, mid: 75, att: 75 },
    primaryAttrs: ["acceleration", "reactions"],
  },
  overall: {
    key: "overall",
    name: "General / Integrado",
    category: "general",
    description: "Fútbol en espacio reducido, ritmo global y puesta a punto.",
    badgeColor: "bg-sky-500/20 text-sky-300 border-sky-500/30",
    injuryRisk: 2,
    conditionDelta: -1,
    fatigueDelta: 3,
    sharpnessDelta: 3,
    moraleDelta: 1,
    cohesionDelta: 2,
    unitLoads: { gk: 60, def: 70, mid: 70, att: 70 },
    primaryAttrs: ["shortpassing", "dribbling", "stamina"],
  },
  outfield: {
    key: "outfield",
    name: "Jugadores de Campo",
    category: "general",
    description: "Trabajo técnico-táctico específico para defensores, centrocampistas y delanteros.",
    badgeColor: "bg-sky-500/20 text-sky-300 border-sky-500/30",
    injuryRisk: 2,
    conditionDelta: -1,
    fatigueDelta: 3,
    sharpnessDelta: 3,
    moraleDelta: 0,
    cohesionDelta: 2,
    unitLoads: { gk: 20, def: 80, mid: 85, att: 85 },
    primaryAttrs: ["ballcontrol", "dribbling", "shortpassing"],
  },
  physical: {
    key: "physical",
    name: "Carga Física y Resistencia",
    category: "physical",
    description: "Circuitos de potencia, series de velocidad y capacidad aeróbica.",
    badgeColor: "bg-red-500/20 text-red-300 border-red-500/30",
    injuryRisk: 4,
    conditionDelta: -3,
    fatigueDelta: 5,
    sharpnessDelta: 2,
    moraleDelta: -1,
    cohesionDelta: 1,
    unitLoads: { gk: 50, def: 90, mid: 95, att: 90 },
    primaryAttrs: ["stamina", "sprintspeed", "acceleration", "strength"],
  },
  recovery: {
    key: "recovery",
    name: "Recuperación Activa",
    category: "recovery",
    description: "Hidroterapia, estiramientos, rodillo y trote regenerativo.",
    badgeColor: "bg-teal-500/20 text-teal-300 border-teal-500/30",
    injuryRisk: -2,
    conditionDelta: 3,
    fatigueDelta: -4,
    sharpnessDelta: 0,
    moraleDelta: 1,
    cohesionDelta: 1,
    unitLoads: { gk: 30, def: 30, mid: 30, att: 30 },
    primaryAttrs: [],
  },
  team_bonding: {
    key: "team_bonding",
    name: "Cohesión de Equipo",
    category: "recovery",
    description: "Actividad grupal, comida de equipo y dinámicas de grupo.",
    badgeColor: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    injuryRisk: -3,
    conditionDelta: 2,
    fatigueDelta: -3,
    sharpnessDelta: 0,
    moraleDelta: 4,
    cohesionDelta: 5,
    unitLoads: { gk: 20, def: 20, mid: 20, att: 20 },
    primaryAttrs: [],
  },
  match_review: {
    key: "match_review",
    name: "Análisis de Vídeo",
    category: "tactical",
    description: "Sesión en sala de prensa analizando aciertos y errores del último partido.",
    badgeColor: "bg-cyan-500/20 text-cyan-300 border-cyan-500/30",
    injuryRisk: -3,
    conditionDelta: 1,
    fatigueDelta: -2,
    sharpnessDelta: 1,
    moraleDelta: 1,
    cohesionDelta: 3,
    unitLoads: { gk: 20, def: 20, mid: 20, att: 20 },
    primaryAttrs: ["vision", "composure"],
  },
  rest: {
    key: "rest",
    name: "Descanso Total",
    category: "recovery",
    description: "Día libre sin actividad física para desconexión y descanso.",
    badgeColor: "bg-slate-700/50 text-slate-300 border-slate-600/30",
    injuryRisk: -3,
    conditionDelta: 4,
    fatigueDelta: -6,
    sharpnessDelta: -1,
    moraleDelta: 2,
    cohesionDelta: 0,
    unitLoads: { gk: 0, def: 0, mid: 0, att: 0 },
    primaryAttrs: [],
  },
  match: {
    key: "match",
    name: "Partido Oficial",
    category: "match",
    description: "Competición oficial de 90 minutos.",
    badgeColor: "bg-accent/20 text-accent border-accent/40",
    injuryRisk: 3,
    conditionDelta: -5,
    fatigueDelta: 6,
    sharpnessDelta: 6,
    moraleDelta: 2,
    cohesionDelta: 3,
    unitLoads: { gk: 90, def: 100, mid: 100, att: 100 },
    primaryAttrs: [],
  },
};

export interface DaySchedule {
  s1: TrainingSessionKey;
  s2: TrainingSessionKey;
  es: TrainingSessionKey;
}

export interface WeekSchedule {
  mon: DaySchedule;
  tue: DaySchedule;
  wed: DaySchedule;
  thu: DaySchedule;
  fri: DaySchedule;
  sat: DaySchedule;
  sun: DaySchedule;
}

export interface TrainingPreset {
  key: string;
  name: string;
  description: string;
  week: WeekSchedule;
}

export const TRAINING_PRESETS: TrainingPreset[] = [
  {
    key: "mikes_best",
    name: "Mike's Schedule (Posesión e Intensidad Táctica)",
    description: "El esquema optimizado de FM24: alta posesión, transiciones y cohesión con control del riesgo de lesión.",
    week: {
      mon: { s1: "possession", s2: "transition_press", es: "attacking_overlap" },
      tue: { s1: "overall", s2: "aerial_defence", es: "recovery" },
      wed: { s1: "overall", s2: "attacking_patient", es: "chance_conversion" },
      thu: { s1: "overall", s2: "ground_defence", es: "recovery" },
      fri: { s1: "set_pieces", s2: "match_tactics", es: "match_focus" },
      sat: { s1: "rest", s2: "match", es: "rest" },
      sun: { s1: "recovery", s2: "match_review", es: "team_bonding" },
    },
  },
  {
    key: "balanced_1_match",
    name: "Equilibrado (1 partido semanal)",
    description: "Plan estándar con balance entre físico, táctica y recuperación para semanas de un solo encuentro.",
    week: {
      mon: { s1: "physical", s2: "outfield", es: "set_pieces" },
      tue: { s1: "defensive_shape", s2: "attacking_patient", es: "rest" },
      wed: { s1: "possession", s2: "match_tactics", es: "rest" },
      thu: { s1: "outfield", s2: "aerial_defence", es: "rest" },
      fri: { s1: "overall", s2: "rest", es: "match_focus" },
      sat: { s1: "rest", s2: "match", es: "rest" },
      sun: { s1: "recovery", s2: "rest", es: "rest" },
    },
  },
  {
    key: "preseason_fitness",
    name: "Pretemporada Física y Potencia",
    description: "Máxima carga aeróbica y de fuerza para elevar la condición de cara al inicio de temporada.",
    week: {
      mon: { s1: "physical", s2: "physical", es: "recovery" },
      tue: { s1: "outfield", s2: "overall", es: "rest" },
      wed: { s1: "physical", s2: "possession", es: "recovery" },
      thu: { s1: "ground_defence", s2: "chance_conversion", es: "rest" },
      fri: { s1: "match_tactics", s2: "team_bonding", es: "rest" },
      sat: { s1: "rest", s2: "match", es: "rest" },
      sun: { s1: "recovery", s2: "rest", es: "rest" },
    },
  },
  {
    key: "defensive_wall",
    name: "Solidez y Presión Defensiva",
    description: "Enfocado en achique de espacios, juego aéreo y rigor posicional ante rivales duros.",
    week: {
      mon: { s1: "defensive_shape", s2: "ground_defence", es: "recovery" },
      tue: { s1: "aerial_defence", s2: "transition_rest", es: "rest" },
      wed: { s1: "possession", s2: "defensive_shape", es: "set_pieces" },
      thu: { s1: "transition_press", s2: "ground_defence", es: "recovery" },
      fri: { s1: "match_tactics", s2: "match_focus", es: "rest" },
      sat: { s1: "rest", s2: "match", es: "rest" },
      sun: { s1: "recovery", s2: "match_review", es: "team_bonding" },
    },
  },
  {
    key: "recovery_light",
    name: "Gestión de Fatiga y Recuperación",
    description: "Baja exigencia física para semanas con calendario comprimido o plantilla con sobrecarga.",
    week: {
      mon: { s1: "recovery", s2: "rest", es: "rest" },
      tue: { s1: "match_review", s2: "possession", es: "recovery" },
      wed: { s1: "set_pieces", s2: "team_bonding", es: "rest" },
      thu: { s1: "match_tactics", s2: "recovery", es: "rest" },
      fri: { s1: "match_focus", s2: "rest", es: "rest" },
      sat: { s1: "rest", s2: "match", es: "rest" },
      sun: { s1: "recovery", s2: "rest", es: "rest" },
    },
  },
];

// ── Planes de Desarrollo de Jugadores (EA FC / FM Style) ───────────────────

export interface DevelopmentPlanDef {
  key: string;
  name: string;
  description: string;
  positionCategory: "GK" | "DEF" | "LAT" | "MED" | "EXT" | "DEL";
  targetAttrs: string[];
  growthMultiplier: number;
}

export const DEVELOPMENT_PLANS: Record<string, DevelopmentPlanDef> = {
  // PORTEROS
  gk_balanced: {
    key: "gk_balanced",
    name: "Portero Equilibrado",
    description: "Desarrollo armónico de reflejos, paradas, juego aéreo y colocación.",
    positionCategory: "GK",
    targetAttrs: ["gkhandling", "gkreflexes", "gkpositioning", "reactions"],
    growthMultiplier: 1.0,
  },
  gk_sweeper: {
    key: "gk_sweeper",
    name: "Portero Líbero",
    description: "Potencia el juego con los pies, pase largo, visión y velocidad de salida.",
    positionCategory: "GK",
    targetAttrs: ["longpassing", "shortpassing", "vision", "acceleration", "ballcontrol"],
    growthMultiplier: 1.1,
  },
  gk_shotstopper: {
    key: "gk_shotstopper",
    name: "Paragolpes / Reflejos",
    description: "Especialista en mano a mano, reflejos bajo palos y estirada.",
    positionCategory: "GK",
    targetAttrs: ["gkreflexes", "gkdiving", "reactions", "agility"],
    growthMultiplier: 1.1,
  },

  // DEFENSAS CENTRALES
  cb_balanced: {
    key: "cb_balanced",
    name: "Defensa Central Equilibrado",
    description: "Rendimiento completo en robo, salto, marcaje y colocación.",
    positionCategory: "DEF",
    targetAttrs: ["standingtackle", "defensiveawareness", "jumping", "strength"],
    growthMultiplier: 1.0,
  },
  cb_ball_playing: {
    key: "cb_ball_playing",
    name: "Defensa con Salida de Balón",
    description: "Foco en visión de juego, pase corto/largo, compostura y control orientado.",
    positionCategory: "DEF",
    targetAttrs: ["shortpassing", "longpassing", "vision", "composure", "ballcontrol"],
    growthMultiplier: 1.15,
  },
  cb_stopper: {
    key: "cb_stopper",
    name: "Tapón / Marcador Férreo",
    description: "Prioriza anticipación, agresividad, intercepciones y entradas contundentes.",
    positionCategory: "DEF",
    targetAttrs: ["standingtackle", "slidingtackle", "interceptions", "aggression", "strength"],
    growthMultiplier: 1.1,
  },
  cb_aerial: {
    key: "cb_aerial",
    name: "Central Aéreo",
    description: "Dominio absoluto del juego por alto, cabezazo y salto en ambas áreas.",
    positionCategory: "DEF",
    targetAttrs: ["headingaccuracy", "jumping", "strength", "defensiveawareness"],
    growthMultiplier: 1.05,
  },

  // LATERALES Y CARRILEMOS
  fb_balanced: {
    key: "fb_balanced",
    name: "Lateral Equilibrado",
    description: "Equilibrio entre repliegue defensivo y apoyo por banda.",
    positionCategory: "LAT",
    targetAttrs: ["standingtackle", "crossing", "stamina", "acceleration"],
    growthMultiplier: 1.0,
  },
  fb_attacking: {
    key: "fb_attacking",
    name: "Carrilero Ofensivo",
    description: "Potencia velocidad punta, centros al área, regate y desborde.",
    positionCategory: "LAT",
    targetAttrs: ["crossing", "sprintspeed", "acceleration", "dribbling", "stamina"],
    growthMultiplier: 1.15,
  },
  fb_inverted: {
    key: "fb_inverted",
    name: "Lateral Invertido",
    description: "Se incorpora al centro del campo: pase corto, visión, posicionamiento e intercepciones.",
    positionCategory: "LAT",
    targetAttrs: ["shortpassing", "vision", "interceptions", "ballcontrol", "composure"],
    growthMultiplier: 1.2,
  },
  fb_defensive: {
    key: "fb_defensive",
    name: "Lateral Marcador",
    description: "Cerrojo en banda: entradas, marcaje, fuerza y disciplina posicional.",
    positionCategory: "LAT",
    targetAttrs: ["standingtackle", "slidingtackle", "defensiveawareness", "strength"],
    growthMultiplier: 1.05,
  },

  // CENTROCAMPISTAS DEFENSIVOS
  cdm_balanced: {
    key: "cdm_balanced",
    name: "Pivote Equilibrado",
    description: "Coberturas defensivas y distribución inicial del juego.",
    positionCategory: "MED",
    targetAttrs: ["interceptions", "standingtackle", "shortpassing", "stamina"],
    growthMultiplier: 1.0,
  },
  cdm_deep_playmaker: {
    key: "cdm_deep_playmaker",
    name: "Organizador Retrasado (Regista)",
    description: "Distribución milimétrica, cambios de orientación, visión y calma bajo presión.",
    positionCategory: "MED",
    targetAttrs: ["longpassing", "shortpassing", "vision", "composure", "ballcontrol"],
    growthMultiplier: 1.15,
  },
  cdm_destroyer: {
    key: "cdm_destroyer",
    name: "Recuperador / Destructor",
    description: "Presión constante, robo de balón, agresividad y contención física.",
    positionCategory: "MED",
    targetAttrs: ["interceptions", "standingtackle", "aggression", "strength", "stamina"],
    growthMultiplier: 1.1,
  },

  // CENTROCAMPISTAS / MEDIAPUNTAS
  cm_balanced: {
    key: "cm_balanced",
    name: "Centrocampista Equilibrado",
    description: "Rendimiento integral en ambas áreas y circulación de balón.",
    positionCategory: "MED",
    targetAttrs: ["shortpassing", "vision", "dribbling", "stamina"],
    growthMultiplier: 1.0,
  },
  cm_box_to_box: {
    key: "cm_box_to_box",
    name: "Interior Box-to-Box",
    description: "Despliegue físico brutal, llegada a gol, disparo lejano y recuperación.",
    positionCategory: "MED",
    targetAttrs: ["stamina", "longshots", "interceptions", "finishing", "shortpassing"],
    growthMultiplier: 1.15,
  },
  cm_advanced_playmaker: {
    key: "cm_advanced_playmaker",
    name: "Enganche / Mediapunta Creador",
    description: "Último pase, regate en espacio reducido, visión mágica y precisión de tiro.",
    positionCategory: "MED",
    targetAttrs: ["vision", "shortpassing", "dribbling", "ballcontrol", "longshots"],
    growthMultiplier: 1.2,
  },
  cm_shadow_striker: {
    key: "cm_shadow_striker",
    name: "Segundo Delantero / Llegador",
    description: "Llegadas al área por sorpresa, definición de primeras y aceleración.",
    positionCategory: "MED",
    targetAttrs: ["finishing", "acceleration", "shotpower", "volleys", "positioning"],
    growthMultiplier: 1.15,
  },

  // EXTREMOS
  w_balanced: {
    key: "w_balanced",
    name: "Extremo Equilibrado",
    description: "Velocidad, centros y apoyo en ataque.",
    positionCategory: "EXT",
    targetAttrs: ["sprintspeed", "dribbling", "crossing", "finishing"],
    growthMultiplier: 1.0,
  },
  w_inverted: {
    key: "w_inverted",
    name: "Extremo Invertido",
    description: "Diagonal hacia adentro, disparo colocado a pierna cambiada y regate.",
    positionCategory: "EXT",
    targetAttrs: ["finishing", "curve", "longshots", "dribbling", "agility"],
    growthMultiplier: 1.2,
  },
  w_classic: {
    key: "w_classic",
    name: "Extremo Puro de Banda",
    description: "Desborde por fuera, velocidad supersónica y centros de máxima precisión.",
    positionCategory: "EXT",
    targetAttrs: ["sprintspeed", "acceleration", "crossing", "dribbling"],
    growthMultiplier: 1.1,
  },

  // DELANTEROS
  st_balanced: {
    key: "st_balanced",
    name: "Delantero Equilibrado",
    description: "Olfato goleador, remate de cabeza y movilidad.",
    positionCategory: "DEL",
    targetAttrs: ["finishing", "shotpower", "headingaccuracy", "positioning"],
    growthMultiplier: 1.0,
  },
  st_poacher: {
    key: "st_poacher",
    name: "Cazagoles (Poacher)",
    description: "Definición letal al primer toque, velocidad de reacción y desmarques.",
    positionCategory: "DEL",
    targetAttrs: ["finishing", "positioning", "acceleration", "reactions"],
    growthMultiplier: 1.15,
  },
  st_target_man: {
    key: "st_target_man",
    name: "Hombre Objetivo",
    description: "Juego de espaldas, poderío aéreo, fuerza física y descarga de balón.",
    positionCategory: "DEL",
    targetAttrs: ["strength", "headingaccuracy", "jumping", "shotpower", "balance"],
    growthMultiplier: 1.1,
  },
  st_false_nine: {
    key: "st_false_nine",
    name: "Falso Nueve",
    description: "Descenso a línea de medios para asociarse, regatear y filtrar pases.",
    positionCategory: "DEL",
    targetAttrs: ["vision", "shortpassing", "ballcontrol", "dribbling", "finishing"],
    growthMultiplier: 1.2,
  },
};

// ── Helpers para cálculo de métricas de entrenamiento ──────────────────────

export function getCategoryForPosition(posNameOrNum: string | number): "GK" | "DEF" | "LAT" | "MED" | "EXT" | "DEL" {
  const code = String(posNameOrNum).toUpperCase().trim();
  if (["0", "GK", "POR", "PO"].includes(code)) return "GK";
  if (["3", "4", "5", "CB", "DFC", "LIB", "SW"].includes(code)) return "DEF";
  if (["1", "2", "6", "7", "RB", "LB", "RWB", "LWB", "LD", "LI", "CAD", "CAI"].includes(code)) return "LAT";
  if (["8", "9", "10", "12", "13", "14", "16", "17", "18", "CDM", "CM", "CAM", "MCD", "MC", "MCO", "MED"].includes(code)) return "MED";
  if (["11", "15", "19", "23", "RM", "LM", "RW", "LW", "MD", "MI", "ED", "EI"].includes(code)) return "EXT";
  return "DEL";
}

export function getPlansForPositionCategory(cat: "GK" | "DEF" | "LAT" | "MED" | "EXT" | "DEL"): DevelopmentPlanDef[] {
  return Object.values(DEVELOPMENT_PLANS).filter((p) => p.positionCategory === cat);
}

export function calculateScheduleMetrics(week: WeekSchedule) {
  const days = Object.values(week);
  let totalInjuryRisk = 0;
  let totalConditionDelta = 0;
  let totalFatigueDelta = 0;
  let totalSharpnessDelta = 0;
  let totalMoraleDelta = 0;
  let totalCohesionDelta = 0;

  const unitLoads = { gk: 0, def: 0, mid: 0, att: 0 };

  for (const day of days) {
    for (const sKey of [day.s1, day.s2, day.es]) {
      const def = (SESSION_CATALOG as Record<string, SessionImpactDef>)[sKey] ?? SESSION_CATALOG.rest;
      totalInjuryRisk += def.injuryRisk;
      totalConditionDelta += def.conditionDelta;
      totalFatigueDelta += def.fatigueDelta;
      totalSharpnessDelta += def.sharpnessDelta;
      totalMoraleDelta += def.moraleDelta;
      totalCohesionDelta += def.cohesionDelta;

      unitLoads.gk += def.unitLoads.gk;
      unitLoads.def += def.unitLoads.def;
      unitLoads.mid += def.unitLoads.mid;
      unitLoads.att += def.unitLoads.att;
    }
  }

  // Normalizar porcentajes (0 a 100)
  const injuryRiskPct = Math.max(5, Math.min(95, Math.round(30 + totalInjuryRisk * 2.5)));
  const conditionPct = Math.max(20, Math.min(100, Math.round(75 + totalConditionDelta * 1.5)));
  const fatiguePct = Math.max(5, Math.min(95, Math.round(20 + totalFatigueDelta * 1.8)));
  const sharpnessPct = Math.max(20, Math.min(100, Math.round(50 + totalSharpnessDelta * 1.8)));
  const cohesionPct = Math.max(20, Math.min(100, Math.round(50 + totalCohesionDelta * 1.6)));
  const happinessPct = Math.max(20, Math.min(100, Math.round(60 + totalMoraleDelta * 1.5)));
  const familiarityPct = Math.max(30, Math.min(100, Math.round(55 + totalCohesionDelta * 1.2)));

  return {
    injuryRisk: injuryRiskPct,
    condition: conditionPct,
    fatigue: fatiguePct,
    sharpness: sharpnessPct,
    cohesion: cohesionPct,
    happiness: happinessPct,
    familiarity: familiarityPct,
    deltas: {
      injuryRisk: totalInjuryRisk,
      condition: totalConditionDelta,
      fatigue: totalFatigueDelta,
      sharpness: totalSharpnessDelta,
      morale: totalMoraleDelta,
      cohesion: totalCohesionDelta,
    },
    unitLoads: {
      gk: Math.min(100, Math.round((unitLoads.gk / 2100) * 100)),
      def: Math.min(100, Math.round((unitLoads.def / 2100) * 100)),
      mid: Math.min(100, Math.round((unitLoads.mid / 2100) * 100)),
      att: Math.min(100, Math.round((unitLoads.att / 2100) * 100)),
    },
  };
}

export function calculatePlayerEtaWeeks(
  age: number,
  overall: number,
  potential: number,
  morale: number = 65,
  form: number = 50,
  planMultiplier: number = 1.0,
  workload: string = "normal",
): { etaWeeks: number; weeklyXp: number; targetXp: number } {
  const potDelta = Math.max(0, potential - overall);
  let baseWeeks = 8;

  if (age <= 18) baseWeeks = 4;
  else if (age <= 21) baseWeeks = 6;
  else if (age <= 24) baseWeeks = 8;
  else if (age <= 27) baseWeeks = 12;
  else if (age <= 30) baseWeeks = 18;
  else baseWeeks = 26; // Veteranos

  // Si ya alcanzó su potencial, sube más despacio
  if (potDelta <= 0) {
    baseWeeks = Math.round(baseWeeks * 1.8);
  } else {
    baseWeeks = Math.max(3, Math.round(baseWeeks - Math.min(3, potDelta * 0.4)));
  }

  // Bonus por Moral y Forma
  const moraleBonus = morale >= 75 ? 0.85 : morale <= 50 ? 1.2 : 1.0;
  const formBonus = form >= 65 ? 0.9 : form <= 40 ? 1.15 : 1.0;

  // Carga de trabajo
  const workloadMult = workload === "double" ? 0.75 : workload === "light" ? 1.3 : workload === "rest" ? 2.5 : 1.0;

  const finalWeeks = Math.max(2, Math.round((baseWeeks * moraleBonus * formBonus * workloadMult) / planMultiplier));
  const targetXp = 100;
  const weeklyXp = Math.round((targetXp / finalWeeks) * 10) / 10;

  return { etaWeeks: finalWeeks, weeklyXp, targetXp };
}

// ── Simulación y Ejecución de Entrenamientos ────────────────────────────────

export function executeTrainingSimulation(
  db: AppDatabase,
  queue: CommandQueue,
  saveUid: string,
  mode: "week" | "day" = "week",
) {
  // 1. Obtener horario activo
  let schedRow = db.get<{ schedule_data: string; preset_key: string }>(
    "SELECT schedule_data, preset_key FROM training_schedules WHERE save_uid = ? AND is_active = 1 LIMIT 1",
    saveUid,
  );

  let weekSched: WeekSchedule;
  if (schedRow?.schedule_data && schedRow.schedule_data !== "{}") {
    try {
      weekSched = JSON.parse(schedRow.schedule_data);
    } catch {
      weekSched = TRAINING_PRESETS[0].week;
    }
  } else {
    weekSched = TRAINING_PRESETS[0].week;
    // Guardar preset inicial
    db.run(
      `INSERT OR REPLACE INTO training_schedules (id, save_uid, name, preset_key, schedule_data, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      `sched_${saveUid}`,
      saveUid,
      TRAINING_PRESETS[0].name,
      TRAINING_PRESETS[0].key,
      JSON.stringify(weekSched),
    );
  }

  const metrics = calculateScheduleMetrics(weekSched);
  const scale = mode === "day" ? 1 / 7 : 1.0;

  // 2. Obtener plantilla de jugadores
  const players = db.all<{
    playerid: number;
    name: string;
    age: number;
    position: number;
    position_name: string;
    overall: number;
    potential: number;
    fitness: number;
    sharpness: number;
    morale: number;
    form: number;
    attributes: string;
  }>(
    `SELECT playerid, name, age, position, position_name, overall, potential, fitness, sharpness, morale, form, attributes
     FROM players
     WHERE save_uid = ? AND loaned_out = 0`,
    saveUid,
  );

  const standouts: Array<{ playerid: number; name: string; note: string }> = [];
  const concerns: Array<{ playerid: number; name: string; note: string }> = [];
  const improvements: Array<{ playerid: number; name: string; oldOvr: number; newOvr: number; attrs: string[] }> = [];

  for (const p of players) {
    // Buscar plan de desarrollo existente
    let dev = db.get<{
      plan_key: string;
      role_name: string;
      target_position: string | null;
      progress_xp: number;
      target_xp: number;
      eta_weeks: number;
      weekly_growth: number;
      workload: string;
    }>(
      "SELECT * FROM player_development WHERE save_uid = ? AND playerid = ?",
      saveUid,
      p.playerid,
    );

    const posCat = getCategoryForPosition(p.position_name || p.position);
    const availablePlans = getPlansForPositionCategory(posCat);

    if (!dev) {
      const defaultPlan = availablePlans[0];
      const initialEta = calculatePlayerEtaWeeks(p.age, p.overall, p.potential, p.morale, p.form, defaultPlan.growthMultiplier);
      dev = {
        plan_key: defaultPlan.key,
        role_name: defaultPlan.name,
        target_position: null,
        progress_xp: 0,
        target_xp: initialEta.targetXp,
        eta_weeks: initialEta.etaWeeks,
        weekly_growth: initialEta.weeklyXp,
        workload: "normal",
      };
    }

    const planDef = DEVELOPMENT_PLANS[dev.plan_key] || availablePlans[0];

    // Aplicar variaciones de condición/forma/moral según horario
    const condDelta = Math.round(metrics.deltas.condition * scale);
    const fatDelta = Math.round(metrics.deltas.fatigue * scale);
    const shpDelta = Math.round(metrics.deltas.sharpness * scale);
    const morDelta = Math.round(metrics.deltas.morale * scale);

    const newFitness = Math.max(30, Math.min(100, (p.fitness ?? 75) + condDelta - Math.round(fatDelta * 0.5)));
    const newSharpness = Math.max(20, Math.min(100, (p.sharpness ?? 50) + shpDelta));
    const newMorale = Math.max(25, Math.min(100, (p.morale ?? 65) + morDelta));
    const newForm = Math.max(30, Math.min(100, (p.form ?? 50) + Math.round(shpDelta * 0.5)));

    // Chequear sobrecarga / alertas de fatiga
    if (newFitness < 55) {
      concerns.push({
        playerid: p.playerid,
        name: p.name,
        note: `Fatiga acumulada (${newFitness}%). Se recomienda descanso en la siguiente sesión.`,
      });
    }

    // Progreso de XP en el plan de desarrollo
    const etaData = calculatePlayerEtaWeeks(
      p.age,
      p.overall,
      p.potential,
      newMorale,
      newForm,
      planDef.growthMultiplier,
      dev.workload,
    );

    const xpGained = Math.round(etaData.weeklyXp * scale * (0.9 + Math.random() * 0.2) * 10) / 10;
    let newXp = dev.progress_xp + xpGained;
    let newOvr = p.overall;
    let upgradedAttrs: string[] = [];

    // Parsear atributos existentes
    let attrsObj: Record<string, number> = {};
    if (p.attributes) {
      try {
        attrsObj = typeof p.attributes === "string" ? JSON.parse(p.attributes) : p.attributes;
      } catch {
        attrsObj = {};
      }
    }

    // Subida de OVR si alcanza target_xp
    if (newXp >= dev.target_xp) {
      newXp = newXp - dev.target_xp;
      newOvr = p.overall + 1;

      // Incrementar atributos objetivo del rol
      for (const attrKey of planDef.targetAttrs) {
        const curVal = Number(attrsObj[attrKey]) || newOvr;
        attrsObj[attrKey] = Math.min(99, curVal + 1);
        upgradedAttrs.push(attrKey);
      }

      improvements.push({
        playerid: p.playerid,
        name: p.name,
        oldOvr: p.overall,
        newOvr: newOvr,
        attrs: upgradedAttrs,
      });

      // Encolar comando al bridge para sincronizar con FC26
      queue.enqueue(
        "edit_player",
        {
          playerid: p.playerid,
          overall: newOvr,
          attributes: attrsObj,
        },
      );
    }

    // Destacado aleatorio si entrenó muy bien
    if (Math.random() < 0.15 && standouts.length < 3) {
      standouts.push({
        playerid: p.playerid,
        name: p.name,
        note: `Excelente desempeño en los ejercicios de ${planDef.name}. +${xpGained} XP acumulados.`,
      });
    }

    // Actualizar jugador en DB
    db.run(
      `UPDATE players
       SET overall = ?, fitness = ?, sharpness = ?, morale = ?, form = ?, attributes = ?, updated_at = datetime('now')
       WHERE save_uid = ? AND playerid = ?`,
      newOvr,
      newFitness,
      newSharpness,
      newMorale,
      newForm,
      JSON.stringify(attrsObj),
      saveUid,
      p.playerid,
    );

    // Actualizar plan de desarrollo
    db.run(
      `INSERT INTO player_development (
        save_uid, playerid, plan_key, role_name, target_position,
        progress_xp, target_xp, eta_weeks, weekly_growth, target_attrs, training_unit, workload
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (save_uid, playerid) DO UPDATE SET
        progress_xp = excluded.progress_xp,
        target_xp = excluded.target_xp,
        eta_weeks = excluded.eta_weeks,
        weekly_growth = excluded.weekly_growth,
        updated_at = datetime('now')`,
      saveUid,
      p.playerid,
      planDef.key,
      planDef.name,
      dev.target_position,
      newXp,
      dev.target_xp,
      Math.max(1, Math.round((dev.target_xp - newXp) / Math.max(1, etaData.weeklyXp))),
      etaData.weeklyXp,
      JSON.stringify(planDef.targetAttrs),
      posCat.toLowerCase(),
      dev.workload || "normal",
    );
  }

  // 3. Crear Reporte de Entrenamiento
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const summaryText = mode === "week"
    ? `Semana de entrenamiento completada con éxito. Ritmo de juego al ${metrics.sharpness}% y cohesión en ${metrics.cohesion}%.`
    : `Sesión diaria de entrenamiento finalizada.`;

  db.run(
    `INSERT INTO training_reports (id, save_uid, game_date, summary, overall_rating, standouts, concerns, improvements)
     VALUES (?, ?, datetime('now'), ?, ?, ?, ?, ?)`,
    reportId,
    saveUid,
    summaryText,
    Number((7.0 + Math.random() * 1.5).toFixed(1)),
    JSON.stringify(standouts),
    JSON.stringify(concerns),
    JSON.stringify(improvements),
  );

  return {
    ok: true,
    reportId,
    summary: summaryText,
    metrics,
    standouts,
    concerns,
    improvements,
    totalPlayers: players.length,
  };
}

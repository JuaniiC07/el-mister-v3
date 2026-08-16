// Academia propia (filosofía GAFFER): la app genera y gestiona sus propios
// prospectos desde cero. Cada juvenil pertenece a una categoría inferior
// (U15/U16/U18/U19/U21) y tiene una personalidad que condiciona su respuesta a
// las interacciones del entrenador y su ritmo de crecimiento. Al promover,
// encola un insert_row en la tabla players de FC26 para crear el jugador.

import crypto from "node:crypto";
import { AppDatabase } from "../db/database.js";
import { nationInfo, nationName } from "../bridge/nations.js";
import { positionName } from "../bridge/positions.js";
import { estimateMarketValue } from "../bridge/playerValue.js";
import type { CommandQueue } from "../commands/queue.js";

export type AcademyCategory = "U15" | "U16" | "U18" | "U19" | "U21";
export type AcademyInteraction = "train" | "praise" | "motivate" | "discipline" | "rest";

export interface YouthAttributes {
  pac: number; // Ritmo
  sho: number; // Tiro
  pas: number; // Pase
  dri: number; // Regate
  def: number; // Defensa
  phy: number; // Físico
}

export interface AcademyProspect {
  id: string;
  firstname: string;
  lastname: string;
  name: string;
  age: number;
  position: number;
  position_name: string;
  overall: number;
  potential: number;
  growth: number;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  gender: number;
  status: "academy" | "promoted" | "released";
  category: AcademyCategory;
  personality: string;
  personality_name: string;
  personality_desc: string;
  morale: number;
  development: number;
  attributes: YouthAttributes;
  archetype: string;
  squad_number: number;
  form: number;
  fitness: number;
  sharpness: number;
  value: number;
  contract_exp: number;
  height: number;
  weight: number;
  preferred_foot: number;
  weak_foot: number;
  skill_moves: number;
  skin_type: number;
  hair_color: number;
  hair_type: number;
  eye_color: number;
  fc_attributes?: Record<string, number>;
  target_position?: number | null;
  target_position_name?: string | null;
  pos_training_progress?: number;
  promoted_at: string | null;
  command_id: string | null;
  player_pid: number | null;
}

export interface YouthCandidate {
  id: string;
  firstname: string;
  lastname: string;
  name: string;
  age: number;
  position: number;
  position_name: string;
  overall: number;
  potential: number;
  growth: number;
  nationality: number | null;
  nationality_name: string;
  nationality_code: string | null;
  personality: string;
  personality_name: string;
  personality_desc: string;
  attributes: YouthAttributes;
  archetype: string;
  value: number;
  form: number;
  fitness: number;
  sharpness: number;
  squad_number: number;
  height: number;
  weight: number;
  preferred_foot: number;
  weak_foot: number;
  skill_moves: number;
  skin_type: number;
  hair_color: number;
  hair_type: number;
  eye_color: number;
  fc_attributes?: Record<string, number>;
}

export interface YouthScoutMission {
  id: string;
  save_uid: string;
  scout_name: string;
  region: string;
  region_name: string;
  profile_type: string;
  duration_days: number;
  days_left: number;
  cost: number;
  status: "active" | "done" | "cancelled";
  report_data: YouthCandidate[];
  created_at: string;
  completed_at: string | null;
}

export interface AcademyCoach {
  id: string;
  save_uid: string;
  category: AcademyCategory;
  name: string;
  role: string;
  tactical_dev: number;
  motivation: number;
  specialty: string;
  salary: number;
  avatar: string;
  reports: AcademyStaffReport[];
  created_at: string;
}

export interface AcademyStaffReport {
  id: string;
  date: string;
  author: string;
  category: AcademyCategory;
  title: string;
  summary: string;
  recommendations: Array<{
    player_id: string;
    player_name: string;
    type: "pos_change" | "promotion" | "intensive_training" | "warning";
    text: string;
    suggested_pos?: number;
    suggested_pos_name?: string;
  }>;
}

export interface AcademyChatMessage {
  id: number;
  save_uid: string;
  player_id: string;
  sender: "coach" | "player";
  text: string;
  effect?: {
    moraleDelta?: number;
    text?: string;
  };
  created_at: string;
}

export interface AcademyJournalEntry {
  id: number;
  save_uid: string;
  player_id: string;
  action: string;
  category: string | null;
  result: Record<string, unknown>;
  game_date: string | null;
  created_at: string;
}

export interface InteractionResult {
  player: AcademyProspect;
  journal: AcademyJournalEntry;
}

// ── Categorías inferiores ────────────────────────────────────────────────────
export const CATEGORIES: { id: AcademyCategory; min: number; max: number; label: string }[] = [
  { id: "U15", min: 13, max: 15, label: "Infantil A" },
  { id: "U16", min: 14, max: 16, label: "Cadete" },
  { id: "U18", min: 15, max: 18, label: "Juvenil" },
  { id: "U19", min: 16, max: 19, label: "Juvenil A" },
  { id: "U21", min: 17, max: 21, label: "Filial / Promesas" },
];

export function categoryFor(age: number): AcademyCategory {
  for (const c of CATEGORIES) {
    if (age >= c.min && age <= c.max) return c.id;
  }
  return age > 21 ? "U21" : "U15";
}

export function categoryMax(id: AcademyCategory): number {
  return CATEGORIES.find((c) => c.id === id)?.max ?? 21;
}

export function categoryMin(id: AcademyCategory): number {
  return CATEGORIES.find((c) => c.id === id)?.min ?? 13;
}

// ── Personalidades ───────────────────────────────────────────────────────────
export interface Personality {
  key: string;
  name: string;
  desc: string;
  growthMult: number;
  moraleDrift: number;
  interact: Record<AcademyInteraction, { morale: number; dev: number }>;
}

export const PERSONALITIES: Personality[] = [
  {
    key: "quick_learner",
    name: "Aprendedor rápido",
    desc: "Absorbe conceptos con facilidad: crece más rápido con el entrenamiento.",
    growthMult: 1.25,
    moraleDrift: 0,
    interact: {
      train: { morale: 4, dev: 1.6 },
      praise: { morale: 3, dev: 0.4 },
      motivate: { morale: 3, dev: 0.4 },
      discipline: { morale: -3, dev: 0.2 },
      rest: { morale: 5, dev: 0 },
    },
  },
  {
    key: "party_animal",
    name: "Fiestero",
    desc: "Vive la noche antes que el balón: requiere disciplina estricta.",
    growthMult: 0.8,
    moraleDrift: -1.2,
    interact: {
      train: { morale: 1, dev: 0.7 },
      praise: { morale: 5, dev: 0.2 },
      motivate: { morale: 3, dev: 0.2 },
      discipline: { morale: -6, dev: 1.1 },
      rest: { morale: 4, dev: 0 },
    },
  },
  {
    key: "professional",
    name: "Profesional",
    desc: "Trabaja sin aspavientos y nunca se descentra. Fiable y constante.",
    growthMult: 1.0,
    moraleDrift: 0.6,
    interact: {
      train: { morale: 3, dev: 1.0 },
      praise: { morale: 2, dev: 0.2 },
      motivate: { morale: 2, dev: 0.2 },
      discipline: { morale: -2, dev: 0.3 },
      rest: { morale: 4, dev: 0 },
    },
  },
  {
    key: "insecure",
    name: "Inseguro",
    desc: "Desconfía de sus condiciones: necesita refuerzo y elogios frecuentes.",
    growthMult: 0.9,
    moraleDrift: -0.6,
    interact: {
      train: { morale: 2, dev: 0.8 },
      praise: { morale: 9, dev: 0.7 },
      motivate: { morale: 6, dev: 0.4 },
      discipline: { morale: -9, dev: 0.1 },
      rest: { morale: 4, dev: 0 },
    },
  },
  {
    key: "ambitious",
    name: "Ambicioso",
    desc: "Quiere llegar a la élite cuanto antes. Máxima respuesta a la motivación.",
    growthMult: 1.15,
    moraleDrift: -0.3,
    interact: {
      train: { morale: 3, dev: 1.0 },
      praise: { morale: 3, dev: 0.3 },
      motivate: { morale: 8, dev: 0.6 },
      discipline: { morale: -3, dev: 0.2 },
      rest: { morale: 3, dev: 0 },
    },
  },
  {
    key: "temperamental",
    name: "Temperamental",
    desc: "Talento volcánico pero inestable. Sus emociones definen sus partidos.",
    growthMult: 0.95,
    moraleDrift: 0,
    interact: {
      train: { morale: 2, dev: 0.9 },
      praise: { morale: 6, dev: 0.4 },
      motivate: { morale: 5, dev: 0.3 },
      discipline: { morale: -7, dev: 0.2 },
      rest: { morale: 6, dev: 0 },
    },
  },
];

const personalityByKey = new Map(PERSONALITIES.map((p) => [p.key, p]));

export function personality(key: string): Personality {
  return personalityByKey.get(key) ?? PERSONALITIES.find((p) => p.key === "professional")!;
}

// ── Zonas y Regiones de Ojeo de Cantera ───────────────────────────────────────
export const YOUTH_REGIONS = [
  {
    id: "south_america",
    name: "Sudamérica",
    flag: "🌎",
    desc: "Cuna de regateadores mágicos, delanteros con garra y virtuosismo técnico (Brasil, Argentina, Uruguay, Colombia).",
    nats: [
      { id: 52, name: "Brasil", code: "br" },
      { id: 40, name: "Argentina", code: "ar" },
      { id: 55, name: "Uruguay", code: "uy" },
      { id: 58, name: "Colombia", code: "co" },
    ],
  },
  {
    id: "western_europe",
    name: "Europa Occidental",
    flag: "🏰",
    desc: "Escuelas de fútbol con táctica depurada, creadores de juego y lectura posicional (España, Francia, Alemania, Países Bajos, Portugal).",
    nats: [
      { id: 45, name: "España", code: "es" },
      { id: 18, name: "Francia", code: "fr" },
      { id: 21, name: "Alemania", code: "de" },
      { id: 34, name: "Países Bajos", code: "nl" },
      { id: 38, name: "Portugal", code: "pt" },
      { id: 27, name: "Italia", code: "it" },
    ],
  },
  {
    id: "uk_ireland",
    name: "Reino Unido e Irlanda",
    flag: "🦁",
    desc: "Físico imponente, intensidad, ritmo vertiginoso y gran carácter competitivo.",
    nats: [
      { id: 14, name: "Inglaterra", code: "gb-eng" },
      { id: 42, name: "Escocia", code: "gb-sct" },
      { id: 50, name: "Gales", code: "gb-wls" },
      { id: 25, name: "Irlanda", code: "ie" },
    ],
  },
  {
    id: "eastern_europe",
    name: "Europa del Este y Balcanes",
    flag: "⚡",
    desc: "Talento balcánico indomable, centrocampistas cerebrales y gran disciplina táctica.",
    nats: [
      { id: 10, name: "Croacia", code: "hr" },
      { id: 44, name: "Serbia", code: "rs" },
      { id: 37, name: "Polonia", code: "pl" },
      { id: 12, name: "República Checa", code: "cz" },
    ],
  },
  {
    id: "africa",
    name: "África Occidental y Norte",
    flag: "🌍",
    desc: "Potencia física descomunal, velocidad endiablada y desequilibrio individual.",
    nats: [
      { id: 100, name: "Nigeria", code: "ng" },
      { id: 103, name: "Ghana", code: "gh" },
      { id: 107, name: "Senegal", code: "sn" },
      { id: 97, name: "Marruecos", code: "ma" },
      { id: 102, name: "Costa de Marfil", code: "ci" },
    ],
  },
  {
    id: "asia_americas",
    name: "Asia y Norteamérica",
    flag: "🌏",
    desc: "Agilidad, velocidad de reacción, disciplina y potencial emergente.",
    nats: [
      { id: 149, name: "Japón", code: "jp" },
      { id: 158, name: "Corea del Sur", code: "kr" },
      { id: 95, name: "Estados Unidos", code: "us" },
      { id: 89, name: "México", code: "mx" },
    ],
  },
];

// Nombres para prospectos
const FIRST_NAMES = [
  "Luka", "Mateo", "Thiago", "Rafael", "Enzo", "Facundo", "Johan", "Viktor",
  "Theo", "Karim", "Yusuf", "Noah", "Liam", "Arne", "Jasper", "Tomas",
  "Andre", "Milan", "Oscar", "Hugo", "Federico", "Dario", "Ivan", "Mateus",
  "Edward", "Charlie", "Adam", "Jason", "Billy", "Zane", "Luke", "Shota",
];

const LAST_NAMES = [
  "Silva", "Rossi", "Ferrer", "Moreau", "Garcia", "Fernandez", "Berg",
  "Kovac", "Nielsen", "Amato", "Costa", "Larsson", "Petit", "Varga",
  "Keller", "Vidal", "Pereira", "Sousa", "Ivanov", "Muller", "Santos", "Novak",
  "Morgan", "Simmonds", "Newman", "Pearson", "Morton", "Caicedo", "Grivosti",
];

const POSITIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26];

function rnd(n: number): number {
  return Math.floor(Math.random() * n);
}

function pick<T>(arr: T[]): T {
  return arr[rnd(arr.length)];
}

// ── Generador de Atributos Realistas y Arquetipo ─────────────────────────────
export function generateAttributesForPosition(
  pos: number,
  overall: number,
  profileType = "any",
): { attributes: YouthAttributes; archetype: string } {
  const clampAttr = (val: number) => Math.max(35, Math.min(99, Math.round(val)));
  const randOffset = (spread: number) => Math.random() * spread * 2 - spread;

  // POS 0: GK
  if (pos === 0) {
    const div = clampAttr(overall + randOffset(4));
    const han = clampAttr(overall + randOffset(4));
    const kic = clampAttr(overall - 5 + randOffset(5));
    const ref = clampAttr(overall + 2 + randOffset(4));
    const spd = clampAttr(overall - 15 + randOffset(6));
    const posGk = clampAttr(overall + randOffset(4));
    return {
      attributes: { pac: spd, sho: han, pas: kic, dri: ref, def: posGk, phy: div },
      archetype: ref > div ? "★ Guardameta de Reflejos" : "★ Portero Clásico y Seguro",
    };
  }

  // POS 1-7: DEF
  if (pos >= 1 && pos <= 7) {
    const isFullback = pos === 1 || pos === 2 || pos === 3 || pos === 7;
    if (isFullback) {
      const pac = clampAttr(overall + 10 + randOffset(5));
      const dri = clampAttr(overall + 2 + randOffset(4));
      const pas = clampAttr(overall - 2 + randOffset(5));
      const def = clampAttr(overall - 2 + randOffset(4));
      const phy = clampAttr(overall - 4 + randOffset(5));
      const sho = clampAttr(overall - 18 + randOffset(6));
      return {
        attributes: { pac, sho, pas, dri, def, phy },
        archetype: pac > 75 ? "★ Lateral de Largo Recorrido" : "★ Carrilero Defensivo",
      };
    } else {
      const def = clampAttr(overall + 6 + randOffset(4));
      const phy = clampAttr(overall + 5 + randOffset(4));
      const pac = clampAttr(overall - 2 + randOffset(6));
      const pas = clampAttr(overall - 8 + randOffset(6));
      const dri = clampAttr(overall - 12 + randOffset(6));
      const sho = clampAttr(overall - 25 + randOffset(6));
      return {
        attributes: { pac, sho, pas, dri, def, phy },
        archetype:
          phy > 74
            ? "★ Central de Gran Envergadura"
            : pas > 60
              ? "★ Central con Buena Salida"
              : "★ Marcador Central Férreo",
      };
    }
  }

  // POS 8-18: MID
  if (pos >= 8 && pos <= 18) {
    const isCDM = pos === 9 || pos === 10 || pos === 11;
    const isCAM = pos === 17 || pos === 18;
    const isWingMid = pos === 12 || pos === 16;
    if (isCDM) {
      const def = clampAttr(overall + 5 + randOffset(4));
      const phy = clampAttr(overall + 4 + randOffset(4));
      const pas = clampAttr(overall + 1 + randOffset(4));
      const dri = clampAttr(overall - 3 + randOffset(5));
      const pac = clampAttr(overall - 2 + randOffset(5));
      const sho = clampAttr(overall - 12 + randOffset(6));
      return {
        attributes: { pac, sho, pas, dri, def, phy },
        archetype: def > phy ? "★ Pivote Organizador" : "★ Mediocentro Recuperador",
      };
    } else if (isCAM) {
      const dri = clampAttr(overall + 8 + randOffset(4));
      const pas = clampAttr(overall + 7 + randOffset(4));
      const sho = clampAttr(overall + 2 + randOffset(5));
      const pac = clampAttr(overall + 3 + randOffset(5));
      const phy = clampAttr(overall - 12 + randOffset(6));
      const def = clampAttr(overall - 20 + randOffset(6));
      return {
        attributes: { pac, sho, pas, dri, def, phy },
        archetype: dri > 75 ? "★ Mediapunta Creativo" : "★ Enganche Clásico / Asistidor",
      };
    } else if (isWingMid) {
      const pac = clampAttr(overall + 12 + randOffset(5));
      const dri = clampAttr(overall + 6 + randOffset(4));
      const pas = clampAttr(overall + 2 + randOffset(5));
      const sho = clampAttr(overall - 4 + randOffset(5));
      const phy = clampAttr(overall - 10 + randOffset(6));
      const def = clampAttr(overall - 16 + randOffset(6));
      return {
        attributes: { pac, sho, pas, dri, def, phy },
        archetype: pac > 78 ? "★ Interior Eléctrico" : "★ Centrocampista de Banda",
      };
    } else {
      const pas = clampAttr(overall + 4 + randOffset(4));
      const dri = clampAttr(overall + 3 + randOffset(4));
      const phy = clampAttr(overall + 1 + randOffset(4));
      const def = clampAttr(overall - 1 + randOffset(5));
      const pac = clampAttr(overall + randOffset(5));
      const sho = clampAttr(overall - 3 + randOffset(5));
      return {
        attributes: { pac, sho, pas, dri, def, phy },
        archetype: "★ Centrocampista Total (Box-to-Box)",
      };
    }
  }

  // POS 19-26: FWD
  const isWinger = pos === 23 || pos === 24 || pos === 25 || pos === 26;
  if (isWinger) {
    const pac = clampAttr(overall + 14 + randOffset(4));
    const dri = clampAttr(overall + 8 + randOffset(4));
    const sho = clampAttr(overall + 2 + randOffset(5));
    const pas = clampAttr(overall - 2 + randOffset(5));
    const phy = clampAttr(overall - 12 + randOffset(6));
    const def = clampAttr(overall - 24 + randOffset(6));
    return {
      attributes: { pac, sho, pas, dri, def, phy },
      archetype: dri > 76 ? "★ Extremo Desequilibrante" : "★ Puñal por Banda",
    };
  } else {
    const sho = clampAttr(overall + 9 + randOffset(4));
    const pac = clampAttr(overall + 4 + randOffset(5));
    const phy = clampAttr(overall + 3 + randOffset(5));
    const dri = clampAttr(overall + 1 + randOffset(5));
    const pas = clampAttr(overall - 10 + randOffset(6));
    const def = clampAttr(overall - 28 + randOffset(6));
    return {
      attributes: { pac, sho, pas, dri, def, phy },
      archetype: sho > 75 ? "★ Cazagoles de Área" : phy > 70 ? "★ Delantero Centro Físico" : "★ Delantero Móvil",
    };
  }
}

// ── Generador de Cosméticos y Físico para FC26 ──────────────────────────────
export function generateCosmetics(
  pos: number,
  overall: number,
  natId: number,
): {
  height: number;
  weight: number;
  preferred_foot: number;
  weak_foot: number;
  skill_moves: number;
  skin_type: number;
  hair_color: number;
  hair_type: number;
  eye_color: number;
} {
  let minH = 174, maxH = 186;
  if (pos === 0) { minH = 188; maxH = 198; }
  else if (pos === 3 || pos === 4 || pos === 5) { minH = 184; maxH = 195; }
  else if (pos === 1 || pos === 2 || pos === 6 || pos === 7) { minH = 172; maxH = 184; }
  else if (pos === 17 || pos === 18 || pos === 23 || pos === 25) { minH = 168; maxH = 182; }
  else if (pos === 21 || pos === 22) { minH = 180; maxH = 194; }

  const height = minH + rnd(maxH - minH + 1);
  const weight = Math.round((height - 100) * 0.92 + (Math.random() * 8 - 4));

  const preferred_foot = Math.random() < 0.22 ? 2 : 1; // 1=Derecho, 2=Zurdo
  const wfRoll = Math.random();
  const weak_foot = wfRoll < 0.15 ? 2 : wfRoll < 0.65 ? 3 : wfRoll < 0.92 ? 4 : 5;

  const smBase = (pos >= 12 && pos <= 26) ? 3 : 2;
  const smRoll = Math.random();
  const skill_moves = smRoll < 0.2 ? smBase : smRoll < 0.7 ? smBase + 1 : Math.min(5, smBase + 2);

  let skinPool = [1, 2, 3, 4, 5];
  let hairColors = [1, 2, 3, 4];
  if ([100, 103, 108, 111, 136].includes(natId)) {
    skinPool = [7, 8, 9, 10];
    hairColors = [1, 2];
  } else if ([52, 58, 40, 60].includes(natId)) {
    skinPool = [2, 3, 4, 5, 6, 7, 8];
    hairColors = [1, 2, 3];
  } else if ([149, 163, 155].includes(natId)) {
    skinPool = [3, 4, 5];
    hairColors = [1, 2];
  } else if ([14, 21, 34, 18, 10].includes(natId)) {
    skinPool = [1, 2, 3, 4, 5];
    hairColors = [1, 2, 3, 4, 5, 7];
  }

  const skin_type = pick(skinPool);
  const hair_color = pick(hairColors);
  const hair_type = 1 + rnd(32);
  const eye_color = (hair_color === 5 || hair_color === 7) && Math.random() < 0.4 ? pick([3, 4]) : pick([1, 2, 5]);

  return {
    height,
    weight,
    preferred_foot,
    weak_foot,
    skill_moves,
    skin_type,
    hair_color,
    hair_type,
    eye_color,
  };
}

// ── Generador de los 29 Atributos FC26 desde los 6 macro-atributos ───────────
export function generateDetailedFcAttributes(
  pos: number,
  overall: number,
  attrs: YouthAttributes,
): Record<string, number> {
  const clamp = (v: number) => Math.max(25, Math.min(99, Math.round(v)));
  const offset = (max: number) => Math.floor(Math.random() * (max * 2 + 1)) - max;

  if (pos === 0) {
    return {
      gkdiving: clamp(attrs.phy + offset(3)),
      gkhandling: clamp(attrs.sho + offset(3)),
      gkkicking: clamp(attrs.pas + offset(4)),
      gkpositioning: clamp(attrs.def + offset(3)),
      gkreflexes: clamp(attrs.dri + offset(3)),
      acceleration: clamp(attrs.pac - 10 + offset(4)),
      sprintspeed: clamp(attrs.pac - 12 + offset(4)),
      agility: clamp(attrs.dri - 15 + offset(5)),
      balance: clamp(attrs.dri - 20 + offset(5)),
      reactions: clamp(overall - 2 + offset(3)),
      jumping: clamp(attrs.phy + offset(4)),
      stamina: clamp(45 + offset(10)),
      strength: clamp(attrs.phy - 5 + offset(5)),
      vision: clamp(35 + offset(10)),
      shortpassing: clamp(attrs.pas - 10 + offset(4)),
      longpassing: clamp(attrs.pas - 8 + offset(4)),
    };
  }

  return {
    // Pace
    acceleration: clamp(attrs.pac + offset(3)),
    sprintspeed: clamp(attrs.pac + offset(3)),
    // Shooting
    finishing: clamp(attrs.sho + (pos >= 21 ? 4 : -2) + offset(4)),
    shotpower: clamp(attrs.sho + offset(4)),
    longshots: clamp(attrs.sho - 2 + offset(4)),
    volleys: clamp(attrs.sho - 4 + offset(5)),
    penalties: clamp(attrs.sho - 3 + offset(6)),
    positioning: clamp(pos >= 21 ? attrs.sho + 3 : attrs.dri + offset(4)),
    // Passing
    vision: clamp(attrs.pas + (pos >= 8 && pos <= 18 ? 4 : -2) + offset(4)),
    crossing: clamp(pos === 1 || pos === 2 || pos === 12 || pos === 16 || pos === 23 || pos === 25 ? attrs.pas + 6 : attrs.pas - 6 + offset(4)),
    freekickaccuracy: clamp(attrs.pas - 5 + offset(6)),
    shortpassing: clamp(attrs.pas + 2 + offset(3)),
    longpassing: clamp(attrs.pas - 2 + offset(4)),
    curve: clamp(attrs.pas + offset(5)),
    // Dribbling
    agility: clamp(attrs.dri + (pos >= 12 ? 4 : -4) + offset(4)),
    balance: clamp(attrs.dri + offset(5)),
    reactions: clamp(overall + offset(3)),
    ballcontrol: clamp(attrs.dri + 2 + offset(3)),
    dribbling: clamp(attrs.dri + offset(3)),
    composure: clamp(overall - 2 + offset(4)),
    // Defending
    defensiveawareness: clamp(attrs.def + offset(3)),
    interceptions: clamp(attrs.def + offset(3)),
    headingaccuracy: clamp(pos === 3 || pos === 4 || pos === 5 || pos === 21 ? attrs.def + 6 : attrs.def - 4 + offset(4)),
    marking: clamp(attrs.def + offset(3)),
    standingtackle: clamp(attrs.def + offset(3)),
    slidingtackle: clamp(attrs.def - 2 + offset(4)),
    // Physical
    jumping: clamp(attrs.phy + offset(5)),
    stamina: clamp(attrs.phy + (pos >= 1 && pos <= 18 ? 6 : -2) + offset(4)),
    strength: clamp(attrs.phy + (pos === 3 || pos === 4 || pos === 5 || pos === 21 ? 5 : -4) + offset(4)),
    aggression: clamp(attrs.phy - 2 + offset(6)),
    // GK stats for outfield
    gkdiving: 10,
    gkhandling: 10,
    gkkicking: 10,
    gkpositioning: 10,
    gkreflexes: 10,
  };
}

/** Genera un prospecto nuevo y lo guarda en base de datos. */
export function generateProspect(
  db: AppDatabase,
  uid: string,
  options?: {
    region?: string;
    profileType?: string;
    minOvr?: number;
    maxOvr?: number;
    minPot?: number;
    maxPot?: number;
    forceAge?: number;
  },
): AcademyProspect {
  const first = pick(FIRST_NAMES);
  const last = pick(LAST_NAMES);

  const regionObj = YOUTH_REGIONS.find((r) => r.id === options?.region) ?? pick(YOUTH_REGIONS);
  const nat = pick(regionObj.nats);

  let pos = pick(POSITIONS);
  if (options?.profileType === "scorer") pos = pick([21, 22, 23, 24, 25, 26]); // Delanteros / Extremos
  else if (options?.profileType === "playmaker" || options?.profileType === "technical") pos = pick([8, 12, 14, 16, 17, 18]); // Mediapunta / Centrocampistas
  else if (options?.profileType === "defensive") pos = pick([1, 2, 3, 4, 5, 6, 7, 9, 10, 11]); // Defensas / CDM
  else if (options?.profileType === "physical") pos = pick([3, 4, 5, 9, 10, 21, 22]); // Centrales / Pivotes / Arietes

  const age = options?.forceAge ?? 14 + rnd(5); // 14-18
  const baseOvr = options?.minOvr ?? 52;
  const maxOvr = options?.maxOvr ?? 73;
  const overall = Math.min(maxOvr, baseOvr + rnd(Math.max(1, maxOvr - baseOvr + 1)));

  const basePot = options?.minPot ?? Math.max(overall + 10, 74);
  const maxPot = options?.maxPot ?? 94;
  const potential = Math.min(maxPot, basePot + rnd(Math.max(1, maxPot - basePot + 1)));
  const growth = Math.max(0, potential - overall);

  const persona = pick(PERSONALITIES);
  const morale = 50 + rnd(40); // 50-90
  const squadNumber = 12 + rnd(87);
  const form = 5 + rnd(4); // 5-8
  const fitness = 95 + rnd(6); // 95-100%
  const sharpness = 60 + rnd(35); // 60-95%
  const contractExp = 2028 + rnd(4); // 2028-2031

  const { attributes, archetype } = generateAttributesForPosition(pos, overall, options?.profileType);
  const cosmetics = generateCosmetics(pos, overall, nat.id);
  const fcAttributes = generateDetailedFcAttributes(pos, overall, attributes);
  const value = estimateMarketValue(overall, potential, age, pos) || Math.round(overall * 65000);

  const id = crypto.randomUUID();
  const name = `${first} ${last}`;
  const cat = categoryFor(age);

  db.run(
    `INSERT INTO academy_players (
       id, save_uid, firstname, lastname, name, age, position, position_name,
       overall, potential, growth, nationality, nationality_name, nationality_code,
       gender, status, category, personality, personality_name, morale, development,
       attributes, archetype, squad_number, form, fitness, sharpness, value, contract_exp,
       height, weight, preferred_foot, weak_foot, skill_moves, skin_type, hair_color, hair_type, eye_color, fc_attributes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'academy', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    uid,
    first,
    last,
    name,
    age,
    pos,
    positionName(pos),
    overall,
    potential,
    growth,
    nat.id,
    nat.name,
    nat.code,
    cat,
    persona.key,
    persona.name,
    morale,
    JSON.stringify(attributes),
    archetype,
    squadNumber,
    form,
    fitness,
    sharpness,
    value,
    contractExp,
    cosmetics.height,
    cosmetics.weight,
    cosmetics.preferred_foot,
    cosmetics.weak_foot,
    cosmetics.skill_moves,
    cosmetics.skin_type,
    cosmetics.hair_color,
    cosmetics.hair_type,
    cosmetics.eye_color,
    JSON.stringify(fcAttributes),
  );

  return prospectFromRow(db.get<Record<string, unknown>>("SELECT * FROM academy_players WHERE id = ?", id)!);
}

function prospectFromRow(r: Record<string, unknown>): AcademyProspect {
  const persona = personality(String(r.personality ?? "professional"));
  let attributes: YouthAttributes;
  try {
    attributes = JSON.parse(String(r.attributes ?? "{}"));
  } catch {
    attributes = generateAttributesForPosition(Number(r.position ?? 8), Number(r.overall ?? 60)).attributes;
  }

  if (!attributes.pac) {
    attributes = generateAttributesForPosition(Number(r.position ?? 8), Number(r.overall ?? 60)).attributes;
  }

  const age = Number(r.age ?? 16);
  const overall = Number(r.overall ?? 60);
  const potential = Number(r.potential ?? 78);
  const pos = Number(r.position ?? 8);
  const value = Number(r.value ?? 0) || estimateMarketValue(overall, potential, age, pos) || 1_200_000;
  const natId = r.nationality != null ? Number(r.nationality) : 14;

  let fcAttrs: Record<string, number> = {};
  try {
    fcAttrs = JSON.parse(String(r.fc_attributes ?? "{}"));
  } catch {
    fcAttrs = generateDetailedFcAttributes(pos, overall, attributes);
  }
  if (!fcAttrs.acceleration) {
    fcAttrs = generateDetailedFcAttributes(pos, overall, attributes);
  }

  const cosmetics = {
    height: r.height != null ? Number(r.height) : (pos === 0 ? 190 : pos >= 3 && pos <= 5 ? 188 : 178),
    weight: r.weight != null ? Number(r.weight) : 74,
    preferred_foot: r.preferred_foot != null ? Number(r.preferred_foot) : 1,
    weak_foot: r.weak_foot != null ? Number(r.weak_foot) : 3,
    skill_moves: r.skill_moves != null ? Number(r.skill_moves) : 3,
    skin_type: r.skin_type != null ? Number(r.skin_type) : 2,
    hair_color: r.hair_color != null ? Number(r.hair_color) : 1,
    hair_type: r.hair_type != null ? Number(r.hair_type) : 5,
    eye_color: r.eye_color != null ? Number(r.eye_color) : 1,
  };

  return {
    id: String(r.id),
    firstname: String(r.firstname ?? ""),
    lastname: String(r.lastname ?? ""),
    name: String(r.name ?? ""),
    age,
    position: pos,
    position_name: String(r.position_name ?? positionName(pos)),
    overall,
    potential,
    growth: Math.max(0, potential - overall),
    nationality: r.nationality != null ? Number(r.nationality) : null,
    nationality_name: String(r.nationality_name ?? ""),
    nationality_code: r.nationality_code != null ? String(r.nationality_code) : null,
    gender: Number(r.gender ?? 0),
    status: String(r.status ?? "academy") as AcademyProspect["status"],
    category: String(r.category ?? categoryFor(age)) as AcademyCategory,
    personality: persona.key,
    personality_name: persona.name,
    personality_desc: persona.desc,
    morale: Number(r.morale ?? 60),
    development: Number(r.development ?? 0),
    attributes,
    archetype: String(r.archetype ?? "★ Promesa de Cantera"),
    squad_number: Number(r.squad_number ?? 29),
    form: Number(r.form ?? 6),
    fitness: Number(r.fitness ?? 100),
    sharpness: Number(r.sharpness ?? 70),
    value,
    contract_exp: Number(r.contract_exp ?? 2029),
    ...cosmetics,
    fc_attributes: fcAttrs,
    target_position: r.target_position != null ? Number(r.target_position) : null,
    target_position_name: r.target_position_name != null ? String(r.target_position_name) : null,
    pos_training_progress: Number(r.pos_training_progress ?? 0),
    promoted_at: r.promoted_at != null ? String(r.promoted_at) : null,
    command_id: r.command_id != null ? String(r.command_id) : null,
    player_pid: r.player_pid != null ? Number(r.player_pid) : null,
  };
}

/** Inicializa un plantel de cantera realista si el save no tiene aún jugadores en la academia */
function seedInitialAcademy(db: AppDatabase, uid: string): void {
  const count = db.get<{ c: number }>("SELECT COUNT(*) c FROM academy_players WHERE save_uid = ?", uid)?.c ?? 0;
  if (count > 0) return;

  // Generar 15 prospectos realistas distribuidos con variedad posicional
  const initialProspects = [
    { name: "Edward Morgan", age: 21, pos: 14, ovr: 73, pot: 93, num: 8, val: 22_000_000, nat: { id: 14, name: "Inglaterra", code: "gb-eng" }, cat: "U21" as AcademyCategory },
    { name: "Zane Simmonds", age: 20, pos: 23, ovr: 73, pot: 91, num: 9, val: 29_000_000, nat: { id: 14, name: "Inglaterra", code: "gb-eng" }, cat: "U21" as AcademyCategory },
    { name: "Charlie Newman", age: 21, pos: 3, ovr: 72, pot: 88, num: 2, val: 14_000_000, nat: { id: 14, name: "Inglaterra", code: "gb-eng" }, cat: "U21" as AcademyCategory },
    { name: "Adam Pearson", age: 20, pos: 18, ovr: 70, pot: 89, num: 10, val: 8_200_000, nat: { id: 14, name: "Inglaterra", code: "gb-eng" }, cat: "U21" as AcademyCategory },
    { name: "Billy Grivosti", age: 18, pos: 4, ovr: 70, pot: 92, num: 4, val: 5_300_000, nat: { id: 27, name: "Italia", code: "it" }, cat: "U18" as AcademyCategory },
    { name: "Jason Morton", age: 21, pos: 9, ovr: 70, pot: 86, num: 6, val: 7_700_000, nat: { id: 14, name: "Inglaterra", code: "gb-eng" }, cat: "U21" as AcademyCategory },
    { name: "José Caicedo", age: 18, pos: 6, ovr: 70, pot: 90, num: 3, val: 5_300_000, nat: { id: 58, name: "Colombia", code: "co" }, cat: "U18" as AcademyCategory },
    { name: "Ibrahim Godfrey", age: 19, pos: 22, ovr: 68, pot: 87, num: 7, val: 9_500_000, nat: { id: 100, name: "Nigeria", code: "ng" }, cat: "U19" as AcademyCategory },
    { name: "Etienne Guinness-Walker", age: 18, pos: 26, ovr: 67, pot: 88, num: 11, val: 5_200_000, nat: { id: 18, name: "Francia", code: "fr" }, cat: "U18" as AcademyCategory },
    { name: "Luke Munroe", age: 21, pos: 12, ovr: 67, pot: 84, num: 16, val: 6_000_000, nat: { id: 14, name: "Inglaterra", code: "gb-eng" }, cat: "U21" as AcademyCategory },
    { name: "Shota Kurokawa", age: 18, pos: 0, ovr: 67, pot: 87, num: 1, val: 5_200_000, nat: { id: 149, name: "Japón", code: "jp" }, cat: "U18" as AcademyCategory },
    { name: "Mateo Silva", age: 16, pos: 16, ovr: 66, pot: 93, num: 19, val: 4_800_000, nat: { id: 40, name: "Argentina", code: "ar" }, cat: "U16" as AcademyCategory },
    { name: "Thiago Larsson", age: 15, pos: 23, ovr: 63, pot: 94, num: 29, val: 3_200_000, nat: { id: 52, name: "Brasil", code: "br" }, cat: "U15" as AcademyCategory },
    { name: "Luka Kovac", age: 17, pos: 11, ovr: 65, pot: 89, num: 17, val: 3_600_000, nat: { id: 10, name: "Croacia", code: "hr" }, cat: "U18" as AcademyCategory },
    { name: "Noah Jensen", age: 16, pos: 5, ovr: 64, pot: 88, num: 5, val: 2_900_000, nat: { id: 13, name: "Dinamarca", code: "dk" }, cat: "U16" as AcademyCategory },
  ];

  for (const p of initialProspects) {
    const persona = pick(PERSONALITIES);
    const { attributes, archetype } = generateAttributesForPosition(p.pos, p.ovr);
    const cosmetics = generateCosmetics(p.pos, p.ovr, p.nat.id);
    const fcAttributes = generateDetailedFcAttributes(p.pos, p.ovr, attributes);
    const id = crypto.randomUUID();
    const parts = p.name.split(" ");
    const first = parts[0];
    const last = parts.slice(1).join(" ");

    db.run(
      `INSERT INTO academy_players (
         id, save_uid, firstname, lastname, name, age, position, position_name,
         overall, potential, growth, nationality, nationality_name, nationality_code,
         gender, status, category, personality, personality_name, morale, development,
         attributes, archetype, squad_number, form, fitness, sharpness, value, contract_exp,
         height, weight, preferred_foot, weak_foot, skill_moves, skin_type, hair_color, hair_type, eye_color, fc_attributes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'academy', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      uid,
      first,
      last,
      p.name,
      p.age,
      p.pos,
      positionName(p.pos),
      p.ovr,
      p.pot,
      p.pot - p.ovr,
      p.nat.id,
      p.nat.name,
      p.nat.code,
      p.cat,
      persona.key,
      persona.name,
      75,
      JSON.stringify(attributes),
      archetype,
      p.num,
      6,
      100,
      75,
      p.val,
      2029,
      cosmetics.height,
      cosmetics.weight,
      cosmetics.preferred_foot,
      cosmetics.weak_foot,
      cosmetics.skill_moves,
      cosmetics.skin_type,
      cosmetics.hair_color,
      cosmetics.hair_type,
      cosmetics.eye_color,
      JSON.stringify(fcAttributes),
    );
  }
}

export function listAcademy(db: AppDatabase, uid: string): AcademyProspect[] {
  seedInitialAcademy(db, uid);
  const rows = db.all<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE save_uid = ? AND status = 'academy' ORDER BY overall DESC, potential DESC",
    uid,
  );
  return rows.map(prospectFromRow);
}

// ── Misiones de Ojeo de Cantera (Youth Scouting Campaigns) ───────────────────
export function listYouthMissions(db: AppDatabase, uid: string): YouthScoutMission[] {
  const rows = db.all<Record<string, unknown>>(
    "SELECT * FROM youth_scout_missions WHERE save_uid = ? ORDER BY status ASC, created_at DESC",
    uid,
  );
  return rows.map((r) => {
    let reportData: YouthCandidate[] = [];
    try {
      reportData = JSON.parse(String(r.report_data ?? "[]"));
    } catch {
      reportData = [];
    }
    const regionObj = YOUTH_REGIONS.find((x) => x.id === String(r.region));
    return {
      id: String(r.id),
      save_uid: String(r.save_uid),
      scout_name: String(r.scout_name),
      region: String(r.region),
      region_name: regionObj ? `${regionObj.flag} ${regionObj.name}` : String(r.region),
      profile_type: String(r.profile_type ?? "any"),
      duration_days: Number(r.duration_days ?? 30),
      days_left: Number(r.days_left ?? 0),
      cost: Number(r.cost ?? 25000),
      status: String(r.status) as YouthScoutMission["status"],
      report_data: reportData,
      created_at: String(r.created_at),
      completed_at: r.completed_at != null ? String(r.completed_at) : null,
    };
  });
}

export function startYouthMission(
  db: AppDatabase,
  uid: string,
  options: {
    scoutName: string;
    region: string;
    profileType?: string;
    durationDays?: number;
  },
): YouthScoutMission {
  const activeCount = db.get<{ c: number }>(
    "SELECT COUNT(*) c FROM youth_scout_missions WHERE save_uid = ? AND status = 'active'",
    uid,
  )?.c ?? 0;
  if (activeCount >= 3) {
    throw new Error("Tienes el máximo de 3 misiones de cantera activas en curso.");
  }

  const duration = options.durationDays ?? 30;
  const cost = duration === 30 ? 35_000 : duration === 60 ? 60_000 : 85_000;
  const id = crypto.randomUUID();

  db.run(
    `INSERT INTO youth_scout_missions (
       id, save_uid, scout_name, region, profile_type, duration_days, days_left, cost, status, report_data
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', '[]')`,
    id,
    uid,
    options.scoutName || "Ojeador de Cantera",
    options.region || "south_america",
    options.profileType || "any",
    duration,
    duration,
    cost,
  );

  return listYouthMissions(db, uid).find((m) => m.id === id)!;
}

export function cancelYouthMission(db: AppDatabase, uid: string, missionId: string): void {
  db.run(
    "UPDATE youth_scout_missions SET status = 'cancelled', completed_at = ? WHERE id = ? AND save_uid = ?",
    new Date().toISOString(),
    missionId,
    uid,
  );
}

/** Genera candidatos scouted para un informe de cantera completado */
function generateYouthReportCandidates(region: string, profileType: string): YouthCandidate[] {
  const regionObj = YOUTH_REGIONS.find((r) => r.id === region) ?? pick(YOUTH_REGIONS);
  const count = 3 + rnd(3); // 3 a 5 prospectos
  const candidates: YouthCandidate[] = [];

  for (let i = 0; i < count; i++) {
    const first = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const nat = pick(regionObj.nats);

    let pos = pick(POSITIONS);
    if (profileType === "scorer") pos = pick([21, 22, 23, 24, 25, 26]);
    else if (profileType === "playmaker" || profileType === "technical") pos = pick([8, 12, 14, 16, 17, 18]);
    else if (profileType === "defensive") pos = pick([1, 2, 3, 4, 5, 6, 7, 9, 10, 11]);
    else if (profileType === "physical") pos = pick([3, 4, 5, 9, 10, 21, 22]);

    const age = 14 + rnd(4); // 14-17
    const overall = 54 + rnd(18); // 54-71
    const potential = Math.min(94, overall + 14 + rnd(16)); // 74-94
    const growth = potential - overall;
    const persona = pick(PERSONALITIES);
    const { attributes, archetype } = generateAttributesForPosition(pos, overall, profileType);
    const cosmetics = generateCosmetics(pos, overall, nat.id);
    const fcAttributes = generateDetailedFcAttributes(pos, overall, attributes);
    const value = estimateMarketValue(overall, potential, age, pos) || Math.round(overall * 60000);

    candidates.push({
      id: crypto.randomUUID(),
      firstname: first,
      lastname: last,
      name: `${first} ${last}`,
      age,
      position: pos,
      position_name: positionName(pos),
      overall,
      potential,
      growth,
      nationality: nat.id,
      nationality_name: nat.name,
      nationality_code: nat.code,
      personality: persona.key,
      personality_name: persona.name,
      personality_desc: persona.desc,
      attributes,
      archetype,
      value,
      form: 6 + rnd(3),
      fitness: 100,
      sharpness: 70 + rnd(25),
      squad_number: 14 + rnd(80),
      ...cosmetics,
      fc_attributes: fcAttributes,
    });
  }

  return candidates;
}

/** Fichar un candidato del informe de ojeo e incorporarlo a la academia */
export function signYouthCandidate(
  db: AppDatabase,
  uid: string,
  missionId: string,
  candidateId: string,
): AcademyProspect {
  const mission = db.get<Record<string, unknown>>(
    "SELECT * FROM youth_scout_missions WHERE id = ? AND save_uid = ?",
    missionId,
    uid,
  );
  if (!mission) throw new Error("Misión no encontrada");

  let reportData: YouthCandidate[] = [];
  try {
    reportData = JSON.parse(String(mission.report_data ?? "[]"));
  } catch {
    reportData = [];
  }

  const cand = reportData.find((c) => c.id === candidateId);
  if (!cand) throw new Error("Candidato no encontrado en el informe");

  const cat = categoryFor(cand.age);

  // Insertar en la academia
  db.run(
    `INSERT INTO academy_players (
       id, save_uid, firstname, lastname, name, age, position, position_name,
       overall, potential, growth, nationality, nationality_name, nationality_code,
       gender, status, category, personality, personality_name, morale, development,
       attributes, archetype, squad_number, form, fitness, sharpness, value, contract_exp,
       height, weight, preferred_foot, weak_foot, skill_moves, skin_type, hair_color, hair_type, eye_color, fc_attributes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'academy', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    cand.id,
    uid,
    cand.firstname,
    cand.lastname,
    cand.name,
    cand.age,
    cand.position,
    cand.position_name,
    cand.overall,
    cand.potential,
    cand.growth,
    cand.nationality,
    cand.nationality_name,
    cand.nationality_code ?? null,
    cat,
    cand.personality ?? null,
    cand.personality_name ?? null,
    75,
    JSON.stringify(cand.attributes ?? {}),
    cand.archetype ?? null,
    cand.squad_number ?? null,
    cand.form ?? 6,
    cand.fitness ?? 100,
    cand.sharpness ?? 70,
    cand.value ?? null,
    2029,
    cand.height ?? null,
    cand.weight ?? null,
    cand.preferred_foot ?? null,
    cand.weak_foot ?? null,
    cand.skill_moves ?? null,
    cand.skin_type ?? null,
    cand.hair_color ?? null,
    cand.hair_type ?? null,
    cand.eye_color ?? null,
    JSON.stringify(cand.fc_attributes ?? {}),
  );

  // Remover candidato fichado del informe
  const updatedReport = reportData.filter((c) => c.id !== candidateId);
  db.run(
    "UPDATE youth_scout_missions SET report_data = ? WHERE id = ?",
    JSON.stringify(updatedReport),
    missionId,
  );

  // Registrar en el diario
  db.run(
    `INSERT INTO academy_journal (save_uid, player_id, action, category, result, game_date)
     VALUES (?, ?, 'scout_sign', ?, ?, ?)`,
    uid,
    cand.id,
    cat,
    JSON.stringify({ text: `Fichado mediante misión de cantera en ${mission.region}` }),
    db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date ?? null,
  );

  return prospectFromRow(db.get<Record<string, unknown>>("SELECT * FROM academy_players WHERE id = ?", cand.id)!);
}

/** Descartar un candidato del informe de ojeo */
export function dismissYouthCandidate(
  db: AppDatabase,
  uid: string,
  missionId: string,
  candidateId: string,
): void {
  const mission = db.get<Record<string, unknown>>(
    "SELECT * FROM youth_scout_missions WHERE id = ? AND save_uid = ?",
    missionId,
    uid,
  );
  if (!mission) return;

  let reportData: YouthCandidate[] = [];
  try {
    reportData = JSON.parse(String(mission.report_data ?? "[]"));
  } catch {
    reportData = [];
  }

  const updatedReport = reportData.filter((c) => c.id !== candidateId);
  db.run(
    "UPDATE youth_scout_missions SET report_data = ? WHERE id = ?",
    JSON.stringify(updatedReport),
    missionId,
  );
}

/**
 * Tick diario de misiones de cantera:
 * Al llegar a 0 días restantes, genera el informe con los prospectos ojeados.
 */
export function tickYouthMissions(db: AppDatabase, uid: string, days: number): YouthScoutMission[] {
  const completedMissions: YouthScoutMission[] = [];
  const missions = db.all<Record<string, unknown>>(
    "SELECT * FROM youth_scout_missions WHERE save_uid = ? AND status = 'active'",
    uid,
  );

  for (const m of missions) {
    const left = Math.max(0, Number(m.days_left ?? 0) - days);
    if (left > 0) {
      db.run("UPDATE youth_scout_missions SET days_left = ? WHERE id = ?", left, String(m.id));
    } else {
      const candidates = generateYouthReportCandidates(String(m.region), String(m.profile_type ?? "any"));
      const completedAt = new Date().toISOString();
      db.run(
        `UPDATE youth_scout_missions
         SET status = 'done', days_left = 0, report_data = ?, completed_at = ?
         WHERE id = ?`,
        JSON.stringify(candidates),
        completedAt,
        String(m.id),
      );

      const regionObj = YOUTH_REGIONS.find((x) => x.id === String(m.region));
      const regionName = regionObj ? `${regionObj.flag} ${regionObj.name}` : String(m.region);

      // Crear evento en el inbox
      const eventId = crypto.randomUUID();
      db.run(
        `INSERT INTO events (
           id, save_uid, kind, title, body, tone, context, options, status, game_date
         ) VALUES (?, ?, 'scout', ?, ?, 'good', ?, ?, 'open', ?)`,
        eventId,
        uid,
        `📋 Informe de Misión de Cantera: ${regionName}`,
        `Tu ojeador ${m.scout_name} ha finalizado la campaña de cantera en ${regionName}. Ha detectado ${candidates.length} jóvenes promesas listas para ser evaluadas e incorporadas a la academia.`,
        JSON.stringify({
          mission_id: m.id,
          region: m.region,
          candidates_count: candidates.length,
          top_potential: Math.max(...candidates.map((c) => c.potential)),
        }),
        JSON.stringify([
          { id: "view_report", label: "Ver Informe de Cantera", effect: { kind: "none" } },
          { id: "dismiss", label: "Descartar", effect: { kind: "none" } },
        ]),
        db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date ?? null,
      );

      completedMissions.push(listYouthMissions(db, uid).find((x) => x.id === String(m.id))!);
    }
  }

  return completedMissions;
}

/** Tick de reclutamiento natural local periódico (1 cada 35-45 días) */
export function tickNaturalIntake(db: AppDatabase, uid: string, days: number): AcademyProspect | null {
  const save = db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid);
  const currentCount = db.get<{ c: number }>("SELECT COUNT(*) c FROM academy_players WHERE save_uid = ? AND status = 'academy'", uid)?.c ?? 0;
  if (currentCount >= 28) return null;

  // Probabilidad moderada por día (~1 cada 35 días)
  const roll = Math.random();
  if (roll > 0.035 * days) return null;

  const prospect = generateProspect(db, uid, { forceAge: 15 + rnd(3) });

  // Crear evento en el Inbox
  const eventId = crypto.randomUUID();
  db.run(
    `INSERT INTO events (
       id, save_uid, kind, title, body, tone, context, options, status, game_date
     ) VALUES (?, ?, 'youth', ?, ?, 'good', ?, ?, 'open', ?)`,
    eventId,
    uid,
    `🌟 Nueva Promesa en la Cantera Local: ${prospect.name}`,
    `Los ojeadores de la cantera han descubierto al joven ${prospect.name} (${prospect.age} años, ${prospect.position_name}) con una proyección estimada de ${prospect.potential} de potencial. Se ha incorporado a la categoría ${prospect.category}.`,
    JSON.stringify({
      playerid: prospect.id,
      player: prospect.name,
      overall: prospect.overall,
      potential: prospect.potential,
      category: prospect.category,
    }),
    JSON.stringify([
      { id: "view_academy", label: "Ver en la Academia", effect: { kind: "none" } },
      { id: "dismiss", label: "Aceptar", effect: { kind: "none" } },
    ]),
    save?.game_date ?? null,
  );

  return prospect;
}

// ── Mover de categoría ───────────────────────────────────────────────────────
export function moveCategory(
  db: AppDatabase,
  uid: string,
  prospectId: string,
  category: AcademyCategory,
): AcademyProspect {
  const row = db.get<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE id = ? AND save_uid = ?",
    prospectId,
    uid,
  );
  if (!row) throw new Error("prospecto no encontrado");
  if (String(row.status) !== "academy") throw new Error("solo se mueven prospectos activos");

  const age = Number(row.age ?? 0);
  const min = categoryMin(category);
  const max = categoryMax(category);
  if (age > max) {
    throw new Error(`Un jugador de ${age} años no puede jugar en la ${category} (máx ${max}).`);
  }
  if (age < min) {
    throw new Error(`Un jugador de ${age} años no encaja en la ${category} (mín ${min}).`);
  }

  db.run(
    "UPDATE academy_players SET category = ? WHERE id = ? AND save_uid = ?",
    category,
    prospectId,
    uid,
  );
  db.run(
    `INSERT INTO academy_journal (save_uid, player_id, action, category, result, game_date)
     VALUES (?, ?, 'move', ?, ?, ?)`,
    uid,
    prospectId,
    category,
    JSON.stringify({ text: `Subido a la ${category}` }),
    db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date ?? null,
  );

  return listAcademy(db, uid).find((p) => p.id === prospectId)!;
}

// ── Interacciones del entrenador ─────────────────────────────────────────────
export function interactProspect(
  db: AppDatabase,
  uid: string,
  prospectId: string,
  action: AcademyInteraction,
): InteractionResult {
  const row = db.get<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE id = ? AND save_uid = ?",
    prospectId,
    uid,
  );
  if (!row) throw new Error("prospecto no encontrado");
  if (String(row.status) !== "academy") throw new Error("prospecto no activo");

  const persona = personality(String(row.personality ?? "professional"));
  const effect = persona.interact[action] ?? { morale: 0, dev: 0 };
  const morale = clamp(Number(row.morale ?? 60) + effect.morale, 0, 100);
  const dev = Number(row.development ?? 0) + effect.dev * (0.6 + Math.random() * 0.8);
  const devFloor = Math.min(dev, 100);

  let overall = Number(row.overall ?? 0);
  let potential = Number(row.potential ?? 0);
  let leveledUp = false;
  let potentialUp = false;
  if (devFloor >= 100 && overall < potential) {
    overall += 1;
    leveledUp = true;
    if (Math.random() < 0.12 && potential < 94) {
      potential += 1;
      potentialUp = true;
    }
  }
  const growth = Math.max(0, potential - overall);

  db.run(
    `UPDATE academy_players SET morale = ?, development = ?, overall = ?, potential = ?, growth = ?
     WHERE id = ? AND save_uid = ?`,
    morale,
    leveledUp ? 0 : devFloor,
    overall,
    potential,
    growth,
    prospectId,
    uid,
  );

  const result = {
    morale,
    dev: leveledUp ? 0 : devFloor,
    leveledUp,
    potentialUp,
    text: interactionText(action, persona.name, leveledUp, potentialUp),
  };
  const created = db.run(
    `INSERT INTO academy_journal (save_uid, player_id, action, category, result, game_date)
     VALUES (?, ?, ?, ?, ?, ?)`,
    uid,
    prospectId,
    action,
    String(row.category ?? "U18"),
    JSON.stringify(result),
    db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date ?? null,
  );

  const player = listAcademy(db, uid).find((p) => p.id === prospectId)!;
  return {
    player,
    journal: journalEntry(db, Number(created.lastInsertRowid))!,
  };
}

function interactionText(action: AcademyInteraction, personaName: string, leveledUp: boolean, potentialUp: boolean): string {
  const base: Record<AcademyInteraction, string> = {
    train: "Sesión de entrenamiento individualizada.",
    praise: "Reconocimiento público por el esfuerzo.",
    motivate: "Charla motivadora en el vestuario.",
    discipline: "Llamada de atención y pautas claras.",
    rest: "Jornada de descanso y recuperación.",
  };
  let text = `${base[action]} (${personaName}).`;
  if (leveledUp) text += " ¡El jugador ha subido de nivel!";
  if (potentialUp) text += " ¡Su potencial ha crecido!";
  return text;
}

export function listJournal(db: AppDatabase, uid: string, playerId?: string): AcademyJournalEntry[] {
  const rows = db.all<Record<string, unknown>>(
    playerId
      ? `SELECT * FROM academy_journal WHERE save_uid = ? AND player_id = ? ORDER BY id DESC LIMIT 30`
      : `SELECT * FROM academy_journal WHERE save_uid = ? ORDER BY id DESC LIMIT 50`,
    playerId ? uid : uid,
    ...(playerId ? [playerId] : []),
  );
  return rows.map((r) => journalEntry(db, Number(r.id))!);
}

function journalEntry(db: AppDatabase, id: number): AcademyJournalEntry | null {
  const r = db.get<Record<string, unknown>>("SELECT * FROM academy_journal WHERE id = ?", id);
  if (!r) return null;
  return {
    id: Number(r.id),
    save_uid: String(r.save_uid),
    player_id: String(r.player_id),
    action: String(r.action),
    category: r.category != null ? String(r.category) : null,
    result: JSON.parse(String(r.result ?? "{}")),
    game_date: r.game_date != null ? String(r.game_date) : null,
    created_at: String(r.created_at),
  };
}

// ── Crecimiento diario y Adaptación Posicional ───────────────────────────────
export function tickAcademyGrowth(db: AppDatabase, uid: string, days: number): { leveledUp: number; posCompleted: number } {
  const rows = db.all<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE save_uid = ? AND status = 'academy'",
    uid,
  );
  let leveledUp = 0;
  let posCompleted = 0;
  const save = db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid);

  // Consultar entrenadores para calcular bonificaciones tácticas
  const coaches = listAcademyCoaches(db, uid);

  for (const r of rows) {
    const persona = personality(String(r.personality ?? "professional"));
    const morale = Number(r.morale ?? 60);
    const moraleFactor = 0.6 + (morale / 100) * 0.8;
    const cat = CATEGORIES.find((c) => c.id === String(r.category ?? "U18"));
    const categoryFactor = cat ? 0.9 + (cat.max / 21) * 0.5 : 1.0;
    const coachForCat = coaches.find((c) => c.category === String(r.category ?? "U18"));
    const tacticalBonus = 1.0 + ((coachForCat?.tactical_dev ?? 75) - 70) * 0.01;

    const base = 0.55;
    let dev = Number(r.development ?? 0);
    let overall = Number(r.overall ?? 0);
    let potential = Number(r.potential ?? 0);

    const drift = persona.moraleDrift * days;
    const m = clamp(morale + drift, 0, 100);

    for (let i = 0; i < days && overall < potential; i++) {
      dev += base * persona.growthMult * moraleFactor * categoryFactor * (0.8 + Math.random() * 0.4);
      if (dev >= 100) {
        overall += 1;
        dev = 0;
        leveledUp++;
        if (Math.random() < 0.06 && potential < 94) potential += 1;
      }
    }

    // Progreso de reentrenamiento de posición
    let targetPos = r.target_position != null ? Number(r.target_position) : null;
    let targetPosName = r.target_position_name != null ? String(r.target_position_name) : null;
    let posProgress = Number(r.pos_training_progress ?? 0);
    let curPos = Number(r.position ?? 8);
    let curPosName = String(r.position_name ?? positionName(curPos));

    if (targetPos != null) {
      // 1.8% a 3.2% diario de progreso según juventud y entrenador
      const dailyPosRate = (2.2 + (Math.random() * 0.8 - 0.4)) * tacticalBonus * (Number(r.age ?? 16) <= 17 ? 1.2 : 1.0);
      posProgress = Math.min(100, posProgress + dailyPosRate * days);

      if (posProgress >= 100) {
        // Conversión completa de posición
        curPos = targetPos;
        curPosName = targetPosName || positionName(targetPos);
        targetPos = null;
        targetPosName = null;
        posProgress = 0;
        posCompleted++;

        // Registrar en el diario
        db.run(
          `INSERT INTO academy_journal (save_uid, player_id, action, category, result, game_date)
           VALUES (?, ?, 'pos_training', ?, ?, ?)`,
          uid,
          String(r.id),
          String(r.category ?? "U18"),
          JSON.stringify({ text: `¡Reentrenamiento completado con éxito! Nueva posición natural: ${curPosName}.` }),
          save?.game_date ?? null,
        );
      }
    }

    db.run(
      `UPDATE academy_players 
       SET development = ?, overall = ?, potential = ?, growth = ?, morale = ?,
           position = ?, position_name = ?, target_position = ?, target_position_name = ?, pos_training_progress = ?
       WHERE id = ?`,
      Math.min(dev, 100),
      overall,
      potential,
      Math.max(0, potential - overall),
      m,
      curPos,
      curPosName,
      targetPos,
      targetPosName,
      posProgress,
      String(r.id),
    );
  }

  return { leveledUp, posCompleted };
}

// ── Iniciar o Cancelar Reentrenamiento de Posición ────────────────────────────
export function startPositionTraining(
  db: AppDatabase,
  uid: string,
  prospectId: string,
  targetPos: number,
): AcademyProspect {
  const row = db.get<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE id = ? AND save_uid = ?",
    prospectId,
    uid,
  );
  if (!row) throw new Error("Prospecto no encontrado");

  const curPos = Number(row.position ?? 8);
  if (curPos === targetPos) {
    throw new Error("El jugador ya tiene asignada esta posición.");
  }

  const targetName = positionName(targetPos);

  db.run(
    "UPDATE academy_players SET target_position = ?, target_position_name = ?, pos_training_progress = 0 WHERE id = ?",
    targetPos,
    targetName,
    prospectId,
  );

  const save = db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid);
  db.run(
    `INSERT INTO academy_journal (save_uid, player_id, action, category, result, game_date)
     VALUES (?, ?, 'pos_training', ?, ?, ?)`,
    uid,
    prospectId,
    String(row.category ?? "U18"),
    JSON.stringify({ text: `Inició plan de reentrenamiento de posición hacia ${targetName}.` }),
    save?.game_date ?? null,
  );

  return prospectFromRow(db.get<Record<string, unknown>>("SELECT * FROM academy_players WHERE id = ?", prospectId)!);
}

export function cancelPositionTraining(
  db: AppDatabase,
  uid: string,
  prospectId: string,
): AcademyProspect {
  db.run(
    "UPDATE academy_players SET target_position = NULL, target_position_name = NULL, pos_training_progress = 0 WHERE id = ? AND save_uid = ?",
    prospectId,
    uid,
  );
  return prospectFromRow(db.get<Record<string, unknown>>("SELECT * FROM academy_players WHERE id = ?", prospectId)!);
}

// ── Gestión del Cuerpo Técnico de Cantera (Staff Sub-21, Sub-18, Sub-16) ─────
function seedInitialCoaches(db: AppDatabase, uid: string): void {
  const count = db.get<{ c: number }>("SELECT COUNT(*) c FROM academy_coaches WHERE save_uid = ?", uid)?.c ?? 0;
  if (count > 0) return;

  const defaultCoaches = [
    {
      id: crypto.randomUUID(),
      category: "U21" as AcademyCategory,
      name: "Marcus Vance",
      role: "Entrenador Principal Sub-21",
      tactical_dev: 84,
      motivation: 82,
      specialty: "Juego de Posesión y Salida Limpia",
      salary: 4500,
      avatar: "👨‍🏫",
    },
    {
      id: crypto.randomUUID(),
      category: "U18" as AcademyCategory,
      name: "Santiago Valderrama",
      role: "Entrenador Principal Sub-18",
      tactical_dev: 80,
      motivation: 86,
      specialty: "Transiciones Rápidas y Finalización",
      salary: 3200,
      avatar: "👨‍💼",
    },
    {
      id: crypto.randomUUID(),
      category: "U16" as AcademyCategory,
      name: "Daan de Jong",
      role: "Entrenador Principal Sub-16 / Infantil",
      tactical_dev: 88,
      motivation: 85,
      specialty: "Técnica Individual y Polivalencia",
      salary: 2800,
      avatar: "📋",
    },
  ];

  for (const c of defaultCoaches) {
    db.run(
      `INSERT INTO academy_coaches (
         id, save_uid, category, name, role, tactical_dev, motivation, specialty, salary, avatar, reports
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')`,
      c.id,
      uid,
      c.category,
      c.name,
      c.role,
      c.tactical_dev,
      c.motivation,
      c.specialty,
      c.salary,
      c.avatar,
    );
  }
}

export function listAcademyCoaches(db: AppDatabase, uid: string): AcademyCoach[] {
  seedInitialCoaches(db, uid);
  const rows = db.all<Record<string, unknown>>(
    "SELECT * FROM academy_coaches WHERE save_uid = ? ORDER BY category DESC",
    uid,
  );

  // Generar informes periódicos inteligentes si no existen
  const prospects = db.all<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE save_uid = ? AND status = 'academy'",
    uid,
  ).map(prospectFromRow);

  return rows.map((r) => {
    let reports: AcademyStaffReport[] = [];
    try {
      reports = JSON.parse(String(r.reports ?? "[]"));
    } catch {
      reports = [];
    }

    if (reports.length === 0) {
      const catProspects = prospects.filter((p) => p.category === String(r.category));
      const recs: AcademyStaffReport["recommendations"] = [];

      for (const p of catProspects) {
        if (p.attributes.pac >= 78 && p.attributes.dri >= 74 && (p.position === 2 || p.position === 3 || p.position === 6)) {
          recs.push({
            player_id: p.id,
            player_name: p.name,
            type: "pos_change",
            text: `Posee una velocidad (${p.attributes.pac}) y regate (${p.attributes.dri}) excepcionales para un lateral. Recomiendo reentrenarlo a Extremo (ED/EI).`,
            suggested_pos: p.preferred_foot === 2 ? 26 : 22,
            suggested_pos_name: p.preferred_foot === 2 ? "EI" : "ED",
          });
        } else if (p.overall >= 71) {
          recs.push({
            player_id: p.id,
            player_name: p.name,
            type: "promotion",
            text: `Ha alcanzado ${p.overall} de OVR y domina la categoría ${p.category}. Está listo para debutar con el primer equipo.`,
          });
        }
      }

      if (recs.length === 0 && catProspects.length > 0) {
        const top = catProspects[0];
        recs.push({
          player_id: top.id,
          player_name: top.name,
          type: "intensive_training",
          text: `Muestra un gran compromiso en las sesiones de ${String(r.specialty)}. Mantener plan de desarrollo intensivo.`,
        });
      }

      reports = [
        {
          id: crypto.randomUUID(),
          date: "Informe Técnico Mensual",
          author: String(r.name),
          category: String(r.category) as AcademyCategory,
          title: `Evaluación de Rendimiento ${r.category}`,
          summary: `Seguimiento de la plantilla ${r.category}. Buen nivel de intensidad y adherencia a las directrices tácticas.`,
          recommendations: recs,
        },
      ];

      db.run(
        "UPDATE academy_coaches SET reports = ? WHERE id = ?",
        JSON.stringify(reports),
        String(r.id),
      );
    }

    return {
      id: String(r.id),
      save_uid: String(r.save_uid),
      category: String(r.category) as AcademyCategory,
      name: String(r.name),
      role: String(r.role),
      tactical_dev: Number(r.tactical_dev ?? 75),
      motivation: Number(r.motivation ?? 75),
      specialty: String(r.specialty ?? "Formación Integral"),
      salary: Number(r.salary ?? 2500),
      avatar: String(r.avatar ?? "👨‍🏫"),
      reports,
      created_at: String(r.created_at),
    };
  });
}

export function hireAcademyCoach(
  db: AppDatabase,
  uid: string,
  coachId: string,
  coachData: Partial<AcademyCoach>,
): AcademyCoach {
  db.run(
    `UPDATE academy_coaches 
     SET name = COALESCE(?, name),
         tactical_dev = COALESCE(?, tactical_dev),
         motivation = COALESCE(?, motivation),
         specialty = COALESCE(?, specialty),
         salary = COALESCE(?, salary),
         avatar = COALESCE(?, avatar),
         reports = '[]'
     WHERE id = ? AND save_uid = ?`,
    coachData.name ?? null,
    coachData.tactical_dev ?? null,
    coachData.motivation ?? null,
    coachData.specialty ?? null,
    coachData.salary ?? null,
    coachData.avatar ?? null,
    coachId,
    uid,
  );
  return listAcademyCoaches(db, uid).find((c) => c.id === coachId)!;
}

// ── Chat Interactivo con el Canterano ────────────────────────────────────────
export function listAcademyPlayerChat(db: AppDatabase, uid: string, playerId: string): AcademyChatMessage[] {
  const rows = db.all<Record<string, unknown>>(
    "SELECT * FROM academy_player_chat WHERE save_uid = ? AND player_id = ? ORDER BY id ASC LIMIT 50",
    uid,
    playerId,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    save_uid: String(r.save_uid),
    player_id: String(r.player_id),
    sender: String(r.sender) as "coach" | "player",
    text: String(r.text),
    effect: r.effect ? JSON.parse(String(r.effect)) : undefined,
    created_at: String(r.created_at),
  }));
}

export function sendAcademyPlayerChat(
  db: AppDatabase,
  uid: string,
  playerId: string,
  text: string,
  promptKey?: string,
): { player: AcademyProspect; message: AcademyChatMessage; reply: AcademyChatMessage } {
  const pRow = db.get<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE id = ? AND save_uid = ?",
    playerId,
    uid,
  );
  if (!pRow) throw new Error("Canterano no encontrado");

  const player = prospectFromRow(pRow);
  const persona = personality(player.personality);
  let moraleDelta = 0;
  let replyText = "";

  const q = (promptKey || text).toLowerCase();

  if (q.includes("desarrollo") || q.includes("progreso") || q.includes("plan")) {
    if (persona.key === "quick_learner") {
      moraleDelta = 6;
      replyText = `¡Muchas gracias míster! Me encanta el plan de trabajo. Siento que cada día entiendo mejor los movimientos que me pide y voy a dar el 110%.`;
    } else if (persona.key === "party_animal") {
      moraleDelta = -2;
      replyText = `Tranquilo míster, sé que a veces me cuesta concentrarme pero cuando entro a la cancha rindo. Intentaré cuidarme más.`;
    } else {
      moraleDelta = 4;
      replyText = `Entendido míster. Sé que con trabajo duro podré ganarme una oportunidad con el primer equipo.`;
    }
  } else if (q.includes("posicion") || q.includes("pos") || q.includes("reentrenar")) {
    if (persona.key === "leader" || persona.key === "professional") {
      moraleDelta = 5;
      replyText = `Si usted cree que en esa posición aporto más al equipo, cuente conmigo. Me adaptaré rápido a las nuevas exigencias.`;
    } else {
      moraleDelta = 2;
      replyText = `Es un cambio importante para mí, pero confío en su criterio técnico. Empezaré a enfocarme en los nuevos conceptos tácticos.`;
    }
  } else if (q.includes("elogio") || q.includes("bien") || q.includes("felicidades") || q.includes("rendimiento")) {
    moraleDelta = 8;
    replyText = `¡Gracias míster! Que el entrenador valore mi esfuerzo me motiva muchísimo a seguir creciendo en la cantera.`;
  } else if (q.includes("disciplina") || q.includes("esfuerzo") || q.includes("atencion") || q.includes("intensidad")) {
    if (persona.key === "party_animal") {
      moraleDelta = -5;
      replyText = `Mensaje recibido, míster. No habrá más distracciones. Voy a demostrarle en el próximo entrenamiento que estoy comprometido.`;
    } else {
      moraleDelta = 3;
      replyText = `Tiene toda la razón. Asumo la autocrítica y voy a subir la intensidad desde mañana mismo.`;
    }
  } else {
    moraleDelta = 3;
    replyText = `Gracias por hablar conmigo míster. Trabajaré duro en cada sesión para estar a la altura del club.`;
  }

  // Guardar mensaje del entrenador
  db.run(
    "INSERT INTO academy_player_chat (save_uid, player_id, sender, text) VALUES (?, ?, 'coach', ?)",
    uid,
    playerId,
    text,
  );
  const coachMsgId = db.get<{ id: number }>("SELECT last_insert_rowid() AS id")?.id ?? 1;

  // Guardar respuesta del canterano con el efecto de moral
  db.run(
    "INSERT INTO academy_player_chat (save_uid, player_id, sender, text, effect) VALUES (?, ?, 'player', ?, ?)",
    uid,
    playerId,
    replyText,
    JSON.stringify({ moraleDelta, text: `Moral ${moraleDelta >= 0 ? "+" : ""}${moraleDelta}` }),
  );
  const replyMsgId = db.get<{ id: number }>("SELECT last_insert_rowid() AS id")?.id ?? 2;

  // Actualizar moral del canterano
  const newMorale = clamp(player.morale + moraleDelta, 0, 100);
  db.run("UPDATE academy_players SET morale = ? WHERE id = ?", newMorale, playerId);

  const updatedPlayer = prospectFromRow(db.get<Record<string, unknown>>("SELECT * FROM academy_players WHERE id = ?", playerId)!);

  return {
    player: updatedPlayer,
    message: {
      id: coachMsgId,
      save_uid: uid,
      player_id: playerId,
      sender: "coach",
      text,
      created_at: new Date().toISOString(),
    },
    reply: {
      id: replyMsgId,
      save_uid: uid,
      player_id: playerId,
      sender: "player",
      text: replyText,
      effect: { moraleDelta, text: `Moral ${moraleDelta >= 0 ? "+" : ""}${moraleDelta}` },
      created_at: new Date().toISOString(),
    },
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

/** Promueve un prospecto al primer equipo */
export function promoteProspect(
  db: AppDatabase,
  queue: CommandQueue,
  uid: string,
  prospectId: string,
  teamid: number,
): AcademyProspect {
  const row = db.get<Record<string, unknown>>(
    "SELECT * FROM academy_players WHERE id = ? AND save_uid = ?",
    prospectId,
    uid,
  );
  if (!row) throw new Error("prospecto no encontrado");
  if (String(row.status) !== "academy") throw new Error("prospecto ya promovido o liberado");

  const save = db.get<{ game_date: string | null; user_teamid: number | null }>(
    "SELECT game_date, user_teamid FROM saves WHERE save_uid = ?",
    uid,
  );

  const gameDate = save?.game_date ?? "2026-08-01";
  const gameYear = Number(gameDate.slice(0, 4)) || 2026;
  const age = Number(row.age ?? 16);
  // Cálculo exacto de días para birthdate en FC26
  const birthDateDays = Math.floor(((gameYear - age) - 1582.78) * 365.2425 + 180);

  let fcAttrs: Record<string, number> = {};
  try {
    fcAttrs = JSON.parse(String(row.fc_attributes ?? "{}"));
  } catch {
    fcAttrs = {};
  }
  if (!fcAttrs.acceleration) {
    let youthAttrs: YouthAttributes;
    try {
      youthAttrs = JSON.parse(String(row.attributes ?? "{}"));
    } catch {
      youthAttrs = generateAttributesForPosition(Number(row.position ?? 8), Number(row.overall ?? 60)).attributes;
    }
    fcAttrs = generateDetailedFcAttributes(Number(row.position ?? 8), Number(row.overall ?? 60), youthAttrs);
  }

  const height = Number(row.height ?? 180);
  const bodyTypeCode = height > 188 ? 3 : height < 174 ? 1 : 2;

  // Asignar un ID de jugador único y válido para FC26 (rango regens/custom >= 480001)
  const maxPlayerRow = db.get<{ max_id: number | null }>(
    `SELECT MAX(playerid) as max_id FROM (
       SELECT MAX(playerid) as playerid FROM players WHERE save_uid = ?
       UNION ALL
       SELECT MAX(playerid) as playerid FROM team_players WHERE save_uid = ?
     )`,
    uid,
    uid,
  );
  const allocatedPid = Math.max(480001, (maxPlayerRow?.max_id ?? 480000) + 1);

  // 1. Encolar inserción en la tabla players de FC26 con todos los campos cosméticos y 29 atributos
  const cmd = queue.enqueue("insert_row", {
    table: "players",
    row: {
      playerid: allocatedPid,
      firstname: String(row.firstname ?? ""),
      lastname: String(row.lastname ?? ""),
      commonname: String(row.name ?? ""),
      nationality: Number(row.nationality ?? 52),
      preferredposition1: Number(row.position ?? 8),
      overallrating: Number(row.overall ?? 55),
      potential: Number(row.potential ?? 70),
      age,
      birthdate: birthDateDays,
      height,
      weight: Number(row.weight ?? 75),
      preferredfoot: Number(row.preferred_foot ?? 1),
      weakfootabilitytypecode: Number(row.weak_foot ?? 3),
      skillmoves: Number(row.skill_moves ?? 3),
      headassetid: 0,
      headclasscode: 0,
      headvariation: 0,
      skintypecode: Number(row.skin_type ?? 2),
      haircolorcode: Number(row.hair_color ?? 1),
      hairtypecode: Number(row.hair_type ?? 5),
      eyecolorcode: Number(row.eye_color ?? 1),
      bodytypecode: bodyTypeCode,
      jerseynumber: Number(row.squad_number ?? 29),
      ...fcAttrs,
    },
  });

  // 2. Encolar inserción en editedplayernames para que el nombre se visualice en los menús de FC26
  queue.enqueue("insert_row", {
    table: "editedplayernames",
    row: {
      playerid: allocatedPid,
      surname: String(row.lastname ?? ""),
      firstname: String(row.firstname ?? ""),
      commonname: String(row.name ?? ""),
    },
  });

  // 3. Encolar enlace y contrato formal de Modo Carrera con TransferPlayer
  const userTeamId = save?.user_teamid ?? teamid;
  if (userTeamId && userTeamId > 0) {
    queue.enqueue("insert_row", {
      table: "teamplayerlinks",
      row: {
        playerid: allocatedPid,
        teamid: userTeamId,
        position: 28, // Reserva / Banquillo en FC26 (rango 0..33)
        jerseynumber: Number(row.squad_number ?? 29),
      },
    });
    // Formalizar contrato en Modo Carrera para que aparezca en Central de Plantilla
    queue.enqueue("transfer_player", {
      playerid: allocatedPid,
      to_teamid: userTeamId,
      from_teamid: 0,
      wage: 1000,
      contract_months: 36,
      transfersum: 0,
    });
  }

  db.run(
    "UPDATE academy_players SET status = 'promoted', promoted_at = ?, command_id = ?, player_pid = ? WHERE id = ?",
    new Date().toISOString(),
    cmd.id,
    allocatedPid,
    prospectId,
  );

  db.run(
    `INSERT INTO academy_journal (save_uid, player_id, action, category, result, game_date)
     VALUES (?, ?, 'promote', ?, ?, ?)`,
    uid,
    prospectId,
    String(row.category ?? "U18"),
    JSON.stringify({ text: `Promovido al primer equipo (dorsal #${row.squad_number}). Comando de creación encolado.` }),
    save?.game_date ?? null,
  );

  return prospectFromRow(db.get<Record<string, unknown>>("SELECT * FROM academy_players WHERE id = ?", prospectId)!);
}

export function releaseProspect(db: AppDatabase, uid: string, prospectId: string): void {
  db.run(
    "UPDATE academy_players SET status = 'released', promoted_at = ? WHERE id = ? AND save_uid = ?",
    new Date().toISOString(),
    prospectId,
    uid,
  );
  db.run(
    `INSERT INTO academy_journal (save_uid, player_id, action, category, result, game_date)
     VALUES (?, ?, 'release', ?, ?, ?)`,
    uid,
    prospectId,
    null,
    JSON.stringify({ text: "Liberado de la academia" }),
    db.get<{ game_date: string | null }>("SELECT game_date FROM saves WHERE save_uid = ?", uid)?.game_date ?? null,
  );
}

export type { Personality as AcademyPersonality };
export const ACADEMY_PERSONALITIES = PERSONALITIES;
export const ACADEMY_CATEGORIES = CATEGORIES;


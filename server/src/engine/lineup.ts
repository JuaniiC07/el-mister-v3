// Motor de alineación táctica (XI + banco) y su export a FC26.
//
// En FC26 el esquema vive en `sourceformationid` (VALUE del Formation Editor
// del Live Editor) y la alineación en los campos playerid0..playerid10
// (titulares) / playerid11..playerid17 (banco) de `cm_teamsheets` (club del
// usuario, fuente de kickoff) y `mentalities` (XI en vivo del partido).
//
// La app guarda el XI elegido en `lineups` y lo exporta antes del partido como
// comandos `set_field` (el bridge los aplica al entrar al prematch).

import { AppDatabase } from "../db/database.js";

export interface FormationSlot {
  // label corto de posición esperada (ej. "GK", "RB", "ST")
  pos: string;
  // posición on-pitch preferida de FC (teamplayerlinks.position)
  code: number;
  // coordenadas normalizadas de la cancha: x 0..1 (izq→der), y 0..1 (arco→frontal)
  x: number;
  y: number;
}

export interface Formation {
  value: number; // sourceformationid (LE Formation Editor VALUE)
  name: string; // "4-2-3-1"
  category?: "4_at_back" | "3_at_back" | "5_at_back";
  slots: FormationSlot[]; // 11 en orden de slot (playerid0..playerid10)
}

export interface Lineup {
  save_uid: string;
  formation_value: number;
  xi: number[]; // 11 playerids, slot order
  bench: number[]; // suplentes
  captain_playerid: number | null;
  updated_at: string;
}

// ── Formaciones completas de FC26 (VALUE del Formation Editor ↔ slots y coordenadas) ─
export const FORMATIONS: Formation[] = [
  // ── LÍNEA DE 4 DEFENSAS ──────────────────────────────────────────
  {
    value: 4,
    name: "4-2-3-1 (Abierta)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.63, y: 0.38 },
      { pos: "CDM", code: 9, x: 0.37, y: 0.38 },
      { pos: "RM", code: 11, x: 0.86, y: 0.62 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.6 },
      { pos: "LM", code: 15, x: 0.14, y: 0.62 },
      { pos: "ST", code: 21, x: 0.5, y: 0.87 },
    ],
  },
  {
    value: 3,
    name: "4-2-3-1 (Cerrada)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.63, y: 0.38 },
      { pos: "CDM", code: 9, x: 0.37, y: 0.38 },
      { pos: "CAM", code: 17, x: 0.72, y: 0.62 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.64 },
      { pos: "CAM", code: 17, x: 0.28, y: 0.62 },
      { pos: "ST", code: 21, x: 0.5, y: 0.87 },
    ],
  },
  {
    value: 8,
    name: "4-3-3 (Ofensiva)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CM", code: 13, x: 0.65, y: 0.4 },
      { pos: "CM", code: 13, x: 0.35, y: 0.4 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.58 },
      { pos: "RW", code: 19, x: 0.86, y: 0.74 },
      { pos: "LW", code: 23, x: 0.14, y: 0.74 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 9,
    name: "4-3-3 (Contención)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.36 },
      { pos: "CM", code: 13, x: 0.68, y: 0.52 },
      { pos: "CM", code: 13, x: 0.32, y: 0.52 },
      { pos: "RW", code: 19, x: 0.86, y: 0.74 },
      { pos: "LW", code: 23, x: 0.14, y: 0.74 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 10,
    name: "4-3-3 (Plana)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CM", code: 13, x: 0.72, y: 0.46 },
      { pos: "CM", code: 13, x: 0.5, y: 0.44 },
      { pos: "CM", code: 13, x: 0.28, y: 0.46 },
      { pos: "RW", code: 19, x: 0.86, y: 0.74 },
      { pos: "LW", code: 23, x: 0.14, y: 0.74 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 11,
    name: "4-3-3 (Falso 9)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.36 },
      { pos: "CM", code: 13, x: 0.68, y: 0.5 },
      { pos: "CM", code: 13, x: 0.32, y: 0.5 },
      { pos: "RW", code: 19, x: 0.86, y: 0.78 },
      { pos: "LW", code: 23, x: 0.14, y: 0.78 },
      { pos: "CF", code: 20, x: 0.5, y: 0.74 },
    ],
  },
  {
    value: 16,
    name: "4-4-2 (Clásica)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "RM", code: 11, x: 0.86, y: 0.48 },
      { pos: "CM", code: 13, x: 0.63, y: 0.44 },
      { pos: "CM", code: 13, x: 0.37, y: 0.44 },
      { pos: "LM", code: 15, x: 0.14, y: 0.48 },
      { pos: "ST", code: 21, x: 0.63, y: 0.86 },
      { pos: "ST", code: 21, x: 0.37, y: 0.86 },
    ],
  },
  {
    value: 17,
    name: "4-4-2 (Contención)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.63, y: 0.38 },
      { pos: "CDM", code: 9, x: 0.37, y: 0.38 },
      { pos: "RM", code: 11, x: 0.86, y: 0.54 },
      { pos: "LM", code: 15, x: 0.14, y: 0.54 },
      { pos: "ST", code: 21, x: 0.63, y: 0.86 },
      { pos: "ST", code: 21, x: 0.37, y: 0.86 },
    ],
  },
  {
    value: 19,
    name: "4-1-2-1-2 (Rombo Cerrado)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.36 },
      { pos: "CM", code: 13, x: 0.68, y: 0.5 },
      { pos: "CM", code: 13, x: 0.32, y: 0.5 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.66 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
  {
    value: 20,
    name: "4-1-2-1-2 (Rombo Abierto)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.36 },
      { pos: "RM", code: 11, x: 0.86, y: 0.52 },
      { pos: "LM", code: 15, x: 0.14, y: 0.52 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.66 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
  {
    value: 21,
    name: "4-2-2-2",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.63, y: 0.38 },
      { pos: "CDM", code: 9, x: 0.37, y: 0.38 },
      { pos: "CAM", code: 17, x: 0.75, y: 0.62 },
      { pos: "CAM", code: 17, x: 0.25, y: 0.62 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
  {
    value: 22,
    name: "4-3-1-2",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CM", code: 13, x: 0.72, y: 0.42 },
      { pos: "CM", code: 13, x: 0.5, y: 0.4 },
      { pos: "CM", code: 13, x: 0.28, y: 0.42 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.62 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
  {
    value: 23,
    name: "4-3-2-1 (Árbol de Navidad)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CM", code: 13, x: 0.72, y: 0.42 },
      { pos: "CM", code: 13, x: 0.5, y: 0.4 },
      { pos: "CM", code: 13, x: 0.28, y: 0.42 },
      { pos: "CAM", code: 17, x: 0.65, y: 0.64 },
      { pos: "CAM", code: 17, x: 0.35, y: 0.64 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 24,
    name: "4-5-1 (Plana)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "RM", code: 11, x: 0.88, y: 0.5 },
      { pos: "CM", code: 13, x: 0.65, y: 0.45 },
      { pos: "CM", code: 13, x: 0.5, y: 0.43 },
      { pos: "CM", code: 13, x: 0.35, y: 0.45 },
      { pos: "LM", code: 15, x: 0.12, y: 0.5 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 25,
    name: "4-5-1 (Ofensiva)",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.36 },
      { pos: "RM", code: 11, x: 0.88, y: 0.56 },
      { pos: "CAM", code: 17, x: 0.64, y: 0.58 },
      { pos: "CAM", code: 17, x: 0.36, y: 0.58 },
      { pos: "LM", code: 15, x: 0.12, y: 0.56 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 26,
    name: "4-1-4-1",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.36 },
      { pos: "RM", code: 11, x: 0.86, y: 0.56 },
      { pos: "CM", code: 13, x: 0.64, y: 0.54 },
      { pos: "CM", code: 13, x: 0.36, y: 0.54 },
      { pos: "LM", code: 15, x: 0.14, y: 0.56 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 28,
    name: "4-2-4",
    category: "4_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RB", code: 2, x: 0.88, y: 0.22 },
      { pos: "CB", code: 4, x: 0.64, y: 0.18 },
      { pos: "CB", code: 4, x: 0.36, y: 0.18 },
      { pos: "LB", code: 6, x: 0.12, y: 0.22 },
      { pos: "CM", code: 13, x: 0.63, y: 0.44 },
      { pos: "CM", code: 13, x: 0.37, y: 0.44 },
      { pos: "RW", code: 19, x: 0.88, y: 0.78 },
      { pos: "LW", code: 23, x: 0.12, y: 0.78 },
      { pos: "ST", code: 21, x: 0.62, y: 0.88 },
      { pos: "ST", code: 21, x: 0.38, y: 0.88 },
    ],
  },

  // ── LÍNEA DE 3 DEFENSAS ──────────────────────────────────────────
  {
    value: 27,
    name: "3-5-2",
    category: "3_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "CB", code: 4, x: 0.74, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.26, y: 0.18 },
      { pos: "CDM", code: 9, x: 0.63, y: 0.38 },
      { pos: "CDM", code: 9, x: 0.37, y: 0.38 },
      { pos: "RM", code: 11, x: 0.9, y: 0.52 },
      { pos: "LM", code: 15, x: 0.1, y: 0.52 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.64 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
  {
    value: 29,
    name: "3-4-3 (Plana)",
    category: "3_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "CB", code: 4, x: 0.74, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.26, y: 0.18 },
      { pos: "RM", code: 11, x: 0.88, y: 0.48 },
      { pos: "CM", code: 13, x: 0.63, y: 0.44 },
      { pos: "CM", code: 13, x: 0.37, y: 0.44 },
      { pos: "LM", code: 15, x: 0.12, y: 0.48 },
      { pos: "RW", code: 19, x: 0.86, y: 0.76 },
      { pos: "LW", code: 23, x: 0.14, y: 0.76 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 30,
    name: "3-4-3 (Rombo)",
    category: "3_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "CB", code: 4, x: 0.74, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.26, y: 0.18 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.36 },
      { pos: "RM", code: 11, x: 0.88, y: 0.52 },
      { pos: "LM", code: 15, x: 0.12, y: 0.52 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.62 },
      { pos: "RW", code: 19, x: 0.86, y: 0.78 },
      { pos: "LW", code: 23, x: 0.14, y: 0.78 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 32,
    name: "3-4-1-2",
    category: "3_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "CB", code: 4, x: 0.74, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.26, y: 0.18 },
      { pos: "RM", code: 11, x: 0.88, y: 0.48 },
      { pos: "CM", code: 13, x: 0.63, y: 0.44 },
      { pos: "CM", code: 13, x: 0.37, y: 0.44 },
      { pos: "LM", code: 15, x: 0.12, y: 0.48 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.64 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
  {
    value: 33,
    name: "3-4-2-1",
    category: "3_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "CB", code: 4, x: 0.74, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.26, y: 0.18 },
      { pos: "RM", code: 11, x: 0.88, y: 0.48 },
      { pos: "CM", code: 13, x: 0.63, y: 0.44 },
      { pos: "CM", code: 13, x: 0.37, y: 0.44 },
      { pos: "LM", code: 15, x: 0.12, y: 0.48 },
      { pos: "CAM", code: 17, x: 0.65, y: 0.66 },
      { pos: "CAM", code: 17, x: 0.35, y: 0.66 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 34,
    name: "3-1-4-2",
    category: "3_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "CB", code: 4, x: 0.74, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.26, y: 0.18 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.35 },
      { pos: "RM", code: 11, x: 0.88, y: 0.54 },
      { pos: "CM", code: 13, x: 0.64, y: 0.52 },
      { pos: "CM", code: 13, x: 0.36, y: 0.52 },
      { pos: "LM", code: 15, x: 0.12, y: 0.54 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },

  // ── LÍNEA DE 5 DEFENSAS ──────────────────────────────────────────
  {
    value: 31,
    name: "5-3-2",
    category: "5_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RWB", code: 1, x: 0.9, y: 0.28 },
      { pos: "CB", code: 4, x: 0.7, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.3, y: 0.18 },
      { pos: "LWB", code: 7, x: 0.1, y: 0.28 },
      { pos: "CM", code: 13, x: 0.7, y: 0.46 },
      { pos: "CM", code: 13, x: 0.5, y: 0.42 },
      { pos: "CM", code: 13, x: 0.3, y: 0.46 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
  {
    value: 35,
    name: "5-2-3",
    category: "5_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RWB", code: 1, x: 0.9, y: 0.28 },
      { pos: "CB", code: 4, x: 0.7, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.3, y: 0.18 },
      { pos: "LWB", code: 7, x: 0.1, y: 0.28 },
      { pos: "CM", code: 13, x: 0.63, y: 0.45 },
      { pos: "CM", code: 13, x: 0.37, y: 0.45 },
      { pos: "RW", code: 19, x: 0.86, y: 0.74 },
      { pos: "LW", code: 23, x: 0.14, y: 0.74 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 36,
    name: "5-4-1 (Plana)",
    category: "5_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RWB", code: 1, x: 0.9, y: 0.28 },
      { pos: "CB", code: 4, x: 0.7, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.3, y: 0.18 },
      { pos: "LWB", code: 7, x: 0.1, y: 0.28 },
      { pos: "RM", code: 11, x: 0.88, y: 0.52 },
      { pos: "CM", code: 13, x: 0.63, y: 0.48 },
      { pos: "CM", code: 13, x: 0.37, y: 0.48 },
      { pos: "LM", code: 15, x: 0.12, y: 0.52 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 37,
    name: "5-4-1 (Rombo)",
    category: "5_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RWB", code: 1, x: 0.9, y: 0.28 },
      { pos: "CB", code: 4, x: 0.7, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.3, y: 0.18 },
      { pos: "LWB", code: 7, x: 0.1, y: 0.28 },
      { pos: "CDM", code: 9, x: 0.5, y: 0.38 },
      { pos: "RM", code: 11, x: 0.88, y: 0.54 },
      { pos: "LM", code: 15, x: 0.12, y: 0.54 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.66 },
      { pos: "ST", code: 21, x: 0.5, y: 0.88 },
    ],
  },
  {
    value: 38,
    name: "5-2-1-2",
    category: "5_at_back",
    slots: [
      { pos: "GK", code: 0, x: 0.5, y: 0.06 },
      { pos: "RWB", code: 1, x: 0.9, y: 0.28 },
      { pos: "CB", code: 4, x: 0.7, y: 0.18 },
      { pos: "CB", code: 4, x: 0.5, y: 0.15 },
      { pos: "CB", code: 4, x: 0.3, y: 0.18 },
      { pos: "LWB", code: 7, x: 0.1, y: 0.28 },
      { pos: "CM", code: 13, x: 0.63, y: 0.44 },
      { pos: "CM", code: 13, x: 0.37, y: 0.44 },
      { pos: "CAM", code: 17, x: 0.5, y: 0.64 },
      { pos: "ST", code: 21, x: 0.63, y: 0.87 },
      { pos: "ST", code: 21, x: 0.37, y: 0.87 },
    ],
  },
];

export function getFormation(value: number): Formation | null {
  return FORMATIONS.find((f) => f.value === value) ?? null;
}

export function getLineup(db: AppDatabase, uid: string): Lineup | null {
  const row = db.get<{
    save_uid: string;
    formation_value: number;
    xi: string;
    bench: string;
    captain_playerid: number | null;
    updated_at: string;
  }>("SELECT * FROM lineups WHERE save_uid = ?", uid);
  if (!row) return null;
  return {
    save_uid: row.save_uid,
    formation_value: row.formation_value,
    xi: JSON.parse(row.xi ?? "[]") as number[],
    bench: JSON.parse(row.bench ?? "[]") as number[],
    captain_playerid: row.captain_playerid ?? null,
    updated_at: row.updated_at,
  };
}

export function saveLineup(
  db: AppDatabase,
  uid: string,
  formationValue: number,
  xi: number[],
  bench: number[],
  captainPlayerid: number | null,
): Lineup {
  if (!Number.isFinite(formationValue) || !getFormation(formationValue)) {
    throw new Error(`formación inválida: ${formationValue}`);
  }
  if (!Array.isArray(xi) || xi.length !== 11) {
    throw new Error("el XI debe tener exactamente 11 jugadores");
  }
  const benchList = Array.isArray(bench) ? bench : [];
  const ts = new Date().toISOString();
  db.run(
    `INSERT INTO lineups (save_uid, formation_value, xi, bench, captain_playerid, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(save_uid) DO UPDATE SET
       formation_value = excluded.formation_value,
       xi = excluded.xi,
       bench = excluded.bench,
       captain_playerid = excluded.captain_playerid,
       updated_at = excluded.updated_at`,
    uid,
    formationValue,
    JSON.stringify(xi),
    JSON.stringify(benchList),
    captainPlayerid ?? null,
    ts,
  );
  return { save_uid: uid, formation_value: formationValue, xi, bench: benchList, captain_playerid: captainPlayerid ?? null, updated_at: ts };
}

export interface LineupCommand {
  action: string;
  payload: Record<string, unknown>;
}

// ── Tablas del juego a las que se escribe el XI/banco ───────────────────────
// cm_teamsheets: hoja del club del usuario (fuente de kickoff). mentalities:
// fila de táctica activa (XI en vivo). Escribimos ambas para cubrir el load
// path del kickoff; si una tabla no existe o no tiene fila, el bridge reporta
// el fallo sin romper el resto.
const SHEET_TABLES = ["cm_teamsheets", "mentalities"];

/**
 * Genera el comando set_lineup para aplicar la alineación completa en FC26
 * en un solo paso atómico y ultra-rápido.
 */
export function lineupToCommandsForTeam(lineup: Lineup, teamid: number): LineupCommand[] {
  const formation = getFormation(lineup.formation_value);
  if (!formation) return [];

  return [
    {
      action: "set_lineup",
      payload: {
        teamid,
        formation_value: formation.value,
        xi: lineup.xi,
        bench: lineup.bench,
        captain_playerid: lineup.captain_playerid,
        slot_codes: formation.slots.map((s) => s.code),
      },
    },
  ];
}

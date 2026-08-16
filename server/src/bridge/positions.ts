export const FIELD_POSITION_NAMES: Record<number, string> = {
  0: "PO",
  1: "LIB",
  2: "CAD",
  3: "LD",
  4: "DFC",
  5: "DFC",
  6: "LI",
  7: "CAI",
  8: "MCD",
  9: "MCD",
  10: "MCD",
  11: "MD",
  12: "MC",
  13: "MC",
  14: "MC",
  15: "MI",
  16: "MCO",
  17: "MCO",
  18: "MCO",
  19: "SD",
  20: "SD",
  21: "SD",
  22: "ED",
  23: "DC",
  24: "DC",
  25: "DC",
  26: "EI",
};

export const PREFERRED_POSITION_NAMES: Record<number, string> = {
  ...FIELD_POSITION_NAMES,
  27: "SUPL",
  28: "SUPL",
  29: "RES",
};

export const POSITION_NAMES = PREFERRED_POSITION_NAMES;

export const ENGLISH_TO_SPANISH_POS: Record<string, string> = {
  GK: "PO",
  POR: "PO",
  PO: "PO",
  RB: "LD",
  LD: "LD",
  DFD: "LD",
  RWB: "CAD",
  CAD: "CAD",
  CB: "DFC",
  DFC: "DFC",
  RCB: "DFC",
  LCB: "DFC",
  LB: "LI",
  LI: "LI",
  DFI: "LI",
  LWB: "CAI",
  CAI: "CAI",
  CDM: "MCD",
  MCD: "MCD",
  RDM: "MCD",
  LDM: "MCD",
  RM: "MD",
  MD: "MD",
  CM: "MC",
  MC: "MC",
  RCM: "MC",
  LCM: "MC",
  LM: "MI",
  MI: "MI",
  CAM: "MCO",
  MCO: "MCO",
  RAM: "MCO",
  LAM: "MCO",
  RF: "SD",
  CF: "SD",
  LF: "SD",
  SD: "SD",
  RW: "ED",
  ED: "ED",
  ST: "DC",
  DC: "DC",
  RS: "DC",
  LS: "DC",
  LW: "EI",
  EI: "EI",
  SUB: "SUPL",
  RES: "RES",
};

export function positionName(code: number | null | undefined): string {
  if (code == null) return "";
  if (code >= 27) return code === 29 ? "RES" : "SUPL";
  return PREFERRED_POSITION_NAMES[code] ?? `P${code}`;
}

export function naturalPositionName(
  code: number | null | undefined,
  prefCode?: number | null | undefined,
  fallbackSecCodes?: (number | null | undefined)[],
): string {
  // 1. Priorizar preferredposition1 (prefCode) si es una posición de campo válida (0..26)
  if (prefCode != null && prefCode >= 0 && prefCode <= 26 && FIELD_POSITION_NAMES[prefCode]) {
    return FIELD_POSITION_NAMES[prefCode];
  }
  // 2. Si el código de slot 'code' es una posición de campo válida (0..26), usarlo
  if (code != null && code >= 0 && code <= 26 && FIELD_POSITION_NAMES[code]) {
    return FIELD_POSITION_NAMES[code];
  }
  // 3. Revisar posiciones secundarias si existen
  if (fallbackSecCodes && fallbackSecCodes.length > 0) {
    for (const sec of fallbackSecCodes) {
      if (sec != null && sec >= 0 && sec <= 26 && FIELD_POSITION_NAMES[sec]) {
        return FIELD_POSITION_NAMES[sec];
      }
    }
  }
  return "MC";
}

export function preferredPosition(code: number | null | undefined): string {
  if (code == null) return "";
  if (code === 0) return "POR";
  if (code >= 1 && code <= 7) return "DEF";
  if (code >= 8 && code <= 18) return "MED";
  if (code >= 19 && code <= 26) return "DEL";
  return `T${code}`;
}

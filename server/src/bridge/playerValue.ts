// Estimación del valor de mercado y costos de traspaso en FC26 / El Mister V3.
// Modelo calibrado según 4 pilares:
// 1. OVR (Curva base exponencial de rendimiento)
// 2. Potencial y margen de desarrollo (Delta = POT - OVR, ponderado por juventud)
// 3. Edad (Multiplicador exponencial de promesas <21 y depreciación acelerada en veteranos >30)
// 4. Posición y Factor de Contrato (duración restante / impacto en costo de traspaso)

export type PositionCategory = "GK" | "DEF" | "MID" | "FWD" | "BENCH";

/** Categoría táctica según el código de posición numérico de EA FC */
export function positionCategory(code: number | null | undefined): PositionCategory {
  if (code == null) return "BENCH";
  if (code === 0) return "GK";
  if (code <= 10) return "DEF";
  if (code <= 18) return "MID";
  if (code <= 26) return "FWD";
  return "BENCH";
}

/** Modificador de mercado según posición en el campo */
export function getPositionMultiplier(cat: PositionCategory): number {
  switch (cat) {
    case "FWD":
      return 1.15; // Delanteros y extremos cotizan más alto
    case "MID":
      return 1.0;  // Centrocampistas (baseline)
    case "DEF":
      return 0.90; // Defensores
    case "GK":
      return 0.78; // Porteros
    case "BENCH":
    default:
      return 1.0;
  }
}

/** Valor base continuo según OVR (escala exponencial realista) */
export function getBaseValueByOvr(ovr: number): number {
  const o = Math.max(40, Math.min(99, Math.round(ovr)));
  if (o < 60) {
    // 40 -> 25k, 50 -> 60k, 60 -> 350k
    return Math.round(25_000 * Math.pow(350_000 / 25_000, (o - 40) / 20));
  } else if (o < 75) {
    // 60 -> 350k, 70 -> 2.8M, 75 -> 7.5M
    return Math.round(350_000 * Math.pow(7_500_000 / 350_000, (o - 60) / 15));
  } else if (o < 85) {
    // 75 -> 7.5M, 80 -> 22M, 85 -> 65M
    return Math.round(7_500_000 * Math.pow(65_000_000 / 7_500_000, (o - 75) / 10));
  } else {
    // 85 -> 65M, 90 -> 125M, 94 -> 220M
    return Math.round(65_000_000 * Math.pow(220_000_000 / 65_000_000, (o - 85) / 9));
  }
}

/** Multiplicador de edad: premia la juventud y devalúa fuertemente tras los 30 años */
export function getAgeMultiplier(age: number): number {
  const a = Math.max(15, Math.min(45, age));
  if (a <= 18) return 1.40;
  if (a <= 19) return 1.35;
  if (a <= 21) return 1.22;
  if (a <= 23) return 1.12;
  if (a <= 25) return 1.05;
  if (a <= 27) return 1.00; // Prime de rendimiento (baseline)
  if (a <= 29) return 0.88;
  if (a <= 31) return 0.68;
  if (a <= 33) return 0.45;
  if (a <= 35) return 0.28;
  return 0.18; // 36+ veteranos en últimos años
}

/** Elasticidad del potencial según la edad (sólo los jóvenes capitalizan la proyección) */
export function getPotentialElasticity(age: number): number {
  const a = Math.max(15, age);
  if (a <= 18) return 1.25;
  if (a <= 20) return 1.05;
  if (a <= 22) return 0.80;
  if (a <= 24) return 0.45;
  if (a <= 26) return 0.20;
  if (a <= 28) return 0.08;
  return 0.02; // A partir de los 29 el potencial no añade prima económica
}

/** Redondeo limpio según la escala de precios */
function cleanRoundPrice(val: number): number {
  if (val >= 20_000_000) return Math.round(val / 500_000) * 500_000;
  if (val >= 5_000_000) return Math.round(val / 100_000) * 100_000;
  if (val >= 1_000_000) return Math.round(val / 50_000) * 50_000;
  if (val >= 200_000) return Math.round(val / 10_000) * 10_000;
  return Math.max(10_000, Math.round(val / 5_000) * 5_000);
}

/**
 * Estima el valor intrínseco de mercado en euros de un futbolista.
 * Devuelve null si faltan datos esenciales.
 */
export function estimateMarketValue(
  overall: number | null | undefined,
  potential: number | null | undefined,
  age: number | null | undefined,
  position: number | null | undefined,
): number {
  if (overall == null || overall <= 0) return 100_000;
  const ovr = Number(overall);
  const pot = Math.max(ovr, Number(potential ?? ovr));
  const pAge = Number(age ?? 25);
  const pos = positionCategory(position);

  // 1. Base por OVR
  const base = getBaseValueByOvr(ovr);

  // 2. Modificador por posición
  const posMult = getPositionMultiplier(pos);

  // 3. Modificador por potencial (Delta = pot - ovr)
  const delta = Math.max(0, pot - ovr);
  const elasticity = getPotentialElasticity(pAge);
  const potBoost = delta > 0 ? Math.pow(delta / 10, 1.25) * elasticity : 0;
  const potMult = 1 + potBoost;

  // 4. Modificador por edad
  const ageMult = getAgeMultiplier(pAge);

  // Cálculo combinado
  const rawValue = base * posMult * potMult * ageMult;
  return cleanRoundPrice(rawValue);
}

/**
 * Calcula los meses restantes de contrato.
 */
export function getContractMonthsRemaining(
  contractEnd: string | number | null | undefined,
  referenceDate?: Date | string | null,
): number {
  if (contractEnd == null) return 24; // Default estándar 2 años si no está especificado
  const now = referenceDate ? new Date(referenceDate) : new Date();

  // Si es un año numérico (ej. 2027 o "2027")
  if (typeof contractEnd === "number" || (!isNaN(Number(contractEnd)) && !String(contractEnd).includes("-"))) {
    const year = Number(contractEnd);
    if (year >= 2020 && year <= 2050) {
      const endDate = new Date(year, 5, 30); // 30 de Junio del año de expiración
      const diffMonths = (endDate.getFullYear() - now.getFullYear()) * 12 + (endDate.getMonth() - now.getMonth());
      return Math.max(0, diffMonths);
    }
  }

  // Si es un string de fecha (ej. "2026-06-30")
  const parsed = new Date(String(contractEnd));
  if (!isNaN(parsed.getTime())) {
    const diffMonths = (parsed.getFullYear() - now.getFullYear()) * 12 + (parsed.getMonth() - now.getMonth());
    return Math.max(0, diffMonths);
  }

  return 24;
}

/**
 * Multiplicador del costo de traspaso según el tiempo restante de contrato:
 * - >= 36 meses: 1.05x (Club con control pleno, prima de traspaso)
 * - 24 a 35 meses: 1.00x (Precio estándar de mercado)
 * - 18 a 23 meses: 0.85x
 * - 12 a 17 meses: 0.70x (Últimos 18 meses, negociación favorable al comprador)
 * - 6 a 11 meses: 0.45x (Último año / fin de temporada inminente)
 * - 1 a 5 meses: 0.25x (Pre-contrato / salida a precio de saldo)
 * - <= 0 meses: 0.00x (Agente libre / coste cero)
 */
export function getContractTransferMultiplier(monthsRemaining: number): number {
  if (monthsRemaining <= 0) return 0;
  if (monthsRemaining < 6) return 0.25;
  if (monthsRemaining < 12) return 0.45;
  if (monthsRemaining < 18) return 0.70;
  if (monthsRemaining < 24) return 0.85;
  if (monthsRemaining < 36) return 1.00;
  return 1.05;
}

/**
 * Estima el costo efectivo de fichaje / traspaso pactado entre clubes.
 */
export function estimateTransferFee(
  marketValue: number | null | undefined,
  contractEnd: string | number | null | undefined,
  referenceDate?: Date | string | null,
): number {
  const mv = Number(marketValue ?? 0);
  if (mv <= 0) return 0;
  const months = getContractMonthsRemaining(contractEnd, referenceDate);
  if (months <= 0) return 0;
  const mult = getContractTransferMultiplier(months);
  return cleanRoundPrice(mv * mult);
}

/**
 * Provee un desglose completo de la valoración para inspección en UI o scouting.
 */
export function getPlayerValueBreakdown(
  overall: number | null | undefined,
  potential: number | null | undefined,
  age: number | null | undefined,
  position: number | null | undefined,
  contractEnd?: string | number | null | undefined,
  referenceDate?: Date | string | null,
) {
  const ovr = Number(overall ?? 70);
  const pot = Math.max(ovr, Number(potential ?? ovr));
  const pAge = Number(age ?? 25);
  const posCat = positionCategory(position);

  const baseOvrValue = getBaseValueByOvr(ovr);
  const posMultiplier = getPositionMultiplier(posCat);
  const delta = Math.max(0, pot - ovr);
  const elasticity = getPotentialElasticity(pAge);
  const potBoost = delta > 0 ? Math.pow(delta / 10, 1.25) * elasticity : 0;
  const potMultiplier = 1 + potBoost;
  const ageMultiplier = getAgeMultiplier(pAge);

  const marketValue = cleanRoundPrice(baseOvrValue * posMultiplier * potMultiplier * ageMultiplier);
  const contractMonthsRemaining = getContractMonthsRemaining(contractEnd, referenceDate);
  const contractMultiplier = getContractTransferMultiplier(contractMonthsRemaining);
  const estimatedTransferFee = cleanRoundPrice(marketValue * contractMultiplier);

  return {
    baseOvrValue,
    posMultiplier,
    potMultiplier,
    ageMultiplier,
    marketValue,
    contractMonthsRemaining,
    contractMultiplier,
    estimatedTransferFee,
    isExpiringSoon: contractMonthsRemaining <= 12 && contractMonthsRemaining > 0,
    isFreeAgent: contractMonthsRemaining <= 0,
  };
}

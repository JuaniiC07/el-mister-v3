// Objetivos de la junta directiva. Prioriza los reales de FC26 (career.json:
// volcado genérico de la tabla `objective`) y cae a una derivación basada en
// reputación/presupuesto/plantilla si no hay datos del juego.

import type { DumpCareerObjective } from "../bridge/dumpTypes.js";

export interface BoardObjective {
  title: string;
  detail: string;
  priority: "top" | "mid" | "low";
}

const TARGET_BY_REP: Record<number, number> = { 5: 4, 4: 6, 3: 8, 2: 10, 1: 17 };

function normRep(rep: number | undefined): number | undefined {
  if (!rep || rep <= 0) return undefined;
  return rep > 5 ? rep / 2 : rep;
}

export function targetFor(rep: number | undefined): number {
  const r = normRep(rep);
  if (!r) return 10;
  return TARGET_BY_REP[Math.max(1, Math.min(5, Math.round(r)))] ?? 10;
}

interface ClubFacts {
  club_name: string | null;
  reputation: number | undefined;
  transfer_budget: number | undefined;
  avgOvr: number | null;
  youngShare: number;
  league: string | null;
}

/** Traduce el volcado genérico de la tabla `objective` de FC26 a objetivos legibles. */
function fromFc26(objectives: DumpCareerObjective[] | undefined): BoardObjective[] | null {
  if (!objectives || objectives.length === 0) return null;
  const out: BoardObjective[] = [];
  for (const o of objectives) {
    // Campos típicos observados en dumps de FC: type, target/value, priority/importance, description.
    const type = String(o["type"] ?? o["objectivetype"] ?? o["name"] ?? "").toLowerCase();
    const rawTarget = o["target"] ?? o["value"] ?? o["targetvalue"];
    const prio = String(o["priority"] ?? o["importance"] ?? "mid").toLowerCase();
    const desc = String(o["description"] ?? o["desc"] ?? "");

    let title = "";
    if (type.includes("league") || type.includes("division")) {
      title = rawTarget != null ? `Terminar Top ${rawTarget} en liga` : "Clasificación alta en liga";
    } else if (type.includes("cup") || type.includes("trophy")) {
      title = rawTarget != null ? `Llegar a ${rawTarget} en copa` : "Competir en copa";
    } else if (type.includes("champions") || type.includes("europe") || type.includes("continental")) {
      title = "Rendir en competición continental";
    } else if (type.includes("youth") || type.includes("academy")) {
      title = rawTarget != null ? `Promocionar ${rawTarget} canteranos` : "Integrar cantera en el primer equipo";
    } else if (type.includes("financ") || type.includes("budget") || type.includes("profit")) {
      title = "Sanear las cuentas del club";
    } else if (desc && desc !== "") {
      title = desc;
    } else {
      title = "Objetivo de temporada";
    }

    if (title) {
      const detail = desc && desc !== title ? desc : `${clubGoalDetail(type, rawTarget)}`;
      const priority: BoardObjective["priority"] = prio.includes("high") || prio.includes("1")
        ? "top"
        : prio.includes("low") || prio.includes("3")
          ? "low"
          : "mid";
      out.push({ title, detail, priority });
    }
  }
  return out.length > 0 ? out : null;
}

function clubGoalDetail(type: string, rawTarget: unknown): string {
  if (type.includes("league") || type.includes("division")) {
    return rawTarget != null ? `Alcanzar la posición ${rawTarget} o mejor al final de temporada.` : "Permanecer en la parte alta de la clasificación.";
  }
  if (type.includes("cup") || type.includes("trophy")) {
    return rawTarget != null ? `Avanza al menos hasta la ronda ${rawTarget} en las copas.` : "Ser competitivos en todas las competiciones de copa.";
  }
  if (type.includes("youth")) {
    return "Dar oportunidades a los jugadores de la academia.";
  }
  return "Objetivo marcado por la directiva al inicio de temporada.";
}

/** Fallback: objetivos derivados de los datos del club (sin FC26 conectado). */
function derived(f: ClubFacts): BoardObjective[] {
  const target = targetFor(f.reputation);
  const out: BoardObjective[] = [
    {
      title: `Terminar Top ${target} en liga`,
      detail: `La junta espera un final de temporada en la posición ${target} o mejor.`,
      priority: "top",
    },
  ];
  if (f.avgOvr != null && f.avgOvr >= 75) {
    out.push({
      title: "Levantar un título",
      detail: "Con esta plantilla, la directiva sueña con plata.",
      priority: "mid",
    });
  }
  if (f.transfer_budget != null && f.transfer_budget >= 50_000_000) {
    out.push({
      title: "Reforzar el once",
      detail: "Presupuesto disponible: refuerza el equipo titular con un fichaje de impacto.",
      priority: "mid",
    });
  }
  if (f.youngShare >= 25) {
    out.push({
      title: "Potenciar la cantera",
      detail: `Un ${f.youngShare}% de la plantilla es joven: intégrala en la rotación.`,
      priority: "low",
    });
  }
  if (f.avgOvr != null && f.avgOvr < 72) {
    out.push({
      title: "Consolidar el proyecto",
      detail: "Plantilla en reconstrucción: construir sobre seguro antes que arriesgar.",
      priority: "mid",
    });
  }
  return out;
}

export function buildObjectives(
  fc26: DumpCareerObjective[] | undefined,
  facts: ClubFacts,
): BoardObjective[] {
  return fromFc26(fc26) ?? derived(facts);
}

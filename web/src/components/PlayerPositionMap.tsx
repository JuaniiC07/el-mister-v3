import { useMemo } from "react";

export interface PositionNode {
  id: string;
  name: string;
  shortName: string;
  x: number; // 0..100
  y: number; // 0..100
  codes: number[];
}

export const PITCH_NODES: PositionNode[] = [
  { id: "GK", name: "Portero", shortName: "PO", x: 10, y: 50, codes: [0] },

  { id: "LB", name: "Lateral Izquierdo", shortName: "LI", x: 28, y: 18, codes: [6] },
  { id: "CB_L", name: "Defensa Central Izq", shortName: "DFC", x: 26, y: 38, codes: [5, 4] },
  { id: "CB_R", name: "Defensa Central Der", shortName: "DFC", x: 26, y: 62, codes: [3, 4] },
  { id: "RB", name: "Lateral Derecho", shortName: "LD", x: 28, y: 82, codes: [2] },

  { id: "LWB", name: "Carrilero Izquierdo", shortName: "CAI", x: 38, y: 14, codes: [7] },
  { id: "RWB", name: "Carrilero Derecho", shortName: "CAD", x: 38, y: 86, codes: [1] },

  { id: "CDM", name: "Pivote Defensivo", shortName: "MCD", x: 44, y: 50, codes: [9, 8, 10] },

  { id: "LM", name: "Volante Izquierdo", shortName: "MI", x: 58, y: 14, codes: [15] },
  { id: "CM_L", name: "Mediocentro Izq", shortName: "MC", x: 56, y: 36, codes: [14, 13] },
  { id: "CM_R", name: "Mediocentro Der", shortName: "MC", x: 56, y: 64, codes: [12, 13] },
  { id: "RM", name: "Volante Derecho", shortName: "MD", x: 58, y: 86, codes: [11] },

  { id: "CAM", name: "Mediapunta", shortName: "MCO", x: 72, y: 50, codes: [17, 16, 18] },

  { id: "LW", name: "Extremo Izquierdo", shortName: "EI", x: 78, y: 16, codes: [26] },
  { id: "ST", name: "Delantero Centro", shortName: "DC", x: 88, y: 50, codes: [21, 20, 22, 23, 24, 25] },
  { id: "RW", name: "Extremo Derecho", shortName: "ED", x: 78, y: 84, codes: [22, 19] },
];

// Matriz de posiciones adyacentes/competentes
const ADJACENT_MAP: Record<string, string[]> = {
  GK: [],
  LB: ["LWB", "CB_L", "LM"],
  CB_L: ["CB_R", "LB", "CDM"],
  CB_R: ["CB_L", "RB", "CDM"],
  RB: ["RWB", "CB_R", "RM"],
  LWB: ["LB", "LM"],
  RWB: ["RB", "RM"],
  CDM: ["CM_L", "CM_R", "CB_L", "CB_R"],
  LM: ["LW", "LWB", "CM_L"],
  CM_L: ["CDM", "CAM", "CM_R", "LM"],
  CM_R: ["CDM", "CAM", "CM_L", "RM"],
  RM: ["RW", "RWB", "CM_R"],
  CAM: ["CM_L", "CM_R", "ST", "LW", "RW"],
  LW: ["LM", "ST", "CAM"],
  ST: ["CAM", "LW", "RW"],
  RW: ["RM", "ST", "CAM"],
};

export type PosSuitability = "primary" | "secondary" | "competent" | "none";

function mapCodeToNodeId(code: number): string | null {
  for (const node of PITCH_NODES) {
    if (node.codes.includes(code)) return node.id;
  }
  return null;
}

function mapPosNameToNodeId(name: string): string | null {
  const upper = name.toUpperCase().trim();
  if (upper === "GK" || upper === "POR" || upper === "PO") return "GK";
  if (upper === "ST" || upper === "DC" || upper === "CF" || upper === "SD" || upper === "RS" || upper === "LS") return "ST";
  if (upper === "LW" || upper === "EI") return "LW";
  if (upper === "RW" || upper === "ED") return "RW";
  if (upper === "CAM" || upper === "MCO" || upper === "RAM" || upper === "LAM") return "CAM";
  if (upper === "CM" || upper === "MC" || upper === "RCM" || upper === "LCM") return "CM_L";
  if (upper === "CDM" || upper === "MCD" || upper === "RDM" || upper === "LDM") return "CDM";
  if (upper === "LM" || upper === "MI") return "LM";
  if (upper === "RM" || upper === "MD") return "RM";
  if (upper === "LB" || upper === "LI" || upper === "DFI") return "LB";
  if (upper === "RB" || upper === "LD" || upper === "DFD") return "RB";
  if (upper === "CB" || upper === "DFC" || upper === "RCB" || upper === "LCB") return "CB_L";
  if (upper === "LWB" || upper === "CAI") return "LWB";
  if (upper === "RWB" || upper === "CAD") return "RWB";
  return null;
}

export function PlayerPositionMap({
  primaryPos,
  secondaryPositions = [],
  className = "",
}: {
  primaryPos: number | string;
  secondaryPositions?: (number | string)[];
  className?: string;
}) {
  const nodeLevels = useMemo(() => {
    const levels: Record<string, PosSuitability> = {};
    for (const node of PITCH_NODES) {
      levels[node.id] = "none";
    }

    // 1. Primary Position
    let primaryId: string | null = null;
    if (typeof primaryPos === "number") {
      primaryId = mapCodeToNodeId(primaryPos);
    } else {
      primaryId = mapPosNameToNodeId(primaryPos);
    }

    if (primaryId && levels[primaryId] !== undefined) {
      levels[primaryId] = "primary";
      // If CB or CM, highlight pair node as primary too
      if (primaryId === "CB_L") levels["CB_R"] = "primary";
      if (primaryId === "CM_L") levels["CM_R"] = "primary";
    }

    // 2. Secondary Positions
    const secIds: string[] = [];
    for (const pos of secondaryPositions) {
      const secId = typeof pos === "number" ? mapCodeToNodeId(pos) : mapPosNameToNodeId(String(pos));
      if (secId && secId !== primaryId) {
        secIds.push(secId);
        if (levels[secId] === "none") {
          levels[secId] = "secondary";
          if (secId === "CB_L") levels["CB_R"] = "secondary";
          if (secId === "CM_L") levels["CM_R"] = "secondary";
        }
      }
    }

    // 3. Competent (Adjacent) Positions
    const activeIds = [primaryId, ...secIds].filter((x): x is string => x != null);
    for (const activeId of activeIds) {
      const adjList = ADJACENT_MAP[activeId] ?? [];
      for (const adjId of adjList) {
        if (levels[adjId] === "none") {
          levels[adjId] = "competent";
        }
      }
    }

    return levels;
  }, [primaryPos, secondaryPositions]);

  return (
    <div className={`rounded-xl border border-white/10 bg-surface/80 p-3 shadow-lg ${className}`}>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-faint">Posiciones en Cancha</span>
        <div className="flex items-center gap-2 text-[9px] text-faint">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#00ff66] shadow-[0_0_6px_#00ff66]" /> Ideal
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#10b981]" /> Secundaria
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#eab308]" /> Aceptable
          </span>
        </div>
      </div>

      <div className="relative mx-auto aspect-[16/9] w-full max-w-sm rounded-lg border border-white/10 bg-[#0d2116] overflow-hidden">
        {/* SVG Cancha Horizontal */}
        <svg viewBox="0 0 160 90" className="h-full w-full pointer-events-none">
          <defs>
            <pattern id="field-stripes" width="16" height="90" patternUnits="userSpaceOnUse">
              <rect width="8" height="90" fill="rgba(255,255,255,0.015)" />
              <rect x="8" width="8" height="90" fill="transparent" />
            </pattern>
          </defs>

          {/* Grass texture */}
          <rect width="160" height="90" fill="#0c2317" />
          <rect width="160" height="90" fill="url(#field-stripes)" />

          {/* Lines */}
          <g stroke="rgba(255,255,255,0.18)" strokeWidth="0.8" fill="none">
            {/* Outer border */}
            <rect x="4" y="4" width="152" height="82" rx="2" />
            {/* Center line */}
            <line x1="80" y1="4" x2="80" y2="86" />
            {/* Center circle */}
            <circle cx="80" cy="45" r="14" />
            <circle cx="80" cy="45" r="0.8" fill="rgba(255,255,255,0.3)" />

            {/* Left penalty area */}
            <rect x="4" y="21" width="22" height="48" />
            <rect x="4" y="32" width="8" height="26" />
            {/* Right penalty area */}
            <rect x="134" y="21" width="22" height="48" />
            <rect x="148" y="32" width="8" height="26" />
          </g>

          {/* Position Nodes */}
          {PITCH_NODES.map((node) => {
            const level = nodeLevels[node.id] ?? "none";
            const cx = (node.x / 100) * 160;
            const cy = (node.y / 100) * 90;

            if (level === "primary") {
              return (
                <g key={node.id} className="cursor-pointer">
                  {/* Neon Glow Outer Ring */}
                  <circle cx={cx} cy={cy} r="6.5" fill="none" stroke="#00ff66" strokeWidth="1.2" opacity="0.9" className="animate-pulse" />
                  <circle cx={cx} cy={cy} r="4.5" fill="#00ff66" />
                  <text x={cx} y={cy + 0.5} textAnchor="middle" dominantBaseline="middle" fill="#000" fontSize="3.5" fontWeight="900">
                    {node.shortName}
                  </text>
                </g>
              );
            }

            if (level === "secondary") {
              return (
                <g key={node.id} className="cursor-pointer">
                  <circle cx={cx} cy={cy} r="5" fill="#10b981" />
                  <text x={cx} y={cy + 0.5} textAnchor="middle" dominantBaseline="middle" fill="#ffffff" fontSize="3.2" fontWeight="800">
                    {node.shortName}
                  </text>
                </g>
              );
            }

            if (level === "competent") {
              return (
                <g key={node.id} className="cursor-pointer">
                  <circle cx={cx} cy={cy} r="4" fill="#eab308" opacity="0.9" />
                  <text x={cx} y={cy + 0.5} textAnchor="middle" dominantBaseline="middle" fill="#000000" fontSize="2.8" fontWeight="800">
                    {node.shortName}
                  </text>
                </g>
              );
            }

            return (
              <g key={node.id}>
                <circle cx={cx} cy={cy} r="2" fill="rgba(255,255,255,0.12)" />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

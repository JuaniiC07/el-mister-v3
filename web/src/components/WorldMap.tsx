export interface RegionMarker {
  key: string;
  regionId: number;
  label: string;
  active?: boolean;
  onMission?: boolean;
  count?: number;
}

const REGION_POINT: Record<string, { x: number; y: number; code: string }> = {
  Europe: { x: 990, y: 330, code: "EU" },
  "South America": { x: 670, y: 720, code: "SA" },
  "North/Central America": { x: 440, y: 380, code: "NA" },
  Africa: { x: 1050, y: 600, code: "AF" },
  Asia: { x: 1480, y: 440, code: "AS" },
  Oceania: { x: 1680, y: 780, code: "OC" },
};

export function WorldMap({
  markers,
  selected,
  onSelect,
  deployedCount = 0,
  reportsCount = 0,
}: {
  markers: RegionMarker[];
  selected?: string | null;
  onSelect?: (zoneKey: string) => void;
  deployedCount?: number;
  reportsCount?: number;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#060b14] shadow-2xl">
      {/* Background Satellite Map */}
      <div
        className="relative aspect-[16/9] w-full bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/scouting_world_map.jpg')" }}
      >
        {/* Dark Vignette & Grid Texture */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060a14]/90 via-transparent to-[#060a14]/60" />
        <div className="pointer-events-none absolute inset-0 bg-cyan-950/10 mix-blend-screen" />

        {/* Top Left Global Deployment HUD (Exact FC 26 Replica) */}
        <div className="absolute top-4 left-4 z-10 rounded-xl border border-white/10 bg-black/70 px-4 py-2.5 backdrop-blur-md">
          <div className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
            GLOBAL DEPLOYMENT
          </div>
          <div className="mt-0.5 text-xs font-bold text-white tracking-wide">
            <span className="text-emerald-400 font-num">{deployedCount}</span> DEPLOYED ·{" "}
            <span className="text-cyan-300 font-num">{reportsCount}</span> IN REPORTS
          </div>
        </div>

        {/* Interactive Tactical SVG Layer */}
        <svg
          viewBox="0 0 1920 1080"
          className="absolute inset-0 size-full"
          role="img"
          aria-label="Satellite Scouting World Map"
        >
          {markers.map((m) => {
            const p = REGION_POINT[m.key];
            if (!p) return null;
            const isSelected = selected === m.key;
            const hasMission = m.onMission || (m.count && m.count > 0);

            return (
              <g
                key={m.key}
                onClick={onSelect ? () => onSelect(m.key) : undefined}
                className="cursor-pointer transition-all duration-300 group"
              >
                {/* Ping Pulse Animation if on Mission */}
                {hasMission && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={36}
                    fill="none"
                    stroke="#06b6d4"
                    strokeWidth={2}
                    className="animate-ping opacity-60"
                  />
                )}

                {/* Outer Glow Halo */}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isSelected ? 22 : hasMission ? 18 : 12}
                  fill={hasMission ? "rgba(6,182,212,0.3)" : isSelected ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.1)"}
                  stroke={hasMission ? "#06b6d4" : isSelected ? "#ffffff" : "rgba(255,255,255,0.4)"}
                  strokeWidth={2}
                  className="transition-all duration-300 group-hover:scale-125"
                />

                {/* Inner Core Dot */}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isSelected ? 9 : hasMission ? 7 : 5}
                  fill={hasMission ? "#06b6d4" : isSelected ? "#ffffff" : "rgba(255,255,255,0.8)"}
                />

                {/* Zone Label Tag */}
                <g transform={`translate(${p.x}, ${p.y + 28})`}>
                  <rect
                    x={-m.label.length * 6.5}
                    y={-14}
                    width={m.label.length * 13}
                    height={24}
                    rx={6}
                    fill="rgba(8, 14, 26, 0.85)"
                    stroke={hasMission ? "rgba(6,182,212,0.6)" : isSelected ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.15)"}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={14}
                    fontWeight="800"
                    fill={hasMission ? "#22d3ee" : isSelected ? "#ffffff" : "#94a3b8"}
                    letterSpacing="0.05em"
                  >
                    {m.label.toUpperCase()} {m.count && m.count > 0 ? `(${m.count})` : ""}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

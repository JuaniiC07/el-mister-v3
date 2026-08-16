import { useEffect, useMemo, useState } from "react";
import { api, type StandingsRes } from "../api/client";
import { Card, TeamCrest } from "../components/ui";

interface LeagueZones {
  zones: Array<{ start: number; finish: number; color: string; label: string }>;
}

// Zonas por competición (mismo enfoque que el season report de FC26).
const LEAGUE_ZONES: Record<string, LeagueZones> = {
  "Premier League": {
    zones: [
      { start: 1, finish: 4, color: "#00e5ff", label: "Champions League" },
      { start: 5, finish: 5, color: "#ff9900", label: "Europa League" },
      { start: 18, finish: 20, color: "#ff4d4d", label: "Relegation" },
    ],
  },
  "English Premier League": {
    zones: [
      { start: 1, finish: 4, color: "#00e5ff", label: "Champions League" },
      { start: 5, finish: 5, color: "#ff9900", label: "Europa League" },
      { start: 18, finish: 20, color: "#ff4d4d", label: "Relegation" },
    ],
  },
  "LALIGA EA SPORTS": {
    zones: [
      { start: 1, finish: 4, color: "#00e5ff", label: "Champions League" },
      { start: 5, finish: 5, color: "#ff9900", label: "Europa League" },
      { start: 18, finish: 20, color: "#ff4d4d", label: "Relegation" },
    ],
  },
  Bundesliga: {
    zones: [
      { start: 1, finish: 4, color: "#00e5ff", label: "Champions League" },
      { start: 5, finish: 5, color: "#ff9900", label: "Europa League" },
      { start: 16, finish: 16, color: "#ff8888", label: "Relegation Play-Off" },
      { start: 17, finish: 18, color: "#ff4d4d", label: "Relegation" },
    ],
  },
  "Serie A Enilive": {
    zones: [
      { start: 1, finish: 4, color: "#00e5ff", label: "Champions League" },
      { start: 5, finish: 5, color: "#ff9900", label: "Europa League" },
      { start: 18, finish: 20, color: "#ff4d4d", label: "Relegation" },
    ],
  },
  "Ligue 1 McDonald's": {
    zones: [
      { start: 1, finish: 3, color: "#00e5ff", label: "Champions League" },
      { start: 4, finish: 4, color: "#0088ff", label: "UCL Qualifiers" },
      { start: 5, finish: 5, color: "#ff9900", label: "Europa League" },
      { start: 16, finish: 16, color: "#ff8888", label: "Relegation Play-Off" },
      { start: 17, finish: 18, color: "#ff4d4d", label: "Relegation" },
    ],
  },
  Eredivisie: {
    zones: [
      { start: 1, finish: 2, color: "#00e5ff", label: "Champions League" },
      { start: 3, finish: 3, color: "#0088ff", label: "UCL Qualifiers" },
      { start: 4, finish: 4, color: "#ff9900", label: "Europa League" },
      { start: 16, finish: 16, color: "#ff8888", label: "Relegation Play-Off" },
      { start: 17, finish: 18, color: "#ff4d4d", label: "Relegation" },
    ],
  },
  "EFL Championship": {
    zones: [
      { start: 1, finish: 2, color: "#ffcc00", label: "Promotion" },
      { start: 3, finish: 6, color: "#ccaa00", label: "Promotion Play-Offs" },
      { start: 22, finish: 24, color: "#ff4d4d", label: "Relegation" },
    ],
  },
};

function zonesFor(comp: string | null): LeagueZones | null {
  if (!comp) return null;
  const direct = LEAGUE_ZONES[comp];
  if (direct) return direct;
  const lower = comp.toLowerCase();
  for (const [name, z] of Object.entries(LEAGUE_ZONES)) {
    if (lower.includes(name.toLowerCase()) || name.toLowerCase().includes(lower)) return z;
  }
  return null;
}

export default function Standings() {
  const [data, setData] = useState<StandingsRes>({ comps: [], standings: [], user_teamid: null, league: null, saveUid: null });
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const param = selected ? `?comp=${encodeURIComponent(selected)}` : "";
    api<StandingsRes>(`/standings${param}`).then(setData).catch(console.error);
  }, [selected]);

  const zones = zonesFor(data.league);
  const mine = data.user_teamid;

  const summary = useMemo(() => {
    const rows = data.standings;
    if (rows.length === 0) return null;
    const userRow = rows.find((r) => r.teamid === mine) ?? null;
    const pos = userRow ? (userRow.position ?? rows.indexOf(userRow) + 1) : null;
    const maxPlayed = Math.max(...rows.map((r) => r.played ?? 0), 0);
    return { userRow, pos, played: maxPlayed };
  }, [data.standings, mine]);

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold uppercase tracking-tight">Standings</h1>
          <span className="text-sm text-muted">
            {summary
              ? summary.played === 0
                ? "Temporada regular · 0 jornadas jugadas"
                : `${summary.played} jornada${summary.played === 1 ? "" : "s"} jugada${summary.played === 1 ? "" : "s"}`
              : "—"}
          </span>
        </div>

        {/* Competition selector */}
        {data.comps.length > 0 && (
          <select
            value={selected ?? ""}
            onChange={(e) => setSelected(e.target.value || null)}
            className="max-w-xs rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs text-text focus:border-accent focus:outline-none"
          >
            {data.comps.map((c) => (
              <option key={c.comp} value={c.comp}>
                {c.comp} · Jornada {c.played} de {c.total}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* User position summary */}
      {summary?.userRow && (
        <Card className="flex items-center gap-6 p-4">
          <div className="gaffer-stat-tile">
            <div className="text-[10px] uppercase tracking-wider text-faint">Pos</div>
            <div className="font-num mt-1 text-2xl font-bold text-accent">{summary.pos}º</div>
          </div>
          <div className="gaffer-stat-tile">
            <div className="text-[10px] uppercase tracking-wider text-faint">Team</div>
            <div className="mt-1 flex items-center gap-2 text-sm font-bold text-text">
              <TeamCrest teamid={summary.userRow.teamid} size="md" fallback="" />
              {summary.userRow.team_name}
            </div>
          </div>
          <div className="gaffer-stat-tile">
            <div className="text-[10px] uppercase tracking-wider text-faint">Pts</div>
            <div className="font-num mt-1 text-2xl font-bold text-text">{summary.userRow.pts}</div>
          </div>
          <div className="gaffer-stat-tile">
            <div className="text-[10px] uppercase tracking-wider text-faint">GD</div>
            <div className="font-num mt-1 text-2xl font-bold text-text">
              {summary.userRow.gf - summary.userRow.ga > 0
                ? `+${summary.userRow.gf - summary.userRow.ga}`
                : summary.userRow.gf - summary.userRow.ga}
            </div>
          </div>
          <div className="gaffer-stat-tile">
            <div className="text-[10px] uppercase tracking-wider text-faint">W-D-L</div>
            <div className="font-num mt-1 text-lg font-bold text-text">
              {summary.userRow.won}-{summary.userRow.drawn}-{summary.userRow.lost}
            </div>
          </div>
        </Card>
      )}

      {/* Standings table */}
      {data.standings.length === 0 ? (
        <Card className="p-10 text-center text-sm text-faint">
          {data.league ? `Sin partidos completados en ${data.league} todavía.` : "Sin datos de clasificación."}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/5 text-left text-[10px] uppercase tracking-wider text-faint">
                  <th className="w-10 px-4 py-2.5 text-center">#</th>
                  <th className="px-3 py-2.5">Team</th>
                  <th className="px-2 py-2.5 text-center">P</th>
                  <th className="hidden px-2 py-2.5 text-center sm:table-cell">W</th>
                  <th className="hidden px-2 py-2.5 text-center sm:table-cell">D</th>
                  <th className="hidden px-2 py-2.5 text-center sm:table-cell">L</th>
                  <th className="hidden px-2 py-2.5 text-center md:table-cell">GF</th>
                  <th className="hidden px-2 py-2.5 text-center md:table-cell">GA</th>
                  <th className="hidden px-2 py-2.5 text-center md:table-cell">GD</th>
                  <th className="px-4 py-2.5 text-center">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.standings.map((t, i) => {
                  const pos = t.position ?? i + 1;
                  const isMine = t.teamid === mine;
                  const zone = zones?.zones.find((z) => pos >= z.start && pos <= z.finish);
                  return (
                    <tr
                      key={t.teamid}
                      className={`transition-colors ${isMine ? "gaffer-row-selected" : "hover:bg-white/[0.03]"}`}
                    >
                      <td
                        className={`font-num px-4 py-2 text-center font-bold ${
                          isMine ? "text-accent" : zone ? "" : "text-faint"
                        }`}
                        style={zone && !isMine ? { color: zone.color } : undefined}
                      >
                        {pos}
                      </td>
                      <td className={`px-3 py-2 ${isMine ? "font-bold text-text" : "text-text"}`}>
                        <span className="flex items-center gap-2">
                          <TeamCrest teamid={t.teamid} size="sm" fallback={t.team_name.charAt(0)} />
                          {t.team_name}
                          {isMine ? <span className="ml-1.5 text-[10px] font-normal text-accent">(you)</span> : null}
                        </span>
                      </td>
                      <td className="font-num px-2 py-2 text-center text-muted">{t.played}</td>
                      <td className="font-num hidden px-2 py-2 text-center text-muted sm:table-cell">{t.won}</td>
                      <td className="font-num hidden px-2 py-2 text-center text-muted sm:table-cell">{t.drawn}</td>
                      <td className="font-num hidden px-2 py-2 text-center text-muted sm:table-cell">{t.lost}</td>
                      <td className="font-num hidden px-2 py-2 text-center text-muted md:table-cell">{t.gf}</td>
                      <td className="font-num hidden px-2 py-2 text-center text-muted md:table-cell">{t.ga}</td>
                      <td className="font-num hidden px-2 py-2 text-center text-muted md:table-cell">
                        {t.gf - t.ga > 0 ? `+${t.gf - t.ga}` : t.gf - t.ga}
                      </td>
                      <td className={`font-num px-4 py-2 text-center font-bold ${isMine ? "text-accent" : "text-text"}`}>
                        {t.pts}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Legend */}
          {zones && (
            <div className="flex flex-wrap gap-4 border-t border-white/5 px-4 py-3">
              {zones.zones.map((z) => (
                <div key={z.label} className="flex items-center gap-1.5 text-[11px] text-muted">
                  <span className="size-2 rounded-full" style={{ backgroundColor: z.color }} />
                  <span>{z.label}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

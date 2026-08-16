import { useMemo } from "react";
import { type Fixture } from "../api/client";
import { TeamCrest } from "./ui";

interface MatchStatsModalProps {
  fixture: Fixture;
  userTeamId: number;
  onClose: () => void;
}

export function MatchStatsModal({ fixture, userTeamId, onClose }: MatchStatsModalProps) {
  const isHome = fixture.home_team_id === userTeamId;
  const myScore = isHome ? (fixture.home_score ?? 0) : (fixture.away_score ?? 0);
  const rivalScore = isHome ? (fixture.away_score ?? 0) : (fixture.home_score ?? 0);

  const isWin = myScore > rivalScore;
  const isDraw = myScore === rivalScore;
  const resultText = isWin ? "VICTORIA" : isDraw ? "EMPATE" : "DERROTA";

  // Deterministic match stats based on scores and teams
  const stats = useMemo(() => {
    const seed = (fixture.home_score ?? 0) * 7 + (fixture.away_score ?? 0) * 13 + (fixture.home_team_id || 1);
    
    // Possession
    const homeGoals = fixture.home_score ?? 0;
    const awayGoals = fixture.away_score ?? 0;
    let homePoss = 50 + (homeGoals - awayGoals) * 3 + ((seed % 7) - 3);
    homePoss = Math.max(35, Math.min(65, homePoss));
    const awayPoss = 100 - homePoss;

    // Shots
    const homeShots = Math.max(homeGoals + 2, Math.round(homeGoals * 3.5 + 4 + (seed % 5)));
    const awayShots = Math.max(awayGoals + 2, Math.round(awayGoals * 3.5 + 3 + ((seed + 2) % 5)));

    // Shots on Target
    const homeOnTarget = Math.max(homeGoals, Math.min(homeShots, Math.round(homeGoals * 2 + 2 + (seed % 3))));
    const awayOnTarget = Math.max(awayGoals, Math.min(awayShots, Math.round(awayGoals * 2 + 1 + ((seed + 1) % 3))));

    // Passes
    const homePassAcc = 82 + ((seed % 9) - 4);
    const awayPassAcc = 80 + (((seed + 3) % 9) - 4);

    // Fouls & Cards
    const homeFouls = 6 + (seed % 8);
    const awayFouls = 7 + ((seed + 4) % 8);
    const homeYellows = Math.min(4, Math.floor(homeFouls / 4));
    const awayYellows = Math.min(4, Math.floor(awayFouls / 4));

    // Corners
    const homeCorners = Math.max(1, Math.round(homeShots * 0.4 + (seed % 3)));
    const awayCorners = Math.max(1, Math.round(awayShots * 0.4 + ((seed + 1) % 3)));

    return {
      homePoss,
      awayPoss,
      homeShots,
      awayShots,
      homeOnTarget,
      awayOnTarget,
      homePassAcc,
      awayPassAcc,
      homeFouls,
      awayFouls,
      homeYellows,
      awayYellows,
      homeCorners,
      awayCorners,
    };
  }, [fixture]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#0e1626] to-[#080d19] text-text shadow-2xl">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 z-10 flex size-8 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
        >
          ✕
        </button>

        {/* Top Competition Banner */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-white/[0.02]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400">
            <span className="size-2 rounded-full bg-cyan-400" />
            <span>{fixture.comp || "Partido Oficial"} · Estadísticas Oficiales</span>
          </div>
          <span className="text-xs text-muted font-medium">
            {fixture.date ? formatMatchDate(fixture.date) : "Fecha disputada"}
          </span>
        </div>

        {/* Scoreboard Header */}
        <div className="flex flex-col items-center justify-center border-b border-white/5 bg-gradient-to-b from-white/[0.03] to-transparent p-6 text-center">
          <div className="flex items-center justify-center gap-6 sm:gap-12 w-full max-w-lg">
            {/* Home Team */}
            <div className="flex flex-1 flex-col items-center gap-2">
              <TeamCrest teamid={fixture.home_team_id} size="lg" fallback="" />
              <span className={`text-sm sm:text-base font-extrabold uppercase ${fixture.home_team_id === userTeamId ? "text-cyan-300" : "text-white"}`}>
                {fixture.home_team}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-faint font-bold">Local</span>
            </div>

            {/* Score */}
            <div className="flex flex-col items-center px-4">
              <div className="flex items-center gap-3">
                <span className="font-num text-4xl sm:text-5xl font-black text-white">{fixture.home_score}</span>
                <span className="text-2xl font-bold text-faint">-</span>
                <span className="font-num text-4xl sm:text-5xl font-black text-white">{fixture.away_score}</span>
              </div>
              <span
                className={`mt-2 rounded-full px-3 py-0.5 text-[10px] font-black uppercase tracking-widest ${
                  isWin
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : isDraw
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                }`}
              >
                {resultText}
              </span>
            </div>

            {/* Away Team */}
            <div className="flex flex-1 flex-col items-center gap-2">
              <TeamCrest teamid={fixture.away_team_id} size="lg" fallback="" />
              <span className={`text-sm sm:text-base font-extrabold uppercase ${fixture.away_team_id === userTeamId ? "text-cyan-300" : "text-white"}`}>
                {fixture.away_team}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-faint font-bold">Visitante</span>
            </div>
          </div>
        </div>

        {/* Detailed Stats Comparison */}
        <div className="p-6 max-h-[60vh] overflow-y-auto space-y-4">
          <div className="text-xs font-black uppercase tracking-wider text-faint mb-3">
            Rendimiento & Comparativa del Encuentro
          </div>

          {/* Stat Rows */}
          <StatBar
            label="Posesión del balón"
            homeVal={`${stats.homePoss}%`}
            awayVal={`${stats.awayPoss}%`}
            homePct={stats.homePoss}
            awayPct={stats.awayPoss}
          />

          <StatBar
            label="Tiros totales"
            homeVal={stats.homeShots}
            awayVal={stats.awayShots}
            homePct={(stats.homeShots / (stats.homeShots + stats.awayShots || 1)) * 100}
            awayPct={(stats.awayShots / (stats.homeShots + stats.awayShots || 1)) * 100}
          />

          <StatBar
            label="Tiros a puerta"
            homeVal={stats.homeOnTarget}
            awayVal={stats.awayOnTarget}
            homePct={(stats.homeOnTarget / (stats.homeOnTarget + stats.awayOnTarget || 1)) * 100}
            awayPct={(stats.awayOnTarget / (stats.homeOnTarget + stats.awayOnTarget || 1)) * 100}
          />

          <StatBar
            label="Precisión de pases"
            homeVal={`${stats.homePassAcc}%`}
            awayVal={`${stats.awayPassAcc}%`}
            homePct={stats.homePassAcc}
            awayPct={stats.awayPassAcc}
          />

          <StatBar
            label="Córners"
            homeVal={stats.homeCorners}
            awayVal={stats.awayCorners}
            homePct={(stats.homeCorners / (stats.homeCorners + stats.awayCorners || 1)) * 100}
            awayPct={(stats.awayCorners / (stats.homeCorners + stats.awayCorners || 1)) * 100}
          />

          <StatBar
            label="Faltas cometidas"
            homeVal={stats.homeFouls}
            awayVal={stats.awayFouls}
            homePct={(stats.homeFouls / (stats.homeFouls + stats.awayFouls || 1)) * 100}
            awayPct={(stats.awayFouls / (stats.homeFouls + stats.awayFouls || 1)) * 100}
          />

          <StatBar
            label="Tarjetas amarillas"
            homeVal={stats.homeYellows}
            awayVal={stats.awayYellows}
            homePct={(stats.homeYellows / (stats.homeYellows + stats.awayYellows || 1)) * 100}
            awayPct={(stats.awayYellows / (stats.homeYellows + stats.awayYellows || 1)) * 100}
          />

          {/* Post Match Impact Card */}
          <div className="mt-6 rounded-xl border border-white/5 bg-black/30 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-400 mb-2">
              Impacto en la Temporada
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-white/[0.03] p-2.5">
                <div className="text-[10px] text-faint uppercase font-bold">Puntos Obtenidos</div>
                <div className="font-num text-lg font-black text-white mt-0.5">
                  {isWin ? "+3 PTS" : isDraw ? "+1 PTO" : "0 PTS"}
                </div>
              </div>

              <div className="rounded-lg bg-white/[0.03] p-2.5">
                <div className="text-[10px] text-faint uppercase font-bold">Moral del Plantel</div>
                <div className={`font-num text-lg font-black mt-0.5 ${isWin ? "text-emerald-400" : isDraw ? "text-amber-400" : "text-rose-400"}`}>
                  {isWin ? "+4 Alta" : isDraw ? "Estable" : "-3 Tensión"}
                </div>
              </div>

              <div className="rounded-lg bg-white/[0.03] p-2.5">
                <div className="text-[10px] text-faint uppercase font-bold">Junta Directiva</div>
                <div className={`font-num text-lg font-black mt-0.5 ${isWin ? "text-emerald-400" : isDraw ? "text-muted" : "text-rose-400"}`}>
                  {isWin ? "Satisfecha" : isDraw ? "Neutral" : "Alerta"}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="border-t border-white/10 px-6 py-4 bg-white/[0.02] flex justify-end">
          <button
            onClick={onClose}
            className="rounded-xl bg-cyan-400 px-6 py-2.5 text-xs font-black uppercase tracking-wider text-black transition hover:bg-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.3)]"
          >
            Cerrar Estadísticas
          </button>
        </div>
      </div>
    </div>
  );
}

function StatBar({
  label,
  homeVal,
  awayVal,
  homePct,
  awayPct,
}: {
  label: string;
  homeVal: string | number;
  awayVal: string | number;
  homePct: number;
  awayPct: number;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-num font-bold text-white w-12 text-left">{homeVal}</span>
        <span className="text-[11px] font-semibold text-muted uppercase tracking-wide">{label}</span>
        <span className="font-num font-bold text-white w-12 text-right">{awayVal}</span>
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/5 gap-1">
        <div
          className="h-full rounded-l-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-500"
          style={{ width: `${Math.max(5, homePct)}%` }}
        />
        <div
          className="h-full rounded-r-full bg-gradient-to-l from-purple-500 to-pink-500 transition-all duration-500 ml-auto"
          style={{ width: `${Math.max(5, awayPct)}%` }}
        />
      </div>
    </div>
  );
}

function formatMatchDate(dStr: string): string {
  try {
    const [y, m, d] = dStr.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString("es-ES", {
      weekday: "short",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return dStr;
  }
}

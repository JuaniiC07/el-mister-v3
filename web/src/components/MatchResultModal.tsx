import { type LastMatchResult } from "../api/client";
import { TeamCrest } from "./ui";

export function MatchResultModal({
  match,
  onContinue,
}: {
  match: LastMatchResult;
  onContinue: () => void;
}) {
  const isWin = match.result === "win";
  const isDraw = match.result === "draw";
  const statusText = isWin ? "VICTORIA" : isDraw ? "EMPATE" : "DERROTA";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#0b1016] text-text shadow-2xl">
        {/* Header Tag */}
        <div className="px-6 pt-5 pb-2 text-[10px] font-black uppercase tracking-widest text-cyan-400">
          RESULTADOS · {match.comp ?? "PARTIDO FINALIZADO"}
        </div>

        {/* Score Banner */}
        <div className="flex flex-col items-center justify-center border-b border-white/5 bg-gradient-to-b from-white/[0.03] to-transparent p-8 text-center">
          <div className="flex items-center justify-center gap-8">
            {/* Home Team */}
            <div className="flex flex-col items-center gap-2">
              <TeamCrest teamid={match.home_team_id} size="lg" fallback="" />
              <span className="text-base sm:text-lg font-bold uppercase text-white">{match.home_team}</span>
            </div>

            {/* Score */}
            <div className="flex items-center gap-4">
              <span className="font-num text-5xl font-black text-white">{match.home_score}</span>
              <span className="text-2xl font-bold text-faint">-</span>
              <span className="font-num text-5xl font-black text-white">{match.away_score}</span>
            </div>

            {/* Away Team */}
            <div className="flex flex-col items-center gap-2">
              <TeamCrest teamid={match.away_team_id} size="lg" fallback="" />
              <span className="text-base sm:text-lg font-bold uppercase text-white">{match.away_team}</span>
            </div>
          </div>

          <div className="mt-4">
            <span
              className={`rounded-full px-3.5 py-1 text-xs font-black uppercase tracking-wider ${
                isWin
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)]"
                  : isDraw
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-[0_0_15px_rgba(244,63,94,0.2)]"
              }`}
            >
              {statusText}
            </span>
          </div>
        </div>

        {/* Inner Result Synced Box */}
        <div className="p-6">
          <div className="rounded-xl border border-white/10 bg-[#0e1620] p-6 text-center shadow-xl">
            <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
              // RESULTADO SINCRONIZADO CON ÉXITO ✓
            </div>

            <h3 className="mt-2 text-xl font-extrabold uppercase tracking-tight text-white">
              {match.home_team} {match.home_score} - {match.away_score} {match.away_team}
            </h3>

            <p className="mt-1 text-xs font-bold uppercase tracking-wider text-muted">
              {statusText} · Rendimiento, estadísticas y condiciones actualizados
            </p>

            <button
              onClick={onContinue}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 py-3 text-xs font-black uppercase tracking-wider text-black shadow-lg shadow-cyan-400/20 transition hover:brightness-110"
            >
              CONTINUAR
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

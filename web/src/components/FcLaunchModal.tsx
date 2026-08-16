import { useState } from "react";

export function FcLaunchModal({
  fixtureDate,
  homeTeam,
  awayTeam,
  onSyncResult,
  onClose,
}: {
  fixtureDate?: string;
  homeTeam?: string;
  awayTeam?: string;
  onSyncResult: () => Promise<void>;
  onClose: () => void;
}) {
  const [syncing, setSyncing] = useState(false);
  const [syncedOk, setSyncedOk] = useState(false);

  async function handleSync() {
    setSyncing(true);
    try {
      await onSyncResult();
      setSyncedOk(true);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#0e1626] to-[#080c14] p-6 text-text shadow-2xl">
        {/* Top Header */}
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-cyan-400">
              <span className="size-2 rounded-full bg-cyan-400 animate-pulse" />
              <span>SESIÓN DE PARTIDO EN FC 26</span>
            </div>
            <div className="text-[10px] font-semibold text-faint mt-0.5">
              {homeTeam ?? "LOCAL"} VS {awayTeam ?? "VISITANTE"} {fixtureDate ? `· ${fixtureDate}` : ""}
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex size-7 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 transition"
          >
            ✕
          </button>
        </div>

        {/* Title */}
        <h2 className="text-xl font-black uppercase tracking-tight text-white">
          HORA DE SALTAR AL CAMPO
        </h2>

        {/* Description */}
        <p className="mt-2 text-xs text-white/80 leading-relaxed">
          Tu alineación y los ajustes tácticos han sido preparados. Juega el partido en EA SPORTS FC 26 y luego sincroniza para que la app registre el resultado.
        </p>

        {/* Steps List */}
        <div className="my-5 rounded-xl border border-white/5 bg-black/40 p-4 text-xs space-y-3 text-white/90">
          <div className="flex items-start gap-3">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-cyan-400/20 text-cyan-300 font-num font-bold text-xs">1</span>
            <span className="text-white/90">Cambia a la ventana de <strong>EA SPORTS FC 26</strong> en tu PC.</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-cyan-400/20 text-cyan-300 font-num font-bold text-xs">2</span>
            <span className="text-white/90">Inicia y juega el partido con normalidad en el modo carrera.</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-cyan-400/20 text-cyan-300 font-num font-bold text-xs">3</span>
            <span className="text-white/90">Al terminar el partido, pulsa <strong>Sincronizar Resultado</strong> aquí abajo.</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5">
          <button
            onClick={handleSync}
            disabled={syncing}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 py-3 text-xs font-black uppercase tracking-wider text-black shadow-[0_0_20px_rgba(6,182,212,0.35)] transition hover:brightness-110 disabled:opacity-50"
          >
            {syncing ? (
              <>
                <span className="size-3.5 animate-spin rounded-full border-2 border-black border-t-transparent" />
                <span>Sincronizando con FC 26…</span>
              </>
            ) : syncedOk ? (
              <span>✓ Sincronizado correctamente</span>
            ) : (
              <>
                <span>🔄</span>
                <span>SINCRONIZAR RESULTADO (FRESH SYNC)</span>
              </>
            )}
          </button>

          <button
            onClick={onClose}
            className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-muted hover:bg-white/10 hover:text-white transition"
          >
            Jugar en segundo plano / Volver
          </button>
        </div>
      </div>
    </div>
  );
}

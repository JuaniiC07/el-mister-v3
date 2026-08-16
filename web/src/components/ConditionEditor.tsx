import { useState } from "react";
import { talkToPlayer, type ConditionPlayer } from "../api/client";
import { CmdFeedback } from "./ui";

// Display-only de condiciones del jugador + botón "Hablar con el jugador".
// Las condiciones se calculan automáticamente (resultados, prensa, etc.)
// y se exportan a FC26 antes de cada partido.

function moraleLabel(v: number): string {
  if (v >= 80) return "MUY ALTA";
  if (v >= 65) return "ALTA";
  if (v >= 45) return "MEDIA";
  if (v >= 30) return "BAJA";
  return "MUY BAJA";
}

function moraleColor(v: number): string {
  if (v >= 65) return "text-good";
  if (v >= 45) return "text-warn";
  return "text-bad";
}

function formLabel(v: number): string {
  if (v >= 75) return "EXCELENTE";
  if (v >= 55) return "BUENA";
  if (v >= 35) return "REGULAR";
  return "MALA";
}

function barColor(v: number): string {
  if (v >= 70) return "bg-good";
  if (v >= 45) return "bg-warn";
  return "bg-bad";
}

export function ConditionEditor({
  player,
  onTalked,
}: {
  player: ConditionPlayer;
  onTalked?: (newMorale: number) => void;
}) {
  const [fb, setFb] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({ kind: "idle", text: "" });

  const handleTalk = async () => {
    setFb({ kind: "busy", text: "Hablando con el jugador..." });
    try {
      const r = await talkToPlayer(player.playerid);
      setFb({ kind: "ok", text: `Moral subió a ${r.morale}%.` });
      onTalked?.(r.morale ?? player.morale);
    } catch (e) {
      setFb({ kind: "error", text: String(e) });
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        {/* Moral */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
            <span>Moral</span>
            <span className={`font-num font-semibold ${moraleColor(player.morale)}`}>
              {player.morale}% · {moraleLabel(player.morale)}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface3">
            <div className={`h-full rounded-full transition-all ${barColor(player.morale)}`} style={{ width: `${player.morale}%` }} />
          </div>
        </div>

        {/* Forma */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
            <span>Forma</span>
            <span className="font-num font-semibold text-accent">
              {player.form}% · {formLabel(player.form)}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface3">
            <div className={`h-full rounded-full transition-all ${barColor(player.form)}`} style={{ width: `${player.form}%` }} />
          </div>
        </div>

        {/* Fitness */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
            <span>Fitness</span>
            <span className="font-num font-semibold text-accent">{player.fitness}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface3">
            <div className={`h-full rounded-full transition-all ${barColor(player.fitness)}`} style={{ width: `${player.fitness}%` }} />
          </div>
        </div>

        {/* Sharpness */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-faint">
            <span>Ritmo</span>
            <span className="font-num font-semibold text-accent">{player.sharpness}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface3">
            <div className={`h-full rounded-full transition-all ${barColor(player.sharpness)}`} style={{ width: `${player.sharpness}%` }} />
          </div>
        </div>
      </div>

      <button
        onClick={() => void handleTalk()}
        disabled={fb.kind === "busy"}
        className="w-full rounded-lg border border-accent/40 bg-accent-soft py-2 text-xs font-bold uppercase tracking-wider text-accent transition hover:bg-accent/20 disabled:opacity-60"
      >
        {fb.kind === "busy" ? "Hablando..." : "Hablar con el jugador"}
      </button>

      <CmdFeedback kind={fb.kind} text={fb.text} />

      <p className="text-[10px] leading-relaxed text-faint">
        Las condiciones cambian automáticamente según resultados, rendimiento y prensa.
        Se exportan a FC26 antes de cada partido.
      </p>
    </div>
  );
}

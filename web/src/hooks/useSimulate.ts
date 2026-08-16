import { useCallback, useState } from "react";
import { simulateDays, type SimRes } from "../api/client";

export type SimFeedback = { kind: "idle" | "busy" | "ok" | "error"; text: string };

/**
 * Simulación de días: adelanta el calendario de la app día a día
 * y se detiene automáticamente ante ofertas, eventos o partidos.
 */
export function useSimulate() {
  const [fb, setFb] = useState<SimFeedback>({ kind: "idle", text: "" });
  const [result, setResult] = useState<SimRes | null>(null);

  const run = useCallback(
    async (body: {
      days?: number;
      to_next_match?: boolean;
      to_date?: string;
      stop_at_events?: boolean;
      stop_at_match?: boolean;
    }) => {
      setFb({ kind: "busy", text: "Simulando día a día…" });
      try {
        const res = await simulateDays(body);
        setResult(res);
        if (res.interrupted) {
          setFb({
            kind: "ok",
            text: `⚠️ Detenido (${res.interruptTitle || "Evento"}): ${res.to} (${res.days} día${res.days === 1 ? "" : "s"} avanzados)`,
          });
        } else {
          setFb({
            kind: "ok",
            text: `Simulado ${res.days} día${res.days === 1 ? "" : "s"} → ${res.to} (${res.events} evento${res.events === 1 ? "" : "s"} nuevo${res.events === 1 ? "" : "s"})`,
          });
        }
        return res;
      } catch (e) {
        setFb({ kind: "error", text: `No se pudo simular: ${String(e)}` });
        return null;
      }
    },
    [],
  );

  return { run, fb, result };
}

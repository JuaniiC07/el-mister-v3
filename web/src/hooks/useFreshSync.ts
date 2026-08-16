import { useCallback, useState } from "react";
import { freshSync, type SyncRes } from "../api/client";

export type SyncFeedback = {
  kind: "idle" | "busy" | "ok" | "error";
  text: string;
};

/**
 * FRESH SYNC: re-ingesta el dump del save activo (jugadores, fixtures/calendario,
 * stats, mercado, todo) para que la app refleje exactamente el estado de FC26.
 */
export function useFreshSync() {
  const [fb, setFb] = useState<SyncFeedback>({ kind: "idle", text: "" });
  const [result, setResult] = useState<SyncRes | null>(null);

  const run = useCallback(async () => {
    setFb({ kind: "busy", text: "Sincronizando con FC26…" });
    try {
      const res = await freshSync();
      setResult(res);
      setFb({
        kind: "ok",
        text: `Sync completo: ${res.players} jugadores · ${res.fixtures} partidos · ${res.standings} tablas.`,
      });
      return res;
    } catch (e) {
      setFb({ kind: "error", text: `No se pudo sincronizar: ${String(e)}` });
      return null;
    }
  }, []);

  return { run, fb, result };
}

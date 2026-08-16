import { useCallback, useState } from "react";
import { commands } from "../api/commands";

export type CommandFeedback = { kind: "idle" | "busy" | "ok" | "error"; text: string };

// Encola una acción de escritura vía POST /api/commands. El bridge las ejecuta
// dentro del juego y deja el resultado en results/<id>.json (visible en el
// CommandCenter). Esta hook solo cubre el envío y el feedback inmediato.
export function useCommand() {
  const [fb, setFb] = useState<CommandFeedback>({ kind: "idle", text: "" });

  const enqueue = useCallback(
    async (action: string, payload: Record<string, unknown>, label?: string) => {
      const name = label ?? action;
      setFb({ kind: "busy", text: `Enviando ${name}…` });
      try {
        const cmd = await commands.enqueue(action, payload);
        setFb({
          kind: "ok",
          text: `${name} encolado (${cmd.id.slice(0, 8)}). Ejecuta el bridge en el juego y consume resultados.`,
        });
        return cmd;
      } catch (e) {
        setFb({ kind: "error", text: String(e) });
        return null;
      }
    },
    [],
  );

  return { fb, enqueue };
}

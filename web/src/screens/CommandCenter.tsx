import { useCallback, useEffect, useState } from "react";
import { commands, type CommandListRes } from "../api/commands";

const PRESETS: Array<{ action: string; label: string; payload: () => Record<string, unknown> }> = [
  {
    action: "ping",
    label: "Ping (probar canal)",
    payload: () => ({}),
  },
  {
    action: "set_transfer_budget",
    label: "Set presupuesto 500M",
    payload: () => ({ value: 500000000 }),
  },
  {
    action: "set_field",
    label: "Editar tabla (career_users.clubteamid->4)",
    payload: () => ({
      table: "career_users",
      where: { clubteamid: "4" },
      field: "clubteamid",
      value: 4,
    }),
  },
];

export default function CommandCenter() {
  const [state, setState] = useState<CommandListRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setState(await commands.list());
      setErr(null);
    } catch (e) {
      setErr(String(e));
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  const run = async (action: string, payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      const cmd = await commands.enqueue(action, payload);
      setErr(null);
      await refresh();
      return cmd;
    } catch (e) {
      setErr(String(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const consume = async () => {
    setBusy(true);
    try {
      await commands.consume();
      await refresh();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  };

  const s = state?.stats;

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <h1>El Mister V3</h1>
      <p style={{ opacity: 0.7 }}>
        FC 26 es solo el motor. Los comandos se escriben en <code>commands/</code>, el bridge los ejecuta en el
        juego y deja el resultado en <code>results/</code>.
      </p>

      {err && <pre style={{ color: "#c33", background: "#fdd", padding: 8, borderRadius: 6 }}>{err}</pre>}

      <div style={{ display: "flex", gap: 8, margin: "16px 0", flexWrap: "wrap" }}>
        {PRESETS.map((p) => (
          <button
            key={p.action + p.label}
            disabled={busy}
            onClick={() => run(p.action, p.payload())}
            style={{ padding: "8px 12px", cursor: busy ? "wait" : "pointer" }}
          >
            {p.label}
          </button>
        ))}
        <button disabled={busy} onClick={consume} style={{ padding: "8px 12px", cursor: busy ? "wait" : "pointer" }}>
          Consumir resultados
        </button>
      </div>

      {s && (
        <p>
          pending: <strong>{s.pending}</strong> · applied: <strong>{s.applied}</strong> · errors: <strong>{s.errors}</strong>
        </p>
      )}

      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: "left" }}>
            <th style={{ borderBottom: "1px solid #ccc", padding: 6 }}>accion</th>
            <th style={{ borderBottom: "1px solid #ccc", padding: 6 }}>estado</th>
            <th style={{ borderBottom: "1px solid #ccc", padding: 6 }}>mensaje</th>
            <th style={{ borderBottom: "1px solid #ccc", padding: 6 }}>creado</th>
          </tr>
        </thead>
        <tbody>
          {state?.commands.map((c) => (
            <tr key={c.id}>
              <td style={{ borderBottom: "1px solid #eee", padding: 6 }}>{c.action}</td>
              <td style={{ borderBottom: "1px solid #eee", padding: 6 }}>
                <span
                  style={{
                    color: c.status === "applied" ? "#282" : c.status === "error" ? "#c33" : "#888",
                    fontWeight: 600,
                  }}
                >
                  {c.status}
                </span>
              </td>
              <td style={{ borderBottom: "1px solid #eee", padding: 6, maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {c.message ?? "—"}
              </td>
              <td style={{ borderBottom: "1px solid #eee", padding: 6 }}>{c.created_at}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {(!state || state.commands.length === 0) && <p style={{ opacity: 0.6 }}>Aún no hay comandos.</p>}
    </div>
  );
}

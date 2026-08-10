export interface Command {
  id: string;
  action: string;
  payload: Record<string, unknown>;
}

export interface CommandResult {
  id: string;
  status: "ok" | "error";
  message: string;
  applied_at: string;
}

export interface CommandRow {
  id: string;
  action: string;
  status: string;
  message: string | null;
  created_at: string;
  applied_at: string | null;
}

export interface CommandListRes {
  commands: CommandRow[];
  stats: { pending: number; applied: number; errors: number };
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const j = (await res.json()) as { error?: string };
      msg = j.error ?? msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  listCommands: () => request<CommandListRes>("/api/commands"),
  enqueue: (action: string, payload: Record<string, unknown>) =>
    request<Command>("/api/commands", {
      method: "POST",
      body: JSON.stringify({ action, payload }),
    }),
  consumeResults: () =>
    request<{ consumed: number; results: CommandResult[]; stats: CommandListRes["stats"] }>(
      "/api/commands/results/consume",
      { method: "POST" },
    ),
  commandStatus: (id: string) => request<CommandRow & { result: CommandResult | null }>(`/api/commands/${id}`),
};

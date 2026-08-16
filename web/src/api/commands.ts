import { api } from "./client";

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

export const commands = {
  list: () => api<CommandListRes>("/commands"),
  enqueue: (action: string, payload: Record<string, unknown>) =>
    api<Command>(`/commands`, { method: "POST", body: JSON.stringify({ action, payload }) }),
  consume: () =>
    api<{ consumed: number; results: CommandResult[]; stats: CommandListRes["stats"] }>(
      "/commands/results/consume",
      { method: "POST" },
    ),
  status: (id: string) => api<CommandRow & { result: CommandResult | null }>(`/commands/${id}`),
};

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { BridgePaths } from "../bridge/paths.js";

export interface CommandPayload {
  [key: string]: unknown;
}

export interface Command {
  id: string;
  action: string;
  payload: CommandPayload;
}

export interface CommandResult {
  id: string;
  status: "ok" | "error";
  message: string;
  applied_at: string;
}

/**
 * Cola de comandos app -> juego. Cada comando se escribe como <commandsDir>/<id>.json
 * y queda en command_queue con status 'pending'. El bridge los ejecuta al correr
 * el script en el juego y deja el resultado en <resultsDir>/<id>.json.
 */
export class CommandQueue {
  constructor(
    private db: DatabaseSync,
    private paths: BridgePaths,
  ) {}

  private writeFile(p: string, data: unknown): void {
    fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
  }

  enqueue(action: string, payload: CommandPayload): Command {
    const id = randomUUID();
    const cmd: Command = { id, action, payload };
    this.writeFile(path.join(this.paths.commandsDir, `${id}.json`), {
      id,
      created_at: new Date().toISOString(),
      action,
      payload,
    });
    this.db
      .prepare(
        `INSERT INTO command_queue (id, action, payload, status, created_at)
         VALUES (?, ?, ?, 'pending', datetime('now'))`,
      )
      .run(id, action, JSON.stringify(payload));
    return cmd;
  }

  /** Lee un resultado si existe (devuelve null si el bridge aún no lo ejecutó). */
  tryReadResult(id: string): CommandResult | null {
    const p = path.join(this.paths.resultsDir, `${id}.json`);
    if (!fs.existsSync(p)) return null;
    let raw: CommandResult;
    try {
      raw = JSON.parse(fs.readFileSync(p, "utf8")) as CommandResult;
    } catch {
      return null;
    }
    this.applyResult(raw);
    return raw;
  }

  /** Consume todos los resultados pendientes del bridge. */
  consumePendingResults(): CommandResult[] {
    if (!fs.existsSync(this.paths.resultsDir)) return [];
    const out: CommandResult[] = [];
    for (const f of fs.readdirSync(this.paths.resultsDir)) {
      if (!f.endsWith(".json")) continue;
      const p = path.join(this.paths.resultsDir, f);
      let raw: CommandResult;
      try {
        raw = JSON.parse(fs.readFileSync(p, "utf8")) as CommandResult;
      } catch {
        continue;
      }
      const row = this.db
        .prepare("SELECT id FROM command_queue WHERE id = ?")
        .get(raw.id);
      if (row) {
        this.applyResult(raw);
        out.push(raw);
      }
      fs.renameSync(p, path.join(this.paths.doneDir, f));
    }
    return out;
  }

  private applyResult(r: CommandResult): void {
    const status = r.status === "ok" ? "applied" : "error";
    this.db
      .prepare(
        `UPDATE command_queue
         SET status = ?, message = ?, applied_at = ?
         WHERE id = ?`,
      )
      .run(status, r.message ?? "", r.applied_at ?? null, r.id);
    this.db
      .prepare(
        `INSERT INTO command_results (id, action, status, message, echo, applied_at)
         SELECT id, action, ?, ?, payload, ? FROM command_queue WHERE id = ?
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, message = excluded.message`,
      )
      .run(status, r.message ?? "", r.applied_at ?? null, r.id);
  }

  list(): Array<Record<string, unknown>> {
    return this.db
      .prepare(
        `SELECT id, action, status, message, created_at, applied_at
         FROM command_queue ORDER BY created_at DESC LIMIT 100`,
      )
      .all() as Array<Record<string, unknown>>;
  }

  stats(): { pending: number; applied: number; errors: number } {
    const count = (s: string) =>
      Number(
        (this.db.prepare("SELECT COUNT(*) c FROM command_queue WHERE status = ?").get(s) as { c: number })
          .c,
      );
    return {
      pending: count("pending"),
      applied: count("applied"),
      errors: count("error"),
    };
  }
}

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/database.js";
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
 * Cola de comandos app -> juego.
 *
 * El transporte es UN SOLO archivo <commandsDir>/pending.json (manifest con un
 * array de comandos). El bridge lo lee directamente, ejecuta cada comando en el
 * juego y deja UN archivo por comando en <resultsDir>/<id>.json. El server
 * consume esos resultados, actualiza la DB y saca los ids procesados del
 * manifest. Evita listar directorios en Lua (io.popen no funciona en el
 * sandbox del Live Editor).
 */
export class CommandQueue {
  private readonly manifestPath: string;

  constructor(
    private db: AppDatabase,
    private paths: BridgePaths,
  ) {
    this.manifestPath = path.join(this.paths.commandsDir, "pending.json");
  }

  private readManifest(): Command[] {
    if (!fs.existsSync(this.manifestPath)) return [];
    try {
      const raw = JSON.parse(fs.readFileSync(this.manifestPath, "utf8"));
      return Array.isArray(raw) ? (raw as Command[]) : [];
    } catch {
      return [];
    }
  }

  private writeManifest(commands: Command[]): void {
    fs.writeFileSync(this.manifestPath, JSON.stringify(commands, null, 2), "utf8");
  }

  enqueue(action: string, payload: CommandPayload): Command {
    return this.enqueueMany([{ action, payload }])[0];
  }

  enqueueMany(items: Array<{ action: string; payload: CommandPayload }>): Command[] {
    if (items.length === 0) return [];

    // Consumir resultados previos para mantener el manifest y results limpios
    this.consumePendingResults();

    const pending = this.readManifest();
    const dedupActions = new Set(["set_squad_conditions"]);
    const supersededIds: string[] = [];

    // Deduplicar comandos encolados para no apilar cientos de tareas idénticas
    const filteredPending = pending.filter((c) => {
      // 1. Batch de condiciones de plantel
      if (dedupActions.has(c.action) && items.some((it) => it.action === c.action)) {
        supersededIds.push(c.id);
        return false;
      }
      // 2. Alineación del mismo equipo
      if (c.action === "set_lineup") {
        const itemLineup = items.find((it) => it.action === "set_lineup");
        if (itemLineup && (itemLineup.payload.teamid == null || itemLineup.payload.teamid === c.payload.teamid)) {
          supersededIds.push(c.id);
          return false;
        }
      }
      // 3. Modificadores individuales repetidos sobre el mismo jugador
      if (["set_player_morale", "set_player_form", "set_player_fitness", "set_player_sharpness"].includes(c.action)) {
        if (items.some((it) => it.action === c.action && it.payload.playerid === c.payload.playerid)) {
          supersededIds.push(c.id);
          return false;
        }
      }
      return true;
    });

    if (supersededIds.length > 0) {
      const stmtSup = this.db.prepare(
        "UPDATE command_queue SET status = 'superseded', message = 'Reemplazado por comando más reciente' WHERE id = ?",
      );
      for (const sid of supersededIds) {
        stmtSup.run(sid);
      }
    }

    const cmds: Command[] = items.map((it) => ({ id: randomUUID(), action: it.action, payload: it.payload }));
    filteredPending.push(...cmds);
    this.writeManifest(filteredPending);

    const stmt = this.db.prepare(
      `INSERT INTO command_queue (id, action, payload, status, created_at)
       VALUES (?, ?, ?, 'pending', datetime('now'))`,
    );
    for (const cmd of cmds) {
      stmt.run(cmd.id, cmd.action, JSON.stringify(cmd.payload));
    }
    return cmds;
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
    try { fs.unlinkSync(p); } catch { /* ignore */ }
    return raw;
  }

  /** Consume todos los resultados pendientes del bridge y los saca del manifest. */
  consumePendingResults(): CommandResult[] {
    if (!fs.existsSync(this.paths.resultsDir)) return [];
    const out: CommandResult[] = [];
    const consumedIds = new Set<string>();

    let entries: string[] = [];
    try {
      entries = fs.readdirSync(this.paths.resultsDir);
    } catch {
      return [];
    }

    for (const f of entries) {
      if (!f.endsWith(".json")) continue;
      const p = path.join(this.paths.resultsDir, f);
      let raw: CommandResult;
      try {
        raw = JSON.parse(fs.readFileSync(p, "utf8")) as CommandResult;
      } catch {
        try { fs.unlinkSync(p); } catch { /* ignore */ }
        continue;
      }
      const row = this.db
        .prepare("SELECT id FROM command_queue WHERE id = ?")
        .get(raw.id);
      if (row) {
        this.applyResult(raw);
        out.push(raw);
        consumedIds.add(raw.id);
      }
      try { fs.unlinkSync(p); } catch { /* ignore */ }
    }
    if (consumedIds.size > 0) {
      const remaining = this.readManifest().filter((c) => !consumedIds.has(c.id));
      this.writeManifest(remaining);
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

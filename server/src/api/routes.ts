import { Router } from "express";
import type { CommandQueue } from "../commands/queue.js";
import type { BridgePaths } from "../bridge/paths.js";

const ACTIONS = new Set([
  "ping",
  "set_transfer_budget",
  "set_player_morale",
  "set_player_form",
  "set_player_sharpness",
  "set_player_fitness",
  "set_field",
  "insert_row",
  "delete_row",
  "transfer_player",
  "loan_player",
  "release_player",
  "add_to_transfer_list",
  "add_to_loan_list",
  "remove_from_lists",
]);

export function createRouter(
  queue: CommandQueue,
  paths: BridgePaths,
): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({ ok: true, uptime: process.uptime() });
  });

  // Estado del canal de escritura (cola + resultados pendientes de consumir).
  router.get("/commands", (_req, res) => {
    res.json({ commands: queue.list(), stats: queue.stats() });
  });

  // Encola un comando para que el bridge lo ejecute en el juego.
  router.post("/commands", (req, res) => {
    const { action, payload } = (req.body ?? {}) as {
      action?: string;
      payload?: Record<string, unknown>;
    };
    if (!action || !ACTIONS.has(action)) {
      return res.status(400).json({ error: `accion invalida (validas: ${[...ACTIONS].join(", ")})` });
    }
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "payload requerido (objeto)" });
    }
    const cmd = queue.enqueue(action, payload);
    res.status(201).json(cmd);
  });

  // Consulta el estado de un comando específico.
  router.get("/commands/:id", (req, res) => {
    const cmd = queue.tryReadResult(req.params.id);
    const row = queue
      .list()
      .find((c) => c.id === req.params.id);
    if (!row) return res.status(404).json({ error: "comando no encontrado" });
    res.json({ ...row, result: cmd });
  });

  // Consume todos los resultados pendientes del bridge y devuelve los nuevos.
  router.post("/commands/results/consume", (_req, res) => {
    const consumed = queue.consumePendingResults();
    res.json({ consumed: consumed.length, results: consumed, stats: queue.stats() });
  });

  // Último dump de lectura disponible (estado del juego).
  router.get("/save", (_req, res) => {
    const latest = paths.dumpsDir;
    res.json({ dumpsDir: latest });
  });

  return router;
}

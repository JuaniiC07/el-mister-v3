import express from "express";
import cors from "cors";
import http from "node:http";
import { loadConfig } from "./config.js";
import { AppDatabase } from "./db/database.js";
import { resolveBridgePaths, writeLePaths, findLatestDump } from "./bridge/paths.js";
import { createDumpWatcher } from "./bridge/watcher.js";
import { CommandQueue } from "./commands/queue.js";
import { createApiRouter } from "./api/routes.js";
import { createMediaRouter } from "./media/router.js";
import { generateEvents } from "./engine/events.js";
import { updateCareerStreak } from "./engine/condition.js";
import { WsHub } from "./ws.js";
import path from "node:path";
import fs from "node:fs";

async function main(): Promise<void> {
  const config = loadConfig();
  const paths = resolveBridgePaths(config);
  writeLePaths(config);

  const db = new AppDatabase(config);
  const queue = new CommandQueue(db, paths);

  const app = express();
  app.use(cors());
  app.use(express.json());

  const server = http.createServer(app);
  const hub = new WsHub(server);

  const watcher = createDumpWatcher(db, paths);
  watcher.setListener((result) => {
    console.log(
      `[ingest] save=${result.saveUid} players=${result.players} fixtures=${result.fixtures} stats=${result.stats} standings=${result.standings} career=${result.career ? 1 : 0}`,
    );

    // Calcular y persistir la racha actual del equipo (winning/losing streak)
    const teamRow = db.get<{ user_teamid: number | null }>(
      "SELECT user_teamid FROM saves WHERE save_uid = ?",
      result.saveUid,
    );
    let streak = { winningStreak: 0, losingStreak: 0, drawStreak: 0, lastFive: [] as Array<"win" | "draw" | "loss"> };
    if (teamRow?.user_teamid) {
      try {
        streak = updateCareerStreak(db, result.saveUid, teamRow.user_teamid);
        if (streak.winningStreak > 0 || streak.losingStreak > 0) {
          console.log(`[streak] save=${result.saveUid} wins=${streak.winningStreak} losses=${streak.losingStreak}`);
        }
      } catch (err) {
        console.error("[streak] error updating career streak:", err);
      }
    }

    const generated = generateEvents(db, config, result.saveUid);
    if (generated > 0) {
      console.log(`[events] ${generated} evento/s generado/s para ${result.saveUid}`);
      hub.broadcast("events", { saveUid: result.saveUid, generated, timestamp: new Date().toISOString() });
    }
    hub.broadcast("dump", {
      saveUid: result.saveUid,
      players: result.players,
      fixtures: result.fixtures,
      stats: result.stats,
      standings: result.standings,
      career: result.career ? 1 : 0,
      streak,
      timestamp: result.timestamp,
    });
  });
  watcher.start();

  // Ingesta inicial de cualquier dump previo
  const latest = findLatestDump(paths.dumpsDir);
  if (latest) {
    try {
      watcher.ingestNow(latest);
    } catch (err) {
      console.error("[boot] initial ingest failed:", err);
    }
  }

  // Consumo inicial y periódico de resultados de comandos del Live Editor
  queue.consumePendingResults();
  const queueInterval = setInterval(() => {
    try {
      queue.consumePendingResults();
    } catch {
      /* ignore */
    }
  }, 5000);

  app.use("/api", createApiRouter(db, config, paths, queue, watcher));

  // Caras de jugadores y escudos de equipos: primero sirve el cache local
  // (faces/crests en el bridge) y, si falta, descarga desde el CDN de Sofifa
  // y lo cachea en disco. Fallback del frontend si ni siquiera existe en Sofifa.
  app.use("/faces", express.static(paths.facesDir, { fallthrough: true }));
  app.use("/action-faces", express.static(paths.actionFacesDir, { fallthrough: true }));
  app.use("/crests", express.static(paths.crestsDir, { fallthrough: true }));
  app.use(
    createMediaRouter({
      facesDir: paths.facesDir,
      actionFacesDir: paths.actionFacesDir,
      crestsDir: paths.crestsDir,
      flagsDir: paths.flagsDir,
    }),
  );

  // Servir el build de web/ si existe (producción local)
  const webDist = path.resolve(import.meta.dirname, "../../web/dist");
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get("*", (_req, res) => res.sendFile(path.join(webDist, "index.html")));
  }

  server.listen(config.port, () => {
    console.log(`[elmister-v3] server en http://localhost:${config.port}`);
    console.log(`[elmister-v3] bridge dir: ${paths.bridgeDir}`);
    console.log(`[elmister-v3] LE scripts: ${paths.leScriptsDir}`);
  });

  const shutdown = () => {
    watcher.stop();
    db.close();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

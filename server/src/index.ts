import express from "express";
import path from "node:path";
import { loadConfig } from "./config.js";
import { openDb } from "./db/database.js";
import { resolveBridgePaths, writeLePaths } from "./bridge/paths.js";
import { CommandQueue } from "./commands/queue.js";
import { createRouter } from "./api/routes.js";

const config = loadConfig();
const db = openDb(config);
const paths = resolveBridgePaths(config);
writeLePaths(config);
const queue = new CommandQueue(db, paths);

const app = express();
app.use(express.json());

app.use("/api", createRouter(queue, paths));

const webDist = path.resolve(process.cwd(), "web", "dist");
app.use(express.static(webDist));

app.listen(config.port, () => {
  console.log(`[elmister-v3] server en http://localhost:${config.port}`);
  console.log(`[elmister-v3] bridge dir: ${config.bridgeDir}`);
  console.log(`[elmister-v3] commands dir: ${config.commandsDir}`);
});

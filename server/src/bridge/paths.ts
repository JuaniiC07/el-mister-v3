import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../config.js";

export interface BridgePaths {
  leScriptsDir: string;
  bridgeDir: string;
  dumpsDir: string;
  commandsDir: string;
  resultsDir: string;
  doneDir: string;
}

export function resolveBridgePaths(config: AppConfig): BridgePaths {
  for (const dir of [
    config.bridgeDir,
    config.dumpsDir,
    config.commandsDir,
    config.resultsDir,
    config.doneDir,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return {
    leScriptsDir: config.leScriptsDir,
    bridgeDir: config.bridgeDir,
    dumpsDir: config.dumpsDir,
    commandsDir: config.commandsDir,
    resultsDir: config.resultsDir,
    doneDir: config.doneDir,
  };
}

export function writeLePaths(config: AppConfig): void {
  const payload = {
    scripts_dir: config.leScriptsDir.replace(/[\\/]+$/, ""),
    bridge_dir: config.bridgeDir.replace(/[\\/]+$/, ""),
    written_at: new Date().toISOString(),
  };
  const json = JSON.stringify(payload, null, 2);
  fs.writeFileSync(path.join(config.leScriptsDir, "fc_v3_paths.json"), json, "utf8");
  fs.writeFileSync(path.join(config.bridgeDir, "fc_v3_paths.json"), json, "utf8");
}

export function findLatestDump(dumpsDir: string): string | null {
  if (!fs.existsSync(dumpsDir)) return null;
  const entries = fs
    .readdirSync(dumpsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory());
  if (entries.length === 0) return null;
  entries.sort((a, b) => {
    const ta = fs.statSync(path.join(dumpsDir, a.name)).mtimeMs;
    const tb = fs.statSync(path.join(dumpsDir, b.name)).mtimeMs;
    return tb - ta;
  });
  return entries[0].name;
}

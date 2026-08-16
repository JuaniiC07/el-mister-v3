import path from "node:path";
import os from "node:os";

export interface AppConfig {
  port: number;
  leDir: string;
  leScriptsDir: string;
  bridgeDir: string;
  dumpsDir: string;
  commandsDir: string;
  resultsDir: string;
  doneDir: string;
  facesDir: string;
  actionFacesDir: string;
  crestsDir: string;
  flagsDir: string;
  gameDir: string;
  dbPath: string;
}

function env(name: string, fallback: string): string {
  return process.env[name]?.trim() ? process.env[name]!.trim() : fallback;
}

export function loadConfig(): AppConfig {
  const leDir = env("ELMISTER_LE_DIR", "C:\\FC 26 Live Editor");
  const bridgeDir = env(
    "ELMISTER_BRIDGE_DIR",
    path.join(os.homedir(), "Documents", "ElMisterBridgeV3"),
  );

  return {
    port: Number(env("ELMISTER_PORT", "4311")),
    leDir,
    leScriptsDir: path.join(leDir, "lua", "scripts"),
    bridgeDir,
    dumpsDir: path.join(bridgeDir, "dumps"),
    commandsDir: path.join(bridgeDir, "commands"),
    resultsDir: path.join(bridgeDir, "results"),
    doneDir: path.join(bridgeDir, "commands", "done"),
    facesDir: path.join(bridgeDir, "faces"),
    actionFacesDir: path.join(bridgeDir, "action_faces"),
    crestsDir: path.join(bridgeDir, "crests"),
    flagsDir: path.join(bridgeDir, "flags"),
    gameDir: env(
      "ELMISTER_GAME_DIR",
      "C:\\Program Files (x86)\\Steam\\steamapps\\common\\FC 26",
    ),
    dbPath: env("ELMISTER_DB", path.join(bridgeDir, "data", "elmister.sqlite")),
  };
}

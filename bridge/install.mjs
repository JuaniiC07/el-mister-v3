#!/usr/bin/env node
// Instala el bridge de El Mister V3 en el Live Editor:
//  1. Copia bridge/fc_auto.lua -> <LE>\lua\scripts\elmister_v3_auto.lua
//  2. Escribe fc_le_paths.json (scripts_dir + bridge_dir) en ese scripts dir
// Requiere ELMISTER_LE_DIR (default C:\FC 26 Live Editor) y
// ELMISTER_BRIDGE_DIR (default %USERPROFILE%\Documents\ElMisterBridgeV3).

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const leDir = process.env.ELMISTER_LE_DIR?.trim() || "C:\\FC 26 Live Editor";
const scriptsDir = path.join(leDir, "lua", "scripts");
const bridgeDir =
  process.env.ELMISTER_BRIDGE_DIR?.trim() ||
  path.join(os.homedir(), "Documents", "ElMisterBridgeV3");
const srcLua = path.join(repoRoot, "bridge", "fc_auto.lua");
const dstLua = path.join(scriptsDir, "elmister_v3_auto.lua");
const pathsFile = path.join(scriptsDir, "fc_le_paths.json");

for (const dir of [scriptsDir, bridgeDir, path.join(bridgeDir, "commands")]) {
  fs.mkdirSync(dir, { recursive: true });
}

if (!fs.existsSync(srcLua)) {
  console.error(`[bridge] no se encontro ${srcLua}`);
  process.exit(1);
}

fs.copyFileSync(srcLua, dstLua);
console.log(`[bridge] fc_auto.lua copiado -> ${dstLua}`);

fs.writeFileSync(
  pathsFile,
  JSON.stringify(
    {
      scripts_dir: scriptsDir.replace(/[\\/]+$/, ""),
      bridge_dir: bridgeDir.replace(/[\\/]+$/, ""),
      written_at: new Date().toISOString(),
    },
    null,
    2,
  ),
  "utf8",
);
console.log(`[bridge] fc_le_paths.json escrito -> ${pathsFile}`);

console.log("\nListo. En el juego: Live Editor -> Lua -> Execute -> elmister_v3_auto.lua");
console.log(`Commands -> ${path.join(bridgeDir, "commands")}`);
console.log(`Results -> ${path.join(bridgeDir, "results")}`);

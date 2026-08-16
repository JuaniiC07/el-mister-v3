import chokidar, { type FSWatcher } from "chokidar";
import path from "node:path";
import fs from "node:fs";
import { AppDatabase } from "../db/database.js";
import { ingestDump, type IngestResult } from "./ingest.js";
import type { BridgePaths } from "./paths.js";

export type IngestListener = (result: IngestResult) => void;

export interface DumpWatcher {
  start(): void;
  stop(): void;
  ingestNow(saveUid?: string): IngestResult | null;
  setListener(fn: IngestListener): void;
}

/**
 * Observa <bridge>/dumps/. Cuando un dump se marca como completo (meta.json
 * aparece/actualiza), ingesta la carpeta completa. Debounce simple para evitar
 * ingerir a mitad de escritura.
 */
export function createDumpWatcher(
  db: AppDatabase,
  paths: BridgePaths,
  opts: { debounceMs?: number } = {},
): DumpWatcher {
  const debounceMs = opts.debounceMs ?? 1500;
  let watcher: FSWatcher | null = null;
  let timer: NodeJS.Timeout | null = null;
  let listener: IngestListener | null = null;

  function ingestSaveDir(saveDir: string): IngestResult | null {
    if (!fs.existsSync(saveDir)) return null;
    try {
      const result = ingestDump(db, saveDir);
      if (listener) listener(result);
      return result;
    } catch (err) {
      console.error("[watcher] ingest failed:", saveDir, err);
      return null;
    }
  }

  function ingestNow(saveUid?: string): IngestResult | null {
    const uid =
      saveUid ??
      fs
        .readdirSync(paths.dumpsDir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .sort((a, b) => {
          const ta = fs.statSync(path.join(paths.dumpsDir, a.name)).mtimeMs;
          const tb = fs.statSync(path.join(paths.dumpsDir, b.name)).mtimeMs;
          return tb - ta;
        })[0]?.name;
    if (!uid) return null;
    return ingestSaveDir(path.join(paths.dumpsDir, uid));
  }

  function schedule(saveDir: string): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      ingestSaveDir(saveDir);
    }, debounceMs);
  }

  return {
    ingestNow,

    setListener(fn: IngestListener) {
      listener = fn;
    },

    start() {
      if (watcher) return;
      watcher = chokidar.watch(paths.dumpsDir, {
        ignoreInitial: false,
        depth: 2,
        awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
      });

      watcher.on("add", (file) => {
        if (path.basename(file) === "meta.json") {
          schedule(path.dirname(file));
        }
      });
      watcher.on("change", (file) => {
        if (path.basename(file) === "meta.json") {
          schedule(path.dirname(file));
        }
      });
      watcher.on("error", (err) => console.error("[watcher] chokidar error:", err));
    },

    stop() {
      if (timer) clearTimeout(timer);
      if (watcher) watcher.close();
      watcher = null;
    },
  };
}

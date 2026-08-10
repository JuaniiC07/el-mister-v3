import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { AppConfig } from "../config.js";

export function openDb(config: AppConfig): DatabaseSync {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  const db = new DatabaseSync(config.dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  const schema = fs.readFileSync(
    path.join(import.meta.dirname, "schema.sql"),
    "utf8",
  );
  db.exec(schema);
  return db;
}

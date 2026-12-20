import Database from 'better-sqlite3';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATABASE_DIR = path.resolve(__dirname, '..');
export const PROJECT_ROOT = path.resolve(DATABASE_DIR, '..');

// Ensure DB_PATH is loaded from root .env or database/.env even when run from subfolders
if (!process.env.DB_PATH) {
  const rootEnv = path.resolve(PROJECT_ROOT, '.env');
  if (fs.existsSync(rootEnv)) {
    dotenv.config({ path: rootEnv });
  }
  const dbEnv = path.resolve(DATABASE_DIR, '.env');
  if (fs.existsSync(dbEnv)) {
    dotenv.config({ path: dbEnv, override: true });
  }
}

const configuredPath = process.env.DB_PATH?.trim();
export const DB_PATH = configuredPath
  ? path.isAbsolute(configuredPath)
    ? configuredPath
    : path.resolve(PROJECT_ROOT, configuredPath)
  : path.resolve(PROJECT_ROOT, 'data', 'store.db');

const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new Database(DB_PATH);

// Production-tuned SQLite pragmas for concurrency, integrity, and read/write speed
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -16000');
db.pragma('temp_store = MEMORY');

export function checkDatabaseHealth(): boolean {
  const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
  return Boolean(row && row.ok === 1);
}

export function closeDatabase(): void {
  if (db.open) {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
  }
}

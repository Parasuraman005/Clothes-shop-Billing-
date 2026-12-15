import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const configuredPath = process.env.DB_PATH?.trim();
export const DB_PATH = configuredPath
  ? path.resolve(process.cwd(), configuredPath)
  : path.resolve(process.cwd(), 'data', 'store.db');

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

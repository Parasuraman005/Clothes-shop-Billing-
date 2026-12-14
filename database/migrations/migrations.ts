import type Database from 'better-sqlite3';

export function runMigrations(db: Database.Database): void {
  // Safe column migrations for existing databases without touching existing records
  const userColumns = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const userColNames = new Set(userColumns.map((c) => c.name));

  if (!userColNames.has('sales_rep_name')) {
    db.exec(`ALTER TABLE users ADD COLUMN sales_rep_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!userColNames.has('sales_password_hash')) {
    db.exec(`ALTER TABLE users ADD COLUMN sales_password_hash TEXT NOT NULL DEFAULT ''`);
  }
}

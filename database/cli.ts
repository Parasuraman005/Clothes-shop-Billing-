import { checkDatabaseHealth, closeDatabase, db, DB_PATH } from './index.ts';
import { runMigrations } from './migrations/migrations.ts';
import { ensureSchema } from './schema/schema.ts';
import { seedDefaultSettings } from './seeds/seed.ts';

const command = (process.argv[2] || 'status').toLowerCase();

const TABLES = [
  'settings',
  'users',
  'sales_representatives',
  'customers',
  'categories',
  'products',
  'invoices',
  'invoice_items',
  'bills',
  'bill_items',
  'returns',
  'return_items',
  'daily_accounts',
  'audit_logs',
  'temp_api_keys',
] as const;

try {
  if (command === 'health') {
    const ok = checkDatabaseHealth();
    console.log(JSON.stringify({ ok, dbPath: DB_PATH }));
    process.exitCode = ok ? 0 : 1;
  } else if (command === 'migrate') {
    ensureSchema(db);
    runMigrations(db);
    seedDefaultSettings(db);
    console.log(JSON.stringify({ ok: true, action: 'migrate', dbPath: DB_PATH }));
  } else {
    const counts: Record<string, number> = {};
    for (const table of TABLES) {
      const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
      counts[table] = row.cnt;
    }
    console.log(
      JSON.stringify(
        {
          ok: checkDatabaseHealth(),
          dbPath: DB_PATH,
          journalMode: db.pragma('journal_mode', { simple: true }),
          foreignKeys: db.pragma('foreign_keys', { simple: true }),
          tables: counts,
        },
        null,
        2
      )
    );
  }
} finally {
  closeDatabase();
}

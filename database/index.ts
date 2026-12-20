import { checkDatabaseHealth, closeDatabase, db, DB_PATH } from './config/connection.ts';
import { ensureSchema } from './schema/schema.ts';
import { runMigrations } from './migrations/migrations.ts';
import { seedDefaultSettings } from './seeds/seed.ts';

// Initialize schema, safe migrations, and default settings row on module load
ensureSchema(db);
runMigrations(db);
seedDefaultSettings(db);

export { checkDatabaseHealth, closeDatabase, db, DB_PATH };
export * from './models/index.ts';
export * from './queries/auditQueries.ts';
export * from './queries/settingsQueries.ts';
export * from './queries/userQueries.ts';
export * from './queries/salesRepQueries.ts';
export * from './queries/customerQueries.ts';
export * from './queries/categoryQueries.ts';
export * from './queries/productQueries.ts';
export * from './queries/billQueries.ts';
export * from './queries/returnQueries.ts';
export * from './queries/invoiceQueries.ts';
export * from './queries/reportQueries.ts';
export * from './queries/apiKeyQueries.ts';

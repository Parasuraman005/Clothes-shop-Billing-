import Database from 'better-sqlite3';
import type { D1Database, D1PreparedStatement, D1Result } from '../../backend/src/types/env.ts';

class MockD1PreparedStatement implements D1PreparedStatement {
  private readonly db: Database.Database;
  private readonly query: string;
  private readonly params: unknown[];

  constructor(db: Database.Database, query: string, params: unknown[] = []) {
    this.db = db;
    this.query = query;
    this.params = params;
  }

  bind(...values: unknown[]): D1PreparedStatement {
    return new MockD1PreparedStatement(this.db, this.query, values);
  }

  private normalizeValues(): unknown[] {
    return this.params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
  }

  executeSync<T = Record<string, unknown>>(): D1Result<T> {
    const stmt = this.db.prepare(this.query);
    const values = this.normalizeValues();
    if (stmt.reader) {
      const rows = stmt.all(...values) as T[];
      return {
        results: rows,
        success: true,
        meta: { changes: 0, last_row_id: 0 },
      };
    }
    const info = stmt.run(...values);
    return {
      results: [],
      success: true,
      meta: {
        changes: Number(info.changes),
        last_row_id: Number(info.lastInsertRowid),
      },
    };
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.query);
    const row = stmt.get(...this.normalizeValues()) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName !== undefined) return (row[colName] ?? null) as T | null;
    return row as T;
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.executeSync<T>();
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.executeSync<T>();
  }
}

/**
 * In-memory better-sqlite3 adapter conforming to Cloudflare's D1Database interface.
 * Executes `batch()` inside a real SQLite transaction so CHECK/UNIQUE/FOREIGN KEY
 * rollbacks behave identically to Cloudflare D1.
 */
export class MockD1Database implements D1Database {
  readonly sqlite: Database.Database;

  constructor(filename = ':memory:') {
    this.sqlite = new Database(filename);
    this.sqlite.pragma('foreign_keys = ON');
  }

  prepare(query: string): D1PreparedStatement {
    return new MockD1PreparedStatement(this.sqlite, query);
  }

  async batch<T = Record<string, unknown>>(
    statements: D1PreparedStatement[]
  ): Promise<Array<D1Result<T>>> {
    const tx = this.sqlite.transaction(() => {
      return statements.map((s) => (s as MockD1PreparedStatement).executeSync<T>());
    });
    return tx();
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    const started = performance.now();
    this.sqlite.exec(query);
    return {
      count: query.split(';').filter((s) => s.trim()).length,
      duration: performance.now() - started,
    };
  }

  close(): void {
    this.sqlite.close();
  }
}

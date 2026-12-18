// Kysely splits a dialect into a driver, a connection, and the dialect itself.
/* oxlint-disable max-classes-per-file */
import {
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
  type CompiledQuery,
  type DatabaseConnection,
  type DatabaseIntrospector,
  type Dialect,
  type Driver,
  type Kysely,
  type QueryCompiler,
  type QueryResult,
} from "kysely";

export interface QueryObservation {
  sql: string;
  start: number;
  wall: number;
  server: number;
  rowsRead: number;
  bytes: number;
  region: string;
}

let observer: ((query: QueryObservation) => void) | undefined;

/** Temporary: reports each query's timing to the request's Server-Timing. */
export function observeQueries(fn: (query: QueryObservation) => void): void {
  observer = fn;
}

interface D1DialectConfig {
  database: D1Database;
}

class D1Connection implements DatabaseConnection {
  readonly #database: D1Database;

  constructor(database: D1Database) {
    this.#database = database;
  }

  async executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
    const start = performance.now();
    const results = await this.#database
      .prepare(compiledQuery.sql)
      .bind(...compiledQuery.parameters)
      .all();
    observer?.({
      sql: compiledQuery.sql,
      start,
      wall: performance.now() - start,
      server: results.meta.duration,
      rowsRead: results.meta.rows_read,
      region: String(
        (results.meta as Record<string, unknown>).served_by_region ?? "",
      ),
      bytes: JSON.stringify(results.results).length,
    });

    return {
      insertId: BigInt(results.meta.last_row_id),
      // Kysely declares the row type at the call site, so a dialect has no
      // schema of its own to check these against.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      rows: results.results as R[],
      numAffectedRows:
        results.meta.changes > 0 ? BigInt(results.meta.changes) : undefined,
    };
  }

  // Kysely's DatabaseConnection requires a generator here. D1 has no
  // streaming API, so this one only ever throws and has nothing to yield.
  // oxlint-disable-next-line require-yield
  async *streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
    throw new Error("D1 does not support streaming");
  }
}

class D1Driver implements Driver {
  readonly #database: D1Database;

  constructor(database: D1Database) {
    this.#database = database;
  }

  async init(): Promise<void> {
    // The binding is ready as soon as the Worker has it.
  }

  async acquireConnection(): Promise<DatabaseConnection> {
    return new D1Connection(this.#database);
  }

  async beginTransaction(): Promise<never> {
    throw new Error("D1 does not support transactions");
  }

  async commitTransaction(): Promise<never> {
    throw new Error("D1 does not support transactions");
  }

  async rollbackTransaction(): Promise<never> {
    throw new Error("D1 does not support transactions");
  }

  async releaseConnection(): Promise<void> {
    // Every connection wraps the one binding, so there is nothing to return.
  }

  async destroy(): Promise<void> {
    // The runtime owns the binding's lifetime.
  }
}

export class D1Dialect implements Dialect {
  readonly #config: D1DialectConfig;

  constructor(config: D1DialectConfig) {
    this.#config = config;
  }

  createAdapter(): SqliteAdapter {
    return new SqliteAdapter();
  }

  createDriver(): Driver {
    return new D1Driver(this.#config.database);
  }

  createQueryCompiler(): QueryCompiler {
    return new SqliteQueryCompiler();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Kysely's Dialect interface requires this signature
  createIntrospector(db: Kysely<any>): DatabaseIntrospector {
    return new SqliteIntrospector(db);
  }
}

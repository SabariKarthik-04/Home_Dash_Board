import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { MYSQL, SQLITE } from "./schema";

// Uses MySQL or MariaDB when DB_HOST is set (see .env.example), otherwise a local SQLite file.
// Queries must work on both: put `repeat` in backticks, and avoid database-specific functions.

type Param = string | number | null;
type Driver = {
  name: string;
  rows(sql: string, params: Param[]): Promise<object[]>;
  write(sql: string, params: Param[]): Promise<{ insertId: number }>;
};

async function openMysql(host: string): Promise<Driver> {
  const { DB_USER: user, DB_PASSWORD: password, DB_NAME: database } = process.env;
  if (!user || !database) throw new Error("DB_HOST is set, so DB_USER and DB_NAME are needed too. See .env.example.");
  const mysql = await import("mysql2/promise");
  const port = Number(process.env.DB_PORT || 3306);
  const ca = process.env.DB_SSL_CA;
  // MySQL 8 logins need either TLS or the server's public key. Fetching that key in the clear
  // is only safe when nobody can sit in between, so off this machine it takes an explicit opt-in.
  const sameMachine = /^(localhost|127\.|::1$)/.test(host);
  const pool = mysql.createPool({
    host, port, user, password, database,
    ssl: ca ? { ca: readFileSync(/* turbopackIgnore: true */ ca) } : process.env.DB_SSL === "1" ? {} : undefined,
    allowPublicKeyRetrieval: sameMachine || process.env.DB_TRUST_NETWORK === "1",
    charset: "utf8mb4", connectionLimit: 5, connectTimeout: 5000, enableKeepAlive: true,
  });
  try {
    for (const statement of MYSQL) await pool.query(statement);
  } catch (e) {
    await pool.end();
    if ((e as { code?: string }).code === "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED")
      throw new Error("MySQL is on another machine and the connection isn't encrypted. Set DB_SSL_CA, or DB_TRUST_NETWORK=1 if you trust your network.");
    throw e;
  }
  return {
    name: `MySQL, ${database} on ${host}:${port}`,
    rows: async (sql, params) => (await pool.execute(sql, params))[0] as object[],
    write: async (sql, params) => {
      const [result] = await pool.execute(sql.replace(/^INSERT OR IGNORE/, "INSERT IGNORE"), params);
      return { insertId: (result as { insertId: number }).insertId };
    },
  };
}

async function openSqlite(): Promise<Driver> {
  const { DatabaseSync } = await import("node:sqlite");
  const dir = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || "data");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "home.db");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
  for (const statement of SQLITE) db.exec(statement);
  return {
    name: `SQLite, ${file}`,
    rows: async (sql, params) => db.prepare(sql).all(...params),
    write: async (sql, params) => ({ insertId: Number(db.prepare(sql).run(...params).lastInsertRowid) }),
  };
}

const store = globalThis as unknown as { __homeDriver?: Promise<Driver> };

// Opened on first use so `next build` never touches the database.
export function connect() {
  if (!store.__homeDriver) {
    const host = process.env.DB_HOST?.trim();
    const opening = host ? openMysql(host) : openSqlite();
    store.__homeDriver = opening;
    // Forget a failed attempt, so the next request tries again.
    opening.catch(() => { store.__homeDriver = undefined; });
  }
  return store.__homeDriver;
}

// Rows are copied because React can't send driver-specific row objects to the client.
export const all = async <T>(sql: string, ...params: Param[]) =>
  (await (await connect()).rows(sql, params)).map((r) => ({ ...r }) as T);
export const get = async <T>(sql: string, ...params: Param[]) => (await all<T>(sql, ...params)).at(0);
export const run = async (sql: string, ...params: Param[]) => (await connect()).write(sql, params);

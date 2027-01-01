import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { MYSQL, SQLITE } from "./schema.js";

// Uses MySQL or MariaDB when DB_HOST is set (see .env.example), otherwise a local SQLite file.
// Queries must work on both: put `repeat` in backticks, and avoid database-specific functions.

async function openMysql(host) {
  const { DB_USER: user, DB_PASSWORD: password, DB_NAME: database, DB_SSL_CA: ca } = process.env;
  if (!user || !database) throw new Error("DB_HOST is set, so DB_USER and DB_NAME are needed too. See .env.example.");
  const mysql = await import("mysql2/promise");
  const port = Number(process.env.DB_PORT || 3306);
  // MySQL 8 logins need either TLS or the server's public key. Fetching that key in the clear
  // is only safe when nobody can sit in between, so off this machine it takes an explicit opt-in.
  const sameMachine = /^(localhost|127\.|::1$)/.test(host);
  const pool = mysql.createPool({
    host, port, user, password, database,
    ssl: ca ? { ca: readFileSync(ca) } : process.env.DB_SSL === "1" ? {} : undefined,
    allowPublicKeyRetrieval: sameMachine || process.env.DB_TRUST_NETWORK === "1",
    charset: "utf8mb4", connectionLimit: 5, connectTimeout: 5000, enableKeepAlive: true,
  });
  const driver = {
    name: `MySQL, ${database} on ${host}:${port}`,
    rows: async (sql, params) => (await pool.execute(sql, params))[0],
    write: async (sql, params) =>
      (await pool.execute(sql.replace(/^INSERT OR IGNORE/, "INSERT IGNORE"), params))[0].insertId,
  };
  try {
    for (const statement of MYSQL) await pool.query(statement);
    await upgrade(driver);
  } catch (e) {
    await pool.end();
    if (e.code === "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED")
      throw new Error("MySQL is on another machine and the connection isn't encrypted. Set DB_SSL_CA, or DB_TRUST_NETWORK=1 if you trust your network.");
    throw e;
  }
  return driver;
}

async function openSqlite() {
  const { DatabaseSync } = await import("node:sqlite");
  const dir = path.resolve(process.env.DATA_DIR || "data");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "home.db");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;");
  for (const statement of SQLITE) db.exec(statement);
  const driver = {
    name: `SQLite, ${file}`,
    rows: async (sql, params) => db.prepare(sql).all(...params),
    write: async (sql, params) => Number(db.prepare(sql).run(...params).lastInsertRowid),
  };
  await upgrade(driver);
  return driver;
}

/** Brings databases made by version 1 up to date, keeping their data. */
async function upgrade(driver) {
  const row = await driver.rows("SELECT * FROM users LIMIT 1", []);
  if (row.length && !("device" in row[0])) await driver.write("ALTER TABLE users ADD COLUMN device VARCHAR(32)", []);
  else if (!row.length) {
    try {
      await driver.rows("SELECT device FROM users", []);
    } catch {
      await driver.write("ALTER TABLE users ADD COLUMN device VARCHAR(32)", []);
    }
  }
}

let driver;
export function connect() {
  if (!driver) {
    const host = process.env.DB_HOST?.trim();
    const opening = host ? openMysql(host) : openSqlite();
    driver = opening;
    // Forget a failed attempt, so the next request tries again.
    opening.catch(() => { driver = undefined; });
  }
  return driver;
}
export const all = async (sql, ...params) => (await connect()).rows(sql, params);
export const get = async (sql, ...params) => (await all(sql, ...params))[0];
/** Returns the new row's id, for inserts. */
export const run = async (sql, ...params) => (await connect()).write(sql, params);

const STARTING = /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|PROTOCOL_CONNECTION_LOST)$/;
/** Connects at startup, so wrong settings show up in the terminal. After a reboot MySQL may need a minute. */
export async function checkDatabase(triesLeft = 12) {
  try {
    console.log(`Database: ${(await connect()).name}`);
  } catch (e) {
    if (STARTING.test(e.code) && triesLeft > 0) {
      if (triesLeft === 12) console.log("Waiting for the database to start…");
      setTimeout(() => checkDatabase(triesLeft - 1), 5000);
    } else {
      console.error(`Database connection failed: ${e.message || e.code}\nCheck the DB_ settings in .env, then restart.`);
    }
  }
}

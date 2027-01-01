import { connect } from "./lib/db";

const open = async () => console.log(`Database: ${(await connect()).name}`);
const fail = (e: unknown) => {
  const { code, message } = e as { code?: string; message?: string };
  console.error(`Database connection failed: ${message || code}\nCheck the DB_ settings in .env, then restart.`);
};
// After a reboot the dashboard can be up before MySQL is, so give it a minute.
const starting = (e: unknown) =>
  /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|PROTOCOL_CONNECTION_LOST)$/.test((e as { code?: string }).code ?? "");
const retry = (left: number) => setTimeout(() => {
  open().catch((e) => (left > 0 && starting(e) ? retry(left - 1) : fail(e)));
}, 5000);

/** Connects at startup, so wrong database settings show up in the terminal right away. */
export async function checkDatabase() {
  try {
    await open();
  } catch (e) {
    if (!starting(e)) return fail(e);
    console.log("Waiting for the database to start…");
    retry(11);
  }
}

import { addDays, today } from "../dates.js";
import { get } from "../db.js";
import { internetNow } from "./internet.js";
import { whoIsHome } from "./presence.js";

const count = async (sql, ...params) => Number((await get(sql, ...params)).n);
/** One short line for each built-in app, shown on its tile. */
export function summaryRoutes(app) {
  app.get("/api/summary", async () => {
    const day = today();
    const [files, shopping, late, soon, people, internet] = await Promise.all([
      count("SELECT count(*) AS n FROM files"),
      count("SELECT count(*) AS n FROM shopping WHERE bought = 0"),
      count("SELECT count(*) AS n FROM bills WHERE due < ?", day),
      count("SELECT count(*) AS n FROM bills WHERE due >= ? AND due <= ?", day, addDays(day, 7)),
      whoIsHome(), internetNow(),
    ]);
    const home = people.filter((p) => p.state === "home").map((p) => p.username);
    return {
      files: files === 1 ? "1 file" : `${files} files`,
      shopping: shopping ? `${shopping} to buy` : "Nothing to buy",
      bills: late ? `${late} overdue` : soon ? `${soon} due this week` : "Nothing due this week",
      people: home.length > 3 ? `${home.length} at home` : home.length ? home.join(", ") : "Nobody seen yet",
      internet: !internet ? "No reading yet" : internet.up ? "Working" : internet.router ? "Internet is down" : "No network",
      attention: [late > 0 && "bills", internet && !internet.up && "internet"].filter(Boolean),
    };
  });
}

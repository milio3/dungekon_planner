import { PGlite } from "@electric-sql/pglite";
const pg = new PGlite(process.argv[2]!);
try { console.log("OK", (await pg.query("select count(*) n from builds")).rows); } catch (e) { console.log("ERR", String(e).slice(0, 120)); }
await pg.close().catch(() => {});

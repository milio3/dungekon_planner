// Aplica las migraciones de `drizzle/` a la base de `DATABASE_URL` (o a la local si no hay).
import { migrarNeon } from "../src/db/cliente";

await migrarNeon();
console.log(process.env.DATABASE_URL ? "Migraciones aplicadas en Neon." : "Migraciones aplicadas en la base local (.datos/pglite).");

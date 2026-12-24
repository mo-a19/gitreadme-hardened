// A local PostgreSQL for development, without Docker. Data stays in .data/.
import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

const port = Number(process.env.LOCAL_DB_PORT ?? 5432);
mkdirSync(".data", { recursive: true });
const client = new PGlite(process.env.LOCAL_DB_PATH ?? ".data/readmes");
await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
const server = new PGLiteSocketServer({
  db: client,
  port,
  host: "127.0.0.1",
  maxConnections: 10,
});
await server.start();
console.info(
  `Ready: DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:${port}/postgres`,
);

process.on("SIGINT", async () => {
  await server.stop();
  await client.close();
  process.exit(0);
});

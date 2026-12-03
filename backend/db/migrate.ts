// Bringing a database up to date with the committed migrations
// (backend/db/migrations, made by `bun run db:generate` from schema.ts).
//
// The server runs this when it starts, so a deploy is "start the new
// version". Several servers starting at once take turns through a Postgres
// advisory lock, so each migration runs once.
//
// Databases made earlier with `db:push` have the tables but no record of
// migrations: those are taken to be at the first migration (it is recorded,
// not run), and later ones run as usual.

import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import postgres from "postgres";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

// Any fixed number; only Odaja's migrations use it.
const LOCK_ID = 7_301_955_012;

export interface MigrateResult {
  /** Migrations that ran now. */
  applied: number;
  /** The database came from `db:push` and was recorded at the first migration. */
  adopted: boolean;
}

export async function runMigrations(databaseUrl: string, folder = MIGRATIONS_FOLDER): Promise<MigrateResult> {
  const files = readMigrationFiles({ migrationsFolder: folder });
  // One connection, so the lock and the migrations share a session.
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    await sql`select pg_advisory_lock(${LOCK_ID})`;
    try {
      const adopted = await adoptPushed(sql, files);
      const before = await countApplied(sql);
      await migrate(drizzle(sql), { migrationsFolder: folder });
      return { applied: (await countApplied(sql)) - before, adopted };
    } finally {
      await sql`select pg_advisory_unlock(${LOCK_ID})`;
    }
  } finally {
    await sql.end();
  }
}

async function countApplied(sql: postgres.Sql): Promise<number> {
  const [table] = await sql<{ found: boolean }[]>`select to_regclass('drizzle.__drizzle_migrations') is not null as found`;
  if (!table?.found) return 0;
  const [row] = await sql<{ n: number }[]>`select count(*)::int as n from drizzle.__drizzle_migrations`;
  return row?.n ?? 0;
}

// A database with Odaja's tables and no migration record was made by
// `db:push`: record the first migration as done, so it isn't run on top.
async function adoptPushed(sql: postgres.Sql, files: ReturnType<typeof readMigrationFiles>): Promise<boolean> {
  const first = files[0];
  if (!first) return false;
  const [state] = await sql<{ record: boolean; tables: boolean }[]>`
    select to_regclass('drizzle.__drizzle_migrations') is not null as record,
           to_regclass('public.projects') is not null as tables`;
  if (!state || state.record || !state.tables) return false;
  await sql.begin(async (tx) => {
    await tx`create schema if not exists drizzle`;
    await tx`create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`;
    await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${first.hash}, ${first.folderMillis})`;
  });
  return true;
}

// `bun backend/db/migrate.ts`: migrate DATABASE_URL and say what happened.
if (import.meta.main) {
  const url = process.env.DATABASE_URL ?? "postgres://odaja:odaja_dev_password@localhost:5432/odaja";
  const result = await runMigrations(url);
  if (result.adopted) console.log("[odaja-cloud] database made with db:push: recorded it at the first migration");
  console.log(`[odaja-cloud] database up to date (${result.applied} migration${result.applied === 1 ? "" : "s"} ran)`);
}

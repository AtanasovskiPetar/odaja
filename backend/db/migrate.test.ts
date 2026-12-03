// Migrations against a real Postgres (compose.yml):
//   TEST_DATABASE_URL=postgres://odaja:odaja_dev_password@localhost:5432/odaja bun test backend
// Each test makes a database of its own and drops it afterwards.
// Skipped without TEST_DATABASE_URL.

import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { MIGRATIONS_FOLDER, runMigrations } from "./migrate";

const url = process.env.TEST_DATABASE_URL;
const admin = url ? postgres(url, { max: 1, onnotice: () => {} }) : null;
const made: string[] = [];

async function freshDatabase(): Promise<string> {
  const name = `odaja_migrate_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  await admin!.unsafe(`create database "${name}"`);
  made.push(name);
  const u = new URL(url!);
  u.pathname = `/${name}`;
  return u.toString();
}

async function tables(dbUrl: string): Promise<string[]> {
  const sql = postgres(dbUrl, { max: 1 });
  try {
    const rows = await sql<{ t: string }[]>`select table_name as t from information_schema.tables where table_schema = 'public' order by 1`;
    return rows.map((r) => r.t);
  } finally {
    await sql.end();
  }
}

afterAll(async () => {
  if (!admin) return;
  for (const name of made) await admin.unsafe(`drop database if exists "${name}" with (force)`);
  await admin.end();
});

describe.skipIf(!admin)("runMigrations", () => {
  test("makes every table on an empty database, then has nothing more to do", async () => {
    const db = await freshDatabase();
    const first = await runMigrations(db);
    expect(first).toEqual({ applied: 1, adopted: false });
    expect(await tables(db)).toContain("projects");
    expect(await tables(db)).toContain("credit_ledger");
    expect(await runMigrations(db)).toEqual({ applied: 0, adopted: false });
  });

  test("servers starting together migrate once", async () => {
    const db = await freshDatabase();
    const results = await Promise.all([runMigrations(db), runMigrations(db), runMigrations(db)]);
    expect(results.map((r) => r.applied).sort()).toEqual([0, 0, 1]);
  });

  test("a database made with db:push is recorded, not migrated again", async () => {
    const db = await freshDatabase();
    // What db:push leaves: the tables, no record of migrations.
    const sql = postgres(db, { max: 1, onnotice: () => {} });
    const init = readFileSync(`${MIGRATIONS_FOLDER}/0000_init.sql`, "utf8");
    for (const stmt of init.split("--> statement-breakpoint")) if (stmt.trim()) await sql.unsafe(stmt);
    await sql.end();

    expect(await runMigrations(db)).toEqual({ applied: 0, adopted: true });
    expect(await runMigrations(db)).toEqual({ applied: 0, adopted: false });
  });
});

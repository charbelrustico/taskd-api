#!/usr/bin/env node
// Lanceur de migrations TaskD, appelé par MIGRATE_CMD dans le conteneur.
// Les fichiers SQL sont idempotents (IF NOT EXISTS / OR REPLACE) : on les rejoue
// tous dans l'ordre, sans créer de table de suivi ni modifier les schémas.
// Le dossier migrations/verify/ est volontairement ignoré.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const migrationsDir = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL est absent de l'environnement");
  }

  const files = (await readdir(migrationsDir))
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  if (files.length === 0) {
    console.log("Aucune migration .sql à appliquer");
    return;
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    for (const name of files) {
      const sql = await readFile(path.join(migrationsDir, name), "utf8");
      process.stdout.write(`Migration ${name} ... `);
      await client.query(sql);
      console.log("OK");
    }
  } finally {
    // Sans ce client.end(), le processus Node reste ouvert et
    // "docker compose run" n'aurait jamais de fin.
    await client.end();
  }
}

main().catch((error) => {
  console.error(
    "Échec des migrations :",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});

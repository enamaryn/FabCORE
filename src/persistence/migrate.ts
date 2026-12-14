// Migrations versionnées (ADR 0002) : liste explicite, appliquée dans l'ordre et sous verrou par Kysely.
import { sql, type Kysely } from 'kysely';
import { Migrator, type Migration } from 'kysely/migration';
import * as initial from './migrations/0001-initial.ts';
import * as operatorRole from './migrations/0002-operator-role.ts';

export const migrations: Record<string, Migration> = { '0001-initial': initial, '0002-operator-role': operatorRole };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- le migrateur ignore le schéma typé
export async function migrate(db: Kysely<any>): Promise<void> {
  // Tables de suivi dans le schéma courant : sinon Kysely retient celles d'un autre schéma de la même base.
  const schema = (await sql<{ schema: string }>`select current_schema() as schema`.execute(db)).rows[0]?.schema;
  if (!schema) throw new Error('database-schema');
  const migrator = new Migrator({ db, migrationTableSchema: schema, provider: { getMigrations: async () => migrations } });
  let outcome = await migrator.migrateToLatest();
  // L'introspection de Kysely parcourt tous les schémas de la base : un autre schéma supprimé au même
  // instant (autre instance, test parallèle) fait échouer la lecture en 3F000 avant toute migration.
  for (let attempt = 1; attempt < 4 && droppedSchema(outcome.error, schema); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 50 * attempt));
    outcome = await migrator.migrateToLatest();
  }
  const { error, results } = outcome;
  // Base migrée par une version plus récente (retour arrière du code sans sa sauvegarde) : démarrage refusé.
  const newer = newerMigration(error);
  if (newer) throw new Error(`database-newer-than-code:${newer}`, { cause: error });
  if (error) {
    const failed = results?.find(result => result.status === 'Error')?.migrationName;
    throw new Error(`database-migration${failed ? ':' + failed : ''}`, { cause: error });
  }
}

export const droppedSchema = (error: unknown, current: string) => {
  if (!error || typeof error !== 'object' || (error as { code?: unknown }).code !== '3F000') return false;
  const message = String((error as { message?: unknown }).message ?? '');
  return !message.includes(`"${current}"`);
};

// Migration déjà appliquée en base mais absente de ce code (message du migrateur Kysely).
export const newerMigration = (error: unknown): string | null => {
  const message = error instanceof Error ? error.message : '';
  return /^corrupted migrations: previously executed migration (\S+) is missing$/.exec(message)?.[1] ?? null;
};

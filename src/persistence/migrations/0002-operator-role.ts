// MVP-04.1 · rôle opérateur pour les comptes locaux. Les machines attribuées restent dans `settings`
// (clé `machineAccess`), par identifiant de compte, pour couvrir aussi les comptes Pocket ID.
import { sql, type Kysely } from 'kysely';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = Kysely<any>;

export async function up(db: AnyDb): Promise<void> {
  await sql`alter table users drop constraint users_role_check`.execute(db);
  await sql`alter table users add constraint users_role_check check (role in ('admin', 'operator', 'observer'))`.execute(db);
}

export async function down(db: AnyDb): Promise<void> {
  await sql`alter table users drop constraint users_role_check`.execute(db);
  await sql`alter table users add constraint users_role_check check (role in ('admin', 'observer'))`.execute(db);
}

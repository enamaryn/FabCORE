import { test } from 'node:test';
import assert from 'node:assert/strict';
import { droppedSchema, newerMigration } from './migrate.ts';

test('migration : nouvel essai seulement si un autre schéma disparaît pendant l’introspection', () => {
  const error = (message: string, code = '3F000') => Object.assign(new Error(message), { code });
  assert.equal(droppedSchema(error('schema "fabcore_cli_45278daf4b" does not exist'), 'fabcore'), true);
  assert.equal(droppedSchema(error('schema "fabcore" does not exist'), 'fabcore'), false, 'schéma courant absent : échec immédiat');
  assert.equal(droppedSchema(error('permission denied', '42501'), 'fabcore'), false);
  assert.equal(droppedSchema(undefined, 'fabcore'), false);
});

test('migration : base migrée par une version plus récente reconnue (retour arrière sans sauvegarde)', () => {
  assert.equal(newerMigration(new Error('corrupted migrations: previously executed migration 0002-futur is missing')), '0002-futur');
  assert.equal(newerMigration(new Error('connection refused')), null);
  assert.equal(newerMigration(undefined), null);
});

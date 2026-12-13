import { test } from 'node:test';
import assert from 'node:assert/strict';
import { droppedSchema } from './migrate.ts';

test('migration : nouvel essai seulement si un autre schéma disparaît pendant l’introspection', () => {
  const error = (message: string, code = '3F000') => Object.assign(new Error(message), { code });
  assert.equal(droppedSchema(error('schema "fabcore_cli_45278daf4b" does not exist'), 'fabcore'), true);
  assert.equal(droppedSchema(error('schema "fabcore" does not exist'), 'fabcore'), false, 'schéma courant absent : échec immédiat');
  assert.equal(droppedSchema(error('permission denied', '42501'), 'fabcore'), false);
  assert.equal(droppedSchema(undefined, 'fabcore'), false);
});

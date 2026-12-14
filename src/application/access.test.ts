import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canOperate, canSee, machineList, machineScope, withoutMachine } from './access.ts';

const access = { julie: ['m1', 'm3'] };

test('accès (MVP-04.1) : administrateur partout, opérateur limité à ses machines, observateur en lecture', () => {
  const admin = { username: 'atelier', role: 'admin' as const };
  const operator = { username: 'julie', role: 'operator' as const };
  const unassigned = { username: 'paul', role: 'operator' as const };
  const observer = { username: 'julie', role: 'observer' as const };
  assert.equal(machineScope(admin, access), null);
  assert.equal(machineScope(observer, access), null, 'attribution sans effet pour un observateur');
  assert.deepEqual([...machineScope(operator, access)!], ['m1', 'm3']);
  assert.equal(canSee(operator, access, 'm1'), true);
  assert.equal(canSee(operator, access, 'm2'), false);
  assert.equal(canSee(unassigned, access, 'm1'), false, 'opérateur sans attribution : rien');
  assert.equal(canSee(observer, access, 'm2'), true);
  assert.equal(canOperate(admin, undefined, 'm2'), true);
  assert.equal(canOperate(operator, access, 'm3'), true);
  assert.equal(canOperate(operator, access, 'm2'), false);
  assert.equal(canOperate(observer, access, 'm1'), false);
});

test('accès (MVP-04.1) : liste reçue validée et rangée dans l’ordre du parc, machine supprimée retirée', () => {
  assert.deepEqual(machineList(['m3', 'm1', 'm1'], ['m1', 'm2', 'm3']), ['m1', 'm3']);
  assert.deepEqual(machineList([], ['m1']), []);
  assert.throws(() => machineList(['m9'], ['m1']), /machine-unknown/);
  assert.throws(() => machineList('m1', ['m1']), /invalid/);
  assert.throws(() => machineList([1], ['m1']), /invalid/);
  assert.deepEqual(withoutMachine(access, 'm1'), { julie: ['m3'] });
  assert.equal(withoutMachine(undefined, 'm1'), undefined);
});

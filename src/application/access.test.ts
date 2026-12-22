import { test } from 'node:test';
import assert from 'node:assert/strict';
import { camerasOf, canOperate, canSee, canWatch, commandList, commandsOf, groupList, machineList, machineScope, withoutGroup, withoutMachine, type AccessState } from './access.ts';

const access: AccessState = { machineAccess: { julie: ['m1', 'm3'] } };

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
  assert.equal(canOperate(admin, {}, 'm2', 'job'), true);
  assert.equal(canOperate(operator, access, 'm3', 'job'), true);
  assert.equal(canOperate(operator, access, 'm2', 'job'), false);
  assert.equal(canOperate(observer, access, 'm1', 'emergency'), false);
});

test('accès (MVP-04.2) : groupes de machines et types de commande, arrêt d’urgence toujours permis', () => {
  const state: AccessState = {
    machineAccess: { julie: ['m1'] }, groupAccess: { julie: ['lasers'] },
    machineGroups: [{ id: 'lasers', name: 'Lasers', machines: ['m4', 'm5'] }, { id: 'fdm', name: 'FDM', machines: ['m2'] }],
    commandAccess: { julie: ['job', 'files'] },
  };
  const julie = { username: 'julie', role: 'operator' as const };
  assert.deepEqual([...machineScope(julie, state)!].sort(), ['m1', 'm4', 'm5']);
  assert.equal(canSee(julie, state, 'm2'), false, 'groupe non attribué');
  assert.equal(canOperate(julie, state, 'm4', 'job'), true);
  assert.equal(canOperate(julie, state, 'm4', 'files'), true);
  assert.equal(canOperate(julie, state, 'm4', 'controls'), false);
  assert.equal(canOperate(julie, state, 'm1', 'start'), false);
  assert.equal(canOperate(julie, state, 'm1', 'emergency'), true, 'urgence toujours permise');
  assert.equal(canOperate(julie, state, 'm2', 'emergency'), false, 'mais pas hors de ses machines');
  assert.deepEqual(commandsOf(state, 'paul'), ['job', 'start', 'controls', 'files'], 'rien d’enregistré : tous les types (comptes MVP-04.1)');
  assert.deepEqual(commandList(['files', 'job', 'job']), ['job', 'files']);
  assert.deepEqual(commandList(undefined), ['job', 'start', 'controls', 'files']);
  assert.throws(() => commandList(['emergency']), /invalid/);
  assert.deepEqual(groupList(['fdm', 'lasers'], state.machineGroups!), ['lasers', 'fdm']);
  assert.throws(() => groupList(['x'], state.machineGroups!), /group-unknown/);
  assert.deepEqual(withoutGroup(state.groupAccess, 'lasers'), { julie: [] });
  assert.deepEqual(withoutMachine(state, 'm4').machineGroups?.[0]?.machines, ['m5']);
});

test('accès (MVP-04.1) : liste reçue validée et rangée dans l’ordre du parc, machine supprimée retirée', () => {
  assert.deepEqual(machineList(['m3', 'm1', 'm1'], ['m1', 'm2', 'm3']), ['m1', 'm3']);
  assert.deepEqual(machineList([], ['m1']), []);
  assert.throws(() => machineList(['m9'], ['m1']), /machine-unknown/);
  assert.throws(() => machineList('m1', ['m1']), /invalid/);
  assert.throws(() => machineList([1], ['m1']), /invalid/);
  assert.deepEqual(withoutMachine(access, 'm1'), { machineAccess: { julie: ['m3'] } });
  assert.deepEqual(withoutMachine({}, 'm1'), {});
});

test('caméras (MVP-07.3) : toutes par défaut, liste par compte, jamais hors des machines visibles, administrateur partout', () => {
  const state: AccessState = { machineAccess: { julie: ['m1', 'm2'] }, cameraAccess: { julie: ['m2', 'm3'], lecture: [] } };
  const admin = { username: 'atelier', role: 'admin' as const };
  const operator = { username: 'julie', role: 'operator' as const };
  const observer = { username: 'lecture', role: 'observer' as const };
  const other = { username: 'paul', role: 'observer' as const };
  assert.deepEqual(['m1', 'm2', 'm3'].map(id => canWatch(operator, state, id)), [false, true, false], 'm3 cochée mais machine non attribuée');
  assert.equal(canWatch(observer, state, 'm1'), false, 'liste vide : aucune caméra');
  assert.equal(canWatch(other, state, 'm1'), true, 'sans liste : toutes');
  assert.equal(canWatch({ ...admin }, { cameraAccess: { atelier: [] } }, 'm1'), true);
  assert.deepEqual([camerasOf(state, 'julie'), camerasOf(state, 'paul')], [['m2', 'm3'], null]);
  assert.deepEqual(withoutMachine(state, 'm2').cameraAccess, { julie: ['m3'], lecture: [] });
  assert.equal(withoutMachine({}, 'm2').cameraAccess, undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuditLog, outcomeOf } from './audit.ts';

test('issue : réussite, refus (401, 403, 429) ou échec', () => {
  assert.deepEqual([200, 201, 303, 401, 403, 429, 400, 409, 502, 499].map(outcomeOf),
    ['ok', 'ok', 'ok', 'refused', 'refused', 'refused', 'failed', 'failed', 'failed', 'failed']);
});

test('journal en mémoire sans dossier : champs bornés, retours à la ligne neutralisés, filtres', () => {
  let tick = 0;
  const audit = createAuditLog({ now: () => new Date(Date.UTC(2026, 11, 14, 12, 0, tick++)) });
  audit.record({ actor: 'atelier', role: 'admin', action: 'POST /api/users/access', status: 200, subject: 'julie', detail: 'role=operator\nfaux' });
  audit.record({ actor: 'julie', role: 'operator', action: 'POST /api/machines/:id/command', status: 403, machine: 'm1', detail: 'x'.repeat(500) });
  const { entries, storage } = audit.read();
  assert.equal(storage, 'memory');
  assert.equal(entries[0]!.detail!.length, 160);
  assert.equal(entries[1]!.detail, 'role=operator faux');
  assert.equal(entries[1]!.at, '2026-12-14T12:00:00.000Z');
  assert.deepEqual(audit.read({ actor: 'julie' }).entries.length, 2, 'auteur ou compte visé');
  assert.deepEqual(audit.read({ outcome: 'refused' }).entries.map(entry => entry.actor), ['julie']);
  assert.deepEqual(audit.read({ machine: 'm1' }).entries.length, 1);
  assert.deepEqual(audit.read({ text: 'USERS/ACCESS' }).entries.length, 1);
  assert.equal(audit.read({ limit: 1 }).entries.length, 1);
});

test('fichier : rotation à 2 Mio sur 4 fichiers, lecture à travers les fichiers tournés', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-audit-unit-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const audit = createAuditLog({ directory });
  const detail = 'd'.repeat(150);
  for (let index = 0; index < 40_000; index++) audit.record({ actor: 'atelier', role: 'admin', action: 'POST /api/x', status: 200, subject: String(index), detail });
  assert.deepEqual((await readdir(join(directory, 'audit'))).sort(), ['audit.log', 'audit.log.1', 'audit.log.2', 'audit.log.3']);
  const { entries, storage } = audit.read({ limit: 1000 });
  assert.equal(storage, 'file');
  assert.equal(entries[0]!.subject, '39999');
  assert.equal(entries[999]!.subject, '39000');
  assert.equal(audit.read({ actor: '1' }).entries.length, 0, 'fichiers les plus anciens supprimés');
});

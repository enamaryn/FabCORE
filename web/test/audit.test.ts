import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { auditActionKey } from '../src/audit.ts';
import { createApi } from '../src/api.ts';

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as Record<string, unknown>;

test('journal d’audit : chaque écriture de l’API a un libellé en français et en anglais', () => {
  assert.equal(auditActionKey('POST /api/machines/:id/command'), 'machines-command');
  assert.equal(auditActionKey('POST /api/cloud-accounts/:id/:action'), 'cloud-accounts');
  assert.equal(auditActionKey('GET /api/oidc/callback'), 'oidc-callback');
  const paths = (json('../../docs/api/openapi.json').paths ?? {}) as Record<string, Record<string, unknown>>;
  const writes = Object.entries(paths).filter(([path, methods]) => 'post' in methods && !['/api/setup/check', '/api/invitations/check'].includes(path))
    .map(([path]) => auditActionKey('POST ' + path.replace(/\{(\w+)\}/g, ':$1')));
  assert.ok(writes.length > 30);
  for (const language of ['fr', 'en']) {
    const actions = ((json(`../locales/${language}/admin.json`).audit as Record<string, unknown>).actions) as Record<string, string>;
    assert.deepEqual(writes.filter(key => !actions[key]), [], language);
  }
});

test('journal d’audit : filtres transmis en paramètres, réponse vérifiée', async () => {
  const urls: string[] = [];
  const api = createApi(async url => { urls.push(String(url)); return Response.json({ entries: [], storage: 'file' }); });
  assert.deepEqual(await api.audit({ actor: ' julie ', outcome: 'refused', text: '' }), { entries: [], storage: 'file' });
  assert.equal(urls[0], '/api/audit?limit=300&actor=julie&outcome=refused');
  const broken = createApi(async () => Response.json({}));
  await assert.rejects(broken.audit(), /response/);
});

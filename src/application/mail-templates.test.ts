import test from 'node:test';
import assert from 'node:assert/strict';
import { messageLanguage, renderMessage, type MessageTemplate } from './mail-templates.ts';

const alert = { kind: 'job-error' as const, machineId: 'm1', name: 'Voron', file: 'cube.gcode', issue: 'heater', at: '2026-12-14T20:00:00Z' };
const at = new Date('2026-12-14T20:05:00Z');
const templates: MessageTemplate[] = [
  { kind: 'invite', username: 'julie', link: 'https://fab.example/app#invite=abc' },
  { kind: 'reset', username: 'julie', link: 'https://fab.example/app#reset=abc' },
  ...(['job-finished', 'job-error', 'machine-offline', 'machine-online', 'temperature-abnormal', 'intervention-required'] as const).map(kind => ({ kind: 'alert' as const, alert: { ...alert, kind, ...(kind === 'temperature-abnormal' ? { heater: { id: 'bed', current: 40, target: 60 } } : {}) }, link: 'https://fab.example/app#machine/m1' })),
  { kind: 'ntfy-failing', link: 'https://fab.example/app#notifications' },
  { kind: 'test' }, { kind: 'push-test' },
  ...(['totp-removed', 'totp-disabled', 'account-disabled', 'account-enabled', 'password-changed'] as const).map(event => ({ kind: 'security' as const, event, username: 'julie', at })),
];

test('modèles de messages : chaque modèle existe en français et en anglais, textes distincts', () => {
  for (const template of templates) for (const email of [false, true]) {
    const fr = renderMessage(template, 'fr', { email }), en = renderMessage(template, 'en', { email });
    assert.ok(fr.title.startsWith('FabCore') && en.title.startsWith('FabCore'), template.kind);
    assert.ok(fr.text.length > 10 && en.text.length > 10);
    if (template.kind !== 'test' && template.kind !== 'push-test' || !email) assert.notEqual(fr.text, en.text, template.kind);
    assert.doesNotMatch(fr.text + en.text, /undefined|\[object/);
  }
});

test('modèles de messages : texte court pour ntfy et push, lien et signature seulement par e-mail', () => {
  const short = renderMessage({ kind: 'alert', alert, link: 'https://fab.example/app#machine/m1' }, 'fr');
  assert.deepEqual(short, { title: 'FabCore - Voron : erreur', text: 'Voron signale une erreur (cube.gcode).\nCode : heater' });
  const email = renderMessage({ kind: 'alert', alert, link: 'https://fab.example/app#machine/m1' }, 'en', { email: true });
  assert.equal(email.title, 'FabCore - Voron: error');
  assert.equal(email.text, 'Voron reports an error (cube.gcode).\nCode: heater\n\nOpen in FabCore:\nhttps://fab.example/app#machine/m1\n\n—\nFabCore, workshop supervision');
  const invite = renderMessage(templates[0]!, 'fr', { email: true });
  assert.match(invite.text, /« julie » vous attend[\s\S]*https:\/\/fab\.example\/app#invite=abc[\s\S]*FabCore, supervision de l’atelier$/);
  const security = renderMessage({ kind: 'security', event: 'totp-removed', username: 'julie', at }, 'fr', { email: true });
  assert.match(security.text, /14 décembre 2026 à 20:05 UTC/);
  assert.match(security.text, /prévenez l’administrateur/);
  assert.match(renderMessage({ kind: 'security', event: 'password-changed', username: 'julie', at }, 'en').text, /14 December 2026 at 20:05 UTC/);
});

test('langue des messages : anglais si choisi, sinon français', () => {
  assert.equal(messageLanguage('en'), 'en');
  for (const value of ['fr', undefined, 'de', 42]) assert.equal(messageLanguage(value), 'fr');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { IntlMessageFormat } from 'intl-messageformat';
import { readFileSync } from 'node:fs';
import { createApi } from '../src/api.ts';
import { historyFilter } from '../src/history.ts';

test('historique : filtres transmis au serveur, page suivante, réponse vérifiée', async () => {
  const urls: string[] = [];
  const api = createApi(async url => { urls.push(String(url)); return Response.json({ entries: [], storage: 'file' }); });
  await api.history({ type: 'job', machine: 'm', outcome: 'failed', text: ' cube ', before: '2026-12-15T10:00:00.000Z' });
  await api.history({ type: 'event', kind: 'command', text: '' });
  assert.deepEqual(urls, ['/api/history?type=job&limit=100&machine=m&outcome=failed&text=cube&before=2026-12-15T10%3A00%3A00.000Z', '/api/history?type=event&limit=100&kind=command']);
  await assert.rejects(createApi(async () => Response.json({})).history({ type: 'job' }), /response/);
});

test('historique : période convertie en date de début, filtre propre à la vue', () => {
  const now = Date.parse('2026-12-15T12:00:00.000Z');
  assert.deepEqual(historyFilter({ type: 'job', machine: '', period: 'week', outcome: 'finished', kind: 'alert', text: '  ' }, now), { type: 'job', from: '2026-12-08T12:00:00.000Z', outcome: 'finished' });
  assert.deepEqual(historyFilter({ type: 'event', machine: 'v', period: 'all', outcome: 'finished', kind: 'alert', text: 'gear' }, now), { type: 'event', machine: 'v', kind: 'alert', text: 'gear' });
});

test('historique : durée lisible en français et en anglais', () => {
  for (const language of ['fr', 'en']) {
    const messages = JSON.parse(readFileSync(new URL(`../locales/${language}/history.json`, import.meta.url), 'utf8')) as { duration: string };
    const format = (hours: number, minutes: number) => new IntlMessageFormat(messages.duration, language).format({ hours, minutes });
    assert.equal(format(0, 5), '5 min');
    assert.equal(format(2, 7), '2 h 7 min');
  }
});

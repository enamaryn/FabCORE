// MVP-13b.5 · garde-fous de l'interface versionnée du slicer local : version semver, codes d'erreur complets et
// traduits, aucune dépendance réseau ni service distant, appelants passant par le module public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { orcaErrors, slicerErrors, slicerInterfaceVersion } from './index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const sources = readdirSync(here).filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
  .map(name => ({ name, text: readFileSync(join(here, name), 'utf8') }));

test('interface du slicer : version, codes d’erreur complets et traduits', () => {
  assert.match(slicerInterfaceVersion, /^\d+\.\d+\.\d+$/);
  const used = new Set<string>();
  for (const { text } of sources) for (const match of text.matchAll(/ServiceError\(\d+, '([a-z-]+)'\)/g)) used.add(match[1]!);
  for (const code of orcaErrors.values()) used.add(code);
  for (const generic of ['missing', 'forbidden']) used.delete(generic);
  assert.deepEqual([...used].filter(code => !(code in slicerErrors)), [], 'code levé mais absent de slicerErrors');
  for (const language of ['fr', 'en']) {
    const texts = (JSON.parse(readFileSync(join(root, 'web/locales', language, 'library.json'), 'utf8')) as { slice: { errors: Record<string, string> } }).slice.errors;
    assert.deepEqual(Object.keys(slicerErrors).filter(code => code !== 'slicer-cancelled' && !texts[code]), [], language + ' : code sans texte');
  }
});

test('interface du slicer : aucune dépendance réseau ou service distant, appelants via le module public', () => {
  for (const { name, text } of sources) {
    const imports = [...text.matchAll(/from '([^']+)'/g)].map(match => match[1]!);
    for (const target of imports) {
      assert.ok(!/^node:(http|https|net|dgram|dns|tls)$/.test(target), `${name} importe ${target}`);
      assert.ok(target.startsWith('node:') || target.startsWith('./') || /^\.\.\/(errors|library|model-inspect)\.ts$/.test(target) || target.startsWith('../../domain/'), `${name} importe ${target}`);
    }
    assert.ok(!/\bfetch\(/.test(text), `${name} appelle fetch`);
  }
  for (const caller of ['poc/server.mjs', 'src/http/routes/slicer.ts', 'scripts/slicer.mjs']) {
    const text = readFileSync(join(root, caller), 'utf8');
    assert.deepEqual([...text.matchAll(/application\/slicer\/([a-z-]+)\.ts/g)].map(match => match[1]).filter(module => module !== 'index'), [], caller);
  }
});

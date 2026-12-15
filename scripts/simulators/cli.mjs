import { kinds, replay, scenarios } from './bench.mjs';

const [profile = 'all', scenario = 'cycle', format, ...rest] = process.argv.slice(2);
if (profile === '--help' || (profile !== 'all' && !kinds.includes(profile)) ||
    !scenarios.includes(scenario) || (format && format !== '--json') || rest.length) {
  console.log('npm run simulate -- [all|' + kinds.join('|') + '] [' + scenarios.join('|') + '] [--json]');
  if (profile !== '--help') process.exitCode = 1;
} else {
  const rows = [];
  for (const kind of profile === 'all' ? kinds : [profile]) rows.push(...await replay(kind, scenario));
  if (format === '--json') console.log(JSON.stringify(rows));
  else console.table(rows.map(({ kind, event, status, progress, file, issue, outcome }) =>
    ({ profil: kind, événement: event, état: status, progression: progress, fichier: file, incident: issue, commande: outcome ?? null })));
}

// MVP-04.4 · gestion des utilisateurs contre le vrai serveur : invitation (lien et e-mail), réinitialisation,
// désactivation et retrait du 2FA. Le jeton n'est rendu qu'une fois et ne sert qu'une fois.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';

test('utilisateurs (MVP-04.4) : invitation, réinitialisation, désactivation, 2FA retiré', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-users-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const mails = [];
  const origin = 'http://fabcore.test';
  const { server, token } = createFabCore({ directory, origin, activationToken: 'users-activation-token',
    notify: async (channel, settings, _internal, options) => { mails.push({ channel, to: settings.smtp.to, ...options }); return true; } });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (path, body, cookie) => new Promise((resolve, reject) => {
    const req = request(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      let parsed = null; try { parsed = JSON.parse(text); } catch { parsed = text; }
      resolve({ status: res.statusCode, headers: res.headers, body: parsed });
    }); req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  const tokenOf = link => new URL(link).hash.split('=')[1];
  const admin = cookieOf(await call('/api/setup', { username: 'atelier', password: 'users-admin-password', token }));
  const machine = (await call('/api/machines', { name: 'Voron', origin: 'http://192.168.1.40:7125' }, admin)).body.id;

  // Invitation sans SMTP : lien à transmettre soi-même.
  assert.deepEqual((await call('/api/invitations', { username: 'julie', email: 'pas-une-adresse' }, admin)).body, { error: 'email' });
  const invited = await call('/api/invitations', { username: 'julie', email: 'julie@example.test', role: 'operator', machines: [machine], commands: ['job'] }, admin);
  assert.equal(invited.status, 201);
  assert.equal(invited.body.emailed, false, 'SMTP absent : pas d’e-mail');
  assert.match(invited.body.link, /^http:\/\/fabcore\.test\/app#invite=[\w-]{32}$/);
  assert.equal((await call('/api/invitations', { username: 'julie' }, admin)).status, 409, 'identifiant déjà invité');
  assert.equal((await call('/api/invitations', { username: 'paul' })).status, 401);
  const pending = (await call('/api/users', undefined, admin)).body.invitations;
  assert.deepEqual(pending.map(({ username, kind, role, email }) => ({ username, kind, role, email })), [{ username: 'julie', kind: 'invite', role: 'operator', email: 'julie@example.test' }]);
  assert.doesNotMatch(await readFile(join(directory, 'state.json'), 'utf8'), new RegExp(tokenOf(invited.body.link)), 'jeton jamais conservé en clair');

  assert.equal((await call('/api/invitations/check', { token: 'x'.repeat(32) })).status, 410);
  assert.deepEqual((await call('/api/invitations/check', { token: tokenOf(invited.body.link) })).body, { username: 'julie', kind: 'invite' });
  assert.deepEqual((await call('/api/invitations/accept', { token: tokenOf(invited.body.link), password: 'court' })).body, { error: 'credentials' });
  assert.deepEqual((await call('/api/invitations/accept', { token: tokenOf(invited.body.link), password: 'julie-password-1' })).body, { username: 'julie', kind: 'invite' });
  assert.equal((await call('/api/invitations/accept', { token: tokenOf(invited.body.link), password: 'julie-password-1' })).status, 410, 'usage unique');
  const login = await call('/api/login', { username: 'julie', password: 'julie-password-1' });
  assert.deepEqual(login.body, { authenticated: true, username: 'julie', role: 'operator' });
  const julie = cookieOf(login);
  assert.deepEqual((await call('/api/session', undefined, julie)).body.commands, ['job'], 'attributions de l’invitation appliquées');
  const user = (await call('/api/users', undefined, admin)).body.users.find(entry => entry.username === 'julie');
  assert.deepEqual([user.machines, user.email, user.disabled, user.totp], [[machine], 'julie@example.test', false, false]);

  // SMTP configuré : lien de réinitialisation envoyé à l’adresse de l’invitation, sessions fermées après usage.
  assert.equal((await call('/api/notifications', { ntfy: { mode: 'off' }, smtp: { enabled: true, host: 'smtp.example.test', port: 587, tls: 'starttls', from: 'fab@example.test', to: 'atelier@example.test', auth: false } }, admin)).status, 200);
  assert.deepEqual((await call('/api/invitations/reset', { username: 'atelier' }, admin)).body, { error: 'admin-access' });
  const reset = (await call('/api/invitations/reset', { username: 'julie' }, admin)).body;
  assert.equal(reset.emailed, true);
  assert.deepEqual(mails.map(({ channel, to, title }) => ({ channel, to, title })), [{ channel: 'smtp', to: 'julie@example.test', title: 'FabCore - Nouveau mot de passe' }]);
  assert.ok(mails[0].message.includes(reset.link), 'lien dans le message');
  assert.deepEqual((await call('/api/invitations/accept', { token: tokenOf(reset.link), password: 'julie-password-2' })).body, { username: 'julie', kind: 'reset' });
  assert.equal((await call('/api/session', undefined, julie)).body.authenticated, false, 'ancienne session fermée');
  assert.equal((await call('/api/login', { username: 'julie', password: 'julie-password-1' })).status, 401);
  const again = cookieOf(await call('/api/login', { username: 'julie', password: 'julie-password-2' }));

  // Désactivation : session coupée, connexion refusée ; réactivation.
  assert.deepEqual((await call('/api/users/disabled', { username: 'atelier', disabled: true }, admin)).body, { error: 'admin-access' });
  assert.deepEqual((await call('/api/users/disabled', { username: 'julie', disabled: true }, admin)).body, { username: 'julie', disabled: true });
  assert.equal((await call('/api/session', undefined, again)).body.authenticated, false, 'session coupée aussitôt');
  assert.deepEqual((await call('/api/login', { username: 'julie', password: 'julie-password-2' })).body, { error: 'account-disabled' });
  await call('/api/users/disabled', { username: 'julie', disabled: false }, admin);
  assert.equal((await call('/api/login', { username: 'julie', password: 'julie-password-2' })).status, 200);

  // Annulation d’une invitation, 2FA absent.
  await call('/api/invitations', { username: 'paul' }, admin);
  assert.deepEqual((await call('/api/invitations/cancel', { username: 'paul' }, admin)).body, { cancelled: true });
  assert.equal((await call('/api/users', undefined, admin)).body.invitations.length, 0);
  assert.equal((await call('/api/users/totp-reset', { username: 'julie' }, admin)).status, 404, 'aucun 2FA à retirer');

  // Avis de sécurité (MVP-08.6) : envoyés au compte concerné, sans secret ; langue de l'atelier.
  const notices = () => mails.filter(mail => mail.title.includes('Sécurité') || mail.title.includes('Security')).map(({ to, title }) => ({ to, title }));
  const until = async check => { for (let i = 0; i < 100 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 10)); assert.ok(check()); };
  await until(() => notices().length === 3);
  assert.deepEqual(notices(), [
    { to: 'julie@example.test', title: 'FabCore - Sécurité : mot de passe modifié' },
    { to: 'julie@example.test', title: 'FabCore - Sécurité : compte désactivé' },
    { to: 'julie@example.test', title: 'FabCore - Sécurité : compte réactivé' },
  ]);
  assert.doesNotMatch(mails.map(mail => mail.message).join('\n'), /julie-password/);
  assert.deepEqual((await call('/api/notifications', { language: 'de' }, admin)).body, { error: 'notifications-invalid' });
  assert.equal((await call('/api/notifications', { language: 'en' }, admin)).body.language, 'en');
  await call('/api/users/disabled', { username: 'julie', disabled: true }, admin);
  await until(() => notices().length === 4);
  assert.deepEqual(notices().at(-1), { to: 'julie@example.test', title: 'FabCore - Security: account disabled' });
  const invitedEn = (await call('/api/invitations', { username: 'marc', email: 'marc@example.test' }, admin)).body;
  assert.equal(invitedEn.emailed, true);
  const invitation = mails.find(mail => mail.to === 'marc@example.test');
  assert.equal(invitation.title, 'FabCore - Invitation');
  assert.match(invitation.message, /^Hello,\n\nA FabCore account “marc” is waiting for you/);
  assert.ok(invitation.message.includes(invitedEn.link));
});

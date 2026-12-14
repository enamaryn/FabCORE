import * as openid from 'openid-client';

const maxAge = 300;
const callbackPath = '/api/oidc/callback';
const flowCookie = '__Host-fabcore_oidc';
const cookie = (value, age) => `${flowCookie}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;

// Le rôle le plus élevé l'emporte : administrateur, puis opérateur (MVP-04.1), puis observateur.
function groupRole(groups, adminGroup, observerGroup, operatorGroup) {
  if (!Array.isArray(groups)) return null;
  if (adminGroup && groups.includes(adminGroup)) return 'admin';
  if (operatorGroup && groups.includes(operatorGroup)) return 'operator';
  if (observerGroup && groups.includes(observerGroup)) return 'observer';
  return null;
}

/** Réglages lus dans l'environnement (prioritaires sur ceux de l'assistant MVP-04.3) ; `null` sans émetteur. */
export function oidcSettingsFromEnv(env = process.env) {
  if (!env.FABCORE_OIDC_ISSUER) return null;
  return { issuer: env.FABCORE_OIDC_ISSUER, clientId: env.FABCORE_OIDC_CLIENT_ID, clientSecret: env.FABCORE_OIDC_CLIENT_SECRET,
    adminGroup: env.FABCORE_OIDC_ADMIN_GROUP, operatorGroup: env.FABCORE_OIDC_OPERATOR_GROUP, observerGroup: env.FABCORE_OIDC_OBSERVER_GROUP };
}

export function createOidc(origin, env = process.env, fetcher) {
  const settings = oidcSettingsFromEnv(env);
  return settings && createOidcClient(origin, settings, fetcher);
}

/** Erreur sans détail fournisseur si les réglages sont incomplets ou non HTTPS. */
export function validOidcSettings(origin, settings) {
  const provider = new URL(settings.issuer);
  const redirect = new URL(callbackPath, origin);
  const groupNames = [settings.adminGroup, settings.operatorGroup, settings.observerGroup].filter(Boolean);
  if (provider.protocol !== 'https:' || provider.username || provider.password || provider.search || provider.hash ||
      redirect.protocol !== 'https:' || !settings.clientId || !settings.clientSecret || !groupNames.length || new Set(groupNames).size !== groupNames.length) {
    throw new Error('Configuration OIDC FabCore invalide.');
  }
  return { provider, redirect };
}

export const oidcRedirect = origin => new URL(callbackPath, origin).href;

/**
 * Client OIDC (Pocket ID). `begin({ test: true })` lance une connexion d'essai pour l'assistant MVP-04.3 :
 * `complete` rend alors l'identité et les groupes reçus même sans rôle, sans ouvrir de session.
 */
export function createOidcClient(origin, settings, fetcher) {
  const { provider, redirect } = validOidcSettings(origin, settings);
  const id = settings.clientId;
  const secret = settings.clientSecret;
  const adminGroup = settings.adminGroup || undefined;
  const observerGroup = settings.observerGroup || undefined;
  const operatorGroup = settings.operatorGroup || undefined;

  let client;
  const flows = new Map();
  function configuration() {
    client ??= openid.discovery(provider, id, { client_secret: secret }, openid.ClientSecretBasic(secret), {
      timeout: 5,
      execute: [openid.enableNonRepudiationChecks],
      ...(fetcher ? { [openid.customFetch]: fetcher } : {})
    }).catch((error) => {
      client = undefined;
      throw error;
    });
    return client;
  }

  return {
    adminConfigured: Boolean(adminGroup),
    async check() {
      const metadata = (await configuration()).serverMetadata();
      for (const key of ['authorization_endpoint', 'token_endpoint', 'userinfo_endpoint', 'jwks_uri']) {
        if (new URL(metadata[key]).protocol !== 'https:') throw new Error('oidc-unavailable');
      }
    },
    issuer: provider.href,
    async begin({ test = false } = {}) {
      const config = await configuration();
      const state = openid.randomState();
      const nonce = openid.randomNonce();
      const verifier = openid.randomPKCECodeVerifier();
      const url = openid.buildAuthorizationUrl(config, {
        scope: 'openid profile groups',
        redirect_uri: redirect.href,
        code_challenge: await openid.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        state,
        nonce
      });
      const now = Date.now();
      for (const [key, flow] of flows) if (flow.expires <= now) flows.delete(key);
      if (flows.size >= 64) throw new Error('OIDC flow limit');
      flows.set(state, { nonce, verifier, test, expires: now + maxAge * 1000 });
      return { url: url.href, cookie: cookie(state, maxAge) };
    },

    clearCookie: cookie('', 0),

    async complete(query, cookies = '') {
      const state = cookies.match(/(?:^|;\s*)__Host-fabcore_oidc=([\w-]{43})(?:;|$)/)?.[1];
      const flow = flows.get(state);
      if (!flow || flow.expires <= Date.now() || query.getAll('state').length !== 1 || query.get('state') !== state) return null;
      flows.delete(state);
      const config = await configuration();
      const callback = new URL(redirect);
      callback.search = query.toString();
      const tokens = await openid.authorizationCodeGrant(config, callback, {
        pkceCodeVerifier: flow.verifier, expectedState: state, expectedNonce: flow.nonce, idTokenExpected: true
      });
      const claims = tokens.claims();
      const profile = await openid.fetchUserInfo(config, tokens.access_token, claims.sub);
      const role = groupRole(profile.groups, adminGroup, observerGroup, operatorGroup);
      const name = [profile.preferred_username, profile.name, claims.sub].find((value) => typeof value === 'string' && value.trim());
      const groups = Array.isArray(profile.groups) ? profile.groups.filter(group => typeof group === 'string').slice(0, 50).map(group => group.slice(0, 100)) : [];
      // `subject` : identifiant stable chez le fournisseur, pour l'association de l'administrateur (MVP-04.3).
      const identity = { username: name.trim().slice(0, 40), role, subject: String(claims.sub).slice(0, 255), groups, test: flow.test };
      return identity;
    }
  };
}

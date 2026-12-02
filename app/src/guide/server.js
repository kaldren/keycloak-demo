// The Guide: an interactive walkthrough of Keycloak that is itself a Keycloak client (`guide-app`).
//
// Three kinds of routes live here:
//   1. The OIDC login routes (/login, /callback, /logout, /backchannel-logout): what any web app
//      protected by Keycloak needs. They record a trace so chapter 3 can replay your login.
//   2. /chapter/:id: the guide's pages.
//   3. /lab/*: small JSON endpoints behind the "Try it" buttons. Some call the Invoice API with
//      your token; others use the `lab-admin` service account to read or change Keycloak's
//      configuration through its Admin REST API, which is the same thing the admin console does.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { env, keycloak } from '../lib/config.js';
import { OidcClient, OidcError, decodeJwt } from '../lib/oidc.js';
import { createSessionStore } from '../lib/session.js';
import { KeycloakAdmin } from '../lib/admin.js';
import { chapters, findChapter } from './chapters/index.js';
import { layout, errorPage } from './layout.js';

const PORT = Number(env('PORT', '3000'));
const PUBLIC_URL = env('PUBLIC_URL');
const API_URL = env('API_URL');

export const urls = {
  guide: PUBLIC_URL,
  keycloak: keycloak.publicUrl,
  adminConsole: `${keycloak.publicUrl}/admin/master/console/#/${keycloak.realm}`,
  accountConsole: `${keycloak.publicUrl}/realms/${keycloak.realm}/account`,
  issuer: keycloak.issuer,
  wiki: env('WIKI_URL', 'http://127.0.0.1:3001'),
  api: env('API_PUBLIC_URL', 'http://localhost:4000'),
  mailpit: env('MAILPIT_URL', 'http://localhost:8025'),
};

const oidc = new OidcClient({
  clientId: env('CLIENT_ID'),
  clientSecret: env('CLIENT_SECRET'),
  redirectUri: `${PUBLIC_URL}/callback`,
});
const reportingJob = new OidcClient({ clientId: env('REPORTING_CLIENT_ID'), clientSecret: env('REPORTING_CLIENT_SECRET') });
const admin = new KeycloakAdmin({ clientId: env('LAB_ADMIN_CLIENT_ID'), clientSecret: env('LAB_ADMIN_CLIENT_SECRET') });
const sessions = createSessionStore('guide_session');

/** Back-channel logout messages received from Keycloak (newest first), shown in the SSO chapter. */
const inbox = [];

const app = express();
app.disable('x-powered-by');

const here = path.dirname(fileURLToPath(import.meta.url));
app.use('/static', express.static(path.join(here, 'public'), { maxAge: 0 }));

/* ------------------------------------------------------------------ helpers */

const now = () => Date.now();
const rolesOf = (token) => decodeJwt(token)?.payload?.realm_access?.roles ?? [];

/** Only allow local paths as post-login destinations (no open redirects). */
const safeReturn = (value) => (typeof value === 'string' && /^\/(?!\/)[\w\-/?=&.%]*$/.test(value) ? value : '/chapter/welcome');

function endSession(s, reason) {
  if (!s.user) return;
  s.ended = {
    at: now(),
    reason,
    username: s.user.username,
    staleAccessToken: s.tokens?.access_token ?? null,
  };
  s.user = null;
  s.tokens = null;
  s.kcSid = null;
}

async function refreshSession(s, why) {
  const before = decodeJwt(s.tokens.access_token).payload;
  try {
    const { tokens, trace } = await oidc.refresh(s.tokens.refresh_token);
    s.tokens = { ...tokens, obtainedAt: now() };
    const after = decodeJwt(tokens.access_token).payload;
    s.lastRefresh = { at: now(), why, trace, rolesBefore: before.realm_access?.roles ?? [], rolesAfter: after.realm_access?.roles ?? [], jtiBefore: before.jti, jtiAfter: after.jti };
  } catch (err) {
    if (!(err instanceof OidcError)) throw err;
    s.lastRefresh = { at: now(), why, error: err.message, trace: err.trace };
    endSession(s, `Keycloak refused to refresh your tokens (${err.message}). Your Keycloak session no longer exists.`);
  }
  return s.lastRefresh;
}

/** Returns a non-expired access token, refreshing it first if needed (what real apps do quietly). */
async function freshAccessToken(s) {
  if (!s.tokens) return null;
  const exp = decodeJwt(s.tokens.access_token).payload.exp * 1000;
  if (exp - now() < 10_000) await refreshSession(s, 'automatic: the access token was about to expire');
  return s.tokens?.access_token ?? null;
}

class LabError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const requireLogin = (s) => {
  if (!s.user) throw new LabError(401, 'Log in first: use the "Log in" button at the top right.');
};

/* ------------------------------------------- 1. OIDC routes (what any app needs) */

// Keycloak calls this server-to-server when an SSO session ends (OIDC Back-Channel Logout 1.0).
// It must stay outside the session middleware: the request comes from Keycloak, not your browser.
app.post('/backchannel-logout', express.urlencoded({ extended: false }), async (req, res) => {
  const raw = req.body?.logout_token;
  try {
    const claims = await oidc.verifyLogoutToken(raw);
    let matched = 0;
    for (const s of sessions.all()) {
      if (s.user && (s.kcSid === claims.sid || (!claims.sid && s.user.sub === claims.sub))) {
        endSession(s, 'Keycloak sent the Guide a back-channel logout: your SSO session was ended somewhere else.');
        matched++;
      }
    }
    inbox.unshift({ at: now(), ok: true, matched, header: decodeJwt(raw).header, claims });
    res.sendStatus(200);
  } catch (err) {
    inbox.unshift({ at: now(), ok: false, error: err.message });
    res.sendStatus(400);
  }
  inbox.length = Math.min(inbox.length, 8);
});

app.use(sessions.middleware);

app.get('/login', async (req, res) => {
  const prompt = req.query.prompt === 'login' ? 'login' : undefined;
  const idpHint = req.query.idp === 'partner-corp' ? 'partner-corp' : undefined;
  const request = await oidc.authorizationRequest({ prompt, idpHint });
  req.session.pending = {
    state: request.state,
    nonce: request.nonce,
    codeVerifier: request.codeVerifier,
    returnTo: safeReturn(req.query.return),
    startedAt: now(),
  };
  req.session.trace = [
    {
      id: 'authorize',
      from: 'Guide',
      to: 'Browser → Keycloak',
      title: 'The Guide redirects your browser to Keycloak',
      detail: { method: 'GET (browser redirect)', endpoint: request.endpoint, params: request.params },
    },
  ];
  res.redirect(request.url);
});

app.get('/callback', async (req, res) => {
  const s = req.session;
  const pending = s.pending;
  if (req.query.error) {
    return res.status(400).send(errorPage('Keycloak returned an error', `${req.query.error}: ${req.query.error_description ?? ''}`));
  }
  if (!pending || req.query.state !== pending.state) {
    return res
      .status(400)
      .send(errorPage('State mismatch', 'The `state` in the callback does not match the one this browser session sent. This check blocks login CSRF. Start the login again.'));
  }
  const trace = s.trace ?? [];
  trace.push({
    id: 'callback',
    from: 'Keycloak',
    to: 'Browser → Guide',
    title: 'Keycloak sends your browser back with a one-time code',
    detail: {
      method: 'GET (browser redirect)',
      url: `${PUBLIC_URL}/callback`,
      query: {
        code: `${String(req.query.code).slice(0, 12)}…`,
        state: req.query.state,
        iss: req.query.iss,
        session_state: req.query.session_state,
      },
    },
  });
  try {
    const code = String(req.query.code);
    const { tokens, trace: tokenTrace } = await oidc.exchangeCode(code, pending.codeVerifier);
    trace.push({ id: 'token', from: 'Guide (server)', to: 'Keycloak (back channel)', title: 'The Guide trades the code for tokens', detail: tokenTrace });

    const { payload, header } = await oidc.verifyIdToken(tokens.id_token, pending.nonce);
    // Keycloak sets acr=0 when the login was satisfied by an existing SSO session cookie, 1 for a real authentication.
    const sso = payload.acr === '0' || payload.auth_time * 1000 < pending.startedAt - 1000;
    trace.push({
      id: 'verify',
      from: 'Guide',
      to: '(local check)',
      title: 'The Guide verifies the ID token before trusting it',
      detail: {
        signature: `valid: ${header.alg}, signed with key ${header.kid}`,
        iss: `${payload.iss} (matches the expected issuer)`,
        aud: `${payload.aud} (that's us)`,
        nonce: 'matches the one sent in step 1',
        exp: new Date(payload.exp * 1000).toISOString(),
      },
    });
    // Insert what happened at Keycloak between steps 1 and 2. We infer it from auth_time.
    trace.splice(1, 0, {
      id: sso ? 'authenticate-sso' : 'authenticate',
      from: 'You',
      to: 'Keycloak',
      title: sso ? 'Keycloak recognised your existing session: no password needed' : 'You authenticate on Keycloak\'s own page',
      detail: sso
        ? { auth_time: new Date(payload.auth_time * 1000).toISOString(), note: 'Keycloak\'s session cookie (on localhost:8080) proved you had already logged in.' }
        : { page: `${keycloak.issuer}/login-actions/authenticate`, note: 'Your password went to Keycloak only. The Guide never saw it.' },
    });

    const fresh = sessions.regenerate(req, res);
    Object.assign(fresh, {
      pending: null,
      ended: null,
      trace,
      tokens: { ...tokens, obtainedAt: now() },
      kcSid: payload.sid,
      user: { sub: payload.sub, username: payload.preferred_username, name: payload.name, email: payload.email },
      lastCode: { code, codeVerifier: pending.codeVerifier }, // kept only for the replay experiment
      loginInfo: { startedAt: pending.startedAt, authTime: payload.auth_time, sso, idp: payload.identity_provider ?? null },
      lastRefresh: null,
    });
    res.redirect(pending.returnTo);
  } catch (err) {
    res.status(500).send(errorPage('Login failed', err.message));
  }
});

app.post('/logout', express.urlencoded({ extended: false }), async (req, res) => {
  const idToken = req.session.tokens?.id_token;
  const returnTo = safeReturn(req.body?.return);
  req.session.user = null;
  req.session.tokens = null;
  req.session.ended = null;
  res.redirect(await oidc.logoutUrl({ idToken, postLogoutRedirectUri: `${PUBLIC_URL}${returnTo}` }));
});

// Log out of Keycloak, then come straight back to the login page (so you can pick another user).
app.post('/switch-user', express.urlencoded({ extended: false }), async (req, res) => {
  const idToken = req.session.tokens?.id_token;
  const returnTo = safeReturn(req.body?.return);
  req.session.user = null;
  req.session.tokens = null;
  req.session.ended = null;
  const next = `${PUBLIC_URL}/login?return=${encodeURIComponent(returnTo)}`;
  res.redirect(await oidc.logoutUrl({ idToken, postLogoutRedirectUri: next }));
});

/* ----------------------------------------------------------------- 2. pages */

app.get('/', (_req, res) => res.redirect('/chapter/welcome'));
app.get('/chapter/:id', (req, res) => {
  const chapter = findChapter(req.params.id);
  if (!chapter) return res.status(404).send(errorPage('Not found', 'No such chapter.'));
  res.send(layout({ chapter, chapters, urls, loggedIn: Boolean(req.session.user) }));
});

/* ------------------------------------------------------------- 3. lab JSON API */

const lab = express.Router();
lab.use(express.json());
// The lab endpoints change Keycloak settings, so refuse anything that isn't a JSON request from our own pages.
lab.use((req, _res, next) => {
  if (req.method === 'POST' && !req.is('application/json')) return next(new LabError(415, 'JSON only'));
  next();
});

const view = (raw) => (raw ? { raw, ...decodeJwt(raw) } : null);

lab.get('/me', (req, res) => {
  const s = req.session;
  res.json({
    loggedIn: Boolean(s.user),
    user: s.user ?? null,
    sid: s.kcSid ?? null,
    loginInfo: s.loginInfo ?? null,
    tokens: s.tokens
      ? {
          id: view(s.tokens.id_token),
          access: view(s.tokens.access_token),
          refresh: view(s.tokens.refresh_token),
          obtainedAt: s.tokens.obtainedAt,
        }
      : null,
    ended: s.ended
      ? { at: s.ended.at, reason: s.ended.reason, username: s.ended.username, staleTokenExp: decodeJwt(s.ended.staleAccessToken)?.payload?.exp ?? null }
      : null,
    lastRefresh: s.lastRefresh ?? null,
  });
});

lab.get('/trace', (req, res) => res.json({ trace: req.session.trace ?? [], loginInfo: req.session.loginInfo ?? null }));

// The container's view of OIDC discovery. The browser fetches its own view directly from Keycloak.
lab.get('/discovery', async (_req, res) => {
  const m = await oidc.metadata();
  const keys = [
    'issuer', 'authorization_endpoint', 'token_endpoint', 'userinfo_endpoint', 'jwks_uri', 'introspection_endpoint', 'end_session_endpoint',
  ];
  res.json(Object.fromEntries(keys.map((k) => [k, m[k]])));
});

lab.post('/replay-code', async (req, res) => {
  const s = req.session;
  if (!s.lastCode) throw new LabError(400, 'Log in first: there is no authorization code to replay yet.');
  try {
    await oidc.exchangeCode(s.lastCode.code, s.lastCode.codeVerifier);
    return res.json({ accepted: true, note: 'Unexpected: Keycloak accepted a used code.' });
  } catch (err) {
    if (!(err instanceof OidcError)) throw err;
    // A replayed code suggests it was stolen, so Keycloak also revokes what that code produced
    // (RFC 6749 §4.1.2). Show the consequence right away by trying to refresh.
    let afterwards = null;
    if (s.tokens) {
      const r = await refreshSession(s, 'checking what the replay did to your tokens');
      afterwards = r.error ? { refreshed: false, error: r.error } : { refreshed: true };
    }
    res.json({ accepted: false, error: err.error, description: err.description, trace: err.trace, afterwards });
  }
});

lab.post('/refresh', async (req, res) => {
  const s = req.session;
  requireLogin(s);
  res.json(await refreshSession(s, 'you clicked "Refresh tokens"'));
});

const API_PATHS = new Set(['/api/me', '/api/invoices']);

/** Forge a token: change claims but keep Keycloak's original signature. */
function tamper(token) {
  const [h, p, sig] = token.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  const before = { exp: payload.exp, roles: [...(payload.realm_access?.roles ?? [])] };
  payload.exp += 24 * 3600;
  payload.realm_access = { roles: [...new Set([...(payload.realm_access?.roles ?? []), 'accountant'])] };
  const forged = `${h}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${sig}`;
  return { forged, change: { before, after: { exp: payload.exp, roles: payload.realm_access.roles } } };
}

lab.post('/call-api', async (req, res) => {
  const s = req.session;
  const { path: apiPath = '/api/me', mode = 'jwt', token: which = 'current' } = req.body ?? {};
  if (!API_PATHS.has(apiPath)) throw new LabError(400, 'Unknown API path');

  let accessToken = null;
  let tampered = null;
  if (which === 'stale') {
    accessToken = s.ended?.staleAccessToken;
    if (!accessToken) throw new LabError(400, 'There is no old token yet: end your Keycloak session first (step 2).');
  } else if (which !== 'none') {
    requireLogin(s);
    accessToken = await freshAccessToken(s);
    if (!accessToken) throw new LabError(401, 'Your session ended while refreshing the token. Log in again.');
    if (which === 'tampered') {
      const t = tamper(accessToken);
      accessToken = t.forged;
      tampered = t.change;
    }
  }

  const headers = {};
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (mode === 'introspect') headers['x-validation-mode'] = 'introspect';
  const started = performance.now();
  const r = await fetch(`${API_URL}${apiPath}`, { headers });
  const body = await r.json();
  res.json({
    request: {
      method: 'GET',
      url: `${urls.api}${apiPath}`,
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken.slice(0, 20)}…` } : {}),
        ...(mode === 'introspect' ? { 'X-Validation-Mode': 'introspect' } : {}),
      },
    },
    status: r.status,
    roundTripMs: Math.round(performance.now() - started),
    tampered,
    body,
  });
});

/* --- realm overview (chapter 2) --- */

const BUILTIN_CLIENTS = new Set(['account', 'account-console', 'admin-cli', 'broker', 'realm-management', 'security-admin-console']);

async function usersWithDetails() {
  const users = await admin.get('/users?max=100');
  return Promise.all(
    users.map(async (u) => {
      const [groups, roles, links] = await Promise.all([
        admin.get(`/users/${u.id}/groups`),
        admin.get(`/users/${u.id}/role-mappings/realm/composite`),
        admin.get(`/users/${u.id}/federated-identity`),
      ]);
      return {
        id: u.id,
        username: u.username,
        name: [u.firstName, u.lastName].filter(Boolean).join(' '),
        email: u.email,
        groups: groups.map((g) => g.name),
        roles: roles.map((r) => r.name).filter((n) => !['offline_access', 'uma_authorization'].includes(n) && !n.startsWith('default-roles-')),
        linkedIdentities: links.map((l) => ({ provider: l.identityProvider, remoteUser: l.userName })),
        requiredActions: u.requiredActions ?? [],
      };
    }),
  );
}

lab.get('/realm', async (_req, res) => {
  const [users, groups, roles, clients, idps] = await Promise.all([
    usersWithDetails(),
    admin.get('/groups?briefRepresentation=false'),
    admin.get('/roles'),
    admin.get('/clients?max=100'),
    admin.get('/identity-provider/instances'),
  ]);
  res.json({
    realm: keycloak.realm,
    users,
    groups: groups.map((g) => ({ name: g.name, realmRoles: g.realmRoles ?? [] })),
    roles: roles
      .filter((r) => !['offline_access', 'uma_authorization'].includes(r.name) && !r.name.startsWith('default-roles-'))
      .map((r) => ({ name: r.name, description: r.description })),
    clients: clients
      .filter((c) => !BUILTIN_CLIENTS.has(c.clientId))
      .map((c) => ({
        clientId: c.clientId,
        name: c.name,
        type: c.publicClient ? 'public' : 'confidential',
        flows: [c.standardFlowEnabled && 'authorization code', c.serviceAccountsEnabled && 'client credentials', c.directAccessGrantsEnabled && 'password (legacy)']
          .filter(Boolean),
        redirectUris: c.redirectUris ?? [],
      })),
    identityProviders: idps.map((i) => ({ alias: i.alias, displayName: i.displayName, type: i.providerId, issuer: i.config?.issuer })),
  });
});

/* --- events (shown in many chapters) --- */

lab.get('/events', async (_req, res) => {
  const [events, adminEvents, users, clients] = await Promise.all([
    admin.get('/events?max=30'),
    admin.get('/admin-events?max=15'),
    admin.get('/users?max=100&briefRepresentation=true'),
    admin.get('/clients?max=100'),
  ]);
  const userName = Object.fromEntries(users.map((u) => [u.id, u.username]));
  const clientName = Object.fromEntries(clients.map((c) => [c.id, c.clientId]));
  const merged = [
    // lab-admin's own token requests are the guide's plumbing, not part of any lesson.
    ...events.filter((e) => e.clientId !== 'lab-admin').map((e) => ({
      kind: 'user',
      time: e.time,
      type: e.type,
      client: e.clientId,
      user: userName[e.userId] ?? e.details?.username ?? (e.userId ? 'service account' : null),
      error: e.error ?? null,
      details: e.details ?? {},
    })),
    ...adminEvents.map((a) => ({
      kind: 'admin',
      time: a.time,
      type: `ADMIN_${a.operationType}`,
      client: clientName[a.authDetails?.clientId] ?? a.authDetails?.clientId,
      user: null,
      error: null,
      details: { resource: a.resourceType, path: a.resourcePath?.replace(/[0-9a-f-]{36}/g, (id) => userName[id] ?? `${id.slice(0, 8)}…`) },
    })),
  ]
    .sort((a, b) => b.time - a.time)
    .slice(0, 30);
  res.json({ events: merged });
});

/* --- authorization (chapter 5) --- */

lab.post('/group', async (req, res) => {
  const { username, member } = req.body ?? {};
  if (!['alice', 'bob'].includes(username)) throw new LabError(400, 'Only alice and bob can be moved in this lab.');
  const [user, group] = await Promise.all([admin.user(username), admin.group('Finance')]);
  if (member) await admin.put(`/users/${user.id}/groups/${group.id}`);
  else await admin.del(`/users/${user.id}/groups/${group.id}`);
  res.json({ ok: true, message: `${username} is now ${member ? 'IN' : 'NOT in'} the Finance group in Keycloak.` });
});

/* --- sessions (chapters 6 and 7) --- */

lab.get('/sessions', async (req, res) => {
  const s = req.session;
  const username = s.user?.username ?? s.ended?.username;
  if (!username) return res.json({ username: null, sessions: [] });
  const user = await admin.user(username);
  const list = await admin.get(`/users/${user.id}/sessions`);
  res.json({
    username,
    currentSid: s.kcSid,
    sessions: list.map((x) => ({ id: x.id, ip: x.ipAddress, start: x.start, lastAccess: x.lastAccess, clients: Object.values(x.clients ?? {}) })),
  });
});

lab.post('/end-my-sessions', async (req, res) => {
  const s = req.session;
  requireLogin(s);
  const user = await admin.user(s.user.username);
  await admin.post(`/users/${user.id}/logout`);
  // Keycloak calls our /backchannel-logout while handling that request; give it a moment to land.
  for (let i = 0; i < 20 && s.user; i++) await new Promise((r) => setTimeout(r, 100));
  const viaBackchannel = !s.user;
  if (s.user) endSession(s, 'An admin ended your Keycloak sessions (no back-channel logout arrived, so the Guide ended its own session).');
  res.json({ ok: true, viaBackchannel });
});

lab.get('/inbox', (_req, res) => res.json({ messages: inbox }));

/* --- policies (chapter 8) --- */

const FLAGS = ['registrationAllowed', 'resetPasswordAllowed', 'rememberMe'];
const ACTIONS = ['CONFIGURE_TOTP', 'UPDATE_PASSWORD'];

lab.get('/policies', async (_req, res) => {
  const realm = await admin.get('');
  const people = await Promise.all(
    ['alice', 'bob'].map(async (username) => {
      const u = await admin.user(username);
      const [creds, bf] = await Promise.all([admin.get(`/users/${u.id}/credentials`), admin.get(`/attack-detection/brute-force/users/${u.id}`)]);
      return {
        username,
        requiredActions: u.requiredActions ?? [],
        credentials: creds.map((c) => c.type),
        lockout: { disabled: bf.disabled, failures: bf.numFailures, lastFailure: bf.lastFailure },
      };
    }),
  );
  res.json({
    flags: Object.fromEntries(FLAGS.map((f) => [f, Boolean(realm[f])])),
    bruteForce: { enabled: realm.bruteForceProtected, failureFactor: realm.failureFactor, waitSeconds: realm.waitIncrementSeconds },
    tokens: { accessTokenLifespan: realm.accessTokenLifespan, ssoSessionIdleTimeout: realm.ssoSessionIdleTimeout },
    people,
  });
});

lab.post('/policies', async (req, res) => {
  const { flag, value } = req.body ?? {};
  if (!FLAGS.includes(flag)) throw new LabError(400, 'Unknown setting');
  await admin.put('', { [flag]: Boolean(value) }); // a partial realm update: only this field changes
  res.json({ ok: true, message: `${flag} = ${Boolean(value)}. The login page changes immediately; no app was redeployed.` });
});

lab.post('/required-actions', async (req, res) => {
  const { username, actions = [] } = req.body ?? {};
  if (!['alice', 'bob'].includes(username) || !actions.every((a) => ACTIONS.includes(a))) throw new LabError(400, 'Not allowed in this lab');
  const user = await admin.user(username);
  const full = await admin.get(`/users/${user.id}`);
  await admin.put(`/users/${user.id}`, { ...full, requiredActions: actions });
  res.json({ ok: true, message: actions.length ? `${username} must complete ${actions.join(' + ')} at the next login.` : `Cleared ${username}'s required actions.` });
});

lab.post('/remove-otp', async (req, res) => {
  const { username } = req.body ?? {};
  if (!['alice', 'bob'].includes(username)) throw new LabError(400, 'Not allowed in this lab');
  const user = await admin.user(username);
  const creds = await admin.get(`/users/${user.id}/credentials`);
  const otp = creds.filter((c) => c.type === 'otp');
  for (const c of otp) await admin.del(`/users/${user.id}/credentials/${c.id}`);
  res.json({ ok: true, message: otp.length ? `Removed ${otp.length} authenticator(s) from ${username}.` : `${username} had no authenticator.` });
});

lab.post('/unlock', async (req, res) => {
  const { username } = req.body ?? {};
  if (!['alice', 'bob'].includes(username)) throw new LabError(400, 'Not allowed in this lab');
  const user = await admin.user(username);
  await admin.del(`/attack-detection/brute-force/users/${user.id}`);
  res.json({ ok: true, message: `Cleared ${username}'s failed-login counter.` });
});

/* --- machine to machine (chapter 9) --- */

lab.post('/m2m', async (_req, res) => {
  const { tokens, trace } = await reportingJob.clientCredentials();
  const r = await fetch(`${API_URL}/api/invoices`, { headers: { authorization: `Bearer ${tokens.access_token}` } });
  res.json({
    tokenRequest: trace,
    token: view(tokens.access_token),
    gotRefreshToken: Boolean(tokens.refresh_token),
    api: { url: `${urls.api}/api/invoices`, status: r.status, body: await r.json() },
  });
});

/* --- brokering (chapter 10) --- */

lab.get('/federation', async (_req, res) => {
  const [idps, users] = await Promise.all([admin.get('/identity-provider/instances'), usersWithDetails()]);
  res.json({
    identityProviders: idps.map((i) => ({
      alias: i.alias,
      displayName: i.displayName,
      type: i.providerId,
      issuer: i.config?.issuer,
      authorizationUrl: i.config?.authorizationUrl,
      clientId: i.config?.clientId,
    })),
    brokeredUsers: users.filter((u) => u.linkedIdentities.length),
  });
});

/* --- reset (sidebar) --- */

lab.post('/reset', async (_req, res) => {
  const done = [];
  const finance = await admin.group('Finance');
  for (const [username, inFinance] of [['alice', true], ['bob', false]]) {
    const u = await admin.user(username);
    if (inFinance) await admin.put(`/users/${u.id}/groups/${finance.id}`);
    else await admin.del(`/users/${u.id}/groups/${finance.id}`).catch(() => {});
    const full = await admin.get(`/users/${u.id}`);
    await admin.put(`/users/${u.id}`, { ...full, requiredActions: [] });
    for (const c of await admin.get(`/users/${u.id}/credentials`)) if (c.type === 'otp') await admin.del(`/users/${u.id}/credentials/${c.id}`);
  }
  done.push('alice in Finance, bob not; no required actions; no authenticators');
  await admin.del('/attack-detection/brute-force/users');
  done.push('all lockouts cleared');
  await admin.put('', { registrationAllowed: false, resetPasswordAllowed: false, rememberMe: false });
  done.push('registration, forgot-password and remember-me switched off');
  const extra = (await admin.get('/users?max=100')).filter((u) => !['alice', 'bob'].includes(u.username));
  for (const u of extra) await admin.del(`/users/${u.id}`);
  if (extra.length) done.push(`deleted users: ${extra.map((u) => u.username).join(', ')}`);
  res.json({ ok: true, done });
});

lab.use((err, _req, res, _next) => {
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message });
});

app.use('/lab', lab);

app.listen(PORT, () => console.log(`Guide listening on :${PORT}, public URL ${PUBLIC_URL}`));

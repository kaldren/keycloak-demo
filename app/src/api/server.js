// The Invoice API: a "resource server".
//
// It has no login page and no idea what a password is. It receives a bearer token on every
// request and decides whether to serve it. Every response includes the list of checks it ran
// (`decision`), so you can see *why* a call succeeded or failed.
//
// Two ways to validate a token are implemented, chosen per request with `X-Validation-Mode`:
//   jwt        (default) verify the signature locally with Keycloak's public keys, then check claims.
//                        No network call to Keycloak per request.
//   introspect           ask Keycloak's introspection endpoint (RFC 7662) whether the token is active.
//                        One network call per request, but it sees revocations immediately.

import express from 'express';
import { compactVerify, createRemoteJWKSet } from 'jose';
import { env, keycloak } from '../lib/config.js';
import { decodeJwt } from '../lib/oidc.js';

const PORT = Number(env('PORT', '4000'));
const AUDIENCE = env('API_AUDIENCE', 'invoice-api');
const INTROSPECTION_CLIENT_ID = env('INTROSPECTION_CLIENT_ID');
const INTROSPECTION_CLIENT_SECRET = env('INTROSPECTION_CLIENT_SECRET');

// Back-channel URLs; the expected issuer is the *public* URL, because that is what Keycloak puts in `iss`.
const JWKS_URL = `${keycloak.internalRealmUrl}/protocol/openid-connect/certs`;
const INTROSPECT_URL = `${keycloak.internalRealmUrl}/protocol/openid-connect/token/introspect`;
const jwks = createRemoteJWKSet(new URL(JWKS_URL));

const INVOICES = [
  { id: 'INV-1001', customer: 'Globex Ltd', amount: 12500, currency: 'EUR', status: 'paid' },
  { id: 'INV-1002', customer: 'Initech', amount: 4300, currency: 'EUR', status: 'open' },
  { id: 'INV-1003', customer: 'Umbrella plc', amount: 980, currency: 'EUR', status: 'overdue' },
];

const rolesOf = (claims) => claims?.realm_access?.roles ?? [];
const callerName = (claims) => claims?.preferred_username ?? claims?.client_id ?? claims?.sub;
const audiences = (claims) => [claims?.aud ?? []].flat();

/** Validate the bearer token and (optionally) require a realm role. */
function guard({ role } = {}) {
  return async (req, res, next) => {
    const mode = req.get('x-validation-mode') === 'introspect' ? 'introspect' : 'jwt';
    const decision = { mode, checks: [], keycloakCalls: 0 };
    const started = performance.now();
    const check = (name, ok, detail) => {
      decision.checks.push({ name, ok, detail });
      return ok;
    };
    const finish = (status, body = {}) => {
      decision.ms = Number((performance.now() - started).toFixed(2));
      if (status === 401) res.set('WWW-Authenticate', `Bearer realm="${AUDIENCE}", error="invalid_token"`);
      return res.status(status).json({ status, ...body, decision });
    };

    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!check('A bearer token is present', Boolean(token), token ? 'Authorization: Bearer …' : 'no Authorization header')) {
      return finish(401, { error: 'missing_token' });
    }

    let claims;
    if (mode === 'jwt') {
      const decoded = decodeJwt(token);
      if (!check('Token is a well-formed JWT', Boolean(decoded), decoded ? `alg ${decoded.header.alg}, kid ${decoded.header.kid?.slice(0, 10)}…` : 'cannot decode')) {
        return finish(401, { error: 'malformed_token' });
      }
      try {
        // Signature: proves Keycloak issued it and nobody changed a single byte since.
        await compactVerify(token, jwks);
        check('Signature is valid (checked with the public key from JWKS)', true, `key ${decoded.header.kid?.slice(0, 10)}… from ${JWKS_URL}`);
      } catch (err) {
        check('Signature is valid (checked with the public key from JWKS)', false, err.code ?? err.message);
        return finish(401, { error: 'invalid_signature' });
      }
      claims = decoded.payload;
      if (!check('Issuer is our Keycloak realm', claims.iss === keycloak.issuer, `iss = ${claims.iss}`)) return finish(401, { error: 'wrong_issuer' });
      if (!check(`Audience includes "${AUDIENCE}"`, audiences(claims).includes(AUDIENCE), `aud = ${JSON.stringify(claims.aud ?? null)}`)) return finish(401, { error: 'wrong_audience' });
      // Keycloak marks access tokens typ=Bearer; ID tokens (typ=ID) must not be accepted as API credentials.
      if (!check('It is an access token, not an ID token', claims.typ === 'Bearer', `typ = ${claims.typ}`)) return finish(401, { error: 'wrong_token_type' });
      const secondsLeft = claims.exp - Math.floor(Date.now() / 1000);
      if (!check('Not expired', secondsLeft > 0, secondsLeft > 0 ? `expires in ${secondsLeft}s` : `expired ${-secondsLeft}s ago`)) return finish(401, { error: 'token_expired' });
    } else {
      // Ask Keycloak. The API authenticates itself as the `invoice-api` client to do so.
      decision.keycloakCalls = 1;
      let result;
      try {
        const r = await fetch(INTROSPECT_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token, client_id: INTROSPECTION_CLIENT_ID, client_secret: INTROSPECTION_CLIENT_SECRET }),
        });
        result = await r.json();
      } catch (err) {
        check('Keycloak answered the introspection request', false, err.message);
        return finish(503, { error: 'keycloak_unreachable' });
      }
      if (!check('Keycloak says the token is active', result.active === true, `POST ${INTROSPECT_URL} → active: ${result.active}`)) {
        return finish(401, { error: 'inactive_token' });
      }
      claims = result;
      if (!check(`Audience includes "${AUDIENCE}"`, audiences(claims).includes(AUDIENCE), `aud = ${JSON.stringify(claims.aud ?? null)}`)) return finish(401, { error: 'wrong_audience' });
    }

    // Authentication is done: we know who is calling. Now authorization: may they do this?
    if (role) {
      const has = rolesOf(claims).includes(role);
      if (!check(`Caller has the "${role}" role`, has, `roles in token: ${rolesOf(claims).join(', ') || '(none)'}`)) {
        return finish(403, { error: 'insufficient_role', message: `This endpoint needs the "${role}" role.` });
      }
    }
    req.claims = claims;
    req.finish = finish;
    next();
  };
}

const app = express();
app.disable('x-powered-by');

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/me', guard(), (req, res) => {
  const c = req.claims;
  // Service-account tokens have no session (sid) and carry the client_id of the machine.
  const isMachine = Boolean(c.client_id) && !c.sid;
  req.finish(200, {
    message: `Hello ${callerName(c)}! Your token is valid.`,
    caller: {
      subject: c.sub,
      username: callerName(c),
      kind: isMachine ? 'machine (service account)' : 'human user',
      viaClient: c.azp,
      roles: rolesOf(c),
      identityProvider: c.identity_provider ?? null,
    },
  });
});

app.get('/api/invoices', guard({ role: 'accountant' }), (req, res) => {
  req.finish(200, { message: `${INVOICES.length} invoices for ${callerName(req.claims)}`, invoices: INVOICES });
});

app.use((_req, res) => res.status(404).json({ status: 404, error: 'not_found', endpoints: ['GET /api/me', 'GET /api/invoices'] }));

app.listen(PORT, () => console.log(`Invoice API listening on :${PORT} (expects iss=${keycloak.issuer}, aud=${AUDIENCE})`));

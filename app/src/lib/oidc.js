// A deliberately small, hand-written OpenID Connect client.
//
// In a real app you would use a certified library (openid-client for Node, Spring Security,
// ASP.NET's OpenIdConnect handler, ...). Here every step is spelled out so the guide can show
// you exactly what travels between the app, the browser and Keycloak. Signature checking is
// delegated to `jose`, because nobody should hand-roll crypto.

import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { keycloak } from './config.js';

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export class OidcError extends Error {
  constructor(error, description, trace) {
    super(description ? `${error}: ${description}` : error);
    this.error = error;
    this.description = description;
    this.trace = trace;
  }
}

/** Replace secrets with a marker before a request is shown to the learner. */
function redact(params) {
  const out = { ...params };
  for (const key of ['client_secret', 'refresh_token', 'code_verifier', 'token']) {
    if (out[key]) out[key] = `${String(out[key]).slice(0, 6)}… (hidden)`;
  }
  if (out.code) out.code = `${String(out.code).slice(0, 12)}…`;
  return out;
}

export class OidcClient {
  constructor({ clientId, clientSecret, redirectUri }) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.redirectUri = redirectUri;
  }

  /**
   * OIDC discovery: one well-known URL lists every endpoint and capability of the realm.
   * We fetch it over the back channel, so Keycloak answers with keycloak:8080 for
   * server-to-server endpoints and localhost:8080 for the ones the browser must open.
   */
  async metadata() {
    if (this.meta) return this.meta;
    const url = `${keycloak.internalRealmUrl}/.well-known/openid-configuration`;
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.meta = await res.json();
        // The public keys used to check token signatures. jose caches them and refetches
        // only when it sees a key id (kid) it doesn't know, e.g. after a key rotation.
        this.jwks = createRemoteJWKSet(new URL(this.meta.jwks_uri));
        return this.meta;
      } catch (err) {
        if (attempt >= 30) throw new Error(`Keycloak discovery failed at ${url}: ${err.message}`);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }

  /** Step 1 of the authorization code flow: where to send the browser, and what to remember. */
  async authorizationRequest({ prompt, idpHint } = {}) {
    const meta = await this.metadata();
    const state = randomToken(16); // ties the response to this browser session (CSRF protection)
    const nonce = randomToken(16); // ties the ID token to this request (replay protection)
    const codeVerifier = randomToken(32); // PKCE secret; never leaves the server until step 3
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const params = {
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    };
    if (prompt) params.prompt = prompt;
    if (idpHint) params.kc_idp_hint = idpHint; // Keycloak extension: skip straight to that identity provider
    return {
      url: `${meta.authorization_endpoint}?${new URLSearchParams(params)}`,
      endpoint: meta.authorization_endpoint,
      params,
      state,
      nonce,
      codeVerifier,
    };
  }

  /** POST to the token endpoint over the back channel. Returns the tokens plus a printable trace. */
  async tokenRequest(params) {
    const meta = await this.metadata();
    const form = { ...params, client_id: this.clientId, client_secret: this.clientSecret };
    const started = performance.now();
    const res = await fetch(meta.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
    });
    const json = await res.json().catch(() => ({}));
    const trace = {
      method: 'POST',
      url: meta.token_endpoint,
      body: redact(form),
      status: res.status,
      ms: Math.round(performance.now() - started),
      response: res.ok
        ? Object.fromEntries(Object.entries(json).map(([k, v]) => [k, /token$/.test(k) ? `${String(v).slice(0, 16)}…` : v]))
        : json,
    };
    if (!res.ok) throw new OidcError(json.error ?? `http_${res.status}`, json.error_description, trace);
    return { tokens: json, trace };
  }

  exchangeCode(code, codeVerifier) {
    return this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
      code_verifier: codeVerifier,
    });
  }

  refresh(refreshToken) {
    return this.tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  clientCredentials() {
    return this.tokenRequest({ grant_type: 'client_credentials' });
  }

  /** The app must verify the ID token before trusting who logged in. */
  async verifyIdToken(idToken, expectedNonce) {
    const meta = await this.metadata();
    const { payload, protectedHeader } = await jwtVerify(idToken, this.jwks, {
      issuer: meta.issuer,
      audience: this.clientId,
    });
    if (expectedNonce && payload.nonce !== expectedNonce) throw new Error('ID token nonce does not match the login request');
    return { payload, header: protectedHeader };
  }

  /** OIDC Back-Channel Logout 1.0: Keycloak POSTs a signed logout_token when a session ends. */
  async verifyLogoutToken(logoutToken) {
    const meta = await this.metadata();
    const { payload } = await jwtVerify(logoutToken, this.jwks, { issuer: meta.issuer, audience: this.clientId });
    if (!payload.events?.['http://schemas.openid.net/event/backchannel-logout']) throw new Error('not a logout token');
    if ('nonce' in payload) throw new Error('logout tokens must not contain a nonce');
    if (!payload.sid && !payload.sub) throw new Error('logout token names neither a session nor a user');
    return payload;
  }

  /** RP-initiated logout: send the browser to Keycloak so it ends the SSO session too. */
  async logoutUrl({ idToken, postLogoutRedirectUri }) {
    const meta = await this.metadata();
    const params = { client_id: this.clientId, post_logout_redirect_uri: postLogoutRedirectUri };
    if (idToken) params.id_token_hint = idToken;
    return `${meta.end_session_endpoint}?${new URLSearchParams(params)}`;
  }
}

/** Decode a JWT for display only. This does NOT verify anything. */
export function decodeJwt(token) {
  if (!token || typeof token !== 'string') return null;
  const [h, p] = token.split('.');
  try {
    return {
      header: JSON.parse(Buffer.from(h, 'base64url').toString()),
      payload: JSON.parse(Buffer.from(p, 'base64url').toString()),
    };
  } catch {
    return null;
  }
}

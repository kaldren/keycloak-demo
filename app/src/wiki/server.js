// Acme Wiki: a second, independent web app in the same realm.
//
// It shares no code paths, cookies or database with the guide. It runs on a different host
// name (127.0.0.1:3001 vs localhost:3000), so the browser keeps the two apps' cookies apart.
// If you are logged in here without typing a password, that is Keycloak's single sign-on.

import express from 'express';
import { env } from '../lib/config.js';
import { OidcClient, decodeJwt } from '../lib/oidc.js';
import { createSessionStore } from '../lib/session.js';

const PORT = Number(env('PORT', '3001'));
const PUBLIC_URL = env('PUBLIC_URL');
const GUIDE_URL = env('GUIDE_URL', 'http://localhost:3000');

const oidc = new OidcClient({
  clientId: env('CLIENT_ID'),
  clientSecret: env('CLIENT_SECRET'),
  redirectUri: `${PUBLIC_URL}/callback`,
});
const sessions = createSessionStore('wiki_session');

const app = express();
app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false }));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const time = (epochSeconds) => new Date(epochSeconds * 1000).toLocaleTimeString('en-GB');

// Keycloak calls this server-to-server when the SSO session ends anywhere (OIDC Back-Channel Logout).
app.post('/backchannel-logout', async (req, res) => {
  try {
    const claims = await oidc.verifyLogoutToken(req.body.logout_token);
    for (const s of sessions.all()) {
      if (s.user && (s.kcSid === claims.sid || (!claims.sid && s.user.sub === claims.sub))) {
        s.user = null;
        s.tokens = null;
        s.notice = `Keycloak told the Wiki at ${new Date().toLocaleTimeString('en-GB')} that your SSO session ended, so you were logged out here too.`;
      }
    }
    res.sendStatus(200);
  } catch (err) {
    console.warn('Rejected back-channel logout:', err.message);
    res.sendStatus(400);
  }
});

app.use(sessions.middleware);

app.get('/login', async (req, res) => {
  const request = await oidc.authorizationRequest();
  req.session.pending = { state: request.state, nonce: request.nonce, codeVerifier: request.codeVerifier, startedAt: Date.now() };
  res.redirect(request.url);
});

app.get('/callback', async (req, res) => {
  const pending = req.session.pending;
  if (req.query.error) return res.status(400).send(page(`<p class="err">Keycloak returned an error: ${esc(req.query.error)} ${esc(req.query.error_description)}</p>`));
  if (!pending || req.query.state !== pending.state) return res.status(400).send(page('<p class="err">Login state mismatch. <a href="/login">Try again</a>.</p>'));
  try {
    const { tokens } = await oidc.exchangeCode(String(req.query.code), pending.codeVerifier);
    const { payload } = await oidc.verifyIdToken(tokens.id_token, pending.nonce);
    const session = sessions.regenerate(req, res);
    session.pending = null;
    session.notice = null;
    session.tokens = tokens;
    session.kcSid = payload.sid;
    session.user = { sub: payload.sub, username: payload.preferred_username, name: payload.name, email: payload.email };
    session.loginStartedAt = pending.startedAt;
    res.redirect('/');
  } catch (err) {
    res.status(500).send(page(`<p class="err">Login failed: ${esc(err.message)}</p>`));
  }
});

app.post('/logout', async (req, res) => {
  const idToken = req.session.tokens?.id_token;
  req.session.user = null;
  req.session.tokens = null;
  res.redirect(await oidc.logoutUrl({ idToken, postLogoutRedirectUri: `${PUBLIC_URL}/` }));
});

app.get('/', (req, res) => {
  const s = req.session;
  if (!s.user) {
    return res.send(
      page(`
      ${s.notice ? `<p class="notice">${esc(s.notice)}</p>` : ''}
      <section class="hero">
        <h1>Acme Wiki</h1>
        <p>Company handbook, how-tos and the lunch menu. Acme employees only.</p>
        <a class="btn" href="/login">Sign in with Acme SSO</a>
        <p class="small">This app is <code>wiki-app</code> in the <code>acme</code> realm. It has no login form of its own:
        the button sends you to Keycloak. Its session cookie is <code>wiki_session</code> on <code>127.0.0.1</code>.
        The guide's cookie lives on <code>localhost</code>, and the browser never shares one with the other.</p>
      </section>`),
    );
  }
  const id = decodeJwt(s.tokens.id_token)?.payload ?? {};
  // acr=0: Keycloak satisfied this login from its SSO session cookie, no credentials were entered.
  const sso = id.acr === '0' || (id.auth_time && id.auth_time * 1000 < (s.loginStartedAt ?? 0) - 1000);
  res.send(
    page(`
    <section class="hero">
      <h1>Welcome to the Wiki, ${esc(s.user.name ?? s.user.username)}</h1>
      ${
        sso
          ? `<p class="ok">You did not type a password here. Keycloak recognised the SSO session you started at
             <b>${time(id.auth_time)}</b> and sent you straight back with a code: <b>single sign-on</b>.</p>`
          : `<p class="ok">You authenticated at <b>${time(id.auth_time)}</b>. Now open the guide: it will log you in without a password.</p>`
      }
      <table>
        <tr><th>user</th><td>${esc(s.user.username)} (${esc(s.user.email)})</td></tr>
        <tr><th>sid (Keycloak SSO session id)</th><td><code>${esc(id.sid)}</code></td></tr>
        <tr><th>auth_time (when you last typed a password)</th><td>${id.auth_time ? time(id.auth_time) : '–'}</td></tr>
        <tr><th>this Wiki login happened at</th><td>${time((s.loginStartedAt ?? Date.now()) / 1000)}</td></tr>
        <tr><th>token audience (aud)</th><td><code>${esc([id.aud].flat().join(', '))}</code></td></tr>
      </table>
      <p class="small">Compare <code>sid</code> and <code>auth_time</code> with the values in the guide's SSO chapter: they are the same, because both apps share one Keycloak session.</p>
      <div class="row">
        <form method="post" action="/logout"><button class="btn danger">Log out (everywhere)</button></form>
        <a class="btn ghost" href="${esc(GUIDE_URL)}/chapter/sso">← Back to the guide</a>
      </div>
    </section>
    <section class="articles">
      <h2>Popular pages</h2>
      <ul><li>Expense policy 2026</li><li>How to request a new laptop</li><li>Who to call when the coffee machine breaks</li></ul>
    </section>`),
  );
});

function page(body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Acme Wiki</title>
<style>
  body{margin:0;font:16px/1.55 Georgia,'Iowan Old Style',serif;background:#f4f1ea;color:#2b2a27}
  header{background:#2f5d50;color:#fff;padding:14px 28px;font:600 15px system-ui,sans-serif;letter-spacing:.04em}
  main{max-width:760px;margin:32px auto;padding:0 20px}
  .hero{background:#fff;border:1px solid #e2dccd;border-radius:10px;padding:28px 32px}
  h1{margin:0 0 8px;font-weight:600}
  .btn{display:inline-block;background:#2f5d50;color:#fff;border:0;border-radius:6px;padding:10px 18px;font:600 15px system-ui,sans-serif;text-decoration:none;cursor:pointer}
  .btn.ghost{background:transparent;color:#2f5d50;border:1px solid #2f5d50}
  .btn.danger{background:#9b2c2c}
  .row{display:flex;gap:12px;align-items:center;margin-top:18px}
  .small{font:14px/1.5 system-ui,sans-serif;color:#6b665c}
  .ok{background:#e6f2ec;border-left:4px solid #2f5d50;padding:10px 14px;font-family:system-ui,sans-serif}
  .notice{background:#fff4d6;border-left:4px solid #c9962b;padding:10px 14px;font-family:system-ui,sans-serif}
  .err{color:#9b2c2c;font-family:system-ui,sans-serif}
  table{border-collapse:collapse;width:100%;margin-top:16px;font:14px system-ui,sans-serif}
  th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top}
  th{color:#6b665c;font-weight:500;width:45%}
  code{font:13px ui-monospace,Menlo,monospace;word-break:break-all}
  .articles{margin-top:24px}
</style></head><body><header>ACME WIKI · wiki-app</header><main>${body}</main></body></html>`;
}

app.listen(PORT, () => console.log(`Wiki listening on :${PORT}, public URL ${PUBLIC_URL}`));

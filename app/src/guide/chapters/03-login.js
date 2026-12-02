import { action, live, loginButton, out, predict, switchUserButton, takeaway, tryIt, eventLog, callout, analogy } from './ui.js';

/** A tiny sequence diagram: lanes 0 = browser, 1 = Guide server, 2 = Keycloak. */
const lanes = ['Your browser', 'Guide (server)', 'Keycloak'];
const center = (lane) => (lane * 2 + 1) * (100 / 6);
const row = (n, from, to, label, cls = '') => {
  const left = Math.min(center(from), center(to));
  const width = Math.abs(center(to) - center(from));
  const dir = to > from ? 'right' : 'left';
  return `<div class="seq-row ${cls}"><div class="seq-arrow ${dir}" style="left:${left}%;width:${width}%"><span><b>${n}</b> ${label}</span></div></div>`;
};
const self = (n, lane, label) => `<div class="seq-row"><div class="seq-self" style="left:${center(lane)}%"><span><b>${n}</b> ${label}</span></div></div>`;

const sequence = `
<div class="seq">
  <div class="seq-lanes">${lanes.map((l) => `<div>${l}</div>`).join('')}</div>
  ${row(1, 0, 1, 'You click "Log in"')}
  ${row(2, 1, 0, '302 → go to Keycloak with client_id, redirect_uri, state, nonce, code_challenge')}
  ${row(3, 0, 2, 'GET /auth: Keycloak shows its login page', 'front')}
  ${self(4, 2, 'You type your password here. Only Keycloak sees it.')}
  ${row(5, 2, 0, '302 → back to the Guide with ?code=…&state=…', 'front')}
  ${row(6, 0, 1, 'GET /callback?code=…')}
  ${row(7, 1, 2, 'POST /token: code + code_verifier + client secret', 'back')}
  ${row(8, 2, 1, 'ID token + access token + refresh token', 'back')}
  ${row(9, 1, 0, 'Sets a session cookie. You are in.')}
</div>
<div class="seq-legend"><span class="front">front channel: goes through your browser (visible, can be tampered with)</span><span class="back">back channel: server to server (private)</span></div>`;

export default {
  id: 'login',
  title: 'Logging in: the OpenID Connect flow',
  lead: 'The most important idea in this guide: the application never sees your password. Here is the exact exchange that makes that work.',
  body: ({ loggedIn }) => `
<p>Keycloak uses <b>OpenID Connect</b> (OIDC), a standard identity layer on top of OAuth 2.0. For web, mobile and single-page
apps the recommended flow is the <b>authorization code flow with PKCE</b>. In short: the app sends you to Keycloak, Keycloak
sends you back with a short-lived <b>code</b>, and the app trades that code for <b>tokens</b> over a direct server-to-server call.</p>

${sequence}

<h3>Why so many parameters?</h3>
<table class="grid compact">
  <tbody>
    <tr><td><code>redirect_uri</code></td><td>Where Keycloak may send the code. It must exactly match a URI registered for the client (you saw the attack fail in chapter 2).</td></tr>
    <tr><td><code>state</code></td><td>A random value the app remembers and expects back. It stops an attacker from slipping <em>their</em> login into your browser (login CSRF).</td></tr>
    <tr><td><code>nonce</code></td><td>A random value Keycloak copies into the ID token, so a captured old ID token can't be replayed.</td></tr>
    <tr><td><code>code_challenge</code> (PKCE)</td><td>A hash of a secret <code>code_verifier</code> that only the app knows. A stolen code is useless without the verifier.</td></tr>
    <tr><td>the <b>code</b></td><td>Single-use and valid for about a minute. Tokens never appear in a URL, browser history or a server log.</td></tr>
  </tbody>
</table>

${tryIt(
  'Log in and watch your own login, step by step',
  `${
    loggedIn
      ? `<p>You are logged in. Below is the recorded exchange from your most recent login. To see it again with a different user: ${switchUserButton('/chapter/login')}</p>`
      : `<p>Log in as <code>alice</code> / <code>alice</code>. Look at the address bar while you're on the login page: you are on
         <code>localhost:8080</code> (Keycloak), not on the Guide.</p><p>${loginButton('/chapter/login')}</p>`
  }
  ${live({ id: 'trace', url: '/lab/trace', render: 'trace', title: 'Your login, replayed' })}`,
)}

${predict(
  'Click the button below. It starts a fresh login without logging you out first. Will Keycloak ask for your password again?',
  `<p>No. Keycloak set its own session cookie on <code>localhost:8080</code> the first time. When the browser comes back, Keycloak
  recognises it and returns a new code immediately. In the replay, step 2 changes to <i>"Keycloak recognised your existing
  session"</i> and <code>auth_time</code> stays at your original login. This one fact is what single sign-on (chapter 6) is built on.</p>
  <p>${loginButton('/chapter/login', 'Run the login again')}
     <a class="btn secondary" href="/login?prompt=login&amp;return=%2Fchapter%2Flogin">Run it with <code>prompt=login</code> (forces the password page)</a></p>`,
)}

${tryIt(
  'Try to reuse a stolen authorization code',
  `<p>Suppose someone copied the <code>code</code> from your callback URL (from browser history or a proxy log). The Guide kept your
  last code and its PKCE verifier, so it can attempt exactly what that attacker would.</p>
  ${predict(
    'Keycloak will refuse the code. Will anything else happen?',
    'Yes: Keycloak assumes the code leaked and cancels the tokens it already issued for it. Click and see. You will need to log in again afterwards, without a password thanks to SSO.',
  )}
  ${action({ label: 'Redeem my last code a second time', url: '/lab/replay-code', out: 'replay-out', render: 'replay', kind: 'danger' })}
  ${out('replay-out')}`,
)}

<h3>Front channel vs back channel, in this lab</h3>
<p>Your browser reaches Keycloak at <code>localhost:8080</code>. Containers can't use that address, because "localhost" inside a
container means the container itself, so they use <code>keycloak:8080</code>. Keycloak is configured
(<code>KC_HOSTNAME</code> + <code>KC_HOSTNAME_BACKCHANNEL_DYNAMIC</code>) to always issue tokens for the public address, while answering
server-to-server calls on the internal one. Compare the two views of the same discovery document:</p>
${live({ id: 'discovery', url: '/lab/discovery', render: 'discovery', title: 'OIDC discovery: /.well-known/openid-configuration' })}
${callout('note', '', `This one URL is how OIDC libraries configure themselves. Give a library the <b>issuer</b> URL and it finds every endpoint on its own.
That is a large part of why swapping identity providers later is feasible.`)}

${eventLog()}

${analogy(`The front desk gives you a claim ticket (the code), not the key card. Only the hotel's own staff (the Guide's server,
with its secret) can exchange the ticket for the card, at a back office the public never sees.`)}

${takeaway(`Apps <b>redirect</b> to Keycloak instead of showing a login form. Keycloak authenticates the user and returns a one-time
code. The app exchanges it for tokens over the back channel. Passwords and tokens never pass through the app's front end or a URL.`)}
`,
};

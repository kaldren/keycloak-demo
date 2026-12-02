import { action, live, loginButton, out, predict, takeaway, tryIt, tokenInspector, callout, eventLog } from './ui.js';

export default {
  id: 'tokens',
  title: 'What\'s inside the tokens',
  lead: 'Tokens are how Keycloak talks to your apps after login. Learn to read them and you can debug almost any Keycloak integration.',
  body: ({ loggedIn, urls }) => `
<div class="three">
  <div class="card"><div class="card-k">For the app</div><b>ID token</b><p>"Who just logged in, when and how." The Guide reads it once to start your session. Never send it to an API.</p></div>
  <div class="card"><div class="card-k">For APIs</div><b>Access token</b><p>"The bearer may do X until time T." Sent as <code>Authorization: Bearer …</code> on every API call. Short-lived: 2 minutes in this realm.</p></div>
  <div class="card"><div class="card-k">For Keycloak only</div><b>Refresh token</b><p>Used to get fresh access tokens without logging in again. Only ever sent back to Keycloak, which can refuse it.</p></div>
</div>

<h3>Anatomy of a JWT</h3>
<p>Keycloak's tokens are <b>JSON Web Tokens</b>: three base64url parts joined by dots, <code class="jwt"><span class="h">header</span>.<span class="p">payload</span>.<span class="s">signature</span></code>.
The header names the signing key (<code>kid</code>) and algorithm. The payload holds the <b>claims</b>. The signature is computed
over the first two parts with the realm's <b>private</b> key.</p>
${callout('warn', 'Signed, not encrypted', `Anyone holding a token can decode and read it (you're about to). Never put secrets in claims.
The signature only guarantees that nobody has <em>changed</em> the content.`)}

${tryIt(
  'Inspect your tokens',
  `${loggedIn ? '' : `<p>${loginButton('/chapter/tokens')} Log in to see your own tokens.</p>`}
  <p>Hover over a claim name to see what it means. Things to look for:</p>
  <ul>
    <li><code>iss</code>: which realm issued the token. <code>aud</code>: who it is meant for. ID token → <code>guide-app</code>; access token → <code>invoice-api</code>.</li>
    <li><code>realm_access.roles</code> in the access token: this is what the API will use for authorization.</li>
    <li><code>sid</code>: your Keycloak session. Same in all three tokens, and the same in the Wiki later.</li>
    <li><code>exp</code>: the access token dies in 2 minutes. The countdown in the top bar shows it.</li>
  </ul>
  ${tokenInspector()}`,
)}

${tryIt(
  'Check a signature the way an API does',
  `<p>An API doesn't ask Keycloak "is this token real?" on every request. It downloads the realm's <b>public</b> keys once from the
  JWKS endpoint, then checks signatures locally. Find the key whose <code>kid</code> matches your access token's header:</p>
  ${live({ id: 'jwks', url: `${urls.issuer}/protocol/openid-connect/certs`, render: 'jwks', title: `JWKS: ${urls.issuer}/protocol/openid-connect/certs` })}
  <p class="small">Keycloak can rotate keys: it publishes the new key in the JWKS, signs with it, and keeps the old one listed until old tokens expire.
  Verifiers that look keys up by <code>kid</code> keep working.</p>`,
)}

${predict(
  'The access token expires after 120 seconds. What should happen when it does: does the user have to log in again?',
  `<p>No. The app sends the <b>refresh token</b> to Keycloak and gets a new access token, provided the Keycloak session is still alive.
  The Guide does this quietly whenever it needs a token. Do it by hand and compare: <code>jti</code> (the token id) and <code>exp</code> change,
  <code>sid</code> stays the same, and a <code>REFRESH_TOKEN</code> event appears in the log.</p>
  ${action({ label: 'Refresh my tokens now', url: '/lab/refresh', out: 'refresh-out', render: 'refresh' })}
  ${out('refresh-out')}`,
)}

${callout('note', 'Do it from your terminal', `Click <i>copy</i> on the access token above, then:
<pre>TOKEN='paste-here'
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | base64 -d 2>/dev/null; echo
curl -s -H "Authorization: Bearer $TOKEN" ${urls.api}/api/me | jq .</pre>`)}

${eventLog()}

${takeaway(`The <b>ID token</b> tells the app who logged in. The <b>access token</b> carries identity and roles to APIs. The <b>refresh token</b>
renews access tokens. They are signed JWTs, so any service can verify them offline with the realm's public keys from JWKS.`)}
`,
};

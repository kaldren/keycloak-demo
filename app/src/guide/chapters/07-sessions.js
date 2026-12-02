import { action, loginButton, out, predict, takeaway, tryIt, eventLog, analogy, live, callout } from './ui.js';

export default {
  id: 'sessions',
  title: 'Revocation: the stateless-token trade-off',
  lead: 'A stolen laptop. The admin kills the user\'s session in Keycloak. Is the user locked out everywhere, right now? It depends on a design choice.',
  body: ({ loggedIn }) => `
${analogy(`The front desk can cancel your key card. A door with an offline lock only checks that the card is genuine and unexpired,
so it keeps opening until the card expires. A door wired to the desk asks on every swipe and knows at once, but every swipe now
depends on the desk answering.`)}

<div class="compare">
  <div class="col"><h4>Local JWT validation <small>(default in this API)</small></h4><ul>
    <li>Check the signature with cached public keys, then check claims.</li>
    <li><b>0</b> calls to Keycloak per request: fast, and keeps working if Keycloak is briefly down.</li>
    <li>Can't see revocation until <code>exp</code>.</li></ul></div>
  <div class="col"><h4>Token introspection <small>(RFC 7662)</small></h4><ul>
    <li>Ask Keycloak "is this token still active?" on each request.</li>
    <li>Sees a revoked session <b>immediately</b>.</li>
    <li>Adds a network round trip to every request and makes Keycloak a hard runtime dependency.</li></ul></div>
</div>

${tryIt(
  '1 · Measure both modes',
  `${loggedIn ? '' : `<p>${loginButton('/chapter/sessions')}</p>`}
  <div class="btnrow">
    ${action({ label: 'GET /api/me (local JWT check)', url: '/lab/call-api', body: { path: '/api/me', mode: 'jwt' }, out: 'mode-out', render: 'api' })}
    ${action({ label: 'GET /api/me (introspection)', url: '/lab/call-api', body: { path: '/api/me', mode: 'introspect' }, out: 'mode-out', render: 'api', kind: 'secondary' })}
  </div>
  ${out('mode-out')}
  <p class="small">Compare <i>Keycloak calls</i> and the time the API spent deciding. Click each a few times: the first local check also downloads the keys, so later ones are faster.</p>`,
)}

${tryIt(
  '2 · Be the admin: end this user\'s sessions',
  `<p>This calls <code>POST /admin/realms/acme/users/{id}/logout</code>, the same as <i>Users → alice → Sessions → Sign out</i> in the admin console.
  Keycloak deletes the sessions and sends back-channel logouts. The Guide drops your login, but keeps a copy of your last access token for step 3.</p>
  ${action({ label: 'End all my Keycloak sessions', url: '/lab/end-my-sessions', out: 'end-out', render: 'endSessions', kind: 'danger', confirm: 'End your Keycloak session now? You will need to log in again afterwards.' })}
  ${out('end-out')}`,
)}

${tryIt(
  '3 · Use the old token after revocation',
  `${predict(
    'Your Keycloak session is gone. The old access token has not reached its <code>exp</code> yet. Will the API accept it in each mode?',
    `<p><b>Local JWT mode: 200.</b> The signature is still valid and the token isn't expired, so an offline check has no way to know.
    <b>Introspection mode: 401.</b> Keycloak answers <code>active: false</code>.</p>`,
  )}
  <div class="btnrow">
    ${action({ label: 'Old token → local JWT check', url: '/lab/call-api', body: { path: '/api/me', mode: 'jwt', token: 'stale' }, out: 'stale-out', render: 'api' })}
    ${action({ label: 'Old token → introspection', url: '/lab/call-api', body: { path: '/api/me', mode: 'introspect', token: 'stale' }, out: 'stale-out', render: 'api', kind: 'secondary' })}
  </div>
  ${out('stale-out')}
  <p class="small">Try again after the old token's <code>exp</code> (at most 2 minutes): now local validation rejects it too. That gap is your "revocation window".</p>`,
)}

${callout('note', 'How real systems choose', `
<ul>
  <li><b>Keep access tokens short</b> (minutes). Revocation then takes effect quickly even with offline checks. Refresh tokens, which only Keycloak accepts, are where sessions are really enforced.</li>
  <li><b>Introspect only where it matters:</b> payments, admin actions, deleting data. Or cache introspection results for a few seconds.</li>
  <li><b>Watch session length</b>: SSO Session Idle and Max decide how long a login lasts without activity and in total (30 min and 10 h by default).</li>
</ul>`)}

${live({ id: 'my-sessions', url: '/lab/sessions', render: 'sessions', title: 'Your Keycloak sessions right now', auto: true })}
${eventLog()}

${takeaway(`Ending a session in Keycloak stops <b>refreshes</b> immediately and reaches apps through back-channel logout. Access tokens
already handed out stay valid until they expire, unless the API introspects. Short token lifetimes plus targeted introspection is the usual balance between speed and control.`)}
`,
};

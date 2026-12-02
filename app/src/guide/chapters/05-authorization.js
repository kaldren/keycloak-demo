import { action, loginButton, out, predict, switchUserButton, takeaway, tryIt, eventLog, callout, live } from './ui.js';

export default {
  id: 'authorization',
  title: 'Roles and a protected API',
  lead: 'Authentication answers "who are you?" Authorization answers "what may you do?" See how the two split between Keycloak and your API.',
  body: ({ loggedIn, urls }) => `
<div class="compare">
  <div class="col"><h4>Keycloak's part</h4><ul>
    <li>Knows the roles: <code>employee</code>, <code>accountant</code>, …</li>
    <li>Assigns them, directly or through groups (Finance → accountant).</li>
    <li>Writes the user's roles into the access token, signed.</li></ul></div>
  <div class="col"><h4>The API's part</h4><ul>
    <li>Verifies the token (signature, issuer, audience, expiry).</li>
    <li>Reads the roles from it and decides: <b>401</b> if the token is bad, <b>403</b> if it's fine but the role is missing.</li>
    <li>Never stores passwords or role assignments itself.</li></ul></div>
</div>

<p>The Invoice API at <code>${urls.api}</code> has two endpoints:</p>
<table class="grid compact"><tbody>
  <tr><td><code>GET /api/me</code></td><td>any valid access token</td></tr>
  <tr><td><code>GET /api/invoices</code></td><td>requires the <code>accountant</code> realm role</td></tr>
</tbody></table>

${tryIt(
  'Call the API with your token',
  `${loggedIn ? `<p>Logged in as the wrong person? ${switchUserButton('/chapter/authorization')}</p>` : `<p>${loginButton('/chapter/authorization')} as <code>alice</code> first, then repeat as <code>bob</code>.</p>`}
  <div class="btnrow">
    ${action({ label: 'GET /api/me', url: '/lab/call-api', body: { path: '/api/me' }, out: 'api-out', render: 'api' })}
    ${action({ label: 'GET /api/invoices', url: '/lab/call-api', body: { path: '/api/invoices' }, out: 'api-out', render: 'api' })}
    ${action({ label: 'GET /api/invoices with no token', url: '/lab/call-api', body: { path: '/api/invoices', token: 'none' }, out: 'api-out', render: 'api', kind: 'secondary' })}
  </div>
  ${out('api-out', '<div class="muted">The API\'s answer, including every check it ran, appears here.</div>')}
  <p class="small">As alice: <code>/api/invoices</code> → 200. As bob: → 403, and the failing check says why.</p>`,
)}

${tryIt(
  'Change permissions centrally, without touching the API',
  `<p>Log in as <b>bob</b>. HR moves him into the Finance team. In Keycloak that is a single group change.</p>
  <div class="btnrow">
    ${action({ label: 'Add bob to the Finance group', url: '/lab/group', body: { username: 'bob', member: true }, out: 'group-out', render: 'message' })}
    ${action({ label: 'Remove bob from Finance', url: '/lab/group', body: { username: 'bob', member: false }, out: 'group-out', render: 'message', kind: 'secondary' })}
  </div>
  ${out('group-out')}
  ${predict(
    'Bob has just been added to Finance in Keycloak. You call <code>GET /api/invoices</code> again right away, as bob. 200 or 403?',
    `<p><b>Still 403.</b> The API trusts the roles <em>inside the token</em>, and bob's current access token was issued before the change.
    Roles are a snapshot taken when the token was issued. Get a new token and the change appears:</p>
    <div class="btnrow">
      ${action({ label: 'Refresh my tokens', url: '/lab/refresh', out: 'group-refresh-out', render: 'refresh' })}
      ${action({ label: 'GET /api/invoices again', url: '/lab/call-api', body: { path: '/api/invoices' }, out: 'group-refresh-out', render: 'api' })}
    </div>
    ${out('group-refresh-out')}
    <p>So a permission change reaches an API within one access-token lifetime at most (2 minutes here; Keycloak's default is 5).
    This is a deliberate trade-off you will explore in chapter 7.</p>`,
  )}`,
)}

${tryIt(
  'Forge a token',
  `<p>What if a user edits their own token, giving themselves the <code>accountant</code> role and an extra day of validity?
  The claims are just base64. The Guide does exactly that, keeps Keycloak's original signature, and sends the result:</p>
  ${action({ label: 'Send a forged token to /api/invoices', url: '/lab/call-api', body: { path: '/api/invoices', token: 'tampered' }, out: 'forge-out', render: 'api', kind: 'danger' })}
  ${out('forge-out')}
  <p class="small">The signature no longer matches the content, so the API rejects it with 401. Without Keycloak's private key, nobody can make a valid signature.
  That is why an API can trust the claims without asking Keycloak.</p>`,
)}

${callout('note', 'Coarse vs fine-grained authorization', `Roles in tokens are good at "accountants may read invoices". They are poor at
"Alice may edit <em>this</em> invoice, because she created it". Those per-object rules usually live in the application or in a policy engine
(OPA, OpenFGA, Cerbos, SpiceDB). Keycloak also offers <i>Authorization Services</i> (resources, policies, permissions, UMA) for
centralising finer rules, at the cost of more complexity.`)}

${eventLog()}

${takeaway(`Keycloak <b>centralises who has which role</b>. Each API <b>enforces</b> roles by verifying the token and reading its claims,
with no call to Keycloak. Changes apply when the next token is issued, and forged tokens fail the signature check.`)}
`,
};

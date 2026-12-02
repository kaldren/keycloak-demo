import { action, live, out, predict, switchUserButton, takeaway, tryIt, eventLog, callout, tokenInspector } from './ui.js';

const diagram = `
<svg class="diagram" viewBox="0 0 760 150" role="img" aria-label="Identity brokering">
  <defs><marker id="arr2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b"/></marker></defs>
  <rect x="10" y="40" width="170" height="70" rx="10" class="node app"/>
  <text x="95" y="70" text-anchor="middle" class="t">Guide / Wiki / API</text>
  <text x="95" y="90" text-anchor="middle" class="s">trust only "acme"</text>
  <line x1="180" y1="75" x2="288" y2="75" stroke="#64748b" stroke-width="1.5" marker-start="url(#arr2)" marker-end="url(#arr2)"/>
  <text x="234" y="65" text-anchor="middle" class="lbl">OIDC</text>
  <rect x="290" y="30" width="200" height="90" rx="12" class="node kc"/>
  <text x="390" y="60" text-anchor="middle" class="t kc-t">Keycloak realm "acme"</text>
  <text x="390" y="80" text-anchor="middle" class="s">the broker: maps external users</text>
  <text x="390" y="98" text-anchor="middle" class="s">to local users and roles</text>
  <line x1="490" y1="60" x2="578" y2="35" stroke="#64748b" stroke-width="1.5" marker-start="url(#arr2)" marker-end="url(#arr2)"/>
  <line x1="490" y1="90" x2="578" y2="115" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="5 4" marker-end="url(#arr2)"/>
  <rect x="580" y="10" width="170" height="50" rx="10" class="node mail"/>
  <text x="665" y="32" text-anchor="middle" class="t">Partner Corp IdP</text>
  <text x="665" y="49" text-anchor="middle" class="s">realm "partner" (in this lab)</text>
  <rect x="580" y="90" width="170" height="50" rx="10" class="node ghost"/>
  <text x="665" y="112" text-anchor="middle" class="t">Google, Entra ID, Okta,</text>
  <text x="665" y="129" text-anchor="middle" class="s">LDAP / AD, any SAML IdP…</text>
</svg>`;

export default {
  id: 'brokering',
  title: 'Identity brokering and federation',
  lead: 'Your partners already have accounts at their own company. Keycloak can let them in with those accounts, and your apps won\'t know the difference.',
  body: () => `
<p>In <b>identity brokering</b>, Keycloak becomes a client of another identity provider. The user picks "Partner Corp" on Acme's
login page, authenticates <em>at Partner Corp</em>, and comes back. Keycloak creates or links a local user, applies mappers
(here: every partner gets the <code>partner</code> role), and issues normal Acme tokens. The apps still only trust Acme's Keycloak, so they
need no change for each new provider.</p>
${diagram}

${tryIt(
  'Sign in as an employee of another company',
  `<ol class="steps">
    <li>${switchUserButton('/chapter/brokering', 'Log out and go to the login page')}</li>
    <li>On Acme's login page, click <b>Partner Corp</b> under "Or sign in with".</li>
    <li>Check the address bar: you're on <code>/realms/partner/…</code>, a different realm with its own login page and its own users.
      Log in as <code>pat</code> / <code>pat</code>.</li>
    <li>You're sent back to Acme and into the Guide. Keycloak created a local user <code>pat</code> linked to the partner identity
      (the <i>first broker login</i> flow).</li>
  </ol>
  ${live({ id: 'federation', url: '/lab/federation', render: 'federation', title: 'Identity providers and brokered users in "acme"', auto: true })}
  <p>Look for <code>identity_provider: partner-corp</code> and the <code>partner</code> role in pat's token:</p>
  ${tokenInspector('tokens-broker')}`,
)}

${predict(
  'Pat is logged in. Can pat read <code>/api/invoices</code>?',
  `<p>No. Pat has <code>partner</code>, not <code>accountant</code>. Brokering decides <em>how</em> someone proves who they are. What they may do is
  still decided by Acme's roles and mappers. Check it:</p>
  <div class="btnrow">
    ${action({ label: 'GET /api/me', url: '/lab/call-api', body: { path: '/api/me' }, out: 'broker-api', render: 'api' })}
    ${action({ label: 'GET /api/invoices', url: '/lab/call-api', body: { path: '/api/invoices' }, out: 'broker-api', render: 'api', kind: 'secondary' })}
  </div>
  ${out('broker-api')}`,
)}

${callout('note', 'Brokering vs federation', `<ul>
<li><b>Identity brokering</b>: the user is redirected to the other provider to authenticate (OIDC or SAML). Used for social login, enterprise SSO
with a customer's Entra ID or Okta, and partners.</li>
<li><b>User federation</b>: Keycloak reads users from an existing <b>LDAP or Active Directory</b> and checks passwords against it, behind Keycloak's own login page.
Often the first step when introducing Keycloak into a company with years of AD history.</li>
<li>Either way, apps see one issuer and one token format. When a company acquires another, the new users can be brokered in on day one.</li></ul>`)}

${eventLog()}

${takeaway(`Keycloak can act as an <b>identity hub</b>: it brokers logins from Google, Entra ID, partner IdPs, SAML or LDAP into one consistent set of
users, roles and tokens. Adding a new login source is configuration in Keycloak, not a change to every app.`)}
`,
};

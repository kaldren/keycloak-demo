import { takeaway, callout } from './ui.js';

export default {
  id: 'decide',
  title: 'When (and when not) to use Keycloak',
  lead: 'You have seen what Keycloak does. This chapter turns that into a decision you can defend.',
  body: () => `
<div class="answer-box">
  <div class="kicker">The short answer</div>
  <p>Use Keycloak when <b>several applications</b> need a <b>shared, standards-based login</b> and you <b>want or need to run identity
  yourself</b>: for control, data residency, cost at scale, or deep customisation. It replaces a lot of risky code with configuration,
  but you take on running a security-critical service.</p>
</div>

<div class="compare">
  <div class="col good"><h4>Strong signals for Keycloak</h4><ul>
    <li><b>Several apps and APIs</b> that should share users, SSO and roles (chapters 5–6).</li>
    <li><b>Self-hosting is required or preferred</b>: on-premises, air-gapped, sovereign cloud, regulated sectors, or customers who install your product themselves.</li>
    <li><b>Existing identity to connect</b>: Active Directory/LDAP, plus brokering to Entra ID, Google or partners' SAML/OIDC (chapter 10).</li>
    <li><b>B2B or multi-tenant</b>: per-customer realms or Organizations, with customers bringing their own IdP.</li>
    <li><b>Many users and cost-sensitive</b>: no per-user licence. You pay for infrastructure and people instead.</li>
    <li><b>Off-the-shelf tools need SSO</b>: Grafana, GitLab, Jenkins, Argo CD, Kubernetes, Vault… all speak OIDC or SAML.</li>
    <li><b>You need to customise</b> login steps, branding, token contents, or write Java extensions (SPIs).</li></ul></div>
  <div class="col bad"><h4>Think twice when…</h4><ul>
    <li><b>One app, small team.</b> Your framework's auth (Django, Rails/Devise, ASP.NET Identity, Auth.js…) or a managed service is less to run.</li>
    <li><b>Nobody can operate it.</b> It's a stateful Java service with a database, HA, upgrades, backups, monitoring and security patches. If login is down, everything is down.</li>
    <li><b>Workforce-only, already on Entra ID or Google Workspace.</b> Your directory is already an OIDC/SAML IdP, so a second one adds cost without benefit.</li>
    <li><b>Consumer app wanting polished UX quickly.</b> Managed CIAM products (Auth0, Clerk, Cognito, Firebase/Supabase Auth…) ship hosted UI, SDKs and support.</li>
    <li><b>Mostly per-object permissions</b> ("may edit document 42"). Keycloak's roles won't cover it. You'll want a policy engine (OpenFGA, OPA, Cerbos…) anyway.</li></ul></div>
</div>

<h3>Compare the options</h3>
<div class="scroll">
<table class="grid compare-table">
  <thead><tr><th></th><th>Roll your own</th><th>Framework auth library</th><th>Keycloak</th><th>Managed IdP / CIAM<br><small>Auth0, Okta, Cognito, Clerk…</small></th><th>Workforce directory<br><small>Entra ID, Google Workspace</small></th></tr></thead>
  <tbody>
    <tr><td>SSO across many apps</td><td class="no">no</td><td class="meh">hard</td><td class="yes">yes</td><td class="yes">yes</td><td class="yes">yes (employees)</td></tr>
    <tr><td>OIDC / OAuth 2 / SAML</td><td class="no">you build it</td><td class="meh">client side only</td><td class="yes">full server</td><td class="yes">yes</td><td class="yes">yes</td></tr>
    <tr><td>Where it runs</td><td>your app</td><td>your app</td><td class="yes">your infrastructure</td><td>vendor cloud</td><td>vendor cloud</td></tr>
    <tr><td>Cost model</td><td>engineering time</td><td>free</td><td class="yes">free licence, you pay for ops</td><td class="meh">per active user / tier</td><td>per seat (often already paid)</td></tr>
    <tr><td>Operational burden</td><td class="no">high, risky</td><td class="yes">low</td><td class="meh">medium–high</td><td class="yes">low</td><td class="yes">low</td></tr>
    <tr><td>Customisation</td><td>unlimited</td><td>within the framework</td><td class="yes">very high (flows, themes, SPIs)</td><td class="meh">within the product</td><td class="no">limited</td></tr>
    <tr><td>MFA, lockout, reset, audit</td><td class="no">build all of it</td><td class="meh">some</td><td class="yes">built in</td><td class="yes">built in</td><td class="yes">built in</td></tr>
    <tr><td>Best fit</td><td>almost never</td><td>a single app</td><td>multi-app, self-hosted, B2B, hybrid</td><td>SaaS, consumer, small ops team</td><td>internal employee apps</td></tr>
  </tbody>
</table>
</div>

<h3>Decision helper</h3>
<p>Answer for a real project you have in mind. This is a heuristic that shows its reasons, not a verdict.</p>
<div id="decide" class="decide" data-widget="decide"></div>

<h3>If you adopt it: what this lab skipped</h3>
<p>This lab runs <code>start-dev</code>: HTTP, an embedded H2 database, demo secrets. Production needs:</p>
<ul class="checklist">
  <li><b>Production mode</b> (<code>kc.sh start</code>, optimised build), <b>HTTPS</b>, and a proper <code>hostname</code> behind your reverse proxy.</li>
  <li>A real <b>database</b> (PostgreSQL is the usual choice), with backups and a tested restore.</li>
  <li><b>At least two nodes</b> for availability. Keycloak clusters its caches; user sessions are persisted to the database by default in Keycloak 26.</li>
  <li><b>Configuration as code</b>: realm export/import, the Keycloak Operator on Kubernetes, the Terraform provider, or keycloak-config-cli. No hand-clicked production realms.</li>
  <li><b>Upgrades</b>: releases are frequent and include security fixes, so budget for regular upgrades and read the migration notes.</li>
  <li><b>Observability</b>: health and metrics endpoints, and event listeners that ship login and admin events to your SIEM.</li>
  <li><b>Hardening</b>: short token lifetimes, key rotation, MFA or passkeys for admins, private_key_jwt or mTLS instead of shared client secrets, and a locked-down master realm.</li>
  <li><b>Branding</b>: login and email themes, so users trust the page they type their password into.</li>
</ul>

<h3>What you can now explain</h3>
<ul class="learned">
  <li><a href="/chapter/welcome">Why</a> centralising identity beats per-app login, and what Keycloak is.</li>
  <li><a href="/chapter/concepts">Realms, clients, users, groups, roles</a>, and how redirect-URI allowlists block code theft.</li>
  <li><a href="/chapter/login">The authorization code flow with PKCE</a>, and why the app never sees passwords.</li>
  <li><a href="/chapter/tokens">ID, access and refresh tokens</a>: JWT anatomy, signatures, JWKS.</li>
  <li><a href="/chapter/authorization">The authentication / authorization split</a>: 401 vs 403, roles as a snapshot in the token, forged tokens.</li>
  <li><a href="/chapter/sso">Single sign-on and back-channel single logout</a> across separate apps.</li>
  <li><a href="/chapter/sessions">Revocation</a>: local JWT validation vs introspection, and how to choose.</li>
  <li><a href="/chapter/policies">Security as configuration</a>: MFA, lockout, registration, reset, self-service.</li>
  <li><a href="/chapter/machines">Machine identities</a> with the client credentials grant.</li>
  <li><a href="/chapter/brokering">Brokering and federation</a>: Keycloak as an identity hub.</li>
</ul>

${callout('note', 'Further reading', `<a href="https://www.keycloak.org/documentation" target="_blank" rel="noopener">Keycloak documentation</a> ·
<a href="https://www.keycloak.org/server/configuration-production" target="_blank" rel="noopener">Configuring Keycloak for production</a> ·
<a href="https://openid.net/specs/openid-connect-core-1_0.html" target="_blank" rel="noopener">OpenID Connect Core</a> ·
<a href="https://datatracker.ietf.org/doc/html/rfc9700" target="_blank" rel="noopener">OAuth 2.0 Security Best Current Practice (RFC 9700)</a>`)}

${takeaway(`Keycloak is the right tool when identity is <b>shared infrastructure</b> across many apps and you are willing to <b>operate</b> it.
In exchange you get SSO, standards, brokering and policy-as-configuration without a vendor or per-user fees. If you have one app, or no capacity
to run it, choose something smaller or managed.`)}
`,
};

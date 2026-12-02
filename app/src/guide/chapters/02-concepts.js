import { live, predict, takeaway, tryIt, ext, note } from './ui.js';

export default {
  id: 'concepts',
  title: 'The building blocks',
  lead: 'Keycloak has a small vocabulary. Learn these eight words and the admin console and docs become readable.',
  body: ({ urls }) => `
<div class="defs">
  <div class="def"><dt>Realm</dt><dd>An isolated space with its own users, apps, roles, login page, settings and signing keys. Realms share nothing.
    Here, <code>acme</code> is our company and <code>partner</code> plays another company. <code>master</code> is only for administering Keycloak itself.
    One Keycloak can host many realms, which is how it does multi-tenancy.</dd></div>
  <div class="def"><dt>Client</dt><dd>An application that asks Keycloak to log users in, or to give it a token for itself. The Guide, the Wiki and the
    reporting job are clients. A <b>confidential</b> client runs on a server and can keep a secret. A <b>public</b> client (a single-page or
    mobile app) cannot.</dd></div>
  <div class="def"><dt>User</dt><dd>A person, with credentials (password, OTP device, passkey) and attributes (email, name, custom fields).
    Each machine client also gets a hidden <b>service account</b> user.</dd></div>
  <div class="def"><dt>Role</dt><dd>A named permission label such as <code>accountant</code>. Keycloak <em>assigns</em> roles and puts them in tokens.
    Your API <em>enforces</em> them. <b>Realm roles</b> apply across the realm. <b>Client roles</b> belong to one app.</dd></div>
  <div class="def"><dt>Group</dt><dd>A set of users. Roles given to a group are inherited by its members: everyone in <b>Finance</b> is an
    <code>accountant</code>. You manage people by moving them between groups, not by editing each user.</dd></div>
  <div class="def"><dt>Client scope &amp; mapper</dt><dd>Rules for what goes into a token. In this lab, a mapper adds <code>invoice-api</code> to the
    access token's audience, and role scope mappings make sure each client only receives the roles it needs.</dd></div>
  <div class="def"><dt>Identity provider</dt><dd>Another login system Keycloak trusts: Google, GitHub, Microsoft Entra ID, Okta, or any OIDC/SAML
    server. Here, Partner Corp. This is called <b>identity brokering</b> (chapter 10).</dd></div>
  <div class="def"><dt>Session</dt><dd>Keycloak's record that you are logged in. One SSO session can serve many clients, which is what makes
    single sign-on work (chapter 6).</dd></div>
</div>

${note(`Also good to know, but not used in this lab: <b>User federation</b> (use an existing LDAP or Active Directory as the user store),
<b>Organizations</b> (model B2B customers inside one realm), <b>authentication flows</b> (the configurable steps of a login, e.g. password,
then OTP, then terms), and <b>themes</b> (rebrand every page and email).`)}

${tryIt(
  'Look at the acme realm through the Admin REST API',
  `<p>This panel is read live from Keycloak by the Guide's <code>lab-admin</code> service account. The admin console uses the same
  <code>/admin/realms/acme/…</code> API, so anything you can click there you can also automate.</p>
  ${live({ id: 'realm', url: '/lab/realm', render: 'realm', title: 'Realm "acme", live' })}
  <p>Now open the same things in the ${ext(urls.adminConsole, 'admin console')} (log in as <code>admin</code> / <code>admin</code>):
  <i>Users → alice → Groups / Role mapping</i>, then <i>Clients → guide-app → Settings</i>, and look at <b>Valid redirect URIs</b>.</p>`,
)}

${predict(
  'The Guide\'s only allowed redirect URI is <code>http://localhost:3000/callback</code>. What happens if an attacker sends you a login link that asks Keycloak to send the result to <code>https://evil.example/callback</code>?',
  `<p>Keycloak refuses and shows <i>"Invalid parameter: redirect_uri"</i>. Redirect URIs are an allowlist per client, so an
  authorization code can only be delivered to an address the app's owner registered. Try the malicious link yourself:</p>
  <p><a class="btn danger" target="_blank" rel="noopener" href="${urls.issuer}/protocol/openid-connect/auth?client_id=guide-app&amp;response_type=code&amp;scope=openid&amp;redirect_uri=https%3A%2F%2Fevil.example%2Fcallback">Open the attacker's login link</a></p>`,
)}

${takeaway(`A <b>realm</b> holds <b>users</b> (in <b>groups</b>, with <b>roles</b>) and <b>clients</b> (the apps that trust it).
Keycloak's job is to authenticate users for clients and describe them in tokens. The app's job is to check those tokens and act on the roles.`)}
`,
};

import { analogy, takeaway, note } from './ui.js';

const labMap = `
<svg class="diagram" viewBox="0 0 760 335" role="img" aria-label="Lab architecture">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b"/></marker>
    <marker id="arr-acc" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4f46e5"/></marker>
  </defs>
  <path d="M75,152 C75,6 640,6 640,48" fill="none" stroke="#4f46e5" stroke-width="2" stroke-dasharray="6 5" marker-start="url(#arr-acc)" marker-end="url(#arr-acc)"/>
  <text x="360" y="26" text-anchor="middle" class="lbl acc">front channel: your browser opens Keycloak's login pages</text>

  <rect x="10" y="152" width="130" height="64" rx="10" class="node you"/>
  <text x="75" y="180" text-anchor="middle" class="t">Your browser</text>
  <text x="75" y="198" text-anchor="middle" class="s">(you)</text>

  <line x1="140" y1="172" x2="248" y2="80" stroke="#64748b" stroke-width="1.5" marker-end="url(#arr)"/>
  <line x1="140" y1="184" x2="248" y2="154" stroke="#64748b" stroke-width="1.5" marker-end="url(#arr)"/>

  <rect x="250" y="52" width="170" height="56" rx="10" class="node app"/>
  <text x="335" y="76" text-anchor="middle" class="t">Guide</text>
  <text x="335" y="94" text-anchor="middle" class="s">localhost:3000 · guide-app</text>

  <rect x="250" y="127" width="170" height="56" rx="10" class="node app"/>
  <text x="335" y="151" text-anchor="middle" class="t">Wiki</text>
  <text x="335" y="169" text-anchor="middle" class="s">127.0.0.1:3001 · wiki-app</text>

  <rect x="250" y="202" width="170" height="56" rx="10" class="node api"/>
  <text x="335" y="226" text-anchor="middle" class="t">Invoice API</text>
  <text x="335" y="244" text-anchor="middle" class="s">localhost:4000 · checks tokens</text>

  <rect x="250" y="277" width="170" height="50" rx="10" class="node job"/>
  <text x="335" y="298" text-anchor="middle" class="t">Reporting job</text>
  <text x="335" y="315" text-anchor="middle" class="s">a machine · reporting-job</text>

  <line x1="420" y1="80" x2="528" y2="100" stroke="#64748b" stroke-width="1.5" marker-end="url(#arr)"/>
  <line x1="420" y1="155" x2="528" y2="150" stroke="#64748b" stroke-width="1.5" marker-end="url(#arr)"/>
  <line x1="420" y1="230" x2="528" y2="200" stroke="#64748b" stroke-width="1.5" marker-end="url(#arr)"/>
  <line x1="420" y1="300" x2="528" y2="238" stroke="#64748b" stroke-width="1.5" marker-end="url(#arr)"/>
  <text x="474" y="128" text-anchor="middle" class="lbl" transform="rotate(-8 474 128)">back channel</text>

  <rect x="530" y="48" width="220" height="202" rx="12" class="node kc"/>
  <text x="640" y="72" text-anchor="middle" class="t kc-t">Keycloak · localhost:8080</text>
  <rect x="545" y="84" width="190" height="88" rx="8" class="realm"/>
  <text x="557" y="104" class="t2">realm "acme" (Acme Corp)</text>
  <text x="557" y="122" class="s">users: alice, bob</text>
  <text x="557" y="138" class="s">clients: the 2 apps, the API, the job</text>
  <text x="557" y="154" class="s">roles, groups, login policies</text>
  <rect x="545" y="180" width="190" height="30" rx="8" class="realm alt"/>
  <text x="557" y="200" class="s">realm "partner": another company</text>
  <rect x="545" y="216" width="190" height="26" rx="8" class="realm alt"/>
  <text x="557" y="234" class="s">realm "master": admin console</text>

  <line x1="640" y1="250" x2="640" y2="278" stroke="#64748b" stroke-width="1.5" marker-end="url(#arr)"/>
  <rect x="560" y="280" width="160" height="44" rx="10" class="node mail"/>
  <text x="640" y="300" text-anchor="middle" class="t">Mailpit</text>
  <text x="640" y="316" text-anchor="middle" class="s">localhost:8025 · emails</text>
</svg>`;

export default {
  id: 'welcome',
  title: 'Why Keycloak exists',
  lead: 'Start with the problem Keycloak removes, then meet the lab you will use for the rest of the guide.',
  body: ({ urls }) => `
<h2>The problem: every app re-invents login</h2>
<p>Acme Corp runs four pieces of software: this <b>Guide</b> portal, a <b>Wiki</b>, an <b>Invoice API</b> and a
<b>nightly reporting job</b>. If each one handles identity on its own, each one needs all of this:</p>

<div class="compare">
  <div class="col bad">
    <h4>Without a central identity server</h4>
    <div class="appgrid">
      ${['Guide', 'Wiki', 'Invoice API']
        .map(
          (a) => `<div class="appbox"><b>${a}</b>
            <span class="chip">user table</span><span class="chip">password hashing</span><span class="chip">login form</span>
            <span class="chip">reset emails</span><span class="chip">MFA</span><span class="chip">lockout</span><span class="chip">sessions</span><span class="chip">roles</span></div>`,
        )
        .join('')}
    </div>
    <ul>
      <li>Three copies of security-critical code, each with its own bugs.</li>
      <li>Users juggle three passwords. Off-boarding someone means three deletions, and one gets forgotten.</li>
      <li>"Add MFA" or "let people log in with their Microsoft account" becomes three projects.</li>
      <li>No single place shows who logged in where.</li>
    </ul>
  </div>
  <div class="col good">
    <h4>With Keycloak</h4>
    <div class="appgrid">
      ${['Guide', 'Wiki', 'Invoice API'].map((a) => `<div class="appbox slim"><b>${a}</b><span class="chip ok">trusts Keycloak's tokens</span></div>`).join('')}
    </div>
    <div class="kcbox"><b>Keycloak</b>
      <span class="chip">users &amp; groups</span><span class="chip">login pages</span><span class="chip">MFA &amp; passkeys</span><span class="chip">lockout</span>
      <span class="chip">reset emails</span><span class="chip">SSO sessions</span><span class="chip">roles</span><span class="chip">social / AD login</span><span class="chip">audit log</span></div>
    <ul>
      <li>Apps contain <em>no</em> password code. They send you to Keycloak and get back a signed token.</li>
      <li>One account and one login for every app (<b>single sign-on</b>).</li>
      <li>MFA, lockout and password rules are settings in one place.</li>
      <li>One audit log. Disabling a user in one place locks them out of everything.</li>
    </ul>
  </div>
</div>

<h2>So what is Keycloak?</h2>
<p><b>Keycloak is an open-source identity and access management (IAM) server.</b> Your applications hand it the job of
authenticating people. Keycloak checks who you are, then gives the application signed <b>tokens</b> that say who you are and
what you are allowed to do. It speaks the open standards <b>OpenID Connect</b>, <b>OAuth 2.0</b> and <b>SAML 2.0</b>, so any
framework or product that supports them can use it without Keycloak-specific code.</p>
<p>You run it yourself, as a container or on Kubernetes. It is written in Java on Quarkus, licensed Apache 2.0, and is a
CNCF incubating project that started at Red Hat, which sells a supported build.</p>

<div class="three">
  <div class="card"><div class="card-k">Job 1</div><b>Authenticate people</b><p>Login pages, passwords, MFA, passkeys, "log in with Google or Entra ID", lockout after failed attempts.</p></div>
  <div class="card"><div class="card-k">Job 2</div><b>Hold identity data</b><p>Users, groups, roles and attributes, in its own database or federated from LDAP or Active Directory.</p></div>
  <div class="card"><div class="card-k">Job 3</div><b>Issue tokens</b><p>Package "who is this and what may they do" into signed tokens that apps and APIs can verify on their own.</p></div>
</div>

${analogy(`Think of a hotel. The <b>front desk</b> (Keycloak) checks your passport once and gives you a <b>key card</b> (a token)
that encodes which doors you may open and until when. The <b>doors</b> (apps and APIs) never see your passport. They only check
that the card is genuine and not expired. The analogy comes back later: what happens when the desk cancels a card, but a
door doesn't phone the desk to ask?`)}

<h2>The lab you are using</h2>
<p>Everything runs as containers in OrbStack, started with one <code>docker compose up</code>:</p>
${labMap}
<table class="grid">
  <thead><tr><th>Container</th><th>URL</th><th>What it is</th><th>To Keycloak it is…</th></tr></thead>
  <tbody>
    <tr><td><b>Keycloak</b></td><td><a href="${urls.keycloak}" target="_blank" rel="noopener">localhost:8080</a></td><td>The identity server, with the realms <code>acme</code> and <code>partner</code></td><td>-</td></tr>
    <tr><td><b>Guide</b></td><td>localhost:3000</td><td>This app. It is protected by Keycloak too.</td><td>client <code>guide-app</code></td></tr>
    <tr><td><b>Wiki</b></td><td><a href="${urls.wiki}" target="_blank" rel="noopener">127.0.0.1:3001</a></td><td>A second app, used to show single sign-on</td><td>client <code>wiki-app</code></td></tr>
    <tr><td><b>Invoice API</b></td><td>localhost:4000</td><td>A REST API that only accepts valid tokens</td><td>a resource server (audience <code>invoice-api</code>)</td></tr>
    <tr><td><b>Reporting job</b></td><td>runs inside the Guide container</td><td>A machine that calls the API with no human involved</td><td>client <code>reporting-job</code> (service account)</td></tr>
    <tr><td><b>Mailpit</b></td><td><a href="${urls.mailpit}" target="_blank" rel="noopener">localhost:8025</a></td><td>Catches every email Keycloak sends</td><td>its SMTP server</td></tr>
  </tbody>
</table>

<h3>Accounts</h3>
<table class="grid">
  <thead><tr><th>Login</th><th>Who</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>alice</code> / <code>alice</code></td><td>Alice Anderson, Acme employee</td><td>In the <b>Finance</b> group, so she has the <code>accountant</code> role</td></tr>
    <tr><td><code>bob</code> / <code>bob</code></td><td>Bob Brown, Acme employee</td><td>Only <code>employee</code>. You will change his permissions later.</td></tr>
    <tr><td><code>pat</code> / <code>pat</code></td><td>Pat Parker, works at Partner Corp</td><td>Exists only in the <code>partner</code> realm, which plays an external company</td></tr>
    <tr><td><code>admin</code> / <code>admin</code></td><td>Keycloak administrator</td><td>For the <a href="${urls.adminConsole}" target="_blank" rel="noopener">admin console</a> (master realm)</td></tr>
  </tbody>
</table>

${note(`<b>How to use this guide:</b> go through the chapters in order. Each one explains a concept, then has <b>Try it</b>
panels that do real things against the running Keycloak. <b>Predict</b> boxes ask you to guess the outcome before you click,
which is how the lessons stick. The <b>event log</b> at the bottom of many chapters is Keycloak's own audit trail, so you can see
what it recorded. If you get into a strange state, use <i>Reset lab state</i> in the sidebar.`)}

${takeaway(`Keycloak moves authentication, identity data and permission assignment out of your applications into one
dedicated, standards-based server. Apps stop handling passwords and start trusting signed tokens.`)}
`,
};

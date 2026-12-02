import { action, out, predict, takeaway, tryIt, eventLog, callout } from './ui.js';

export default {
  id: 'machines',
  title: 'Machine-to-machine access',
  lead: 'Not every caller is a person. Batch jobs, microservices and CI pipelines need identities too, and Keycloak gives them the same kind of token.',
  body: () => `
<p>The <b>client credentials grant</b> is OAuth's flow for machines: no browser, no user, no redirect. The <code>reporting-job</code>
client authenticates with its own credentials and receives an access token for its <b>service account</b>. In Keycloak, the job was
given the <code>accountant</code> role, exactly like a person would be.</p>
<pre class="code">POST ${'{token_endpoint}'}
grant_type=client_credentials&amp;client_id=reporting-job&amp;client_secret=…</pre>

${predict(
  'Will the job receive an ID token? A refresh token?',
  `<p>Neither. An ID token describes a <em>person</em> who logged in, and there is none. A refresh token isn't needed: the job already holds
  its credentials, so it simply asks again when the token expires. There's also no <code>sid</code> and no SSO session.</p>`,
)}

${tryIt(
  'Run the nightly reporting job',
  `${action({ label: 'Run reporting job', url: '/lab/m2m', out: 'm2m-out', render: 'm2m' })}
  ${out('m2m-out')}`,
)}

<table class="grid">
  <thead><tr><th></th><th>Alice's access token</th><th>The job's access token</th></tr></thead>
  <tbody>
    <tr><td>Obtained via</td><td>authorization code flow (a browser and a password)</td><td>client credentials (a secret, server to server)</td></tr>
    <tr><td><code>preferred_username</code></td><td><code>alice</code></td><td><code>service-account-reporting-job</code></td></tr>
    <tr><td><code>sid</code> (session)</td><td>yes</td><td>none</td></tr>
    <tr><td>Refresh token</td><td>yes</td><td>no</td></tr>
    <tr><td>How the API checks it</td><td colspan="2" class="center">exactly the same code: signature, issuer, audience, expiry, role</td></tr>
  </tbody>
</table>

${callout('note', 'Production notes', `<ul>
<li>Shared client secrets are the weakest option. Keycloak also supports <b>signed JWT client authentication</b> (private_key_jwt with a key pair)
and <b>mutual TLS</b> client certificates, which avoid sending a reusable secret.</li>
<li>When service A must call service B <em>on behalf of a user</em>, use <b>token exchange</b> (RFC 8693) rather than passing the user's token along unchanged.</li>
<li>Disabling the client in Keycloak cuts the job off everywhere at once.</li></ul>`)}

${eventLog()}

${takeaway(`Keycloak issues identities to machines as well as people. Services get tokens with the same format, the same roles model and the same
audit trail, so one API authorization code path covers both.`)}
`,
};

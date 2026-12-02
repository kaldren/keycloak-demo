import { live, loginButton, predict, takeaway, tryIt, eventLog, steps, callout } from './ui.js';

export default {
  id: 'sso',
  title: 'Single sign-on and single logout',
  lead: 'Log in once and every app in the realm knows you. Log out once and every app forgets you. This is the feature users notice most.',
  body: ({ loggedIn, urls }) => `
<h3>How it works</h3>
<p>When you logged in, Keycloak set its <b>own</b> session cookie on its own address (<code>localhost:8080</code>). Every app
redirects you to that same address to log in. So when a second app sends you there, Keycloak sees the cookie, skips the password
page, and hands that app a fresh code. Each app still runs the full flow from chapter 3. It just never needs to show a login page.</p>
<p>The Wiki deliberately runs on <code>127.0.0.1:3001</code>, a different host name from the Guide's <code>localhost:3000</code>.
The browser keeps their cookies completely separate, so the Wiki has no way to "borrow" the Guide's login.</p>

${tryIt(
  'Get into a second app without a password',
  `${steps([
    loggedIn ? 'You are logged into the Guide. ✔' : `${loginButton('/chapter/sso')} to the Guide first (alice / alice).`,
    `Open the <a href="${urls.wiki}" target="_blank" rel="noopener"><b>Acme Wiki</b></a> in a new tab and click <i>Sign in with Acme SSO</i>.`,
    'You land in the Wiki logged in. No password page.',
    'Compare the Wiki\'s <code>sid</code> and <code>auth_time</code> with yours below. They are identical: one Keycloak session, two apps.',
  ])}
  ${live({ id: 'me-sso', url: '/lab/me', render: 'ssoIdentity', title: 'This Guide\'s view of your session', auto: true })}
  ${live({ id: 'sessions', url: '/lab/sessions', render: 'sessions', title: 'Keycloak\'s view: your sessions and the apps attached to them', auto: true })}
  <p class="small">After visiting the Wiki, click ↻: one session now lists <b>two clients</b>, <code>guide-app</code> and <code>wiki-app</code>.</p>`,
)}

${predict(
  'Now click <i>Log out (everywhere)</i> in the Wiki. The Guide is a separate app with its own session cookie. Will it notice?',
  `<p>Yes. The Wiki sends you to Keycloak's logout endpoint, which ends the SSO session. Keycloak then calls each client's
  <b>back-channel logout URL</b> directly, server to server (<code>http://guide:3000/backchannel-logout</code>), with a signed
  <code>logout_token</code> naming the session (<code>sid</code>). The Guide verifies it and drops its local session.
  Come back to this tab: the top bar says you were logged out. The message the Guide received:</p>
  ${live({ id: 'inbox', url: '/lab/inbox', render: 'inbox', title: 'Back-channel logout messages received by the Guide', auto: true })}`,
)}

${callout('note', 'Why back channel?', `The older <b>front-channel</b> logout loads each app's logout page in hidden iframes in your browser. Browsers now
block the third-party cookies that needs, so it fails silently. Back-channel logout doesn't involve the browser at all. The catch: Keycloak must be
able to reach every app over the network.`)}

${eventLog()}

${takeaway(`SSO is a side effect of centralising login: every app delegates to the same Keycloak, and Keycloak remembers you with one session.
One login reaches every app, and one logout (with back-channel notifications) reaches every app. Without a central identity server you can't build this.`)}
`,
};

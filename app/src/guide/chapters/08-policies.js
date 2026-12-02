import { live, predict, switchUserButton, takeaway, tryIt, eventLog, ext, callout } from './ui.js';

export default {
  id: 'policies',
  title: 'Security policies without code',
  lead: 'Because login happens inside Keycloak, security features are settings. Switch them on here, and the Guide, the Wiki and the API pick them up without a single code change.',
  body: ({ urls }) => `
<p>Everything in the panel below writes to Keycloak's Admin REST API. Your three apps contain <b>no code at all</b> for any of these
features: no MFA library, no email sending, no lockout counter, no registration form.</p>

${tryIt('The control panel', live({ id: 'policies', url: '/lab/policies', render: 'policies', title: 'Realm "acme": login policies, live' }))}

<h3>Experiments</h3>
<div class="exp">
  <h4>A · Self-registration and password reset</h4>
  <p>Switch on <b>User registration</b> and <b>Forgot password</b>, then look at the login page:
  <a class="btn secondary" href="/login?prompt=login&amp;return=%2Fchapter%2Fpolicies">Show the login page</a>.
  It now has a <i>Register</i> link and a <i>Forgot password?</i> link. Request a reset for <code>bob</code> and open
  ${ext(urls.mailpit, 'Mailpit')} to read the email Keycloak sent.</p>
</div>
<div class="exp">
  <h4>B · Two-factor authentication for one user</h4>
  ${predict(
    'Click <i>Require 2FA setup</i> for bob, then log in as bob. Which app has to change for bob to use 2FA?',
    `<p>None. Keycloak adds a step to bob's next login: a QR code to scan with any authenticator app (Google Authenticator,
    Microsoft Authenticator, 1Password, FreeOTP, …), then the 6-digit code. Every later login asks for a code. The apps still just receive tokens.
    No authenticator app at hand? Use <i>Require password change</i> instead: same mechanism, no phone needed.</p>`,
  )}
  <p>${switchUserButton('/chapter/policies', 'Switch user → log in as bob')}</p>
  <p class="small">In real deployments you'd require OTP or passkeys for everyone, or only for some clients or roles, using <b>authentication flows</b>.
  Users can also enrol it themselves in the ${ext(urls.accountConsole, 'account console')}.</p>
</div>
<div class="exp">
  <h4>C · Brute-force protection</h4>
  <p>The realm locks an account for 60 s after 3 failed passwords. Log out, then type a wrong password for <code>bob</code> three times.
  Refresh the panel: bob is locked, and even the right password is refused until the lock expires or you unlock him here. The event log shows
  <code>LOGIN_ERROR</code> and <code>USER_DISABLED_BY_TEMPORARY_LOCKOUT</code>.</p>
</div>
<div class="exp">
  <h4>D · Self-service</h4>
  <p>Open the ${ext(urls.accountConsole, 'account console')} as alice: change your password, set up 2FA, see your devices and sessions,
  and sign out other sessions. You'd otherwise build all of these screens yourself.</p>
</div>

${callout('note', 'Other settings that need no code', `password policies (length, history, breached-password checks via an extension), passkeys / WebAuthn,
required email verification, terms and conditions, custom login steps, account linking, consent screens, and themes that rebrand every
login page and email.`)}

${eventLog('events', 'Keycloak event log: user events and ADMIN_ events (your changes are audited too)')}

${takeaway(`Centralised login turns security work into configuration. MFA, lockout, self-registration, password reset and
self-service come with Keycloak, and you change them in one place for every app, instantly. This is often the strongest argument for Keycloak.`)}
`,
};

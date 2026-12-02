// Client side of the guide: the top bar, the "Try it" buttons and the live panels.
// Every value that came from a token or from Keycloak goes through esc() before it touches the DOM.

(() => {
  const LAB = window.LAB;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB');
  const nowSec = () => Date.now() / 1000;
  const dur = (s) => {
    s = Math.round(Math.abs(s));
    return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
  };
  const rel = (epochSec) => (epochSec > nowSec() ? `in ${dur(epochSec - nowSec())}` : `${dur(nowSec() - epochSec)} ago`);

  /* ------------------------------------------------------------ JSON view */
  function jsonHtml(value) {
    const text = esc(JSON.stringify(value, null, 2));
    return text
      .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="k">$1</span>$2')
      .replace(/:\s(&quot;.*?&quot;)/g, ': <span class="str">$1</span>')
      .replace(/:\s(-?\d+(\.\d+)?)/g, ': <span class="num">$1</span>')
      .replace(/:\s(true|false|null)/g, ': <span class="lit">$1</span>');
  }
  const json = (value) => `<pre class="json">${jsonHtml(value)}</pre>`;
  const fold = (title, inner, open = false) => `<details class="fold"${open ? ' open' : ''}><summary>${title}</summary>${inner}</details>`;
  const pill = (status) => `<span class="pill s${String(status)[0]}">${esc(status)}</span>`;
  const errorBox = (msg) => `<div class="callout warn">${esc(msg)}</div>`;

  /* ------------------------------------------------------------ glossary */
  const CLAIMS = {
    iss: 'Issuer: the realm that created and signed this token.',
    sub: 'Subject: the stable unique id of the user or service account. Use this, not the username, as your foreign key.',
    aud: 'Audience: who the token is meant for. A service must reject tokens not addressed to it.',
    exp: 'Expiry. After this moment the token must be rejected.',
    iat: 'Issued at.',
    auth_time: 'When the user last really authenticated (typed a password). Unchanged by SSO logins and refreshes.',
    jti: 'Unique id of this particular token.',
    typ: 'Keycloak\'s token type: ID, Bearer (access token), Refresh or Logout.',
    azp: 'Authorized party: the client this token was issued to.',
    sid: 'Keycloak SSO session id. Shared by every app in the same login session.',
    session_state: 'Older name for the session id.',
    nonce: 'Echo of the random nonce the app sent at login (replay protection).',
    at_hash: 'Hash of the access token, binding this ID token to it.',
    acr: 'Authentication context class: how strong the login was. 1 = normal login, 0 = SSO cookie reuse. Can drive step-up MFA.',
    scope: 'OAuth scopes granted to the client.',
    realm_access: 'Realm roles, limited to the ones this client is allowed to see. This is what the API authorizes on.',
    resource_access: 'Client roles, grouped by client.',
    'allowed-origins': 'Browser origins allowed to use this token (CORS).',
    email_verified: 'Has the user proven they own this email address?',
    name: 'Full name, from the profile scope.',
    preferred_username: 'Username. Display it, but don\'t use it as an id: it can change.',
    given_name: 'First name.',
    family_name: 'Last name.',
    email: 'Email address, from the email scope.',
    identity_provider: 'Which external identity provider the user came through (added by a mapper in this lab).',
    client_id: 'The client that requested this token (service-account tokens).',
    events: 'The event a logout token announces.',
  };
  const TIME_CLAIMS = new Set(['exp', 'iat', 'auth_time', 'nbf']);

  function claimsTable(payload) {
    const rows = Object.entries(payload).map(([k, v]) => {
      let shown;
      if (TIME_CLAIMS.has(k) && typeof v === 'number') shown = `<code>${v}</code> <span class="muted">= ${clock(v * 1000)} (${rel(v)})</span>`;
      else if (typeof v === 'object') shown = `<code>${esc(JSON.stringify(v))}</code>`;
      else shown = `<code>${esc(v)}</code>`;
      return `<tr><td class="claim"><code>${esc(k)}</code></td><td>${shown}</td><td class="muted small">${esc(CLAIMS[k] ?? '')}</td></tr>`;
    });
    return `<table class="claims"><tbody>${rows.join('')}</tbody></table>`;
  }

  /* ------------------------------------------------------------ renderers */
  let tokenTab = 'access';
  const R = {};

  R.json = (d) => json(d);

  R.message = (d) => {
    if (d.error) return errorBox(d.error);
    if (d.done) return `<div class="callout ok"><ul>${d.done.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    return `<div class="callout ok">${esc(d.message ?? 'Done.')}</div>`;
  };

  R.toast = (d) => {
    toast(d.error ?? d.message ?? 'Done.', Boolean(d.error));
    return null;
  };

  const notLoggedIn = (me) =>
    `<div class="muted">Not logged in.${
      me?.ended ? ` <b>${esc(me.ended.reason)}</b>` : ''
    } <a href="/login?return=${encodeURIComponent(location.pathname)}">Log in</a></div>`;

  R.tokens = (me) => {
    if (!me.tokens) return notLoggedIn(me);
    const tabs = [
      ['id', 'ID token', me.tokens.id],
      ['access', 'Access token', me.tokens.access],
      ['refresh', 'Refresh token', me.tokens.refresh],
    ];
    const current = tabs.find((t) => t[0] === tokenTab) ?? tabs[1];
    const t = current[2];
    const exp = t.payload?.exp;
    const notes = {
      id: 'Audience is <code>guide-app</code>: this token is for the Guide itself, to learn who logged in.',
      access: 'Audience includes <code>invoice-api</code> (added by a mapper), so the API will accept it. It carries your roles.',
      refresh: 'Signed with a secret key only Keycloak has (HS512 here), so only Keycloak can check it. Apps should treat it as opaque and just send it back to Keycloak.',
    };
    return `<div class="tabs">${tabs
      .map(([k, label]) => `<button class="tab${k === current[0] ? ' on' : ''}" data-tokentab="${k}">${label}</button>`)
      .join('')}</div>
      <p class="small">${notes[current[0]]} ${exp ? `<b>${exp > nowSec() ? 'Expires' : 'Expired'} ${rel(exp)}</b>.` : ''}</p>
      <div class="jwt-parts"><div><div class="label">Header</div>${json(t.header)}</div></div>
      <div class="label">Payload (claims)</div>
      ${claimsTable(t.payload)}
      ${fold('Raw token <span class="muted">(what actually travels)</span>', `<div class="raw"><textarea readonly rows="4">${esc(t.raw)}</textarea><button class="btn small secondary" data-copy="${esc(t.raw)}">copy</button></div>`)}`;
  };

  const TRACE_NOTES = {
    authorize: 'The Guide builds a URL to Keycloak\'s authorization endpoint and redirects your browser there. Everything here is visible in the address bar, so it contains nothing secret: only a hash of the PKCE verifier.',
    authenticate: 'You typed your credentials into a page served by Keycloak. The Guide was not involved and never saw your password.',
    'authenticate-sso': 'Keycloak already had a session for this browser (its cookie on localhost:8080), so it skipped the login page. That is single sign-on.',
    callback: 'Keycloak redirects back to the registered redirect_uri. The code is useless on its own: it is single-use, short-lived, and needs the PKCE verifier and the client secret.',
    token: 'Server to server: the Guide proves who it is (client secret) and that it started this login (code_verifier). Keycloak answers with three tokens.',
    verify: 'The Guide never trusts an unverified token: it checks the signature against Keycloak\'s public key (JWKS), and the issuer, audience, nonce and expiry.',
  };
  const PARAM_NOTES = {
    client_id: 'which app is asking',
    redirect_uri: 'where to send the result; must be registered for this client',
    response_type: '"code": the authorization code flow',
    scope: '"openid" makes it OIDC; profile and email ask for those claims',
    state: 'random; the Guide checks it comes back unchanged (anti-CSRF)',
    nonce: 'random; Keycloak copies it into the ID token (anti-replay)',
    code_challenge: 'SHA-256 of a secret code_verifier the Guide keeps (PKCE)',
    code_challenge_method: 'S256 = SHA-256',
    prompt: '"login" forces the password page even with an SSO session',
    kc_idp_hint: 'Keycloak extension: go straight to this identity provider',
  };

  R.trace = (d) => {
    if (!d.trace?.length) return '<div class="muted">No login recorded yet in this browser session. Log in above and come back.</div>';
    return `<ol class="trace">${d.trace
      .map((step, i) => {
        let detail = json(step.detail);
        if (step.id === 'authorize') {
          detail = `<div class="small mono">${esc(step.detail.endpoint)}?</div><table class="grid compact params"><tbody>${Object.entries(step.detail.params)
            .map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td><code class="wrap">${esc(v)}</code></td><td class="muted small">${esc(PARAM_NOTES[k] ?? '')}</td></tr>`)
            .join('')}</tbody></table>`;
        }
        return `<li class="trace-step ${esc(step.id)}"><div class="trace-n">${i + 1}</div><div class="trace-body">
          <div class="trace-actors">${esc(step.from)} → ${esc(step.to)}</div>
          <div class="trace-title">${esc(step.title)}</div>
          <p class="small">${esc(TRACE_NOTES[step.id] ?? '')}</p>
          ${fold('Details', detail, step.id === 'authorize')}
        </div></li>`;
      })
      .join('')}</ol>`;
  };

  R.replay = (d) => {
    if (d.error && !('accepted' in d)) return errorBox(d.error);
    if (d.accepted) return errorBox(d.note);
    const after = d.afterwards
      ? d.afterwards.refreshed
        ? '<p>The Guide then refreshed its tokens without trouble.</p>'
        : `<div class="callout warn"><b>Keycloak also revoked the tokens this code had produced.</b> A replayed code suggests it was stolen,
           so Keycloak removes the Guide from your session, as the OAuth spec recommends. The Guide just tried to refresh and got
           <code>${esc(d.afterwards.error)}</code>, so you are logged out of the Guide. Your Keycloak SSO session still exists:
           <a href="/login?return=%2Fchapter%2Flogin">log in again</a> and no password is needed.</div>`
      : '';
    return `<div class="callout ok"><b>Keycloak refused:</b> <code>${esc(d.error)}</code>, "${esc(d.description)}".
      An authorization code works exactly once. The event log now shows a <code>CODE_TO_TOKEN_ERROR</code>.</div>
      ${after}
      ${fold('The rejected token request', json(d.trace))}`;
  };

  R.refresh = (d) => {
    if (d.error && !d.trace) return errorBox(d.error);
    if (d.error) return `${errorBox(`Refresh failed: ${d.error}`)}${fold('Request', json(d.trace))}`;
    const added = d.rolesAfter.filter((r) => !d.rolesBefore.includes(r));
    const removed = d.rolesBefore.filter((r) => !d.rolesAfter.includes(r));
    const roleChange =
      added.length || removed.length
        ? `<b>Roles changed:</b> ${added.map((r) => `<span class="chip ok">+ ${esc(r)}</span>`).join(' ')} ${removed.map((r) => `<span class="chip bad">− ${esc(r)}</span>`).join(' ')}`
        : `Roles unchanged: ${d.rolesAfter.map((r) => `<span class="chip">${esc(r)}</span>`).join(' ')}`;
    return `<div class="callout ok">New tokens at ${clock(d.at)} (${esc(d.why)}).<br>
      <code>jti</code> ${esc(d.jtiBefore?.slice(0, 18))}… → <b>${esc(d.jtiAfter?.slice(0, 18))}…</b><br>${roleChange}</div>
      ${fold('The refresh request (back channel)', json(d.trace))}`;
  };

  R.api = (d) => {
    if (d.error && !d.body) return errorBox(d.error);
    const b = d.body ?? {};
    const dec = b.decision ?? { checks: [] };
    const hdrs = Object.entries(d.request.headers)
      .map(([k, v]) => `<div>${esc(k)}: ${esc(v)}</div>`)
      .join('');
    const tamper = d.tampered
      ? `<div class="callout warn"><b>Forged token sent.</b> Changed <code>exp</code> ${clock(d.tampered.before.exp * 1000)} → ${clock(d.tampered.after.exp * 1000)} (+24 h)
         and roles <code>${esc(d.tampered.before.roles.join(', '))}</code> → <code>${esc(d.tampered.after.roles.join(', '))}</code>, but kept Keycloak's original signature.</div>`
      : '';
    let data = '';
    if (b.invoices) {
      data = `<table class="grid compact"><thead><tr><th>Invoice</th><th>Customer</th><th>Amount</th><th>Status</th></tr></thead><tbody>${b.invoices
        .map((i) => `<tr><td>${esc(i.id)}</td><td>${esc(i.customer)}</td><td>${esc(i.amount)} ${esc(i.currency)}</td><td>${esc(i.status)}</td></tr>`)
        .join('')}</tbody></table>`;
    } else if (b.caller) data = json(b.caller);
    return `<div class="api-result">
      <div class="req mono"><b>GET</b> ${esc(d.request.url)}${hdrs ? `<div class="hdrs">${hdrs}</div>` : ''}</div>
      ${tamper}
      <div class="resp">${pill(d.status)} <b>${esc(b.message ?? b.error ?? '')}</b></div>
      <div class="decision">
        <div class="small muted">How the API decided: mode <b>${dec.mode === 'introspect' ? 'introspection' : 'local JWT check'}</b> ·
          calls to Keycloak: <b>${esc(dec.keycloakCalls)}</b> · decided in <b>${esc(dec.ms)} ms</b></div>
        <ul class="checks">${dec.checks
          .map((c) => `<li class="${c.ok ? 'ok' : 'bad'}"><span class="mark">${c.ok ? '✓' : '✗'}</span> ${esc(c.name)} <span class="muted small">${esc(c.detail ?? '')}</span></li>`)
          .join('')}</ul>
      </div>
      ${data}
    </div>`;
  };

  R.realm = (d) => {
    if (d.error) return errorBox(d.error);
    return `<div class="realm-grid">
      <div><div class="label">Users</div><table class="grid compact"><thead><tr><th>user</th><th>groups</th><th>effective realm roles</th></tr></thead><tbody>${d.users
        .map(
          (u) => `<tr><td><b>${esc(u.username)}</b><div class="muted small">${esc(u.name)}${u.linkedIdentities.length ? ` · via ${esc(u.linkedIdentities[0].provider)}` : ''}</div></td>
          <td>${u.groups.map((g) => `<span class="chip">${esc(g)}</span>`).join(' ') || '<span class="muted">–</span>'}</td>
          <td>${u.roles.map((r) => `<span class="chip acc">${esc(r)}</span>`).join(' ')}</td></tr>`,
        )
        .join('')}</tbody></table></div>
      <div><div class="label">Groups → roles they grant</div><table class="grid compact"><tbody>${d.groups
        .map((g) => `<tr><td><b>${esc(g.name)}</b></td><td>${g.realmRoles.map((r) => `<span class="chip acc">${esc(r)}</span>`).join(' ')}</td></tr>`)
        .join('')}</tbody></table>
      <div class="label">Realm roles</div><table class="grid compact"><tbody>${d.roles
        .map((r) => `<tr><td><code>${esc(r.name)}</code></td><td class="muted small">${esc(r.description ?? '')}</td></tr>`)
        .join('')}</tbody></table></div>
      <div class="span2"><div class="label">Clients (apps that trust this realm)</div><table class="grid compact"><thead><tr><th>clientId</th><th>type</th><th>flows</th><th>redirect URIs</th></tr></thead><tbody>${d.clients
        .map(
          (c) => `<tr><td><b>${esc(c.clientId)}</b><div class="muted small">${esc(c.name)}</div></td><td>${esc(c.type)}</td>
            <td>${c.flows.map((f) => `<span class="chip">${esc(f)}</span>`).join(' ') || '<span class="muted small">none (only checks tokens)</span>'}</td>
            <td class="small mono">${c.redirectUris.map(esc).join('<br>') || '–'}</td></tr>`,
        )
        .join('')}</tbody></table></div>
      <div class="span2"><div class="label">Identity providers</div>${d.identityProviders
        .map((i) => `<span class="chip">${esc(i.displayName)} (${esc(i.type)}) → ${esc(i.issuer)}</span>`)
        .join(' ')}</div>
    </div>`;
  };

  const EVENT_NOTES = {
    LOGIN: 'user authenticated',
    LOGIN_ERROR: 'failed login',
    CODE_TO_TOKEN: 'app traded a code for tokens',
    CODE_TO_TOKEN_ERROR: 'code rejected',
    REFRESH_TOKEN: 'access token renewed',
    REFRESH_TOKEN_ERROR: 'refresh refused',
    LOGOUT: 'session ended',
    CLIENT_LOGIN: 'a machine got a token',
    INTROSPECT_TOKEN: 'an API asked if a token is active',
    IDENTITY_PROVIDER_LOGIN: 'login via external IdP',
    IDENTITY_PROVIDER_FIRST_LOGIN: 'first login via external IdP',
    REGISTER: 'self-registration',
    SEND_RESET_PASSWORD: 'reset email sent',
    UPDATE_PASSWORD: 'password changed',
    UPDATE_CREDENTIAL: 'credential set up',
    UPDATE_TOTP: 'authenticator set up',
    USER_DISABLED_BY_TEMPORARY_LOCKOUT: 'brute-force lockout',
    USER_SESSION_DELETED: 'session deleted',
  };

  R.events = (d) => {
    if (d.error) return errorBox(d.error);
    if (!d.events.length) return '<div class="muted">No events yet.</div>';
    return `<table class="events"><tbody>${d.events
      .map((e) => {
        const cls = e.error || e.type.endsWith('_ERROR') || e.type.includes('LOCKOUT') ? 'bad' : e.kind === 'admin' ? 'admin' : 'ok';
        const details =
          e.kind === 'admin'
            ? `${esc(e.details.resource)} ${esc(e.details.path)}`
            : [e.error && `error=${e.error}`, e.details.auth_method && `auth=${e.details.auth_method}`, e.details.identity_provider && `idp=${e.details.identity_provider}`, e.details.grant_type && `grant=${e.details.grant_type}`, e.details.redirect_uri && `→ ${e.details.redirect_uri}`]
                .filter(Boolean)
                .map(esc)
                .join(' · ');
        return `<tr class="${cls}"><td class="mono small">${clock(e.time)}</td><td><span class="ev ${cls}">${esc(e.type)}</span><div class="muted small">${esc(EVENT_NOTES[e.type] ?? '')}</div></td>
          <td>${esc(e.user ?? '')}</td><td class="mono small">${esc(e.client ?? '')}</td><td class="small muted">${details}</td></tr>`;
      })
      .join('')}</tbody></table>`;
  };

  R.sessions = (d) => {
    if (d.error) return errorBox(d.error);
    if (!d.username) return '<div class="muted">Log in to see your Keycloak sessions.</div>';
    if (!d.sessions.length) return `<div class="muted">Keycloak has <b>no</b> active session for ${esc(d.username)}.</div>`;
    return `<table class="grid compact"><thead><tr><th>session id</th><th>started</th><th>last activity</th><th>apps (clients) in this session</th></tr></thead><tbody>${d.sessions
      .map(
        (s) => `<tr><td class="mono small">${esc(s.id.slice(0, 13))}…${s.id === d.currentSid ? ' <span class="chip acc">this one</span>' : ''}</td>
          <td>${clock(s.start)}</td><td>${clock(s.lastAccess)}</td><td>${s.clients.map((c) => `<span class="chip ok">${esc(c)}</span>`).join(' ')}</td></tr>`,
      )
      .join('')}</tbody></table>`;
  };

  R.ssoIdentity = (me) => {
    if (!me.tokens) return notLoggedIn(me);
    const id = me.tokens.id.payload;
    return `<table class="grid compact"><tbody>
      <tr><td>user</td><td><b>${esc(id.preferred_username)}</b></td></tr>
      <tr><td><code>sid</code> (Keycloak session)</td><td class="mono">${esc(id.sid)}</td></tr>
      <tr><td><code>auth_time</code> (last password entry)</td><td>${clock(id.auth_time * 1000)}</td></tr>
      <tr><td>this Guide login</td><td>${me.loginInfo ? `${clock(me.loginInfo.startedAt)}${me.loginInfo.sso ? ' <span class="chip ok">via SSO, no password</span>' : ''}` : '–'}</td></tr>
    </tbody></table>`;
  };

  R.inbox = (d) => {
    if (!d.messages.length) return '<div class="muted">Nothing received yet. Log out in the Wiki (or end your session in chapter 7), then click ↻.</div>';
    return d.messages
      .map((m) =>
        m.ok
          ? `<div class="inbox-item"><b>${clock(m.at)}</b>: valid logout token for session <code>${esc(m.claims.sid ?? '–')}</code>; ended ${esc(m.matched)} Guide session(s).
             ${fold('Decoded logout_token', json({ header: m.header, payload: m.claims }))}</div>`
          : `<div class="inbox-item bad"><b>${clock(m.at)}</b>: rejected: ${esc(m.error)}</div>`,
      )
      .join('');
  };

  R.endSessions = (d) => {
    if (d.error) return errorBox(d.error);
    return `<div class="callout ok">Keycloak ended your sessions. ${
      d.viaBackchannel
        ? 'It called the Guide\'s <code>/backchannel-logout</code> right away, so the Guide logged you out too (see the top bar).'
        : 'No back-channel call arrived in time, so the Guide ended its own session.'
    } The Guide kept your last access token for the next step.</div>`;
  };

  R.policies = (d) => {
    if (d.error) return errorBox(d.error);
    const LABELS = {
      registrationAllowed: ['User registration', 'Adds a "Register" link to the login page'],
      resetPasswordAllowed: ['Forgot password', 'Reset by email (look in Mailpit)'],
      rememberMe: ['Remember me', 'Checkbox that keeps the SSO session across browser restarts'],
    };
    const flags = Object.entries(d.flags)
      .map(
        ([k, v]) => `<label class="switch"><input type="checkbox" data-flag="${k}"${v ? ' checked' : ''}><span class="slider"></span>
          <span><b>${LABELS[k][0]}</b><span class="muted small"> · ${LABELS[k][1]}</span></span></label>`,
      )
      .join('');
    const people = d.people
      .map((p) => {
        const add = (a) => JSON.stringify({ username: p.username, actions: [...new Set([...p.requiredActions, a])] });
        return `<div class="person"><div class="person-head"><b>${esc(p.username)}</b>
          ${p.lockout.disabled ? '<span class="chip bad">LOCKED (brute force)</span>' : p.lockout.failures ? `<span class="chip warn">${esc(p.lockout.failures)} failed attempt(s)</span>` : '<span class="chip ok">not locked</span>'}</div>
          <div class="small">Credentials: ${p.credentials.map((c) => `<span class="chip">${esc(c)}</span>`).join(' ')}</div>
          <div class="small">Required at next login: ${p.requiredActions.map((a) => `<span class="chip warn">${esc(a)}</span>`).join(' ') || '<span class="muted">nothing</span>'}</div>
          <div class="btnrow">
            <button class="btn small" data-action="/lab/required-actions" data-body='${esc(add('CONFIGURE_TOTP'))}' data-render="toast">Require 2FA setup</button>
            <button class="btn small secondary" data-action="/lab/required-actions" data-body='${esc(add('UPDATE_PASSWORD'))}' data-render="toast">Require password change</button>
            ${p.requiredActions.length ? `<button class="btn small secondary" data-action="/lab/required-actions" data-body='${esc(JSON.stringify({ username: p.username, actions: [] }))}' data-render="toast">Clear</button>` : ''}
            ${p.credentials.includes('otp') ? `<button class="btn small secondary" data-action="/lab/remove-otp" data-body='${esc(JSON.stringify({ username: p.username }))}' data-render="toast">Remove authenticator</button>` : ''}
            ${p.lockout.disabled || p.lockout.failures ? `<button class="btn small secondary" data-action="/lab/unlock" data-body='${esc(JSON.stringify({ username: p.username }))}' data-render="toast">Unlock</button>` : ''}
          </div></div>`;
      })
      .join('');
    return `<div class="flags">${flags}</div>
      <p class="small muted">Brute-force protection: <b>${d.bruteForce.enabled ? 'on' : 'off'}</b>, lock after ${esc(d.bruteForce.failureFactor)} failures for ${esc(d.bruteForce.waitSeconds)} s ·
      access token lifespan ${esc(d.tokens.accessTokenLifespan)} s · SSO idle timeout ${esc(d.tokens.ssoSessionIdleTimeout / 60)} min</p>
      <div class="people">${people}</div>`;
  };

  R.m2m = (d) => {
    if (d.error) return errorBox(d.error);
    const p = d.token.payload;
    const pick = Object.fromEntries(['iss', 'aud', 'sub', 'azp', 'client_id', 'preferred_username', 'realm_access', 'sid', 'exp'].map((k) => [k, p[k]]).filter(([, v]) => v !== undefined));
    return `<ol class="trace">
      <li class="trace-step"><div class="trace-n">1</div><div class="trace-body"><div class="trace-title">Job → Keycloak: client credentials grant</div>
        <p class="small">HTTP ${esc(d.tokenRequest.status)} in ${esc(d.tokenRequest.ms)} ms. Refresh token received: <b>${d.gotRefreshToken ? 'yes' : 'no'}</b>. ID token: <b>no</b>.</p>${fold('Request and response', json(d.tokenRequest))}</div></li>
      <li class="trace-step"><div class="trace-n">2</div><div class="trace-body"><div class="trace-title">The job's access token</div>
        <p class="small">No <code>sid</code>, no person: <code>preferred_username</code> is the client's service account.</p>${claimsTable(pick)}</div></li>
      <li class="trace-step"><div class="trace-n">3</div><div class="trace-body"><div class="trace-title">Job → Invoice API: GET /api/invoices</div>
        ${R.api({ request: { url: d.api.url, headers: { Authorization: 'Bearer …' } }, status: d.api.status, body: d.api.body })}</div></li>
    </ol>`;
  };

  R.federation = (d) => {
    if (d.error) return errorBox(d.error);
    return `<table class="grid compact"><thead><tr><th>Identity provider</th><th>type</th><th>Keycloak signs users in at…</th><th>as client</th></tr></thead><tbody>${d.identityProviders
      .map((i) => `<tr><td><b>${esc(i.displayName)}</b> <code>${esc(i.alias)}</code></td><td>${esc(i.type)}</td><td class="mono small">${esc(i.authorizationUrl)}</td><td><code>${esc(i.clientId)}</code></td></tr>`)
      .join('')}</tbody></table>
      <div class="label">Users who came in through an identity provider</div>
      ${
        d.brokeredUsers.length
          ? `<table class="grid compact"><thead><tr><th>local user</th><th>linked to</th><th>roles in acme</th></tr></thead><tbody>${d.brokeredUsers
              .map(
                (u) => `<tr><td><b>${esc(u.username)}</b> <span class="muted small">${esc(u.email)}</span></td>
                  <td>${u.linkedIdentities.map((l) => `${esc(l.provider)}: <code>${esc(l.remoteUser)}</code>`).join('<br>')}</td>
                  <td>${u.roles.map((r) => `<span class="chip acc">${esc(r)}</span>`).join(' ')}</td></tr>`,
              )
              .join('')}</tbody></table>`
          : '<div class="muted">None yet. Do the steps above, then click ↻.</div>'
      }`;
  };

  R.discovery = async (container) => {
    const browser = await fetch(`${LAB.urls.issuer}/.well-known/openid-configuration`).then((r) => r.json());
    return `<table class="grid compact disco"><thead><tr><th>field</th><th>your browser sees</th><th>the Guide's container sees</th></tr></thead><tbody>${Object.keys(container)
      .map((k) => {
        const same = browser[k] === container[k];
        return `<tr class="${same ? '' : 'diff'}"><td><code>${esc(k)}</code></td><td class="mono small">${esc(browser[k])}</td><td class="mono small">${esc(container[k])}</td></tr>`;
      })
      .join('')}</tbody></table>
      <p class="small">Highlighted rows differ. Endpoints the <b>browser</b> must open (authorize, logout) always use <code>localhost:8080</code>.
      Endpoints only <b>servers</b> call (token, JWKS, introspection) use whatever host the server used, here <code>keycloak:8080</code>.
      <code>issuer</code> is identical, so tokens validate everywhere.</p>`;
  };

  R.jwks = async (jwks) => {
    const me = await fetch('/lab/me').then((r) => r.json());
    const kid = me.tokens?.access?.header?.kid;
    return `<table class="grid compact"><thead><tr><th>kid</th><th>alg</th><th>use</th><th>type</th><th></th></tr></thead><tbody>${jwks.keys
      .map(
        (k) => `<tr class="${k.kid === kid ? 'match' : ''}"><td class="mono small">${esc(k.kid)}</td><td>${esc(k.alg)}</td><td>${esc(k.use)}</td><td>${esc(k.kty)}</td>
          <td>${k.kid === kid ? '<span class="chip ok">signed your access token</span>' : ''}</td></tr>`,
      )
      .join('')}</tbody></table>
      ${fold('The full JWKS document (public keys only: safe to publish)', json(jwks))}`;
  };

  /* ------------------------------------------------------------ plumbing */
  async function render(name, data, el, status) {
    const fn = R[name] ?? R.json;
    try {
      const html = await fn(data, status);
      if (html !== null && el) el.innerHTML = html;
    } catch (err) {
      if (el) el.innerHTML = errorBox(`Could not render: ${err.message}`);
    }
  }

  async function loadPanel(el) {
    const url = el.dataset.load;
    try {
      const res = await fetch(url, url.startsWith('http') ? {} : { credentials: 'same-origin' });
      const data = await res.json();
      await render(el.dataset.render, res.ok || data.error ? data : { error: `HTTP ${res.status}` }, el, res.status);
    } catch (err) {
      el.innerHTML = errorBox(`Could not load ${url}: ${err.message}. Is the lab running? (docker compose ps)`);
    }
  }

  function refreshAuto(except) {
    $$('[data-load][data-auto]').forEach((el) => el !== except && loadPanel(el));
    $$('[data-load]').forEach((el) => el.dataset.render === 'policies' && loadPanel(el));
    loadWhoami();
  }

  let toastTimer;
  function toast(text, bad = false) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.append(el);
    }
    el.className = bad ? 'bad show' : 'show';
    el.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = el.className.replace('show', '')), 4500);
  }

  document.addEventListener('click', async (e) => {
    const tab = e.target.closest('[data-tokentab]');
    if (tab) {
      tokenTab = tab.dataset.tokentab;
      $$('[data-render="tokens"]').forEach(loadPanel);
      return;
    }
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      await navigator.clipboard.writeText(copy.dataset.copy);
      copy.textContent = 'copied ✓';
      return;
    }
    const refresh = e.target.closest('[data-refresh]');
    if (refresh) {
      const el = document.getElementById(refresh.dataset.refresh);
      if (el) loadPanel(el);
      return;
    }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    e.preventDefault();
    if (btn.dataset.confirm && !confirm(btn.dataset.confirm)) return;
    const out = btn.dataset.out ? document.getElementById(btn.dataset.out) : null;
    btn.disabled = true;
    if (out) out.innerHTML = '<div class="muted">Working…</div>';
    try {
      const method = btn.dataset.method || 'POST';
      const res = await fetch(btn.dataset.action, {
        method,
        headers: { 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : btn.dataset.body || '{}',
      });
      const data = await res.json();
      await render(btn.dataset.render || 'json', data, out, res.status);
    } catch (err) {
      if (out) out.innerHTML = errorBox(err.message);
      else toast(err.message, true);
    } finally {
      btn.disabled = false;
      refreshAuto(out);
    }
  });

  document.addEventListener('change', async (e) => {
    const box = e.target.closest('[data-flag]');
    if (!box) return;
    const res = await fetch('/lab/policies', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ flag: box.dataset.flag, value: box.checked }),
    });
    const data = await res.json();
    toast(data.error ?? data.message, Boolean(data.error));
    refreshAuto();
  });

  /* ------------------------------------------------------------ top bar */
  let accessExp = null;
  async function loadWhoami() {
    const el = $('#whoami');
    if (!el) return;
    let me;
    try {
      me = await fetch('/lab/me').then((r) => r.json());
    } catch {
      el.innerHTML = '<span class="muted">Guide offline?</span>';
      return;
    }
    const here = encodeURIComponent(location.pathname);
    $('#ended-banner')?.remove();
    if (!me.loggedIn) {
      accessExp = null;
      el.innerHTML = `<span class="muted">Not signed in</span> <a class="btn small primary" href="/login?return=${here}">Log in</a>`;
      if (me.ended) {
        const banner = document.createElement('div');
        banner.id = 'ended-banner';
        banner.className = 'banner';
        banner.innerHTML = `<b>${clock(me.ended.at)}: ${esc(me.ended.username)} was logged out.</b> ${esc(me.ended.reason)} <a href="/login?return=${here}">Log in again</a>`;
        $('.content')?.prepend(banner);
      }
      return;
    }
    const a = me.tokens.access.payload;
    accessExp = a.exp;
    const roles = a.realm_access?.roles ?? [];
    el.innerHTML = `
      <span class="avatar">${esc((me.user.name || me.user.username || '?')[0])}</span>
      <span class="who"><b>${esc(me.user.username)}</b><span class="muted small"> ${esc(me.user.name ?? '')}</span></span>
      <span class="roles">${roles.map((r) => `<span class="chip acc">${esc(r)}</span>`).join('')}</span>
      <span class="ttl" title="Access token lifetime left. The Guide refreshes it automatically the next time it needs one.">token <b id="ttl">…</b></span>
      <form method="post" action="/switch-user" class="inline"><input type="hidden" name="return" value="${esc(location.pathname)}"><button class="btn small secondary">Switch user</button></form>
      <form method="post" action="/logout" class="inline"><input type="hidden" name="return" value="${esc(location.pathname)}"><button class="btn small secondary">Log out</button></form>`;
    tick();
  }
  function tick() {
    const el = $('#ttl');
    if (!el || !accessExp) return;
    const left = accessExp - nowSec();
    el.textContent = left > 0 ? dur(left) : 'expired';
    el.className = left > 30 ? '' : left > 0 ? 'warn' : 'bad';
  }
  setInterval(tick, 1000);

  /* ------------------------------------------------------------ decision helper */
  const QUESTIONS = [
    { q: 'How many separate apps or APIs need the same people to log in?', a: [
      ['Just one', { library: 3, managed: 1 }, 'One app: a full identity server may be more than you need.'],
      ['2–5', { keycloak: 2, managed: 2, workforce: 1 }, 'Several apps: shared login and SSO start paying off.'],
      ['Many, and growing', { keycloak: 3, managed: 2, workforce: 1 }, 'Many apps: a central IdP is close to mandatory.'] ] },
    { q: 'Who are the users?', a: [
      ['Our employees', { workforce: 2, keycloak: 1 }, 'Workforce users: an existing corporate directory may already cover you.'],
      ['Consumers', { managed: 2, keycloak: 1, library: 1 }, 'Consumers: polished sign-up UX and scale matter.'],
      ['Business customers / partners', { keycloak: 2, managed: 2 }, 'B2B: customers bring their own IdPs; Keycloak brokering, realms and Organizations fit well.'],
      ['A mix', { keycloak: 2, managed: 1 }, 'Mixed populations: realms and brokering in one Keycloak are a strength.'] ] },
    { q: 'Must the login service and identity data run on infrastructure you control?', a: [
      ['Yes, required', { keycloak: 4, managed: -4, workforce: -3 }, 'Self-hosting required: this rules out most SaaS IdPs. Keycloak\'s home turf.'],
      ['Preferred', { keycloak: 2 }, 'Self-hosting preferred: a point for Keycloak.'],
      ['No', { managed: 1 }, 'Cloud is fine: managed services become viable.'] ] },
    { q: 'Do you need to connect existing identity systems (AD/LDAP, Entra ID, Google, partners\' SAML/OIDC)?', a: [
      ['Several', { keycloak: 3, managed: 2, workforce: 1 }, 'Several identity sources: brokering and federation are core Keycloak features.'],
      ['One', { keycloak: 1, managed: 1, workforce: 1 }, 'One identity source: most options can do this.'],
      ['None', { library: 1 }, 'No external identity: simpler options stay open.'] ] },
    { q: 'Can your team run a stateful, security-critical service (HA, database, upgrades, monitoring, on-call)?', a: [
      ['Yes, we already run similar services', { keycloak: 2 }, 'You have the operational capacity Keycloak needs.'],
      ['With some effort', { managed: 1 }, 'Operating it would stretch the team: weigh managed options seriously.'],
      ['No', { keycloak: -4, managed: 3, library: 1 }, 'No ops capacity: a self-hosted IdP is a liability. Prefer managed.'] ] },
    { q: 'Are users already in Microsoft Entra ID or Google Workspace, and are the apps internal only?', a: [
      ['Yes', { workforce: 4 }, 'Your directory is already an OIDC/SAML provider: use it before adding another one.'],
      ['No', {}, ''] ] },
    { q: 'How sensitive is the cost per user at scale?', a: [
      ['Very (large user base)', { keycloak: 2, library: 1, managed: -2 }, 'Per-user pricing hurts at scale; Keycloak has no licence fee.'],
      ['Somewhat', { keycloak: 1 }, ''],
      ['Not much', { managed: 1 }, 'Budget is fine: buying operations as a service is reasonable.'] ] },
  ];
  const OPTIONS = {
    keycloak: ['Keycloak', 'Self-hosted, standards-based identity server for many apps.'],
    managed: ['A managed IdP / CIAM', 'Auth0, Okta, Cognito, Clerk, Entra External ID…: someone else runs it.'],
    workforce: ['Your existing workforce directory', 'Entra ID or Google Workspace as the IdP for internal apps.'],
    library: ['Your framework\'s auth library', 'Login inside the app itself: fine for a single app.'],
  };

  function decideWidget(el) {
    const answers = {};
    const draw = () => {
      const qs = QUESTIONS.map(
        (q, i) => `<div class="q"><div class="qt">${i + 1}. ${esc(q.q)}</div><div class="qa">${q.a
          .map((a, j) => `<button class="opt${answers[i] === j ? ' on' : ''}" data-q="${i}" data-a="${j}">${esc(a[0])}</button>`)
          .join('')}</div></div>`,
      ).join('');
      let result = '<div class="muted">Answer all questions to see a recommendation.</div>';
      if (Object.keys(answers).length === QUESTIONS.length) {
        const score = { keycloak: 0, managed: 0, workforce: 0, library: 0 };
        const reasons = [];
        QUESTIONS.forEach((q, i) => {
          const [, w, why] = q.a[answers[i]];
          for (const [k, v] of Object.entries(w)) score[k] += v;
          if (why) reasons.push(why);
        });
        const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
        const [best] = ranked;
        result = `<div class="verdict"><div class="kicker">Best fit for your answers</div><h3>${OPTIONS[best[0]][0]}</h3><p>${OPTIONS[best[0]][1]}</p>
          <div class="bars">${ranked
            .map(([k, v]) => `<div class="bar"><span>${OPTIONS[k][0]}</span><div class="track"><div class="fill" style="width:${Math.max(4, Math.min(100, (v + 6) * 5))}%"></div></div><b>${v}</b></div>`)
            .join('')}</div>
          <div class="label">Why</div><ul>${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>`;
      }
      el.innerHTML = `<div class="questions">${qs}</div>${result}`;
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-q]');
      if (!b) return;
      answers[b.dataset.q] = Number(b.dataset.a);
      draw();
    });
    draw();
  }

  /* ------------------------------------------------------------ start */
  const visited = new Set(JSON.parse(localStorage.getItem('kc-lab-visited') || '[]'));
  visited.add(LAB.chapter);
  localStorage.setItem('kc-lab-visited', JSON.stringify([...visited]));
  $$('.toc li').forEach((li) => visited.has(li.dataset.id) && li.classList.add('visited'));

  loadWhoami();
  $$('[data-load]').forEach(loadPanel);
  $$('[data-widget="decide"]').forEach(decideWidget);
})();

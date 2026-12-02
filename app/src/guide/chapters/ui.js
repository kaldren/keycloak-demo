// Small building blocks the chapters are written with. The interactive parts are wired up by
// public/app.js: elements with data-action are buttons that POST to /lab/*, elements with
// data-load fetch /lab/* on page load, and data-render names the renderer that draws the result.

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;');

export const callout = (kind, title, body) =>
  `<aside class="callout ${kind}">${title ? `<div class="callout-title">${title}</div>` : ''}${body}</aside>`;

export const takeaway = (body) => callout('takeaway', 'Key takeaway', body);
export const analogy = (body) => callout('analogy', 'Analogy', body);
export const note = (body) => callout('note', '', body);

/** A question to answer *before* running the experiment; the answer is folded away. */
export const predict = (question, answer) =>
  `<details class="predict"><summary><span class="tag predict-tag">Predict</span>${question}</summary><div class="answer">${answer}</div></details>`;

export const tryIt = (title, body) => `<section class="try"><h3><span class="tag try-tag">Try it</span>${title}</h3>${body}</section>`;

/** A button that POSTs `body` as JSON to `url` and renders the response into #out. */
export const action = ({ label, url, body = {}, out, render = 'json', kind = 'primary', confirm, method = 'POST' }) =>
  `<button class="btn ${kind}" data-action="${attr(url)}" data-method="${method}" data-body="${attr(JSON.stringify(body))}" data-out="${out}" data-render="${render}"${
    confirm ? ` data-confirm="${attr(confirm)}"` : ''
  }>${label}</button>`;

export const out = (id, placeholder = '') => `<div class="out" id="${id}">${placeholder}</div>`;

/** A panel that loads its content from `url` when the page opens, with a refresh button. */
export const live = ({ id, url, render, title, auto = false }) =>
  `<div class="live">
    <div class="live-head"><span class="live-title">${title}</span><button class="refresh" data-refresh="${id}" title="Reload">↻</button></div>
    <div class="live-body" id="${id}" data-load="${attr(url)}" data-render="${render}"${auto ? ' data-auto="1"' : ''}><div class="muted">Loading…</div></div>
  </div>`;

/** Keycloak's own audit trail, re-read after every action on the page. */
export const eventLog = (id = 'events', title = 'Keycloak event log: what Keycloak saw (newest first)') =>
  live({ id, url: '/lab/events', render: 'events', title, auto: true });

/** Shows the user's tokens as decoded tables. */
export const tokenInspector = (id = 'tokens') => live({ id, url: '/lab/me', render: 'tokens', title: 'Your tokens, decoded', auto: true });

export const loginButton = (returnTo, label = 'Log in with Keycloak', extra = '') =>
  `<a class="btn primary" href="/login?return=${encodeURIComponent(returnTo)}${extra}">${label}</a>`;

export const switchUserButton = (returnTo, label = 'Switch user') =>
  `<form method="post" action="/switch-user" class="inline"><input type="hidden" name="return" value="${attr(returnTo)}"><button class="btn secondary">${label}</button></form>`;

export const steps = (items) => `<ol class="steps">${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;

export const ext = (href, label) => `<a href="${attr(href)}" target="_blank" rel="noopener">${label}</a>`;

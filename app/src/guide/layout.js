// Page shell: top bar (who you are, token countdown), chapter navigation, chapter body.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function layout({ chapter, chapters, urls, loggedIn }) {
  const index = chapters.indexOf(chapter);
  const prev = chapters[index - 1];
  const next = chapters[index + 1];
  const ctx = { urls, loggedIn };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(chapter.title)} · Keycloak Lab</title>
<link rel="stylesheet" href="/static/style.css">
</head>
<body data-chapter="${chapter.id}">
<header class="topbar">
  <a class="brand" href="/chapter/welcome"><span class="logo">K</span> Keycloak Lab</a>
  <div id="whoami" class="whoami" data-path="/chapter/${chapter.id}">…</div>
</header>
<div class="shell">
  <nav class="sidebar">
    <ol class="toc">
      ${chapters
        .map(
          (c, i) => `<li class="${c === chapter ? 'current' : ''}" data-id="${c.id}">
            <a href="/chapter/${c.id}"><span class="num">${i + 1}</span><span class="t">${esc(c.title)}</span><span class="check" aria-hidden="true">✓</span></a>
          </li>`,
        )
        .join('')}
    </ol>
    <div class="tools">
      <div class="tools-title">Open in a new tab</div>
      <a href="${urls.adminConsole}" target="_blank" rel="noopener">Keycloak admin console <small>admin / admin</small></a>
      <a href="${urls.accountConsole}" target="_blank" rel="noopener">Account console <small>self-service</small></a>
      <a href="${urls.wiki}" target="_blank" rel="noopener">Acme Wiki <small>second app</small></a>
      <a href="${urls.mailpit}" target="_blank" rel="noopener">Mailpit <small>emails Keycloak sends</small></a>
      <button class="linklike" data-action="/lab/reset" data-out="reset-out" data-render="message"
        data-confirm="Put users, roles and realm settings back to how the lab started?">Reset lab state</button>
      <div id="reset-out" class="small"></div>
    </div>
  </nav>
  <main class="content">
    <div class="chapter-head">
      <div class="kicker">Chapter ${index + 1} of ${chapters.length}</div>
      <h1>${esc(chapter.title)}</h1>
      ${chapter.lead ? `<p class="lead">${chapter.lead}</p>` : ''}
    </div>
    ${chapter.body(ctx)}
    <nav class="pager">
      ${prev ? `<a class="prev" href="/chapter/${prev.id}">← ${esc(prev.title)}</a>` : '<span></span>'}
      ${next ? `<a class="next" href="/chapter/${next.id}">${esc(next.title)} →</a>` : '<span></span>'}
    </nav>
  </main>
</div>
<script>window.LAB = ${JSON.stringify({ urls, chapter: chapter.id })};</script>
<script src="/static/app.js"></script>
</body>
</html>`;
}

export function errorPage(title, message) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="/static/style.css"></head>
<body><main class="content narrow"><h1>${esc(title)}</h1><p class="callout warn">${esc(message)}</p>
<p><a class="btn primary" href="/chapter/welcome">Back to the guide</a></p></main></body></html>`;
}

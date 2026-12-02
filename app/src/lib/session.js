// Minimal server-side sessions kept in memory.
//
// The browser only receives a random session id in an HttpOnly cookie. Tokens stay on the
// server: the "backend for frontend" pattern recommended for browser apps. (The guide still
// *shows* you its tokens, because that is the point of the lab.)

import { randomToken } from './oidc.js';

function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim().split('='))
      .filter(([k, v]) => k && v)
      .map(([k, v]) => [k, decodeURIComponent(v)]),
  );
}

export function createSessionStore(cookieName) {
  const sessions = new Map();

  const setCookie = (res, id) =>
    res.append('Set-Cookie', `${cookieName}=${id}; Path=/; HttpOnly; SameSite=Lax`);

  function middleware(req, res, next) {
    const id = parseCookies(req.headers.cookie)[cookieName];
    let session = id && sessions.get(id);
    if (!session) {
      session = { id: randomToken(24), createdAt: Date.now() };
      sessions.set(session.id, session);
      setCookie(res, session.id);
    }
    req.session = session;
    next();
  }

  /** New id after login, so a session id planted before login is worthless (session fixation). */
  function regenerate(req, res) {
    const old = req.session;
    sessions.delete(old.id);
    const fresh = { ...old, id: randomToken(24) };
    sessions.set(fresh.id, fresh);
    setCookie(res, fresh.id);
    req.session = fresh;
    return fresh;
  }

  return {
    middleware,
    regenerate,
    all: () => [...sessions.values()],
  };
}

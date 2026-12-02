# Keycloak Lab: learn Keycloak by using it

> I build small, runnable labs to learn new technologies hands-on. This one is about **Keycloak**, the open-source
> identity and access management server. One `docker compose up` gives you a real Keycloak plus a guide that teaches it.

An interactive guide that runs next to a real Keycloak. Over 11 chapters you log in, read your own tokens, call a protected API,
get into a second app without a password, revoke sessions, switch on MFA, run a machine client, and sign in through another company's
identity provider. The last chapter turns all of that into a decision: **when to use Keycloak, and when not to**.

![The Keycloak Lab guide open on chapter 1, "Why Keycloak exists", with the chapter list on the left and a comparison of apps with and without Keycloak](docs/images/welcome.png)

Architecture and the reasons behind each choice are in [STACK.md](STACK.md).

## Prerequisites

- [OrbStack](https://orbstack.dev) (any Docker engine with Compose v2 works too)
- Free local ports: 3000, 3001, 4000, 8080, 8025

## Run

```bash
docker compose up -d --build      # first start takes ~30 s while Keycloak imports the realms
open http://localhost:3000        # the guide
```

Check that it's healthy: `docker compose ps` lists `keycloak` and `mailpit` as `healthy` and the three app containers as `Up`.
In OrbStack you can also see the containers grouped under the `keycloak-demo` project.

| What | URL | Login |
|---|---|---|
| **The guide** (start here) | http://localhost:3000 | `alice`/`alice`, `bob`/`bob` |
| Keycloak admin console | http://localhost:8080/admin | `admin`/`admin` |
| Account console (self-service) | http://localhost:8080/realms/acme/account | as alice or bob |
| Acme Wiki (second app, for SSO) | http://127.0.0.1:3001 | via SSO |
| Invoice API | http://localhost:4000/api/me | `Authorization: Bearer …` |
| Mailpit (emails Keycloak sends) | http://localhost:8025 | – |
| Partner Corp user (realm `partner`) | via "Partner Corp" on the login page | `pat`/`pat` |

All passwords and client secrets here are demo values, and every port is bound to `127.0.0.1` only.

## The chapters

1. **Why Keycloak exists**: the per-app login problem, what Keycloak is, and the lab map
2. **The building blocks**: realm, client, user, group, role, mapper, identity provider, session (live from the Admin API)
3. **Logging in**: the authorization code flow with PKCE, replayed from your own login; reusing a code; front vs back channel
4. **Tokens**: ID, access and refresh tokens decoded and annotated; JWKS and signature checks
5. **Roles and a protected API**: 401 vs 403; a permission change taking effect only with the next token; a forged token
6. **Single sign-on and logout**: into the Wiki without a password; back-channel single logout
7. **Revocation**: local JWT validation vs token introspection, measured and then broken on purpose
8. **Policies without code**: registration, password reset by email, OTP, brute-force lockout, account console
9. **Machine-to-machine**: the client credentials grant
10. **Brokering and federation**: log in as an employee of another company
11. **When (and when not) to use Keycloak**: criteria, a comparison table, a decision helper, and what production adds

## Three experiments worth repeating

Each chapter has its own *Predict → Try it → Takeaway* steps. These three answer architecture questions most directly:

| Predict | Change | Observe | What it tells you |
|---|---|---|---|
| Bob is added to Finance. Does his next API call succeed? | Ch. 5: *Add bob to the Finance group*, then call `/api/invoices` | 403 until *Refresh my tokens*, then 200 | Roles are a snapshot in the token. Changes propagate within one access-token lifetime, not instantly |
| After an admin kills the session, does the old token still work? | Ch. 7: *End all my Keycloak sessions*, then use the old token in both modes | local JWT check → 200; introspection → 401 | Stateless validation can't see revocation before `exp`. That trade-off sets token lifetimes and where to introspect |
| Does adding MFA require app changes? | Ch. 8: *Require 2FA setup* for bob, then log in as bob | Keycloak shows an OTP enrolment step; app code is untouched | Security policy lives in the identity server, so one change reaches every app |

Call the API from your terminal with a token copied in chapter 4:

```bash
TOKEN='…'
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:4000/api/invoices | jq .
curl -s -H "Authorization: Bearer $TOKEN" -H "X-Validation-Mode: introspect" http://localhost:4000/api/me | jq .decision
```

Every API response includes a `decision` object listing each check it ran (signature, issuer, audience, token type, expiry, role).

## Where things are

```
compose.yaml                    all five containers and how they reach each other
keycloak/import/realm-acme.json the "acme" realm: users, groups, roles, 5 clients, mappers, brute force, SMTP, identity provider
keycloak/import/realm-partner.json the "partner" realm, playing an external company's IdP
app/src/lib/oidc.js             a hand-written OIDC client (discovery, PKCE, code exchange, refresh, logout tokens)
app/src/lib/admin.js            Admin REST API client (lab-admin service account)
app/src/guide/server.js         the guide: login routes, back-channel logout, /lab/* endpoints behind the buttons
app/src/guide/chapters/         the chapter texts
app/src/guide/public/app.js     the buttons and live panels in the browser
app/src/wiki/server.js          the second app (SSO demo)
app/src/api/server.js           the Invoice API (resource server, JWT vs introspection)
```

The OIDC client is hand-written so that every step can be shown on screen. In a real app, use a certified library.

## Troubleshooting

- **The guide shows "Could not load …" or a 502:** Keycloak is still importing. Wait for `docker compose ps` to show `healthy`.
  The app containers wait for that automatically.
- **"Invalid username or password" for a correct password:** brute-force protection has locked the user for 60 s.
  Unlock them in chapter 8, or click *Reset lab state* in the sidebar.
- **Logged out unexpectedly:** usually on purpose. A back-channel logout, a revoked session (ch. 7) or a replayed code (ch. 3) ended it.
  The yellow banner says which.
- **A port is already in use:** change the left side of the `ports:` mapping in `compose.yaml`. If you change 3000, 3001 or 8080,
  also update the matching URLs in `compose.yaml` and the redirect URIs in `realm-acme.json`.
- **Logs:** `docker compose logs -f keycloak` (Keycloak logs every event via `jboss-logging`), `docker compose logs -f guide api wiki`.

## Reset and clean up

```bash
# Undo what the experiments changed (also available as "Reset lab state" in the sidebar):
curl -s -X POST -H 'content-type: application/json' -d '{}' http://localhost:3000/lab/reset

# Start completely fresh: Keycloak runs in dev mode with no volume, so recreating it re-imports both realms.
docker compose down && docker compose up -d

# Remove everything, including the built image:
docker compose down --rmi local
```

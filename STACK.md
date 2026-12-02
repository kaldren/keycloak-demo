# Keycloak Lab: architecture and proposal brief

## 1. Problem and scope

**Who:** an architect who needs to understand Keycloak well enough to propose it, or argue against it.
**Outcome:** after working through the guide, you can explain how Keycloak authenticates users for applications, what tokens carry,
how SSO, revocation, policies, machine access and brokering work, and **when Keycloak is the right choice**.
**Scope:** one fictional company (Acme) with two web apps, one API and one batch job, plus a second realm standing in for a partner
company's identity provider. Local only, synthetic users, demo secrets, Keycloak in `start-dev` mode.

## 2. How it works

```mermaid
flowchart LR
  B[Browser] -->|uses| G[Guide :3000<br/>client guide-app]
  B -->|uses| W[Wiki 127.0.0.1:3001<br/>client wiki-app]
  B <-.->|front channel:<br/>login pages, redirects| KC
  G -->|Bearer token| API[Invoice API :4000<br/>resource server]
  G -->|code→tokens, refresh,<br/>Admin REST API| KC
  W -->|code→tokens| KC
  API -->|JWKS once / introspection| KC
  J[reporting-job<br/>client credentials] -->|token| KC
  J -->|Bearer token| API
  KC[(Keycloak :8080<br/>realms acme + partner)] -->|back-channel logout| G
  KC -->|back-channel logout| W
  KC -->|SMTP| M[Mailpit :8025]
  KC -->|brokered login| P[realm partner<br/>= external IdP]
```

**One request, end to end (chapter 3 replays this with your real values):**

1. The Guide redirects the browser to `localhost:8080/realms/acme/…/auth` with `client_id`, `redirect_uri`, `state`, `nonce` and a PKCE `code_challenge`.
2. The user authenticates on Keycloak's page. If Keycloak's session cookie exists, this step is skipped (`acr=0`): that is SSO.
3. Keycloak redirects to `/callback?code=…`. The Guide checks `state`, then POSTs the code, the `code_verifier` and its client secret to
   `keycloak:8080/…/token` over the **back channel**.
4. The Guide verifies the ID token (JWKS signature, `iss`, `aud`, `nonce`) and stores all three tokens **server-side** (backend-for-frontend). The browser only holds a session cookie.
5. To call the API, the Guide sends `Authorization: Bearer <access token>`. The API checks the signature, issuer, audience (`invoice-api`),
   `typ`, expiry and role, and returns its decision log.

**What is stored where:** Keycloak holds users, credentials, sessions and events in its embedded dev database, which is wiped when the
container is recreated. The apps keep sessions in memory. Nothing else persists.

**Front channel vs back channel:** containers can't reach `localhost:8080`, so Keycloak runs with `KC_HOSTNAME=http://localhost:8080` and
`KC_HOSTNAME_BACKCHANNEL_DYNAMIC=true`. Discovery fetched from inside a container returns `keycloak:8080` for the token, JWKS and introspection
endpoints, and `localhost:8080` for authorize and logout, with one `iss` everywhere (verified, and shown in chapter 3).

## 3. Why this stack

| Component | Role in this demo | Why chosen | Trade-off / alternative |
|---|---|---|---|
| **Keycloak 26.8.2** (`quay.io/keycloak/keycloak`) | IAM server: two realms, 5 clients, roles, groups, brokering, events | It's the subject. Current release at build time. Realm JSON import makes the setup reproducible | `start-dev` is not production (HTTP, H2). Production: `start` + PostgreSQL + HTTPS ([docs](https://www.keycloak.org/server/configuration-production)) |
| **Realm import JSON** | Declarative config for users, clients and policies | Reviewable, versioned, one `compose up` | At scale: Keycloak Operator, Terraform provider, or keycloak-config-cli |
| **Node.js 26 + Express 5** | Guide, Wiki and API from one small image | Small and readable; no build step | Any stack works: OIDC is a standard. Spring Security or ASP.NET would hide more of the protocol |
| **Hand-written OIDC client + `jose`** | Discovery, PKCE, code exchange, refresh, back-channel logout | Every step can be traced and shown; `jose` does the crypto | In production use a certified library such as [openid-client](https://github.com/panva/openid-client) |
| **Invoice API with two validation modes** | Makes the JWT-vs-introspection trade-off measurable | The architectural decision teams most often get wrong | Gateways (Envoy, Kong, oauth2-proxy) can do this before the app |
| **Mailpit** | Catches password-reset email | Makes "security features without code" observable | Real SMTP in production |
| **Second realm as "Partner Corp"** | A real OIDC identity provider for brokering | Works offline; no Google or Entra ID account needed | Real IdPs add consent screens, tenant config and claim differences |
| **OrbStack / Docker Compose** | Runs the five containers | User's environment; one command up and down | Kubernetes + Keycloak Operator for production |

## 4. What the demo showed

Observed on this build (scripted HTTP runs through the real Keycloak login form, 2026-12-02):

- **Login:** auth code + PKCE works end to end. The ID token's `aud` is `guide-app`. The access token's `aud` is `invoice-api` (audience mapper), with roles `accountant, employee` for alice.
- **Authorization:** bob → 403. After adding bob to Finance the **same token still gets 403**. After a refresh, 200. A forged token (roles and `exp` edited) → 401 `ERR_JWS_SIGNATURE_VERIFICATION_FAILED`.
- **Code replay:** the second redemption → `invalid_grant "Code not valid"`. Keycloak **also revoked the tokens issued from that code**: introspection 401, refresh refused, while local JWT validation still returned 200.
- **SSO:** the Wiki on a different host logged in with no password form (`acr=0`). One Keycloak session listed both clients. Logout in the Wiki → the Guide received a verified `logout+jwt` and ended its session.
- **Revocation:** after an admin ended the sessions, the old access token got **200 with local JWT validation and 401 with introspection**. On one run, local validation took ~0.3 ms with 0 Keycloak calls, and introspection ~10–14 ms with 1 call (a local machine; not a benchmark).
- **Policies:** registration and reset links appeared after toggling; the reset email reached Mailpit; `UPDATE_PASSWORD` and `CONFIGURE_TOTP` were enforced at login; 3 wrong passwords locked the account even for the right password.
- **Machines:** client credentials → token with `client_id`, no `sid`, no refresh token; API 200.
- **Brokering:** login via Partner Corp created a linked local user `pat` with the `partner` role and `identity_provider: partner-corp`; `/api/me` 200, `/api/invoices` 403.
- **Found while building:** in Keycloak 26.8, Admin REST API tokens must carry the admin-API audience. A service account needs the `kc-admin-api` client scope, or every call returns 401.

Not tested: real external IdPs, HA or clustering, load, upgrades, passkeys.

## 5. When to propose it

**Recommendation:** propose Keycloak when **several applications** need **shared, standards-based login** and the organisation **wants or needs to run identity itself**
(data residency, on-premises or sovereign deployment, B2B with customer IdPs, AD/LDAP integration, or per-user pricing that becomes expensive at scale).
It turns SSO, MFA, lockout, self-service and brokering into configuration.

**Favour something else when:** there is one app (use framework auth); there is no capacity to run a critical stateful service (use a managed IdP);
the users are employees already in Entra ID or Google Workspace (use that directory); or the need is mostly per-object authorization (add a policy engine).

**Main adoption risk:** operations. Keycloak becomes a tier-0 dependency: if it's down, nobody logs in. It needs HA, database backups, regular upgrades and monitoring.
**Next validation step:** a production-shaped pilot (2 nodes, PostgreSQL, HTTPS, Operator or Terraform config) with one real app and the real corporate IdP brokered in, measuring login latency, failover and upgrade effort.

## 6. Beyond the demo

- **Security:** replace shared client secrets with `private_key_jwt` or mTLS. Require MFA or passkeys for admins. Restrict the master realm. Rotate keys.
- **Token policy:** choose access-token lifetime and where to introspect deliberately (chapter 7). 2 minutes is a lab value.
- **Operations:** health and metrics endpoints, event listeners to a SIEM, backup/restore drills, a tested upgrade path.
- **UX:** themes for login pages and emails. Users should recognise the page they type their password into.

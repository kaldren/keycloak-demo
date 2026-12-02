// Client for Keycloak's Admin REST API, used only by the guide's interactive panels.
//
// It authenticates as the `lab-admin` service account (client credentials grant). That account
// holds a handful of realm-management roles (view-users, manage-users, view-events, ...) rather
// than full admin rights: the same least-privilege pattern you'd use for any automation that
// manages users, such as an HR provisioning job.

import { keycloak } from './config.js';
import { OidcClient } from './oidc.js';

export class KeycloakAdmin {
  constructor({ clientId, clientSecret }) {
    this.oidc = new OidcClient({ clientId, clientSecret });
    this.base = `${keycloak.internalUrl}/admin/realms/${keycloak.realm}`;
    this.cached = null;
  }

  async accessToken() {
    if (this.cached && this.cached.expiresAt > Date.now() + 15_000) return this.cached.token;
    const { tokens } = await this.oidc.clientCredentials();
    this.cached = { token: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 };
    return this.cached.token;
  }

  async request(method, path, body) {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`Admin API ${method} ${path} → ${res.status} ${text.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }

  get = (path) => this.request('GET', path);
  put = (path, body) => this.request('PUT', path, body);
  post = (path, body) => this.request('POST', path, body);
  del = (path) => this.request('DELETE', path);

  async user(username) {
    const [user] = await this.get(`/users?username=${encodeURIComponent(username)}&exact=true`);
    if (!user) throw Object.assign(new Error(`No user "${username}" in realm ${keycloak.realm}`), { status: 404 });
    return user;
  }

  async group(name) {
    const groups = await this.get(`/groups?search=${encodeURIComponent(name)}&exact=true`);
    const group = groups.find((g) => g.name === name);
    if (!group) throw Object.assign(new Error(`No group "${name}"`), { status: 404 });
    return group;
  }
}

// Every service reads its settings from environment variables set in compose.yaml.

export function env(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') throw new Error(`Missing environment variable ${name}`);
  return value;
}

// Two URLs for the same Keycloak server:
//  - publicUrl:   what the *browser* uses (http://localhost:8080). Tokens carry it as `iss`.
//  - internalUrl: what *containers* use (http://keycloak:8080) for server-to-server calls.
// Keycloak is started with KC_HOSTNAME_BACKCHANNEL_DYNAMIC=true so both work.
export const keycloak = {
  publicUrl: env('KEYCLOAK_PUBLIC_URL', 'http://localhost:8080'),
  internalUrl: env('KEYCLOAK_INTERNAL_URL', 'http://localhost:8080'),
  realm: env('KEYCLOAK_REALM', 'acme'),
};
keycloak.issuer = `${keycloak.publicUrl}/realms/${keycloak.realm}`;
keycloak.internalRealmUrl = `${keycloak.internalUrl}/realms/${keycloak.realm}`;

import 'server-only';
import { EnvValidationError, parseEnv, webEnvSchema, type WebEnv } from '@erp/validation';

let cached: WebEnv | undefined;

/**
 * True when the server settings are complete. When not, the problems (setting names and rules,
 * never values) are logged and pages show a "set-up not finished" notice instead of crashing.
 */
export function configComplete(): boolean {
  try {
    webConfig();
    return true;
  } catch (err) {
    if (!(err instanceof EnvValidationError)) throw err;
    console.error(err.message);
    return false;
  }
}

/** Validated web server settings; throws at first use if they are inconsistent. */
export function webConfig(): WebEnv {
  cached ??= parseEnv(webEnvSchema, process.env);
  return cached;
}

export interface SignInConfig {
  /** oidc: Keycloak; builtin: the API's own sign-in (issuer and client fields are empty). */
  mode: 'oidc' | 'builtin';
  apiUrl: string;
  publicUrl: string;
  issuer: string;
  internalBaseUrl: string;
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
}

/** null when sign-in is not configured (development without Keycloak). */
export function signInConfig(): SignInConfig | null {
  const c = webConfig();
  if (c.AUTH_MODE === 'builtin') {
    if (!c.WEB_PUBLIC_URL || !c.WEB_SESSION_SECRET) return null;
    return {
      mode: 'builtin',
      apiUrl: c.API_INTERNAL_URL.replace(/\/$/, ''),
      publicUrl: c.WEB_PUBLIC_URL,
      issuer: '',
      internalBaseUrl: '',
      clientId: '',
      clientSecret: '',
      sessionSecret: c.WEB_SESSION_SECRET,
    };
  }
  if (!c.WEB_PUBLIC_URL || !c.OIDC_ISSUER || !c.OIDC_CLIENT_SECRET || !c.WEB_SESSION_SECRET) return null;
  return {
    mode: 'oidc',
    apiUrl: c.API_INTERNAL_URL.replace(/\/$/, ''),
    publicUrl: c.WEB_PUBLIC_URL,
    issuer: c.OIDC_ISSUER,
    internalBaseUrl: (c.OIDC_INTERNAL_BASE_URL ?? c.OIDC_ISSUER).replace(/\/$/, ''),
    clientId: c.OIDC_CLIENT_ID,
    clientSecret: c.OIDC_CLIENT_SECRET,
    sessionSecret: c.WEB_SESSION_SECRET,
  };
}

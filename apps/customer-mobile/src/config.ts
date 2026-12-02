import { createApiClient } from '@erp/api-client';

export const APP_ROLE = 'customer' as const;
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';
export const OIDC_ISSUER = process.env.EXPO_PUBLIC_OIDC_ISSUER ?? 'http://localhost:8081/realms/erp';

let accessTokenProvider: () => Promise<string | undefined> | string | undefined = () => undefined;

export function setAccessTokenProvider(
  provider?: () => Promise<string | undefined> | string | undefined,
): void {
  accessTokenProvider = provider ?? (() => undefined);
}

export const api = createApiClient({
  baseUrl: API_URL,
  getAccessToken: () => accessTokenProvider(),
});

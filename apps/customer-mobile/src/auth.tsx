import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { OIDC_ISSUER, setAccessTokenProvider } from './config';

WebBrowser.maybeCompleteAuthSession();

const CLIENT_ID = 'erp-customer-mobile';
const REFRESH_TOKEN_KEY = 'customer.refresh-token';
const ID_TOKEN_KEY = 'customer.id-token';
const NO_SSO_SESSION_ERRORS = new Set([
  'account_selection_required',
  'consent_required',
  'interaction_required',
  'login_required',
]);

export type AuthErrorKey = 'failed' | 'cancelled' | 'logoutFailed' | 'sessionExpired' | 'unavailable';
type AuthStatus = 'loading' | 'signedOut' | 'signingIn' | 'signedIn' | 'signingOut';

export interface CustomerIdentity {
  displayName: string;
  username?: string;
  email?: string;
}

export interface CustomerAuthState {
  status: AuthStatus;
  identity: CustomerIdentity | null;
  error: AuthErrorKey | null;
  canSignIn: boolean;
  signIn: () => Promise<void>;
  switchUser: () => Promise<void>;
  getAccessToken: () => Promise<string | undefined>;
}

const AuthContext = createContext<CustomerAuthState | null>(null);

export function withSilentPrompt(authUrl: string): string {
  const url = new URL(authUrl);
  url.searchParams.set('prompt', AuthSession.Prompt.None);
  return url.toString();
}

function readIdentity(value: Record<string, unknown>): CustomerIdentity {
  const username = typeof value.preferred_username === 'string' ? value.preferred_username : undefined;
  const email = typeof value.email === 'string' ? value.email : undefined;
  const name = typeof value.name === 'string' ? value.name : undefined;

  return {
    displayName: name ?? username ?? email ?? 'Customer',
    ...(username ? { username } : {}),
    ...(email ? { email } : {}),
  };
}

async function loadIdentity(
  tokens: AuthSession.TokenResponse,
  discovery: AuthSession.DiscoveryDocument,
): Promise<CustomerIdentity> {
  const claims = await AuthSession.fetchUserInfoAsync({ accessToken: tokens.accessToken }, discovery);
  return readIdentity(claims);
}

async function storeCredentials(tokens: AuthSession.TokenResponse): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    await Promise.all([
      tokens.refreshToken
        ? SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken)
        : SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
      tokens.idToken
        ? SecureStore.setItemAsync(ID_TOKEN_KEY, tokens.idToken)
        : SecureStore.deleteItemAsync(ID_TOKEN_KEY),
    ]);
  } catch (error) {
    await clearStoredCredentials();
    throw error;
  }
}

async function clearStoredCredentials(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Promise.all([
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(ID_TOKEN_KEY),
  ]);
}

function preserveSessionTokens(
  next: AuthSession.TokenResponse,
  previous?: AuthSession.TokenResponse,
): AuthSession.TokenResponse {
  return new AuthSession.TokenResponse({
    ...next.getRequestConfig(),
    refreshToken: next.refreshToken ?? previous?.refreshToken,
    idToken: next.idToken ?? previous?.idToken,
  });
}

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const discovery = AuthSession.useAutoDiscovery(OIDC_ISSUER);
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'erpcustomer', path: 'auth' });
  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: CLIENT_ID,
      redirectUri,
      responseType: AuthSession.ResponseType.Code,
      codeChallengeMethod: AuthSession.CodeChallengeMethod.S256,
      usePKCE: true,
      prompt: AuthSession.Prompt.Login,
      scopes: ['openid', 'profile', 'email'],
    },
    discovery,
  );
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [identity, setIdentity] = useState<CustomerIdentity | null>(null);
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const sessionRef = useRef<AuthSession.TokenResponse | null>(null);
  const refreshInFlight = useRef<Promise<AuthSession.TokenResponse> | null>(null);
  const restored = useRef(false);
  const silentLoginAttempted = useRef(false);
  const silentLoginPending = useRef(false);
  const handledResponse = useRef<AuthSession.AuthSessionResult | null>(null);
  const canSignIn = Boolean(request && discovery);

  const acceptSession = useCallback(async (tokens: AuthSession.TokenResponse, profile: CustomerIdentity) => {
    await storeCredentials(tokens);
    sessionRef.current = tokens;
    setIdentity(profile);
    setError(null);
    setStatus('signedIn');
  }, []);

  const refreshSession = useCallback(
    async (current: AuthSession.TokenResponse): Promise<AuthSession.TokenResponse> => {
      if (refreshInFlight.current) return refreshInFlight.current;
      if (!current.refreshToken || !discovery) throw new Error('No refreshable customer session');

      const pending = (async () => {
        const refreshed = preserveSessionTokens(
          await AuthSession.refreshAsync(
            { clientId: CLIENT_ID, refreshToken: current.refreshToken },
            discovery,
          ),
          current,
        );
        const profile = await loadIdentity(refreshed, discovery);
        await acceptSession(refreshed, profile);
        return refreshed;
      })();
      refreshInFlight.current = pending;
      try {
        return await pending;
      } finally {
        refreshInFlight.current = null;
      }
    },
    [acceptSession, discovery],
  );

  const getAccessToken = useCallback(async (): Promise<string | undefined> => {
    const current = sessionRef.current;
    if (!current) return undefined;
    if (!current.shouldRefresh()) return current.accessToken;

    try {
      return (await refreshSession(current)).accessToken;
    } catch (refreshError) {
      sessionRef.current = null;
      setIdentity(null);
      setStatus('signedOut');
      setError('sessionExpired');
      await clearStoredCredentials();
      throw refreshError;
    }
  }, [refreshSession]);

  useEffect(() => {
    setAccessTokenProvider(getAccessToken);
    return () => setAccessTokenProvider();
  }, [getAccessToken]);

  useEffect(() => {
    if (!discovery || restored.current) return;
    restored.current = true;
    let active = true;

    const restore = async () => {
      if (Platform.OS === 'web') {
        if (active) setStatus('signedOut');
        return;
      }

      try {
        const [refreshToken, idToken] = await Promise.all([
          SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
          SecureStore.getItemAsync(ID_TOKEN_KEY),
        ]);
        if (!refreshToken) {
          await clearStoredCredentials();
          if (active) setStatus('signedOut');
          return;
        }

        const refreshed = preserveSessionTokens(
          await AuthSession.refreshAsync({ clientId: CLIENT_ID, refreshToken }, discovery),
          new AuthSession.TokenResponse({
            accessToken: '',
            refreshToken,
            ...(idToken ? { idToken } : {}),
          }),
        );
        const profile = await loadIdentity(refreshed, discovery);
        if (active) await acceptSession(refreshed, profile);
      } catch {
        await clearStoredCredentials();
        if (active) {
          sessionRef.current = null;
          setIdentity(null);
          setError('sessionExpired');
          setStatus('signedOut');
        }
      }
    };

    void restore();
    return () => {
      active = false;
    };
  }, [acceptSession, discovery]);

  useEffect(() => {
    if (discovery || status !== 'loading') return;
    const timer = setTimeout(() => {
      if (!restored.current) {
        setError('unavailable');
        setStatus('signedOut');
      }
    }, 10_000);
    return () => clearTimeout(timer);
  }, [discovery, status]);

  useEffect(() => {
    if (
      status !== 'signedOut' ||
      !request ||
      !discovery ||
      silentLoginAttempted.current
    ) {
      return;
    }

    silentLoginAttempted.current = true;
    silentLoginPending.current = true;
    setError(null);
    setStatus('signingIn');

    void (async () => {
      try {
        const authUrl = await request.makeAuthUrlAsync(discovery);
        await promptAsync({ url: withSilentPrompt(authUrl) });
      } catch {
        silentLoginPending.current = false;
        setError('failed');
        setStatus('signedOut');
      }
    })();
  }, [discovery, promptAsync, request, status]);

  useEffect(() => {
    if (!response || !request || !discovery || handledResponse.current === response) return;
    handledResponse.current = response;
    const wasSilentLogin = silentLoginPending.current;
    silentLoginPending.current = false;

    if (response.type === 'success') {
      const codeVerifier = request.codeVerifier;
      if (!codeVerifier || !response.params.code) {
        setError('failed');
        setStatus('signedOut');
        return;
      }

      setStatus('signingIn');
      void AuthSession.exchangeCodeAsync(
        {
          clientId: CLIENT_ID,
          code: response.params.code,
          redirectUri,
          extraParams: { code_verifier: codeVerifier },
        },
        discovery,
      )
        .then(async (tokens) => {
          const profile = await loadIdentity(tokens, discovery);
          await acceptSession(tokens, profile);
        })
        .catch(() => {
          sessionRef.current = null;
          setIdentity(null);
          setError('failed');
          setStatus('signedOut');
        });
      return;
    }

    if (response.type === 'error') {
      if (wasSilentLogin && NO_SSO_SESSION_ERRORS.has(response.params.error ?? '')) {
        setError(null);
        setStatus('signedOut');
        return;
      }
      setError('failed');
      setStatus('signedOut');
    } else if (response.type === 'cancel' || response.type === 'dismiss') {
      setError(wasSilentLogin ? null : 'cancelled');
      setStatus('signedOut');
    } else {
      setError(wasSilentLogin ? null : 'failed');
      setStatus('signedOut');
    }
  }, [acceptSession, discovery, redirectUri, request, response]);

  const signIn = useCallback(async () => {
    if (!request || !discovery) {
      setError('unavailable');
      return;
    }
    silentLoginPending.current = false;
    setError(null);
    setStatus('signingIn');
    try {
      const result = await promptAsync();
      if (result.type === 'error') {
        setError('failed');
        setStatus('signedOut');
      } else if (result.type === 'cancel' || result.type === 'dismiss') {
        setError('cancelled');
        setStatus('signedOut');
      }
    } catch {
      setError('failed');
      setStatus('signedOut');
    }
  }, [discovery, promptAsync, request]);

  const switchUser = useCallback(async () => {
    const current = sessionRef.current;
    sessionRef.current = null;
    setAccessTokenProvider();
    setIdentity(null);
    setError(null);
    setStatus('signingOut');

    try {
      await clearStoredCredentials();
      if (!discovery?.endSessionEndpoint) throw new Error('OIDC logout is not configured');

      const logoutUrl = new URL(discovery.endSessionEndpoint);
      logoutUrl.searchParams.set('client_id', CLIENT_ID);
      logoutUrl.searchParams.set('post_logout_redirect_uri', redirectUri);
      if (current?.idToken) logoutUrl.searchParams.set('id_token_hint', current.idToken);
      const result = await WebBrowser.openAuthSessionAsync(logoutUrl.toString(), redirectUri);
      if (result.type === 'cancel' || result.type === 'dismiss') setError('logoutFailed');
    } catch {
      setError('logoutFailed');
    } finally {
      setStatus('signedOut');
    }
  }, [discovery, redirectUri]);

  const value = useMemo<CustomerAuthState>(
    () => ({
      status,
      identity,
      error,
      canSignIn,
      signIn,
      switchUser,
      getAccessToken,
    }),
    [canSignIn, error, getAccessToken, identity, signIn, status, switchUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useCustomerAuth(): CustomerAuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  return value;
}

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useCustomerAuth, type CustomerAuthState } from '../src/auth';
import { api } from '../src/config';
import { HomeScreen } from '../src/HomeScreen';
import { LocaleProvider } from '../src/locale';

jest.mock('../src/auth', () => ({
  useCustomerAuth: jest.fn(),
}));

jest.mock('../src/config', () => ({
  APP_ROLE: 'customer',
  api: { ready: jest.fn(), live: jest.fn() },
}));

const ready = api.ready as jest.Mock;
const auth = useCustomerAuth as jest.MockedFunction<typeof useCustomerAuth>;

function renderScreen(initial: 'en' | 'ar' = 'en') {
  const client = new QueryClient({
    // gcTime Infinity: no garbage-collection timers left running after the test, so Jest exits cleanly.
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <LocaleProvider initial={initial}>
          <HomeScreen />
        </LocaleProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('customer HomeScreen', () => {
  const signedIn = () => {
    auth.mockReturnValue({
      status: 'signedIn',
      identity: { displayName: 'Customer One', email: 'one@example.test' },
      error: null,
      canSignIn: true,
      signIn: jest.fn(),
      switchUser: jest.fn(),
      getAccessToken: jest.fn(),
    } satisfies CustomerAuthState);
  };

  // The first render of the React Native tree loads and initialises its modules once; on a busy
  // machine (the full monorepo gate builds in parallel) that alone took 7–9 s. Pay it here, with
  // its own limit, so each test below keeps Jest's default 5 s limit for its own work.
  beforeAll(async () => {
    signedIn();
    ready.mockResolvedValue({
      status: 'up',
      checkedAt: '2026-01-01T00:00:00.000Z',
      version: '0',
      checks: [{ name: 'database', status: 'up', latencyMs: 1 }],
    });
    const warm = renderScreen();
    await screen.findByLabelText('Database: Operational');
    warm.unmount();
  }, 60_000);

  beforeEach(() => {
    ready.mockReset();
    signedIn();
  });

  it('shows each dependency status from the API', async () => {
    ready.mockResolvedValue({
      status: 'down',
      checkedAt: '2026-01-01T00:00:00.000Z',
      version: '0',
      checks: [
        { name: 'database', status: 'up', latencyMs: 1 },
        { name: 'cache', status: 'down', latencyMs: 1 },
        { name: 'queue', status: 'up', latencyMs: 1 },
      ],
    });
    renderScreen();
    expect(screen.getByText('Customer App')).toBeTruthy();
    expect(screen.getByText('Customer One')).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText('Cache: Unavailable')).toBeTruthy());
    expect(screen.getByLabelText('Database: Operational')).toBeTruthy();
  });

  it('shows an explicit error and retries when the API is unreachable', async () => {
    ready.mockRejectedValue(new Error('Network request failed'));
    renderScreen();
    await waitFor(() => expect(screen.getByText('The API could not be reached.')).toBeTruthy());
    ready.mockResolvedValue({
      status: 'up',
      checkedAt: '2026-01-01T00:00:00.000Z',
      version: '0',
      checks: [],
    });
    fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(ready).toHaveBeenCalledTimes(2));
    expect(await screen.findByLabelText('API: Operational')).toBeTruthy();
  });

  it('switches to Arabic', async () => {
    ready.mockResolvedValue({
      status: 'up',
      checkedAt: '2026-01-01T00:00:00.000Z',
      version: '0',
      checks: [],
    });
    renderScreen('en');
    await screen.findByLabelText('API: Operational');
    fireEvent.press(screen.getByRole('button', { name: 'العربية' }));
    expect(screen.getByText('تطبيق العملاء')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'English' })).toBeTruthy();
    expect(screen.getByLabelText('واجهة البرمجة: يعمل')).toBeTruthy();
  });

  it('lets a signed-out user start Keycloak sign-in', async () => {
    const signIn = jest.fn(async () => {});
    auth.mockReturnValue({
      status: 'signedOut',
      identity: null,
      error: null,
      canSignIn: true,
      signIn,
      switchUser: jest.fn(),
      getAccessToken: jest.fn(),
    });

    renderScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('disables sign-in when Keycloak is unavailable', () => {
    auth.mockReturnValue({
      status: 'signedOut',
      identity: null,
      error: 'unavailable',
      canSignIn: false,
      signIn: jest.fn(),
      switchUser: jest.fn(),
      getAccessToken: jest.fn(),
    });

    renderScreen();
    expect(screen.getByRole('button', { name: 'Sign in' }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(
      screen.getAllByText('The local sign-in service is unavailable. Check Keycloak and try again.'),
    ).toHaveLength(1);
  });

  it('offers account switching for the active user', async () => {
    const switchUser = jest.fn(async () => {});
    auth.mockReturnValue({
      status: 'signedIn',
      identity: { displayName: 'Customer One' },
      error: null,
      canSignIn: true,
      signIn: jest.fn(),
      switchUser,
      getAccessToken: jest.fn(),
    });
    ready.mockResolvedValue({
      status: 'up',
      checkedAt: '2026-01-01T00:00:00.000Z',
      version: '0',
      checks: [],
    });

    renderScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Switch user' }));
    expect(switchUser).toHaveBeenCalledTimes(1);
  });
});

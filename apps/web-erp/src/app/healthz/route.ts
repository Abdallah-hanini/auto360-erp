import { configComplete } from '@/lib/config';

// Liveness of the web server itself, used by smoke tests and hosting probes.
export const dynamic = 'force-dynamic';

export function GET() {
  // `config`: whether the server settings are complete (no names or values are shown).
  return Response.json(
    { status: 'up', config: configComplete() ? 'complete' : 'incomplete' },
    { headers: { 'cache-control': 'no-store' } },
  );
}

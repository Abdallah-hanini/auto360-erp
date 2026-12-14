import { NextResponse, type NextRequest } from 'next/server';
import { webConfig } from '@/lib/config';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A photo of a shared report: the link's token is the only key (no session). Never cached. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string; photoId: string }> },
) {
  const { token, photoId } = await params;
  if (!TOKEN.test(token) || !UUID.test(photoId)) return new NextResponse('Not found', { status: 404 });
  const size = req.nextUrl.searchParams.get('size') === 'thumb' ? '?size=thumb' : '';
  let res: Response;
  try {
    res = await fetch(
      `${webConfig().API_INTERNAL_URL}/api/v1/public/inspection-reports/${token}/photos/${photoId}${size}`,
      { cache: 'no-store' },
    );
  } catch {
    return new NextResponse('Unavailable', { status: 503 });
  }
  if (!res.ok || !res.body) return new NextResponse(null, { status: res.status === 404 ? 404 : res.status });
  return new NextResponse(res.body, {
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
      'content-disposition': 'inline',
    },
  });
}

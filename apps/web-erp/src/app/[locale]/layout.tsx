import { getDirection, isLocale, SUPPORTED_LOCALES, translate } from '@erp/localization';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { configComplete } from '@/lib/config';
import { themePreference } from '@/lib/preferences';
import { themeAttributes, themeScript } from '@/lib/theme';

export function generateStaticParams() {
  return SUPPORTED_LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const name = isLocale(locale) ? translate(locale, 'app.brand') : 'AUTO360';
  return { title: { default: name, template: `%s · ${name}` } };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const theme = await themePreference();
  const { scheme, palette } = themeAttributes(theme);
  return (
    <html
      lang={locale}
      dir={getDirection(locale)}
      data-theme={scheme}
      data-palette={palette}
      data-theme-pref={theme}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh antialiased">
        {configComplete() ? (
          children
        ) : (
          <main className="flex min-h-dvh items-center justify-center px-4">
            <div role="alert" className="max-w-md text-center">
              <h1 className="mb-2 text-xl font-semibold">{translate(locale, 'setup.incompleteTitle')}</h1>
              <p className="text-[var(--color-text-muted)]">{translate(locale, 'setup.incompleteBody')}</p>
            </div>
          </main>
        )}
      </body>
    </html>
  );
}

import { HealthPanel } from '@erp/mobile-ui';
import { fontSize, palette, spacing } from '@erp/design-tokens';
import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCustomerAuth } from './auth';
import { api } from './config';
import { useLocale } from './locale';

export function HomeScreen() {
  const { t, dir, locale, toggle } = useLocale();
  const auth = useCustomerAuth();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const p = palette[scheme];
  const health = useQuery({
    queryKey: ['health', 'ready'],
    queryFn: () => api.ready(),
    refetchInterval: 60_000,
    enabled: auth.status === 'signedIn',
  });
  const authError = auth.error
    ? {
        failed: t('auth.failed'),
        cancelled: t('auth.cancelled'),
        logoutFailed: t('auth.logoutFailed'),
        sessionExpired: t('auth.sessionExpired'),
        unavailable: t('auth.unavailable'),
      }[auth.error]
    : null;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: p.background }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={[styles.content, { direction: dir }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: p.text }]}>
            {t('app.customer.name')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLanguage={locale === 'ar' ? 'en' : 'ar'}
            onPress={toggle}
            style={[styles.lang, { borderColor: p.border }]}
          >
            <Text style={{ color: p.text, fontWeight: '600' }}>{t('common.switchLanguage')}</Text>
          </Pressable>
        </View>
        <Text style={{ color: p.textMuted, fontSize: fontSize.md }}>{t('customer.home.subtitle')}</Text>
        {auth.status === 'signedIn' ? (
          <>
            <View style={[styles.account, { borderColor: p.border, backgroundColor: p.surface }]}>
              <View style={styles.accountCopy}>
                <Text style={{ color: p.textMuted, fontSize: fontSize.sm }}>{t('auth.signedInAs')}</Text>
                <Text style={[styles.accountName, { color: p.text }]}>{auth.identity?.displayName}</Text>
                {auth.identity?.email ? (
                  <Text style={{ color: p.textMuted, fontSize: fontSize.sm }}>{auth.identity.email}</Text>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => void auth.switchUser()}
                style={[styles.action, { borderColor: p.border, backgroundColor: p.background }]}
              >
                <Text style={{ color: p.text, fontWeight: '600' }}>{t('auth.switchUser')}</Text>
              </Pressable>
            </View>
            <Text style={[styles.notice, { color: p.warning, backgroundColor: p.warningBg }]}>
              {t('foundation.notice')}
            </Text>
            {authError ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: p.danger }]}>
                {authError}
              </Text>
            ) : null}
            <HealthPanel
              scheme={scheme}
              locale={locale}
              t={t}
              report={health.data}
              loading={health.isPending}
              failed={health.isError}
              onRetry={() => void health.refetch()}
            />
          </>
        ) : auth.status === 'signedOut' ? (
          <View style={[styles.panel, { borderColor: p.border, backgroundColor: p.surface }]}>
            <Text style={[styles.prompt, { color: p.text }]}>{t('auth.customerPrompt')}</Text>
            <Text style={{ color: p.textMuted, fontSize: fontSize.sm }}>{t('auth.customerHint')}</Text>
            {authError || !auth.canSignIn ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: p.danger }]}>
                {authError ?? t('auth.unavailable')}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={!auth.canSignIn}
              onPress={() => void auth.signIn()}
              style={[
                styles.primaryAction,
                { backgroundColor: p.primary, opacity: auth.canSignIn ? 1 : 0.55 },
              ]}
            >
              <Text style={{ color: p.onPrimary, fontWeight: '700' }}>{t('auth.signIn')}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.panel, { borderColor: p.border, backgroundColor: p.surface }]}>
            <Text accessibilityRole="header" style={[styles.prompt, { color: p.text }]}>
              {auth.status === 'signingOut' ? t('auth.signingOut') : t('auth.signingIn')}
            </Text>
            {authError ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: p.danger }]}>
                {authError}
              </Text>
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  title: { fontSize: fontSize.xxl, fontWeight: '700', flexShrink: 1 },
  panel: { padding: spacing.lg, borderWidth: 1, borderRadius: 10, gap: spacing.md },
  prompt: { fontSize: fontSize.lg, fontWeight: '700' },
  error: { fontSize: fontSize.sm, fontWeight: '600' },
  account: {
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: 10,
    gap: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accountCopy: { flex: 1, gap: spacing.xs },
  accountName: { fontSize: fontSize.md, fontWeight: '700' },
  action: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryAction: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  lang: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: 8,
    justifyContent: 'center',
  },
  notice: { padding: spacing.md, borderRadius: 8, fontSize: fontSize.sm },
});

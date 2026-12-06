import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Shadows, Spacing, Typography } from '../../constants/theme';
import { useTranslation } from '../../i18n';
import { PressableScale } from '../PressableScale';

export interface SessionSummaryViewProps {
  sessionCompleted: boolean;
  sessionCount: number;
  selectedDeckName: string;
  failedCount?: number;
  isPracticeMode?: boolean;
  colors: {
    background: string;
    surface: string;
    surfaceHighlight: string;
    border: string;
    primary: string;
    text: string;
    textMuted: string;
  };
  onExitSession: () => void;
  onPracticeAll: () => void;
  onReviewDueAgain?: () => void;
}

/** Resumen moderno al finalizar un repaso o al abrir un mazo ya al día. */
export const SessionSummaryView = memo(function SessionSummaryView({
  sessionCompleted,
  sessionCount,
  selectedDeckName,
  failedCount = 0,
  isPracticeMode = false,
  colors,
  onExitSession,
  onPracticeAll,
  onReviewDueAgain,
}: SessionSummaryViewProps) {
  const { t } = useTranslation();
  const hasErrors = failedCount > 0;
  const accentColor = hasErrors ? '#F59E0B' : '#10B981';
  const iconBg = hasErrors ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.14)';

  const title = hasErrors
    ? t('review.pendingReinforceTitle')
    : sessionCompleted
      ? t('review.completedTitle')
      : t('review.deckCompletedTitle');

  const subtitle = hasErrors
    ? isPracticeMode
      ? failedCount === 1
        ? t('review.practiceErrorsOne')
        : t('review.practiceErrorsMany', { count: failedCount })
      : failedCount === 1
        ? t('review.pendingReinforceOne')
        : t('review.pendingReinforceMany', { count: failedCount })
    : sessionCompleted
      ? sessionCount === 1
        ? t('review.sessionCompletedOne')
        : t('review.sessionCompletedMany', { count: sessionCount })
      : t('review.deckCompletedSub');

  const showStatsCard = sessionCompleted || hasErrors;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Animated.View entering={FadeInDown.duration(260)} style={styles.content}>
        <View style={[styles.statusEmblem, { backgroundColor: iconBg }]}>
          <Ionicons
            name={hasErrors ? 'refresh' : 'checkmark-done'}
            size={34}
            color={accentColor}
          />
        </View>

        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>

        {Boolean(selectedDeckName) && (
          <Text style={[styles.deckName, { color: colors.primary }]} numberOfLines={1}>
            {selectedDeckName}
          </Text>
        )}

        <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>

        {showStatsCard && (
          <View style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.statColumn}>
              <Text style={[styles.statValue, { color: colors.text }]}>{sessionCount}</Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{t('review.statReviewed')}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
            <View style={styles.statColumn}>
              <Text style={[styles.statValue, { color: hasErrors ? '#F59E0B' : '#10B981' }]}>
                {failedCount}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                {hasErrors ? (isPracticeMode ? t('review.statErrors') : t('review.statPending')) : t('review.statErrors')}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.actionsColumn}>
          {hasErrors && onReviewDueAgain ? (
            <>
              <PressableScale
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                onPress={onReviewDueAgain}
              >
                <Text style={styles.primaryBtnText}>
                  {isPracticeMode ? t('review.practiceErrorsNow') : t('review.reviewPendingNow')}
                </Text>
              </PressableScale>

              <PressableScale
                style={[styles.secondaryBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                onPress={onExitSession}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.text }]}>{t('review.backToDecks')}</Text>
              </PressableScale>
            </>
          ) : (
            <>
              <PressableScale
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                onPress={onExitSession}
              >
                <Text style={styles.primaryBtnText}>{t('review.backToDecks')}</Text>
              </PressableScale>

              <PressableScale
                style={[styles.secondaryBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                onPress={onPracticeAll}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>{t('review.practiceAll')}</Text>
              </PressableScale>
            </>
          )}
        </View>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
  },
  statusEmblem: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  title: {
    ...Typography.h2,
    fontSize: 26,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  deckName: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 6,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: Spacing.md,
    marginBottom: Spacing.xl,
    ...Shadows.card,
  },
  statColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 36,
  },
  actionsColumn: {
    width: '100%',
    gap: Spacing.sm + 2,
  },
  primaryBtn: {
    width: '100%',
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  primaryBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 16,
  },
  secondaryBtn: {
    width: '100%',
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  secondaryBtnText: {
    fontWeight: '600',
    fontSize: 15,
  },
});

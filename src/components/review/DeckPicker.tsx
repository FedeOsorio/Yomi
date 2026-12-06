import { Ionicons } from '@expo/vector-icons';
import { useCallback } from 'react';
import { FlatList, Platform, StyleSheet, Text, View } from 'react-native';
import { ALL_LANGUAGES, DeckWithStats, SUPPORTED_LANGUAGES } from '../../../lib/deck-service';
import { Shadows, Spacing, Typography } from '../../constants/theme';
import { useTranslation } from '../../i18n';
import { PressableScale } from '../PressableScale';

interface DeckPickerProps {
  decks: DeckWithStats[];
  colors: { primary: string; surface: string; border: string; text: string; textMuted: string };
  onSelectDeck: (deckId: string, deckName: string, hasDue: boolean) => void;
  onGoToDecks: () => void;
}

/** Pantalla inicial de Repaso: encabezado con las tarjetas pendientes y la cuadrícula de mazos. */
export function DeckPicker({ decks, colors, onSelectDeck, onGoToDecks }: DeckPickerProps) {
  const { t } = useTranslation();
  const totalDue = decks.reduce((acc, d) => acc + (d.dueCount || 0), 0);

  const renderItem = useCallback(
    ({ item }: { item: DeckWithStats }) => {
      const isCustom = item.type === 'custom';
      const langMeta = ALL_LANGUAGES.find((l) => l.code === item.languageCode) || SUPPORTED_LANGUAGES[0];
      const dueCount = item.dueCount || 0;
      const cardsInReview = item.activeCardsCount !== undefined ? item.activeCardsCount : item.wordCount || 0;
      const hasDue = dueCount > 0;
      const accent = isCustom ? '#10B981' : colors.primary;

      return (
        <PressableScale
          style={[
            styles.gridCard,
            {
              backgroundColor: colors.surface,
              borderColor: hasDue ? accent : colors.border,
            },
          ]}
          scaleTo={0.97}
          onPress={() => onSelectDeck(item.id, item.name, hasDue)}
        >
          <View style={styles.gridCardTopRow}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: isCustom ? 'rgba(16, 185, 129, 0.14)' : 'rgba(59, 130, 246, 0.14)',
                },
              ]}
            >
              {isCustom ? (
                <Ionicons name="layers" size={18} color="#10B981" />
              ) : (
                <Text style={styles.gridFlagEmoji}>{langMeta.flag}</Text>
              )}
            </View>

            <Text
              style={[
                styles.gridDueText,
                { color: hasDue ? '#F59E0B' : colors.textMuted },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit={true}
            >
              {hasDue
                ? dueCount === 1
                  ? t('review.pendingCard', { count: dueCount })
                  : t('review.pendingCards', { count: dueCount })
                : t('review.upToDate')}
            </Text>
          </View>

          <View style={styles.gridCardBody}>
            <Text style={[styles.gridCardTitle, { color: colors.text }]} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={[styles.gridCardSub, { color: colors.textMuted }]} numberOfLines={1}>
              {isCustom ? t('decks.custom') : langMeta?.label || 'General'} • {cardsInReview}{' '}
              {cardsInReview === 1
                ? isCustom
                  ? t('deckDetail.card')
                  : t('deckDetail.word')
                : isCustom
                  ? t('deckDetail.cards')
                  : t('deckDetail.words')}
            </Text>
          </View>

          <View style={styles.gridCardFooter}>
            <Text
              style={[
                styles.gridCardActionText,
                { color: hasDue ? accent : colors.textMuted },
              ]}
            >
              {hasDue ? t('review.reviewNow') : t('review.practice')}
            </Text>
            <Ionicons
              name="chevron-forward"
              size={14}
              color={hasDue ? accent : colors.textMuted}
            />
          </View>
        </PressableScale>
      );
    },
    [colors, onSelectDeck, t]
  );

  return (
    <>
      {decks.length > 0 && (
        <View style={styles.selectionHeader}>
          <Text style={[styles.selectionHeadline, { color: colors.text }]}>{t('review.chooseDeckToReview')}</Text>
          <Text style={[styles.selectionSubhead, { color: totalDue > 0 ? colors.primary : colors.textMuted }]}>
            {totalDue > 0
              ? totalDue === 1
                ? t('review.pendingCard', { count: totalDue })
                : t('review.pendingCards', { count: totalDue })
              : t('review.allUpToDate')}
          </Text>
        </View>
      )}

      {decks.length === 0 ? (
        <View style={styles.emptyGridContainer}>
          <View style={[styles.emptyEmblem, { backgroundColor: 'rgba(59, 130, 246, 0.12)' }]}>
            <Ionicons name="albums-outline" size={34} color={colors.primary} />
          </View>
          <Text style={[styles.emptyGridTitle, { color: colors.text }]}>{t('review.noCardsDue')}</Text>
          <Text style={[styles.emptyGridSub, { color: colors.textMuted }]}>
            {t('review.noCardsDueSub')}
          </Text>
          <PressableScale
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: Spacing.lg }]}
            onPress={onGoToDecks}
          >
            <Text style={styles.primaryBtnText}>{t('review.goToMyDecks')}</Text>
          </PressableScale>
        </View>
      ) : (
        <FlatList
          data={decks}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridColumnWrapper}
          contentContainerStyle={styles.gridContentContainer}
          showsVerticalScrollIndicator={false}
          renderItem={renderItem}
          removeClippedSubviews={Platform.OS === 'android'}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={3}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  primaryBtn: {
    minHeight: 50,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 16,
  },
  selectionHeader: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    marginBottom: Spacing.md,
  },
  selectionHeadline: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  selectionSubhead: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 4,
  },
  gridColumnWrapper: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
  },
  gridContentContainer: {
    paddingBottom: 100,
  },
  gridCard: {
    flex: 1,
    minHeight: 148,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
    justifyContent: 'space-between',
    ...Shadows.card,
  },
  gridCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gridFlagEmoji: {
    fontSize: 18,
    includeFontPadding: false,
  },
  gridDueText: {
    fontSize: 12,
    fontWeight: '600',
    includeFontPadding: false,
    flexShrink: 1,
    textAlign: 'right',
  },
  gridCardBody: {
    marginVertical: Spacing.xs,
  },
  gridCardTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    lineHeight: 20,
    marginBottom: 2,
  },
  gridCardSub: {
    fontSize: 12,
  },
  gridCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  gridCardActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyGridContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
    paddingBottom: 80,
  },
  emptyEmblem: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  emptyGridTitle: {
    ...Typography.h2,
    fontWeight: '700',
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  emptyGridSub: {
    ...Typography.bodySmall,
    textAlign: 'center',
    lineHeight: 20,
  },
});

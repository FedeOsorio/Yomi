import { memo, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { DynamicQuestionType } from '../../../lib/dynamic-options';
import { Shadows, Spacing } from '../../constants/theme';
import { useTranslation } from '../../i18n';
import { PressableScale } from '../PressableScale';

export interface ReviewMethodModalProps {
  visible: boolean;
  pendingSelection: {
    deckId: string;
    deckName: string;
    hasDue: boolean;
    languageCode?: string;
  } | null;
  colors: {
    primary: string;
    surface: string;
    surfaceHighlight: string;
    border: string;
    text: string;
    textMuted: string;
  };
  onClose: () => void;
  onSelectClassic: () => void;
  onSelectDynamic: (target: DynamicQuestionType) => void;
  onSelectConjugation?: () => void;
}

/** Cómo estudiar un mazo de idioma: repaso clásico, modo dinámico (lectura o significado) o conjugaciones. */
export const ReviewMethodModal = memo(function ReviewMethodModal({
  visible,
  pendingSelection,
  colors,
  onClose,
  onSelectClassic,
  onSelectDynamic,
  onSelectConjugation,
}: ReviewMethodModalProps) {
  const isJapanese = Boolean(pendingSelection?.languageCode?.startsWith('ja'));
  const { t } = useTranslation();
  const [step, setStep] = useState<'method' | 'dynamicTarget'>('method');

  useEffect(() => {
    if (!visible) setStep('method');
  }, [visible]);

  const handleClose = () => {
    setStep('method');
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={() => (step === 'dynamicTarget' ? setStep('method') : handleClose())}
    >
      <Pressable style={styles.modalBackdrop} onPress={handleClose}>
        <Pressable
          style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.modalHeaderRow}>
            {step === 'dynamicTarget' && (
              <TouchableOpacity
                onPress={() => setStep('method')}
                style={styles.modalBackBtn}
                hitSlop={8}
              >
                <Ionicons name="arrow-back" size={22} color={colors.text} />
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]} numberOfLines={1}>
                {pendingSelection?.deckName}
              </Text>
              <Text style={[styles.modalSub, { color: pendingSelection?.hasDue ? colors.primary : '#10B981' }]}>
                {step === 'dynamicTarget'
                  ? t('review.dynamicMode')
                  : pendingSelection?.hasDue
                    ? t('review.srsOfficial')
                    : t('review.freePracticeMode')}
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.modalCloseBtn} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {step === 'method' ? (
            <Animated.View key="method" entering={FadeIn.duration(160)}>
              <Text style={[styles.modalSectionLabel, { color: colors.textMuted }]}>
                {t('review.howToStudy')}
              </Text>

              {/* Opción 1: Modo Clásico */}
              <PressableScale
                style={[styles.methodOptionCard, { backgroundColor: colors.surfaceHighlight, borderColor: colors.border }]}
                scaleTo={0.98}
                onPress={onSelectClassic}
              >
                <View style={[styles.methodIconBox, { backgroundColor: colors.surface }]}>
                  <Ionicons name="create-outline" size={24} color={colors.text} />
                </View>
                <View style={styles.methodTextCol}>
                  <Text style={[styles.methodTitle, { color: colors.text }]} numberOfLines={1}>
                    {t('review.classicMode')}
                  </Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]} numberOfLines={2}>
                    {t('review.classicModeDesc')}
                  </Text>
                </View>
                <View style={styles.trailingIconBox}>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>
              </PressableScale>

              {/* Opción 2: Modo Dinámico (pasa a elegir Lectura o Significado) */}
              <PressableScale
                style={[
                  styles.methodOptionCard,
                  {
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    borderColor: '#10B981',
                  },
                ]}
                scaleTo={0.98}
                onPress={() => setStep('dynamicTarget')}
              >
                <View style={[styles.methodIconBox, { backgroundColor: '#10B981' }]}>
                  <Ionicons name="options-outline" size={24} color="#FFF" />
                </View>
                <View style={styles.methodTextCol}>
                  <Text style={[styles.methodTitle, { color: colors.text }]} numberOfLines={1}>
                    {t('review.dynamicMode')}
                  </Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]} numberOfLines={2}>
                    {t('review.dynamicModeDesc')}
                  </Text>
                </View>
                <View style={styles.trailingIconBox}>
                  <Ionicons name="chevron-forward" size={18} color="#10B981" />
                </View>
              </PressableScale>

              {/* Opción 3: Práctica de Conjugaciones (Solo mazos de japonés) */}
              {isJapanese && onSelectConjugation && (
                <>
                  <View style={[styles.sectionDivider, { backgroundColor: colors.border }]} />
                  <PressableScale
                    style={[
                      styles.methodOptionCard,
                      {
                        backgroundColor: colors.primary + '12',
                        borderColor: colors.primary,
                      },
                    ]}
                    scaleTo={0.98}
                    onPress={onSelectConjugation}
                  >
                    <View style={[styles.methodIconBox, { backgroundColor: colors.primary }]}>
                      <Ionicons name="sparkles" size={24} color="#FFF" />
                    </View>
                    <View style={styles.methodTextCol}>
                      <Text style={[styles.methodTitle, { color: colors.text }]} numberOfLines={1}>
                        {t('review.conjugationMode')}
                      </Text>
                      <Text style={[styles.methodDesc, { color: colors.textMuted }]} numberOfLines={2}>
                        {t('review.conjugationModeDesc')}
                      </Text>
                    </View>
                    <View style={styles.trailingIconBox}>
                      <Ionicons name="chevron-forward" size={18} color={colors.primary} />
                    </View>
                  </PressableScale>
                </>
              )}
            </Animated.View>
          ) : (
            <Animated.View key="dynamicTarget" entering={FadeIn.duration(160)}>
              <Text style={[styles.modalSectionLabel, { color: colors.textMuted }]}>
                {t('review.dynamicEvaluateTitle')}
              </Text>

              {/* Evaluar Lectura */}
              <PressableScale
                style={[
                  styles.methodOptionCard,
                  {
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    borderColor: '#10B981',
                  },
                ]}
                scaleTo={0.98}
                onPress={() => onSelectDynamic('reading')}
              >
                <View style={[styles.methodIconBox, { backgroundColor: '#10B981' }]}>
                  <Ionicons name="volume-high-outline" size={24} color="#FFF" />
                </View>
                <View style={styles.methodTextCol}>
                  <Text style={[styles.methodTitle, { color: colors.text }]} numberOfLines={1}>
                    {t('review.dynamicEvaluateReading')}
                  </Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]} numberOfLines={2}>
                    {t('review.dynamicEvaluateReadingDesc')}
                  </Text>
                </View>
                <View style={styles.trailingIconBox}>
                  <Ionicons name="chevron-forward" size={18} color="#10B981" />
                </View>
              </PressableScale>

              {/* Evaluar Significado */}
              <PressableScale
                style={[styles.methodOptionCard, { backgroundColor: colors.surfaceHighlight, borderColor: colors.border }]}
                scaleTo={0.98}
                onPress={() => onSelectDynamic('meaning')}
              >
                <View style={[styles.methodIconBox, { backgroundColor: colors.surface }]}>
                  <Ionicons name="book-outline" size={24} color={colors.text} />
                </View>
                <View style={styles.methodTextCol}>
                  <Text style={[styles.methodTitle, { color: colors.text }]} numberOfLines={1}>
                    {t('review.dynamicEvaluateMeaning')}
                  </Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]} numberOfLines={2}>
                    {t('review.dynamicEvaluateMeaningDesc')}
                  </Text>
                </View>
                <View style={styles.trailingIconBox}>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>
              </PressableScale>
            </Animated.View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
});

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: Spacing.lg,
    paddingBottom: 40,
    ...Shadows.card,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.md,
  },
  modalBackBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.xs,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  modalSub: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: Spacing.sm,
  },
  modalSectionLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
  },
  methodOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: Spacing.sm,
    // Altura fija: las opciones miden lo mismo aunque sus textos tengan distinto largo
    height: 84,
  },
  methodIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  methodTextCol: {
    flex: 1,
    marginRight: Spacing.sm,
    justifyContent: 'center',
  },
  methodTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  methodDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  trailingIconBox: {
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionDivider: {
    height: 1,
    marginTop: Spacing.xs,
    marginBottom: Spacing.md,
  },
});

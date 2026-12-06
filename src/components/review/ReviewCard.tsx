import { useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { speakCard } from '../../../lib/audio-service';
import { DynamicOption, DynamicQuestion } from '../../../lib/dynamic-options';
import { getCardMediaUris, isMediaPlaceholder } from '../../../lib/media-service';
import { PressableScale } from '../PressableScale';
import { CardVideo } from '../media/CardVideo';
import { CardImage } from '../media/CardImage';
import { detectTextLanguage, formatJapaneseReading } from '../../../lib/japanese-utils';
import { DueCardWithContext } from '../../../lib/srs-engine';
import { parseAux } from '../../../lib/word-aux';
import { Spacing, Typography } from '../../constants/theme';
import { useTranslation } from '../../i18n';
import { CardEvaluation, StudyMode } from '../../stores/reviewStore';
import { ReviewTextInputSection } from './ReviewTextInputSection';
import { SyllableBreakdownView } from './SyllableBreakdownView';

type Colors = {
  primary: string;
  surface: string;
  surfaceHighlight: string;
  border: string;
  text: string;
  textMuted: string;
  danger: string;
};

interface ReviewCardProps {
  card: DueCardWithContext;
  lang: string;
  isChecked: boolean;
  isCustomCard: boolean;
  /** Se pregunta solo el significado (palabras solo en kana) */
  asksForMeaning: boolean;
  evaluation: CardEvaluation | null;
  meaningsList: string[];
  colors: Colors;
  frontStyle: object;
  backStyle: object;
  autoAdvanceStyle?: object;
  onSubmitText: () => void;
  studyMode?: StudyMode;
  dynamicQuestion?: DynamicQuestion | null;
  selectedDynamicOptionId?: string | null;
  selectedDynamicOptionLabel?: string | null;
  onSelectDynamicOption?: (option: DynamicOption) => void;
}

/** Tarjeta de repaso con giro 3D: frente con la pregunta, dorso con la respuesta. */
export function ReviewCard({
  card: currentCard,
  lang,
  isChecked,
  isCustomCard,
  asksForMeaning,
  evaluation,
  meaningsList,
  colors,
  frontStyle,
  backStyle,
  autoAdvanceStyle,
  onSubmitText,
  studyMode = 'classic',
  dynamicQuestion = null,
  selectedDynamicOptionId = null,
  selectedDynamicOptionLabel = null,
  onSelectDynamicOption,
}: ReviewCardProps) {
  const { t } = useTranslation();
  const isIdeographic = lang.startsWith('zh') || lang.startsWith('ja');
  const isJapanese = lang.startsWith('ja');
  const isDynamic = studyMode === 'dynamic' && !isCustomCard && Boolean(dynamicQuestion);

  const aux = useMemo(() => parseAux(currentCard.auxiliaryInfo), [currentCard.auxiliaryInfo]);
  const kanjiReadings = aux.kanjiReadings;
  const frontVideos = useMemo(() => getCardMediaUris(aux, 'video', 'front'), [aux]);
  const backVideos = useMemo(() => getCardMediaUris(aux, 'video', 'back'), [aux]);
  const frontImages = useMemo(() => getCardMediaUris(aux, 'image', 'front'), [aux]);
  const backImages = useMemo(() => getCardMediaUris(aux, 'image', 'back'), [aux]);

  const isFrontPlaceholderOnly = useMemo(
    () =>
      (frontVideos.length > 0 || frontImages.length > 0) &&
      isMediaPlaceholder(currentCard.displayText),
    [frontVideos.length, frontImages.length, currentCard.displayText]
  );

  return (
    <View>
      {/* Guía sobre la tarjeta. Al responder se oculta pero conserva su lugar: así la tarjeta no salta al girar */}
      {(isDynamic || (isIdeographic && !asksForMeaning && !isCustomCard)) && (
        <Text style={[styles.optionsGuidanceText, { color: colors.textMuted, opacity: isChecked ? 0 : 1 }]}>
          {isDynamic
            ? dynamicQuestion?.type === 'meaning'
              ? t('review.dynamicChooseMeaning')
              : t('review.dynamicChooseReading')
            : t('review.answerAnyOption')}
        </Text>
      )}
    <View style={styles.flipContainer}>
      {/* CARA FRONTAL: Pregunta */}
      <Animated.View
        style={[
          styles.quizCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
          frontStyle,
        ]}
      >
        {isCustomCard ? (
          <View style={styles.customFrontBox}>
            <View style={styles.customFrontHeaderRow}>
              <TouchableOpacity
                style={styles.customCleanSpeakerBtn}
                activeOpacity={0.7}
                onPress={() => speakCard(currentCard, detectTextLanguage(currentCard.displayText), { side: 'front', useCardMedia: true })}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="volume-medium-outline" size={22} color={colors.primary} />
              </TouchableOpacity>
            </View>

            {/* Video o Imagen de consigna frontal */}
            {frontVideos.length > 0 && <CardVideo uri={frontVideos[0]} autoPlay={false} />}
            {frontImages.length > 0 && <CardImage uri={frontImages[0]} />}

            {!isFrontPlaceholderOnly && (
              <ScrollView style={styles.customQuestionScroll} contentContainerStyle={styles.customQuestionScrollContent}>
                <Text style={[styles.customQuestionText, { color: colors.text }]}>
                  {currentCard.displayText}
                </Text>
              </ScrollView>
            )}
          </View>
        ) : (
          <>
            {/* Mazo de idioma: solo el texto, nunca imágenes ni videos (eso es de los mazos personalizados) */}
            <Text
              style={[
                isIdeographic ? styles.charIdeographic : styles.charAlphabetic,
                {
                  color: colors.text,
                  fontSize: 38,
                },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit={true}
            >
              {currentCard.displayText}
            </Text>

            {/* En modo dinámico muestra 3 opciones similares; en modo clásico el teclado */}
            {!isChecked &&
              (isDynamic && dynamicQuestion ? (
                <View style={styles.dynamicOptionsList}>
                  {dynamicQuestion.options.map((opt) => {
                    const isSelected = selectedDynamicOptionId === opt.id;
                    const highlightColor = opt.isCorrect ? '#10B981' : colors.danger;
                    return (
                      <PressableScale
                        key={opt.id}
                        style={[
                          styles.dynamicOptionBtn,
                          {
                            backgroundColor: isSelected ? `${highlightColor}1A` : colors.surfaceHighlight,
                            borderColor: isSelected ? highlightColor : colors.border,
                          },
                        ]}
                        scaleTo={0.98}
                        disabled={Boolean(selectedDynamicOptionId) || isChecked}
                        onPress={() => onSelectDynamicOption?.(opt)}
                      >
                        <Text
                          style={[
                            styles.dynamicOptionText,
                            { color: isSelected ? highlightColor : colors.text },
                          ]}
                          numberOfLines={2}
                        >
                          {opt.label}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              ) : (
                <ReviewTextInputSection
                  isIdeographic={isIdeographic}
                  languageCode={lang}
                  meaningOnly={asksForMeaning}
                  onSubmit={onSubmitText}
                  colors={colors}
                />
              ))}
          </>
        )}
      </Animated.View>

      {/* CARA TRASERA (REVERSO 3D) */}
      <Animated.View
        style={[
          styles.quizCard,
          styles.quizCardBack,
          {
            backgroundColor: colors.surface,
            borderColor: isCustomCard ? '#10B981' : (evaluation?.isReadingCorrect ? colors.primary : colors.danger),
          },
          backStyle,
        ]}
        pointerEvents={isChecked ? 'auto' : 'none'}
      >
        {isCustomCard ? (
          <View style={styles.customBackBox}>
            <Text style={[styles.customBackQuestionPrompt, { color: colors.textMuted }]} numberOfLines={2}>
              {currentCard.displayText}
            </Text>

            <View style={[styles.customAnswerBox, { backgroundColor: colors.surfaceHighlight }]}>
              <TouchableOpacity
                style={styles.customAnswerSpeakerBtn}
                activeOpacity={0.7}
                onPress={() => {
                  const answer = meaningsList[0] || currentCard.displayMeaning;
                  speakCard(currentCard, detectTextLanguage(answer), { side: 'back', useCardMedia: true });
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="volume-medium-outline" size={22} color={colors.textMuted} />
              </TouchableOpacity>

              <ScrollView style={styles.customAnswerScroll} contentContainerStyle={styles.customAnswerScrollContent}>
                <Text style={[styles.customAnswerText, { color: colors.text }]}>
                  {meaningsList.length > 0 ? meaningsList.join('\n') : currentCard.displayMeaning}
                </Text>
                {backImages.length > 0 && <CardImage uri={backImages[0]} />}
                {isChecked && backVideos.length > 0 && <CardVideo uri={backVideos[0]} />}
              </ScrollView>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.flipTopStatusRow}>
              <View
                style={[
                  styles.flipBadgeRow,
                  {
                    backgroundColor: evaluation?.isReadingCorrect
                      ? 'rgba(16, 185, 129, 0.14)'
                      : 'rgba(239, 68, 68, 0.14)',
                  },
                ]}
              >
                <Ionicons
                  name={evaluation?.isReadingCorrect ? 'checkmark-circle' : 'close-circle'}
                  size={18}
                  color={evaluation?.isReadingCorrect ? '#10B981' : colors.danger}
                />
                <Text
                  style={[
                    styles.flipBadgeText,
                    { color: evaluation?.isReadingCorrect ? '#10B981' : colors.danger },
                  ]}
                >
                  {evaluation?.isReadingCorrect ? t('review.correct') : t('review.incorrect')}
                </Text>
              </View>
            </View>

            {/* Si la palabra tiene Kanji: Kanji en el centro de la tarjeta */}
            <View style={styles.flipReadingHeroBox}>
              <Text
                style={[
                  isIdeographic ? styles.charIdeographic : styles.charAlphabetic,
                  styles.flipHeroWordLarge,
                  { color: colors.text },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
              >
                {currentCard.displayText}
              </Text>
            </View>

            {/* Contenedor gris con Pronunciación (hiragana/pinyin) arriba y Significado abajo */}
            <View style={[styles.flipBackSectionBox, { backgroundColor: colors.surfaceHighlight }]}>
              {Boolean(currentCard.displayReading) && (
                <>
                  <Text style={[styles.flipBackLabel, { color: colors.textMuted }]}>{t('wordDetail.reading')}</Text>
                  <Text style={[styles.flipHeroReadingSmall, { color: colors.primary, marginBottom: 4 }]} numberOfLines={2}>
                    {isJapanese ? formatJapaneseReading(currentCard.displayReading) : currentCard.displayReading}
                  </Text>

                  {/* Desglose On/Kun adicional para tarjetas de Kanji */}
                  {kanjiReadings && kanjiReadings !== currentCard.displayReading ? (
                    <Text style={[styles.flipKanjiReadingsSub, { color: colors.textMuted }]} numberOfLines={1}>
                      {kanjiReadings}
                    </Text>
                  ) : null}

                  {/* Desglose por sílaba Pinyin con círculos de porcentaje y barra de llenado (memoizado) */}
                  {evaluation?.voiceScore?.breakdown && evaluation.voiceScore.breakdown.length > 0 && (
                    <SyllableBreakdownView
                      breakdown={evaluation.voiceScore.breakdown}
                      colors={colors}
                    />
                  )}
                </>
              )}
              <Text style={[styles.flipBackLabel, { color: colors.textMuted }]}>{t('wordDetail.meanings')}</Text>
              <Text style={[styles.flipBackMeaningText, { color: colors.text }]} numberOfLines={2}>
                {meaningsList.join(', ')}
              </Text>
            </View>

            {studyMode === 'dynamic' &&
              evaluation &&
              !evaluation.isReadingCorrect &&
              Boolean(selectedDynamicOptionLabel) && (
                <Text style={[styles.dynamicChoiceFeedback, { color: colors.danger }]} numberOfLines={1}>
                  {t('review.dynamicYourChoice', { choice: selectedDynamicOptionLabel })}
                </Text>
              )}

            {studyMode === 'dynamic' && autoAdvanceStyle && (
              <View style={[styles.autoAdvanceTrack, { backgroundColor: colors.surfaceHighlight }]}>
                <Animated.View
                  style={[
                    styles.autoAdvanceFill,
                    { backgroundColor: evaluation?.isReadingCorrect ? '#10B981' : colors.primary },
                    autoAdvanceStyle,
                  ]}
                />
              </View>
            )}
          </>
        )}
      </Animated.View>
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flipContainer: {
    width: '100%',
    position: 'relative',
    minHeight: 330,
    justifyContent: 'center',
  },
  quizCard: {
    width: '100%',
    minHeight: 330,
    borderRadius: 24,
    padding: Spacing.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
  },
  quizCardBack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: 330,
    borderRadius: 24,
    padding: Spacing.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
  },
  charIdeographic: {
    ...Typography.chineseLarge,
    textAlign: 'center',
    paddingHorizontal: 8,
    width: '100%',
  },
  charAlphabetic: {
    fontWeight: 'bold',
    textAlign: 'center',
    paddingHorizontal: 8,
    width: '100%',
  },
  flipTopStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
    width: '100%',
  },
  flipBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  flipBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  flipReadingHeroBox: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.xs,
    width: '100%',
  },
  flipHeroReadingSmall: {
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 2,
    textAlign: 'center',
  },
  flipKanjiReadingsSub: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 6,
    textAlign: 'center',
    opacity: 0.85,
  },
  flipHeroWordLarge: {
    fontSize: 32,
    fontWeight: 'bold',
    letterSpacing: 1,
    textAlign: 'center',
  },
  flipBackSectionBox: {
    width: '100%',
    padding: Spacing.sm,
    borderRadius: 12,
    marginVertical: 4,
    alignItems: 'center',
  },
  flipBackLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  flipBackMeaningText: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Ocupa su propio lugar arriba de la tarjeta (con la tarjeta arriba de todo, flotando quedaba bajo la barra de progreso)
  optionsGuidanceText: {
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '500',
    marginBottom: Spacing.sm,
  },
  dynamicOptionsList: {
    width: '100%',
    marginTop: Spacing.md,
    gap: Spacing.sm,
  },
  dynamicOptionBtn: {
    width: '100%',
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dynamicOptionText: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  dynamicChoiceFeedback: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  autoAdvanceTrack: {
    width: '100%',
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: Spacing.sm,
  },
  autoAdvanceFill: {
    width: '100%',
    height: '100%',
    borderRadius: 2,
    transformOrigin: 'left',
  },
  customFrontBox: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
  },
  customFrontHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    width: '100%',
    marginBottom: 4,
  },
  customCleanSpeakerBtn: {
    padding: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  customQuestionScroll: {
    flex: 1,
    width: '100%',
  },
  customQuestionScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  customQuestionText: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 32,
  },
  customBackBox: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
  },
  customBackQuestionPrompt: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: 2,
    marginBottom: 10,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  customAnswerBox: {
    flex: 1,
    borderRadius: 16,
    padding: Spacing.sm,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  customAnswerSpeakerBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
    elevation: 0,
    shadowOpacity: 0,
  },
  customAnswerScroll: {
    flex: 1,
    width: '100%',
  },
  customAnswerScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 36,
    paddingBottom: 16,
  },
  customAnswerText: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 28,
  },
});

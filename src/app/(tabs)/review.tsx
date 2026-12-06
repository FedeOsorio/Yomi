import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rating } from 'ts-fsrs';
import { speakCard, stopSpeech } from '../../../lib/audio-service';
import { buildDynamicOptionsForCard, DynamicOption } from '../../../lib/dynamic-options';
import { detectTextLanguage, getEffectiveCardLanguage } from '../../../lib/japanese-utils';
import { calculateChineseAccuracyScore } from '../../../lib/pinyin-utils';
import { JLPT_KANJI_READINGS } from '../../../lib/jlpt-data';
import { singleKanjiReadings } from '../../../lib/answer-match';
import { hasAnkiCardRef, parseAux } from '../../../lib/word-aux';
import {
  asksForMeaning,
  checkMeaningMatch,
  checkReadingMatch,
  DueCardWithContext,
  getCardMeaningTargets,
  isCustomReviewCard,
  nextLaterHours,
  nextLearnedInterval,
  removeCardFromReview,
  rescheduleCardLater,
  rescheduleCardLearned,
  rescheduleCardNextDay,
  resetCardLaterHours,
} from '../../../lib/srs-engine';
import { useTheme } from '../../../providers/ThemeProvider';
import { ConjugationPracticeModal } from '../../components/ConjugationPracticeModal';
import { DeckPicker } from '../../components/review/DeckPicker';
import { CustomCardAction, ReviewBottomBar } from '../../components/review/ReviewBottomBar';
import { ReviewCard } from '../../components/review/ReviewCard';
import { AnkiCardView } from '../../components/anki/AnkiCardView';
import { ReviewMethodModal } from '../../components/review/ReviewMethodModal';
import { SessionSummaryView } from '../../components/review/SessionSummaryView';
import { Spacing, Typography } from '../../constants/theme';
import { useTranslation } from '../../i18n';
import { useCardFlip } from '../../hooks/review/useCardFlip';
import { useCardMeanings } from '../../hooks/review/useCardMeanings';
import { useSessionLifecycle } from '../../hooks/review/useSessionLifecycle';
import { CardEvaluation, StudyMode, useReviewStore } from '../../stores/reviewStore';
import { useSingleNavigation } from '../../hooks/useSingleNavigation';

/**
 * Pestaña Repaso. Muestra el selector de mazos, el resumen al terminar o la sesión activa (respuesta escrita).
 * El giro de la tarjeta vive en useCardFlip y el ciclo de vida de la pantalla en useSessionLifecycle.
 */
export default function ReviewScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Un solo movimiento por vez: varios toques rápidos no abren pantallas repetidas ni vuelven atrás de más
  const router = useSingleNavigation();
  const { deckId: paramDeckId } = useLocalSearchParams<{ deckId?: string }>();

  const decksList = useReviewStore((s) => s.decksList);
  const selectedDeckId = useReviewStore((s) => s.selectedDeckId);
  const selectedDeckName = useReviewStore((s) => s.selectedDeckName);
  const isPracticeMode = useReviewStore((s) => s.isPracticeMode);
  const studyMode = useReviewStore((s) => s.studyMode);
  const deckPool = useReviewStore((s) => s.deckPool);
  const showMethodModal = useReviewStore((s) => s.showMethodModal);
  const pendingSelection = useReviewStore((s) => s.pendingSelection);
  const dueCards = useReviewStore((s) => s.dueCards);
  const currentIndex = useReviewStore((s) => s.currentIndex);
  const loading = useReviewStore((s) => s.loading);
  const isProcessing = useReviewStore((s) => s.isProcessing);
  const sessionCompleted = useReviewStore((s) => s.sessionCompleted);
  const sessionCount = useReviewStore((s) => s.sessionCount);
  const sessionFailedCount = useReviewStore((s) => s.sessionFailedCardIds.size);
  const isChecked = useReviewStore((s) => s.isChecked);
  const evaluation = useReviewStore((s) => s.evaluation);
  const {
    fetchDecksData,
    promptStudyMethod,
    setShowMethodModal,
    startSession,
    exitSession,
    setIsChecked,
    setEvaluation,
    setIsProcessing,
    resetCurrentCardForm,
    advanceCard,
    answerCurrentCard,
    saveCardReview,
    reinsertCurrentCardAhead,
    updateCardAux,
    getFailedPracticeCards,
  } = useReviewStore.getState();

  const flip = useCardFlip();

  const currentCard = dueCards[currentIndex] || null;
  const meaningsList = useCardMeanings(currentCard);
  const [selectedDynamicOption, setSelectedDynamicOption] = useState<{ id: string; label: string } | null>(null);

  const dynamicQuestion = useMemo(() => {
    if (studyMode !== 'dynamic' || !currentCard || isCustomReviewCard(currentCard)) return null;
    return buildDynamicOptionsForCard(currentCard, deckPool);
  }, [studyMode, currentCard, currentIndex, deckPool]);

  // Práctica de conjugaciones (se abre desde el modal de opciones)
  const [conjugationDeck, setConjugationDeck] = useState<{ id: string; name: string } | null>(null);

  // ───────────── Sesión ─────────────

  const handleStartSession = async (
    deckId: string,
    deckName: string,
    practiceMode = false,
    mode: StudyMode = 'classic',
    overrideCards?: DueCardWithContext[]
  ) => {
    resetCurrentCardForm();
    setSelectedDynamicOption(null);
    flip.reset();
    return await startSession(deckId, deckName, practiceMode, mode, overrideCards);
  };

  const handleSelectClassic = async () => {
    if (!pendingSelection) return;
    const { deckId, deckName, hasDue } = pendingSelection;
    setShowMethodModal(false);
    await handleStartSession(deckId, deckName, !hasDue, 'classic');
  };

  const handleSelectDynamic = async () => {
    if (!pendingSelection) return;
    const { deckId, deckName, hasDue } = pendingSelection;
    setShowMethodModal(false);
    const started = await handleStartSession(deckId, deckName, !hasDue, 'dynamic');
    if (!started) {
      Alert.alert(t('review.dynamicInsufficientTitle'), t('review.dynamicInsufficientMsg'));
    }
  };

  const handleOpenConjugation = (deckId: string, deckName: string) => {
    setShowMethodModal(false);
    setTimeout(() => setConjugationDeck({ id: deckId, name: deckName }), 150);
  };

  const handleExitSession = () => {
    stopSpeech();
    exitSession();
    fetchDecksData();
  };

  useSessionLifecycle({ selectedDeckId, selectedDeckName, onExitSession: handleExitSession });

  // Al entrar a la pestaña: cargar mazos, o abrir directamente un mazo si vino por parámetro
  useFocusEffect(
    useCallback(() => {
      if (!paramDeckId) {
        fetchDecksData();
        return;
      }
      (async () => {
        try {
          await fetchDecksData();
          const deck = useReviewStore.getState().decksList.find((item) => item.id === paramDeckId);
          handleStartSession(paramDeckId, deck ? deck.name : 'Mazo', !((deck?.dueCount || 0) > 0));
        } catch (e) {
          console.warn('Error al iniciar sesión con paramDeckId:', e);
          fetchDecksData();
        }
      })();
    }, [paramDeckId])
  );

  // Tarjetas personalizadas: leer la pregunta en voz alta al mostrarla
  useEffect(() => {
    if (!currentCard || isChecked || sessionCompleted) return;
    if (!isCustomReviewCard(currentCard) || hasAnkiCardRef(currentCard.auxiliaryInfo)) return;
    const timer = setTimeout(() => speakCard(currentCard, detectTextLanguage(currentCard.displayText), { side: 'front', useCardMedia: true }), 300);
    return () => clearTimeout(timer);
  }, [currentCard?.id, isChecked, sessionCompleted]);

  // ───────────── Modo escritura ─────────────

  const speakCurrentCard = () => {
    if (!currentCard) return;
    speakCard(currentCard, getEffectiveCardLanguage(currentCard), { reading: currentCard.displayReading, side: 'back' });
  };

  /**
   * Muestra el dorso con la evaluación y lee la palabra al terminar el giro. En tarjetas de un mazo de Anki
   * no: suenan los audios del dorso del mazo, que se muestra debajo como contexto.
   */
  const revealAnswer = (result: CardEvaluation) => {
    setEvaluation(result);
    setIsChecked(true);
    flip.showBack(320, speakCurrentCard);
  };

  const handleCheck = () => {
    if (!currentCard) return;
    const lang = getEffectiveCardLanguage(currentCard);
    const isIdeographic = lang.startsWith('zh') || lang.startsWith('ja');

    let targetMeanings = currentCard.displayMeaning;
    let altKanjiReadings: string | undefined;
    const aux = parseAux(currentCard.auxiliaryInfo);
    if (Array.isArray(aux.selectedMeanings) && aux.selectedMeanings.length > 0) {
      targetMeanings = JSON.stringify(aux.selectedMeanings);
    }
    if (aux.kanjiReadings) altKanjiReadings = aux.kanjiReadings;
    // Tarjeta de un solo kanji: vale cualquiera de sus lecturas on/kun (las mismas que acepta la voz)
    if (lang.startsWith('ja')) {
      const jlpt = JLPT_KANJI_READINGS[(currentCard.displayText || '').trim()];
      const all = [...singleKanjiReadings(currentCard.displayText), jlpt?.essential, jlpt?.on, jlpt?.kun]
        .filter(Boolean)
        .join(' • ');
      if (all) altKanjiReadings = altKanjiReadings ? `${altKanjiReadings} • ${all}` : all;
    }

    const { inputReading, inputMeaning } = useReviewStore.getState();
    const userText = (inputReading || inputMeaning || '').trim();

    // Palabra en kana: la lectura está a la vista, se evalúa solo el significado
    if (asksForMeaning(currentCard)) {
      const isCorrect = checkMeaningMatch(getCardMeaningTargets(currentCard), userText);
      revealAnswer({ isReadingCorrect: isCorrect, isMeaningCorrect: isCorrect, computedRating: isCorrect ? Rating.Good : Rating.Again });
      return;
    }
    const isReadingCorrect = isIdeographic
      ? checkReadingMatch(currentCard.displayReading, userText) ||
      (altKanjiReadings ? checkReadingMatch(altKanjiReadings, userText) : false)
      : false;
    const isMeaningCorrect = checkMeaningMatch(targetMeanings, userText);

    // Con un solo input: responder correctamente la lectura O el significado aprueba la tarjeta
    const isMatch = isReadingCorrect || isMeaningCorrect;

    let voiceScore: CardEvaluation['voiceScore'];
    if (lang.startsWith('zh') && userText) {
      const res = calculateChineseAccuracyScore(userText, currentCard.displayText, currentCard.displayReading);
      voiceScore = { score: res.score, label: res.label, breakdown: res.breakdown };
    }

    revealAnswer({
      isReadingCorrect: isMatch,
      isMeaningCorrect: isMatch,
      computedRating: isMatch ? Rating.Good : Rating.Again,
      voiceScore,
    });
  };

  const handleGiveUp = () => {
    if (!currentCard) return;
    setSelectedDynamicOption(null);
    revealAnswer({ isReadingCorrect: false, isMeaningCorrect: false, computedRating: Rating.Again });
  };

  const handleSelectDynamicOption = (option: DynamicOption) => {
    if (!currentCard || isChecked || isProcessing || selectedDynamicOption) return;
    setSelectedDynamicOption({ id: option.id, label: option.label });
    const isCorrect = option.isCorrect;
    revealAnswer({
      isReadingCorrect: isCorrect,
      isMeaningCorrect: isCorrect,
      computedRating: isCorrect ? Rating.Good : Rating.Again,
    });
  };

  const handleNextCard = async () => {
    if (!currentCard || isProcessing) return;
    setIsProcessing(true);
    stopSpeech();
    try {
      if (evaluation) {
        const { wasFailedInSession } = answerCurrentCard(evaluation.computedRating);
        await saveCardReview(currentCard.id, evaluation.computedRating, wasFailedInSession);
      }
    } catch (e) {
      console.error('Error al guardar repaso FSRS:', e);
    }
    // El contenido cambia a mitad del giro, cuando la tarjeta está de perfil
    flip.showFront(
      260,
      () => setIsProcessing(false),
      () => {
        setSelectedDynamicOption(null);
        advanceCard();
      }
    );
  };

  // ───────────── Tarjetas personalizadas ─────────────

  const handleShowCustomAnswer = () => {
    stopSpeech();
    setIsChecked(true);
    flip.showBack(280);
  };

  const handleCustomCardAction = (action: CustomCardAction) => {
    if (!currentCard || isProcessing) return;
    setIsProcessing(true);
    const cardId = currentCard.id;
    // La acción corre a mitad del giro, con la tarjeta de perfil
    flip.showFront(250, undefined, async () => {
      try {
        if (action === 'soon') {
          // Reinicia el contador de "Más tarde" y vuelve entre 10 y 25 tarjetas más adelante, al azar
          const auxiliaryInfo = await resetCardLaterHours(currentCard);
          if (auxiliaryInfo !== undefined) updateCardAux(cardId, auxiliaryInfo);
          reinsertCurrentCardAhead(10, 25, false);
          advanceCard(false);
        } else if (action === 'later') {
          // Sale de la sesión y vuelve en 1, 2… 12 horas (cada "Más tarde" seguido suma una)
          await rescheduleCardLater(currentCard);
          advanceCard(true);
        } else if (action === 'next_day') {
          await rescheduleCardNextDay(cardId);
          advanceCard(true);
        } else if (action === 'learned') {
          await rescheduleCardLearned(cardId);
          advanceCard(true);
        } else {
          await removeCardFromReview(cardId);
          advanceCard(true);
        }
        flip.reset();
      } catch (err) {
        console.error('Error al procesar acción de tarjeta personalizada:', err);
        setIsProcessing(false);
      }
    });
  };

  // ───────────── Vistas ─────────────

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>{t('review.loadingReview')}</Text>
      </View>
    );
  }

  // Selector de mazos
  if (!selectedDeckId) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: Spacing.sm }]}>
        <DeckPicker decks={decksList} colors={colors} onSelectDeck={promptStudyMethod} onGoToDecks={() => router.push('/')} />
        <ReviewMethodModal
          visible={showMethodModal}
          pendingSelection={pendingSelection}
          colors={colors}
          onClose={() => setShowMethodModal(false)}
          onSelectClassic={handleSelectClassic}
          onSelectDynamic={handleSelectDynamic}
          onSelectConjugation={() => {
            if (pendingSelection) handleOpenConjugation(pendingSelection.deckId, pendingSelection.deckName);
          }}
        />
        {conjugationDeck && (
          <ConjugationPracticeModal
            visible
            onClose={() => {
              setConjugationDeck(null);
              fetchDecksData();
            }}
            deckId={conjugationDeck.id}
            deckName={conjugationDeck.name}
          />
        )}
      </View>
    );
  }

  // Mazo sin tarjetas pendientes o sesión terminada
  if (dueCards.length === 0 || sessionCompleted || !currentCard) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: Spacing.sm }]}>
        <SessionSummaryView
          sessionCompleted={sessionCompleted}
          sessionCount={sessionCount}
          selectedDeckName={selectedDeckName}
          failedCount={sessionFailedCount}
          isPracticeMode={isPracticeMode}
          colors={colors}
          onExitSession={handleExitSession}
          onPracticeAll={() => handleStartSession(selectedDeckId, selectedDeckName, true, studyMode)}
          onReviewDueAgain={() => {
            if (isPracticeMode) {
              const failedCards = getFailedPracticeCards();
              if (failedCards.length > 0) {
                handleStartSession(selectedDeckId, selectedDeckName, true, studyMode, failedCards);
              }
              return;
            }
            handleStartSession(selectedDeckId, selectedDeckName, false, studyMode);
          }}
        />
      </View>
    );
  }

  // Sesión activa
  const isCustomCard = isCustomReviewCard(currentCard);
  const lang = getEffectiveCardLanguage(currentCard);
  const accent = isCustomCard ? '#10B981' : colors.primary;

  const yomiCard = (
    <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <ReviewCard
        card={currentCard}
        lang={lang}
        isChecked={isChecked}
        isCustomCard={isCustomCard}
        asksForMeaning={asksForMeaning(currentCard)}
        evaluation={evaluation}
        meaningsList={meaningsList}
        colors={colors}
        frontStyle={flip.frontStyle}
        backStyle={flip.backStyle}
        onSubmitText={handleCheck}
        studyMode={studyMode}
        dynamicQuestion={dynamicQuestion}
        selectedDynamicOptionId={selectedDynamicOption?.id ?? null}
        selectedDynamicOptionLabel={selectedDynamicOption?.label ?? null}
        onSelectDynamicOption={handleSelectDynamicOption}
      />
    </ScrollView>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Progreso de la sesión */}
      <View style={[styles.progressHeader, { paddingTop: Spacing.sm }]}>
        <View style={styles.progressRow}>
          <Text style={[styles.progressText, { color: colors.textMuted }]}>
            {t('review.cardProgress', { current: currentIndex + 1, total: dueCards.length })}
          </Text>
          <View style={[styles.deckBadgeContainer, { backgroundColor: colors.surfaceHighlight }]}>
            <Text style={[styles.deckNameBadge, { color: accent }]} numberOfLines={1}>
              {selectedDeckName}
            </Text>
          </View>
        </View>
        <View style={[styles.progressBarBg, { backgroundColor: colors.surfaceHighlight }]}>
          <View
            style={[styles.progressBarFill, { backgroundColor: accent, width: `${((currentIndex + 1) / dueCards.length) * 100}%` }]}
          />
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {isCustomCard && hasAnkiCardRef(currentCard.auxiliaryInfo) ? (
          <AnkiCardView
            key={currentCard.id}
            deckId={currentCard.deckId}
            auxiliaryInfo={currentCard.auxiliaryInfo}
            side={isChecked ? 'answer' : 'question'}
            fallback={yomiCard}
          />
        ) : (
          yomiCard
        )}
      </View>

      <ReviewBottomBar
        isCustomCard={isCustomCard}
        isDynamicMode={studyMode === 'dynamic'}
        isChecked={isChecked}
        isProcessing={isProcessing}
        bottomInset={insets.bottom}
        colors={colors}
        onShowCustomAnswer={handleShowCustomAnswer}
        onCustomAction={handleCustomCardAction}
        learnedDays={nextLearnedInterval(currentCard.scheduledDays)}
        laterHours={nextLaterHours(currentCard.auxiliaryInfo)}
        onGiveUp={handleGiveUp}
        onCheck={handleCheck}
        onNext={handleNextCard}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
    paddingBottom: 70,
  },
  loadingText: {
    ...Typography.body,
    marginTop: Spacing.md,
  },
  progressHeader: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  progressText: {
    ...Typography.bodySmall,
    fontWeight: '600',
  },
  deckNameBadge: {
    fontSize: 11,
    fontWeight: 'bold',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
  },
  // La tarjeta arriba: en Android (pantalla de borde a borde) el teclado no achica la vista y tapaba la tarjeta centrada
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    padding: Spacing.md,
  },
  deckBadgeContainer: {
    maxWidth: 140,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
});

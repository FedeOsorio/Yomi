import { create } from 'zustand';
import { Rating } from 'ts-fsrs';
import { DeckWithStats, getDecksWithStats } from '../../lib/deck-service';
import { PinyinBreakdownItem } from '../../lib/pinyin-utils';
import { canBuildDynamicSession, DynamicQuestionType } from '../../lib/dynamic-options';
import {
  DueCardWithContext,
  getDueCards,
  getAllCardsForPractice,
  processCardReview,
} from '../../lib/srs-engine';

export type StudyMode = 'classic' | 'dynamic';
export interface CardEvaluation {
  isReadingCorrect: boolean;
  isMeaningCorrect: boolean;
  computedRating: Rating;
  /** Chino: precisión del pinyin escrito, sílaba por sílaba */
  voiceScore?: { score: number; label: string; breakdown?: PinyinBreakdownItem[] };
}

export interface ReviewState {
  // Mazos y navegación
  decksList: DeckWithStats[];
  selectedDeckId: string | null;
  selectedDeckName: string;
  isPracticeMode: boolean;
  studyMode: StudyMode;
  dynamicTarget: DynamicQuestionType;
  deckPool: DueCardWithContext[];
  showMethodModal: boolean;
  pendingSelection: {
    deckId: string;
    deckName: string;
    hasDue: boolean;
    languageCode?: string;
  } | null;

  // Sesión activa
  dueCards: DueCardWithContext[];
  currentIndex: number;
  loading: boolean;
  isProcessing: boolean;
  sessionCompleted: boolean;
  sessionCount: number;

  // Tarjetas falladas en la sesión actual
  sessionFailedCardIds: Set<string>;

  // Entrada e interacción de la tarjeta
  inputReading: string;
  inputMeaning: string;
  isChecked: boolean;
  evaluation: CardEvaluation | null;

  // Getters / Selectores
  getCurrentCard: () => DueCardWithContext | null;
  getFailedPracticeCards: () => DueCardWithContext[];

  // Acciones
  fetchDecksData: () => Promise<void>;
  promptStudyMethod: (deckId: string, deckName: string, hasDue: boolean) => void;
  setShowMethodModal: (show: boolean) => void;
  startSession: (
    deckId: string,
    deckName: string,
    practiceMode?: boolean,
    studyMode?: StudyMode,
    overrideCards?: DueCardWithContext[],
    dynamicTarget?: DynamicQuestionType
  ) => Promise<boolean>;
  exitSession: () => void;
  setInputReading: (val: string) => void;
  setInputMeaning: (val: string) => void;
  setIsChecked: (val: boolean) => void;
  setEvaluation: (evalData: CardEvaluation | null) => void;
  setIsProcessing: (val: boolean) => void;
  recordFailedCard: (cardId: string) => void;
  /**
   * Registra la respuesta a la tarjeta ACTUAL dentro de la sesión: si es un fallo, la marca como
   * fallada y la vuelve a meter 5–10 tarjetas más adelante. Devuelve si ya se había fallado antes
   * en la sesión (dato que necesita saveCardReview). No escribe en la base de datos.
   */
  answerCurrentCard: (rating: Rating) => { wasFailedInSession: boolean };
  /** Guarda la respuesta en el SRS (no hace nada en modo práctica). */
  saveCardReview: (cardId: string, rating: Rating, wasFailedInSession: boolean) => Promise<void>;
  resetCurrentCardForm: () => void;
  advanceCard: (incrementCount?: boolean) => boolean;
  reinsertCurrentCardAhead: (offsetMin?: number, offsetMax?: number, repeatIfLast?: boolean) => void;
  /** Actualiza los datos de una tarjeta de la sesión (p. ej. el contador de "Más tarde"). */
  updateCardAux: (cardId: string, auxiliaryInfo: string | null) => void;
}

export const useReviewStore = create<ReviewState>((set, get) => ({
  // Estados iniciales
  decksList: [],
  selectedDeckId: null,
  selectedDeckName: '',
  isPracticeMode: false,
  studyMode: 'classic',
  dynamicTarget: 'reading',
  deckPool: [],
  showMethodModal: false,
  pendingSelection: null,

  dueCards: [],
  currentIndex: 0,
  loading: false,
  isProcessing: false,
  sessionCompleted: false,
  sessionCount: 0,

  sessionFailedCardIds: new Set<string>(),

  inputReading: '',
  inputMeaning: '',
  isChecked: false,
  evaluation: null,

  getCurrentCard: () => {
    const { dueCards, currentIndex } = get();
    return dueCards[currentIndex] || null;
  },

  getFailedPracticeCards: () => {
    const { dueCards, sessionFailedCardIds } = get();
    const seen = new Set<string>();
    const failed: DueCardWithContext[] = [];
    for (const card of dueCards) {
      if (sessionFailedCardIds.has(card.id) && !seen.has(card.id)) {
        seen.add(card.id);
        failed.push(card);
      }
    }
    return failed;
  },

  fetchDecksData: async () => {
    set({ loading: true });
    try {
      const d = await getDecksWithStats();
      set({ decksList: d.filter((deck) => deck.activeCardsCount > 0) });
    } catch (e) {
      console.warn('Error al cargar mazos con stats en reviewStore:', e);
    } finally {
      set({ loading: false });
    }
  },

  promptStudyMethod: (deckId, deckName, hasDue) => {
    const targetDeck = get().decksList.find((d) => d.id === deckId);
    // Solo los mazos personalizados empiezan directo; los mazos de idioma ofrecen Clásico, Dinámico (y Conjugaciones en japonés)
    if (targetDeck?.type === 'custom') {
      get().startSession(deckId, deckName, !hasDue, 'classic');
      return;
    }
    set({
      pendingSelection: { deckId, deckName, hasDue, languageCode: targetDeck?.languageCode },
      showMethodModal: true,
    });
  },

  setShowMethodModal: (show) => set({ showMethodModal: show }),

  startSession: async (
    deckId,
    deckName,
    practiceMode = false,
    studyMode = 'classic',
    overrideCards,
    dynamicTarget = 'reading'
  ) => {
    set({ loading: true });

    try {
      const allDeckCards = studyMode === 'dynamic' || practiceMode ? await getAllCardsForPractice(deckId) : [];
      const cards = overrideCards
        ? [...overrideCards]
        : practiceMode
          ? [...allDeckCards]
          : await getDueCards(deckId);

      if (studyMode === 'dynamic') {
        const pool = allDeckCards;
        // Si no hay suficientes palabras/opciones en el mazo, no iniciar el modo dinámico
        if (pool.length < 3 || (cards.length > 0 && !canBuildDynamicSession(cards, pool, dynamicTarget))) {
          return false;
        }
      }

      // Mezclar aleatoriamente (Fisher-Yates)
      for (let i = cards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [cards[i], cards[j]] = [cards[j], cards[i]];
      }

      set({
        selectedDeckId: deckId,
        selectedDeckName: deckName,
        isPracticeMode: practiceMode,
        studyMode,
        dynamicTarget,
        deckPool: studyMode === 'dynamic' ? allDeckCards : [],
        sessionCompleted: false,
        sessionCount: 0,
        currentIndex: 0,
        sessionFailedCardIds: new Set<string>(),
        inputReading: '',
        inputMeaning: '',
        isChecked: false,
        evaluation: null,
        isProcessing: false,
        dueCards: cards,
      });
      return true;
    } catch (e) {
      console.warn('Error al cargar tarjetas de sesión en reviewStore:', e);
      return false;
    } finally {
      set({ loading: false });
    }
  },

  exitSession: () => {
    set({
      selectedDeckId: null,
      selectedDeckName: '',
      studyMode: 'classic',
      dynamicTarget: 'reading',
      deckPool: [],
      sessionCompleted: false,
      dueCards: [],
      currentIndex: 0,
      inputReading: '',
      inputMeaning: '',
      isChecked: false,
      evaluation: null,
      isProcessing: false,
    });
  },

  setInputReading: (val) => set({ inputReading: val }),
  setInputMeaning: (val) => set({ inputMeaning: val }),
  setIsChecked: (val) => set({ isChecked: val }),
  setEvaluation: (evalData) => set({ evaluation: evalData }),
  setIsProcessing: (val) => set({ isProcessing: val }),

  recordFailedCard: (cardId) => {
    const nextFailed = new Set(get().sessionFailedCardIds);
    nextFailed.add(cardId);
    set({ sessionFailedCardIds: nextFailed });
  },

  answerCurrentCard: (rating) => {
    const card = get().getCurrentCard();
    if (!card) return { wasFailedInSession: false };
    const wasFailedInSession = get().sessionFailedCardIds.has(card.id);
    if (rating === Rating.Again) {
      get().recordFailedCard(card.id);
      get().reinsertCurrentCardAhead(5, 10);
    }
    return { wasFailedInSession };
  },

  saveCardReview: async (cardId, rating, wasFailedInSession) => {
    if (get().isPracticeMode) return;
    await processCardReview(cardId, rating, { wasFailedInSession });
  },

  resetCurrentCardForm: () => {
    set({
      inputReading: '',
      inputMeaning: '',
      isChecked: false,
      evaluation: null,
    });
  },

  advanceCard: (incrementCount = true) => {
    const { currentIndex, dueCards, sessionCount } = get();
    const nextIndex = currentIndex + 1;
    const nextCount = incrementCount ? sessionCount + 1 : sessionCount;
    if (nextIndex < dueCards.length) {
      set({
        currentIndex: nextIndex,
        sessionCount: nextCount,
        inputReading: '',
        inputMeaning: '',
        isChecked: false,
        evaluation: null,
        isProcessing: false,
      });
      return true;
    } else {
      set({
        sessionCompleted: true,
        sessionCount: nextCount,
        isProcessing: false,
      });
      return false;
    }
  },

  reinsertCurrentCardAhead: (offsetMin = 5, offsetMax = 10, repeatIfLast = true) => {
    const { dueCards, currentIndex } = get();
    const currentCard = dueCards[currentIndex];
    if (!currentCard) return;

    const remainingCount = dueCards.length - (currentIndex + 1);
    // Última tarjeta: sin repeatIfLast no se repite enseguida (sigue vencida y aparece en la próxima sesión)
    if (remainingCount <= 0 && !repeatIfLast) return;

    const updated = [...dueCards];
    if (remainingCount < offsetMin) {
      updated.push(currentCard);
    } else {
      const maxOffset = Math.min(offsetMax, remainingCount);
      const offset = Math.floor(Math.random() * (maxOffset - offsetMin + 1)) + offsetMin;
      updated.splice(currentIndex + 1 + offset, 0, currentCard);
    }
    set({ dueCards: updated });
  },

  updateCardAux: (cardId, auxiliaryInfo) => {
    set({ dueCards: get().dueCards.map((c) => (c.id === cardId ? { ...c, auxiliaryInfo } : c)) });
  },
}));

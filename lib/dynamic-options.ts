import { getEffectiveCardLanguage, toNormalizedHiragana } from './japanese-utils';
import { JLPT_KANJI_READINGS, mainKanjiReadings } from './jlpt-data';
import { toSearchKey } from './pinyin-utils';
import { parseAux } from './word-aux';

export type DynamicQuestionType = 'reading' | 'meaning';

export interface DynamicOption {
  id: string;
  label: string;
  isCorrect: boolean;
}

export interface DynamicQuestion {
  type: DynamicQuestionType;
  correctLabel: string;
  options: DynamicOption[];
}

export interface DynamicCardCandidate {
  id: string;
  displayText: string;
  displayReading: string;
  displayMeaning: string;
  languageCode?: string | null;
  deckType?: 'language' | 'custom' | null;
  deckAnswerMode?: 'reading' | 'meaning' | null;
  auxiliaryInfo?: string | null;
  wordMeanings?: string | null;
}

function normalizeTextLocal(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?"'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeReadingLocal(reading: string): string {
  if (!reading) return '';
  return toSearchKey(reading).replace(/[^a-z0-9]/g, '');
}

function splitMeaningString(raw: string): string[] {
  return raw
    .split(/[;；]/)
    .map((s) => s.replace(/\.+$/, '').trim())
    .filter(Boolean);
}

/** Extrae significados limpios de la tarjeta respetando selectedMeanings. */
export function extractCardMeanings(card: DynamicCardCandidate): string[] {
  const selected = parseAux(card.auxiliaryInfo).selectedMeanings;
  if (Array.isArray(selected) && selected.length > 0) {
    const list = selected.map((m) => String(m).trim()).filter(Boolean);
    if (list.length > 0) return list;
  }

  for (const source of [card.displayMeaning, card.wordMeanings]) {
    if (!source) continue;
    try {
      const parsed = JSON.parse(source);
      if (Array.isArray(parsed)) {
        const list = parsed.flatMap((m) => splitMeaningString(String(m)));
        if (list.length > 0) return list;
      } else if (typeof parsed === 'string' && parsed.trim()) {
        const list = splitMeaningString(parsed);
        if (list.length > 0) return list;
      }
    } catch {
      const list = splitMeaningString(String(source));
      if (list.length > 0) return list;
    }
  }

  return [];
}

function formatMeaningLabel(meanings: string[]): string {
  if (meanings.length === 0) return '';
  const first = meanings[0];
  if (meanings.length === 1 || first.length > 28) return first;
  const combined = `${first}, ${meanings[1]}`;
  return combined.length <= 48 ? combined : first;
}

const OKURIGANA_MARKERS = /[・\.\-\~〜\(\)（）\[\]]/g;

function firstCleanReadingPart(raw?: string): string {
  if (!raw) return '';
  const first = raw.split(/[,、\/]/)[0] || '';
  return first.replace(OKURIGANA_MARKERS, '').trim();
}

function cleanExplicitKanjiReadings(raw: string): string {
  return raw
    .replace(/\b(on|kun)\s*[:：]\s*/gi, '')
    .replace(/\s*[•\/]\s*/g, ' · ')
    .replace(OKURIGANA_MARKERS, '')
    .trim();
}

function isKanaOnly(text: string): boolean {
  const cleaned = text.replace(/[\s・ー〜~]/g, '');
  return cleaned.length > 0 && /^[\u3040-\u309f\u30a0-\u30ff]+$/.test(cleaned);
}

/**
 * Resuelve la lectura de la tarjeta para usar como opción en Modo Dinámico.
 * Para kanji sueltos o tarjetas donde `displayReading` quedó vacío o igual al propio kanji,
 * recupera las lecturas On/Kun guardadas en `auxiliaryInfo` o en el catálogo de kanji.
 * Devuelve `''` si la palabra ya está escrita solo en kana (no tiene lectura distinta).
 */
export function resolveCardReadingLabel(card: DynamicCardCandidate): string {
  const lang = getEffectiveCardLanguage(card);
  const text = (card.displayText || '').trim();
  const rawReading = (card.displayReading || '').trim();

  if (lang.startsWith('ja')) {
    const hasKanji = /[\u4e00-\u9faf]/.test(text);
    const isSingleKanji = /^[\u4e00-\u9faf]$/.test(text);

    // 1. displayReading válido y distinto al texto del frente
    if (rawReading && rawReading !== text) {
      const hiraText = toNormalizedHiragana(text);
      const hiraRead = normalizeReadingForCompare(rawReading, lang);
      if (hiraRead && (hasKanji || hiraText !== hiraRead)) {
        if (/\b(on|kun)\b/i.test(rawReading) || rawReading.includes('/')) {
          return cleanExplicitKanjiReadings(rawReading);
        }
        return rawReading.replace(OKURIGANA_MARKERS, '').trim();
      }
    }

    // 2. Kanji con lecturas On/Kun en auxiliaryInfo o catálogo de kanji
    const aux = parseAux(card.auxiliaryInfo);
    let onRaw = aux.onReading || '';
    let kunRaw = aux.kunReading || '';

    if (!onRaw && !kunRaw && isSingleKanji) {
      const jlpt = JLPT_KANJI_READINGS[text];
      if (jlpt) {
        onRaw = jlpt.on || '';
        kunRaw = jlpt.kun || '';
      } else {
        const dict = mainKanjiReadings(text);
        if (dict) {
          onRaw = dict.on || '';
          kunRaw = dict.kun || '';
        }
      }
    }

    const firstKun = firstCleanReadingPart(kunRaw);
    const firstOn = firstCleanReadingPart(onRaw);
    const combined: string[] = [];
    if (firstKun) combined.push(firstKun);
    if (firstOn && toNormalizedHiragana(firstOn) !== toNormalizedHiragana(firstKun)) {
      combined.push(firstOn);
    }
    if (combined.length > 0) {
      return combined.join(' · ');
    }

    if (aux.kanjiReadings) {
      const cleaned = cleanExplicitKanjiReadings(aux.kanjiReadings);
      if (cleaned && cleaned !== text) return cleaned;
    }

    return '';
  }

  if (lang.startsWith('zh')) {
    if (!rawReading || rawReading.toLowerCase() === text.toLowerCase()) return '';
    return rawReading;
  }

  if (!rawReading || rawReading.toLowerCase() === text.toLowerCase()) return '';
  return rawReading;
}

function normalizeReadingForCompare(reading: string, lang: string): string {
  if (!reading) return '';
  if (lang.startsWith('ja')) {
    return toNormalizedHiragana(
      reading
        .replace(/\b(on|kun|音|訓)\s*[:：]?\s*/gi, '')
        .replace(/[・•·\/\s,、\.\-\~〜\(\)（）\[\]]/g, '')
    );
  }
  if (lang.startsWith('zh')) {
    return normalizeReadingLocal(reading);
  }
  return normalizeTextLocal(reading);
}

/** Indica si la tarjeta tiene una lectura distinta al texto mostrado en el frente. */
export function hasDistinctReading(card: DynamicCardCandidate): boolean {
  return resolveCardReadingLabel(card) !== '';
}

export function getDynamicQuestionType(
  card: DynamicCardCandidate,
  preferredMode?: DynamicQuestionType
): DynamicQuestionType {
  const meanings = extractCardMeanings(card);
  const reading = resolveCardReadingLabel(card);

  if (preferredMode === 'meaning') {
    return meanings.length > 0 ? 'meaning' : 'reading';
  }
  if (preferredMode === 'reading') {
    return reading ? 'reading' : 'meaning';
  }

  const asksMeaning = card.deckAnswerMode === 'meaning' && meanings.length > 0;
  if (asksMeaning) return 'meaning';
  if (reading) return 'reading';
  return meanings.length > 0 ? 'meaning' : 'reading';
}

function commonPrefixLen(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a[i] === b[i]) i++;
  return i;
}

function commonSuffixLen(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

function bigramDice(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = counts.get(bg) || 0;
    if (count > 0) {
      intersection++;
      counts.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function charJaccard(a: string, b: string): number {
  if (!a || !b) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const ch of setA) {
    if (setB.has(ch)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

function extractTrailingKana(displayText: string): string {
  const match = (displayText || '').trim().match(/[\u4e00-\u9faf]([\u3040-\u309f\u30a0-\u30ff]+)$/);
  if (!match || !match[1]) return '';
  return toNormalizedHiragana(match[1]);
}

/**
 * Calcula la similitud entre la respuesta correcta y un candidato distractor:
 * - Si la consigna muestra okurigana final (ej. 見る -> る, 食べる -> べる), exige priorizar opciones con la misma terminación para no delatar la respuesta.
 * - Prioridad 1: coincidencia en los primeros 2 o 3+ caracteres (prefijo común).
 * - Prioridad 2: para palabras cortas (<= 2 caracteres), prioriza coincidir la terminación y longitud antes que solo 1 carácter inicial; luego sufijo, bigramas y distancia de edición.
 */
export function scoreOptionSimilarity(
  targetNorm: string,
  candNorm: string,
  requiredTrailingKana: string = ''
): number {
  const lcp = commonPrefixLen(targetNorm, candNorm);
  const lcs = commonSuffixLen(targetNorm, candNorm);
  const dice = bigramDice(targetNorm, candNorm);
  const jaccard = charJaccard(targetNorm, candNorm);
  const maxLen = Math.max(targetNorm.length, candNorm.length, 1);
  const levSim = 1 - levenshteinDistance(targetNorm, candNorm) / maxLen;
  const lengthPenalty = Math.min(15, Math.abs(targetNorm.length - candNorm.length)) * 10;

  let score = 0;

  if (requiredTrailingKana) {
    if (candNorm.endsWith(requiredTrailingKana)) {
      score += 4500;
    } else if (requiredTrailingKana.length > 1 && candNorm.endsWith(requiredTrailingKana.slice(-1))) {
      score += 3500;
    }
  }

  if (lcp >= 3) {
    score += 3000 + Math.min(lcp, 12) * 100;
  } else if (lcp === 2) {
    score += 2000;
  } else if (lcp === 1) {
    score += targetNorm.length <= 2 ? 700 : 900;
  }

  if (targetNorm.length <= 2) {
    if (lcs >= 1) {
      score += 1400 + (candNorm.length === targetNorm.length ? 300 : 0);
    }
  } else {
    score += lcs >= 3 ? 650 : lcs === 2 ? 450 : lcs === 1 ? 150 : 0;
  }

  score += Math.round(dice * 500);
  score += Math.round(levSim * 400);
  score += Math.round(jaccard * 200);
  score -= lengthPenalty;

  return score;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Construye las 3 opciones (1 correcta + 2 distractores similares del mismo mazo) para una tarjeta.
 * Devuelve `null` si el mazo no tiene al menos 2 distractores distintos válidos.
 */
export function buildDynamicOptionsForCard(
  card: DynamicCardCandidate,
  deckPool: DynamicCardCandidate[],
  preferredMode?: DynamicQuestionType
): DynamicQuestion | null {
  if (deckPool.length < 3) return null;

  const lang = getEffectiveCardLanguage(card);
  const type = getDynamicQuestionType(card, preferredMode);

  let correctLabel = '';
  let targetNorm = '';
  const forbiddenNorms = new Set<string>();

  if (type === 'reading') {
    correctLabel = resolveCardReadingLabel(card);
    targetNorm = normalizeReadingForCompare(correctLabel, lang);
    if (!correctLabel || !targetNorm) return null;
    forbiddenNorms.add(targetNorm);
    const promptNorm = normalizeReadingForCompare(card.displayText || '', lang);
    if (promptNorm) forbiddenNorms.add(promptNorm);

    // Excluir otras lecturas válidas de la misma tarjeta (On/Kun o variantes) para no usarlas como distractores falsos
    if (lang.startsWith('ja')) {
      const text = (card.displayText || '').trim();
      const aux = parseAux(card.auxiliaryInfo);
      const jlpt = /^[\u4e00-\u9faf]$/.test(text) ? JLPT_KANJI_READINGS[text] : undefined;
      const extraSources = [
        card.displayReading,
        aux.onReading,
        aux.kunReading,
        aux.kanjiReadings,
        jlpt?.essential,
        jlpt?.on,
        jlpt?.kun,
      ];
      for (const src of extraSources) {
        if (!src) continue;
        for (const part of src.split(/[,、\/•·;\n]/)) {
          const normPart = normalizeReadingForCompare(part, lang);
          if (normPart) forbiddenNorms.add(normPart);
        }
      }
    }
  } else {
    const meanings = extractCardMeanings(card);
    correctLabel = formatMeaningLabel(meanings);
    targetNorm = normalizeTextLocal(correctLabel);
    if (!correctLabel || !targetNorm) return null;
    forbiddenNorms.add(targetNorm);
    for (const m of meanings) {
      const nm = normalizeTextLocal(m);
      if (nm) forbiddenNorms.add(nm);
    }
  }

  const requiredTrailingKana = type === 'reading' && lang.startsWith('ja') ? extractTrailingKana(card.displayText || '') : '';
  const seenCandidates = new Map<string, { id: string; label: string; score: number }>();

  for (const other of deckPool) {
    if (other.id === card.id) continue;
    const otherLang = getEffectiveCardLanguage(other);

    let candLabel = '';
    let candNorm = '';

    if (type === 'reading') {
      candLabel = resolveCardReadingLabel(other);
      if (!candLabel && otherLang.startsWith('ja') && isKanaOnly(other.displayText || '')) {
        candLabel = (other.displayText || '').trim();
      }
      candNorm = normalizeReadingForCompare(candLabel, otherLang);
    } else {
      const otherMeanings = extractCardMeanings(other);
      candLabel = formatMeaningLabel(otherMeanings);
      candNorm = normalizeTextLocal(candLabel);
    }

    if (!candLabel || !candNorm || forbiddenNorms.has(candNorm)) continue;
    if (seenCandidates.has(candNorm)) continue;

    // Pequeño jitter (< 5) solo para desempatar puntajes idénticos entre sesiones
    const score = scoreOptionSimilarity(targetNorm, candNorm, requiredTrailingKana) + Math.random() * 4;
    seenCandidates.set(candNorm, { id: other.id, label: candLabel, score });
  }

  if (seenCandidates.size < 2) return null;

  const distractors = Array.from(seenCandidates.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const options: DynamicOption[] = shuffleArray([
    { id: `correct_${card.id}`, label: correctLabel, isCorrect: true },
    { id: `dist_${distractors[0].id}`, label: distractors[0].label, isCorrect: false },
    { id: `dist_${distractors[1].id}`, label: distractors[1].label, isCorrect: false },
  ]);

  return {
    type,
    correctLabel,
    options,
  };
}

/** Verifica que el mazo pueda armar 3 opciones distintas para cada tarjeta de la sesión. */
export function canBuildDynamicSession(
  sessionCards: DynamicCardCandidate[],
  deckPool: DynamicCardCandidate[],
  preferredMode?: DynamicQuestionType
): boolean {
  if (deckPool.length < 3 || sessionCards.length === 0) return false;
  return sessionCards.every((card) => buildDynamicOptionsForCard(card, deckPool, preferredMode) !== null);
}

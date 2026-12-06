import * as Speech from 'expo-speech';
import { getKanjiEssentialReading } from './jlpt-data';
import {
  getCardAudio,
  getCardSentenceAudio,
  isMediaPlaceholder,
  playMediaAudio,
  SpeakOptions,
  stopMediaAudio,
} from './media-service';
import { getStorageItem, setStorageItem } from './storage-service';
import { parseAux } from './word-aux';

export type { SpeakOptions };

/**
 * Mapeo de códigos de idioma a códigos ISO estándar para Expo Speech.
 */
const LANGUAGE_LOCALE_MAP: Record<string, string> = {
  'zh-CN': 'zh',
  'zh': 'zh',
  'ja-JP': 'ja',
  'ja': 'ja',
  'en-US': 'en',
  'en': 'en',
  'es-ES': 'es',
  'es': 'es',
  'fr-FR': 'fr',
  'fr': 'fr',
  'de-DE': 'de',
  'de': 'de',
  'it-IT': 'it',
  'it': 'it',
  'ko-KR': 'ko',
  'ko': 'ko',
  'pt-BR': 'pt',
  'pt': 'pt',
  'ru-RU': 'ru',
  'ru': 'ru',
};

let cachedVoices: Speech.Voice[] | null = null;
const cachedBestVoice: Record<string, string | undefined> = {};
const VOICE_PREF_KEY = (prefix: string) => `yomi_tts_voice_${prefix}`;

const langPrefix = (langCode: string) => (LANGUAGE_LOCALE_MAP[langCode] || langCode).toLowerCase().split('-')[0];

async function loadVoices(): Promise<Speech.Voice[]> {
  if (!cachedVoices || cachedVoices.length === 0) {
    cachedVoices = await Speech.getAvailableVoicesAsync();
  }
  return cachedVoices;
}

/**
 * Voces instaladas para un idioma (primero las locales, que no necesitan internet).
 * Se descartan las 'star' de Google Assistant, que fallan en apps de terceros.
 */
export async function getVoicesForLanguage(langCode: string): Promise<Speech.Voice[]> {
  const prefix = langPrefix(langCode);
  try {
    const voices = (await loadVoices()).filter((v) => {
      const vLang = (v.language || '').toLowerCase().replace('_', '-');
      return vLang.startsWith(prefix) && !v.name.toLowerCase().includes('star');
    });
    const isLocal = (v: Speech.Voice) => (v.name.toLowerCase().includes('local') ? 0 : 1);
    return voices.sort((a, b) => isLocal(a) - isLocal(b) || a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** Guarda la voz elegida por el usuario para un idioma. */
export async function setPreferredVoice(langCode: string, identifier: string): Promise<void> {
  const prefix = langPrefix(langCode);
  cachedBestVoice[prefix] = identifier;
  await setStorageItem(VOICE_PREF_KEY(prefix), identifier);
}

/** Voz que se usará para un idioma: la elegida por el usuario si sigue instalada, o la primera local. */
export async function getBestVoiceForLanguage(langCode: string): Promise<string | undefined> {
  const prefix = langPrefix(langCode);
  if (cachedBestVoice[prefix] !== undefined) return cachedBestVoice[prefix];

  const voices = await getVoicesForLanguage(prefix);
  const preferred = await getStorageItem(VOICE_PREF_KEY(prefix));
  const chosen = voices.find((v) => v.identifier === preferred) ?? voices[0];
  cachedBestVoice[prefix] = chosen?.identifier;
  return chosen?.identifier;
}

/**
 * Precarga el motor de voz nativo (TTS) y resuelve la mejor voz para el idioma especificado.
 * Esto elimina el retardo (cold start) cuando el usuario pulsa el botón del parlante.
 */
export async function preloadAudioService(languageCode: string = 'zh-CN'): Promise<void> {
  const targetLang = LANGUAGE_LOCALE_MAP[languageCode] || languageCode.split('-')[0] || 'zh';
  try {
    await getBestVoiceForLanguage(targetLang);
  } catch (e) {
    console.warn('[AudioService] Error al precargar TTS:', e);
  }
}

/**
 * Reproduce la pronunciación en audio de un texto en el idioma nativo especificado.
 * Para japonés, si se proporciona una lectura (reading/furigana) o es un kanji N5/N4,
 * se extrae la lectura esencial en kana para que TTS pronuncie la palabra natural
 * (ej. "山" -> "やま", "何" -> "なに", "本" -> "ほん").
 */
/**
 * Sube con cada pedido de voz y con cada stopSpeech: un pedido que todavía se estaba preparando (buscando la
 * voz, esperando la cola) y quedó viejo no llega a hablar. Sin esto, la palabra de la tarjeta anterior podía
 * sonar tarde sobre la siguiente.
 */
let speakGeneration = 0;

export async function speakText(
  text: string,
  languageCode: string = 'zh-CN',
  reading?: string,
  options?: SpeakOptions
): Promise<void> {
  const generation = ++speakGeneration;
  // Las tarjetas "[Audio]" / "[Video]" sin su archivo no se leen en voz alta
  if (!text || !text.trim() || isMediaPlaceholder(text)) {
    options?.onDone?.();
    return;
  }

  const targetLang = LANGUAGE_LOCALE_MAP[languageCode] || languageCode.split('-')[0] || 'zh';
  let cleanText = text.trim();

  // Si es japonés, resolver pronunciación óptima
  if (targetLang.startsWith('ja')) {
    let readingTarget = (reading || '').trim();
    const hasKanji = /[\u4e00-\u9faf]/.test(cleanText);
    const isSingleChar = cleanText.length === 1;

    // Si se proporciona una lectura explícita en la tarjeta (furigana/kana) o si es un kanji individual con lectura esencial:
    // Usar SIEMPRE la lectura limpia en kana para que el sintetizador TTS nativo no adivine lecturas alternativas
    // (ej. para "五月" con lectura "ごがつ", TTS debe pronunciar "ごがつ" y no "さつき"; para "一日" con "ついたち", "ついたち" y no "いちにち").
    if (!readingTarget && isSingleChar && hasKanji) {
      const essential = getKanjiEssentialReading(cleanText);
      if (essential.essentialReading && essential.essentialReading !== cleanText) {
        readingTarget = essential.essentialReading;
      }
    }

    if (readingTarget) {
      // Si contiene formato "On: ... • Kun: ..." o similar, priorizar Kun'yomi para vocabulario
      if (/\b(on|kun)\b/i.test(readingTarget) || readingTarget.includes('•')) {
        const kunMatch = readingTarget.match(/kun[:：\s]*([^\/\n,、;•|]+)/i);
        const onMatch = readingTarget.match(/on[:：\s]*([^\/\n,、;•|]+)/i);
        if (kunMatch && kunMatch[1]) {
          readingTarget = kunMatch[1];
        } else if (onMatch && onMatch[1]) {
          readingTarget = onMatch[1];
        }
      }

      // Extraer la primera lectura antes de separadores /, ,, 、, ;, •, | o saltos de línea
      const primaryPart = readingTarget.split(/[\/\n,、;•|]/)[0] || '';
      // Quitar etiquetas On/Kun y símbolos auxiliares como puntos (・), guiones, tildes, paréntesis
      const cleanedKana = primaryPart
        .replace(/^(on|kun|音|訓)[:：\s]*/i, '')
        .replace(/[・~～\s\(\)（）\-\.]/g, '')
        .trim();

      if (/[\u3040-\u30ff]/.test(cleanedKana)) {
        // Respetar fielmente la lectura exacta configurada para la tarjeta
        cleanText = cleanedKana;
      }
    }
  }

  try {
    stopMediaAudio();
    const [voiceIdentifier, wasSpeaking] = await Promise.all([
      getBestVoiceForLanguage(targetLang),
      Speech.isSpeakingAsync().catch(() => false),
    ]);
    console.log(
      '[AudioService] SPEAKING:',
      cleanText,
      'from text:',
      text,
      'reading:',
      reading,
      'lang:',
      targetLang,
      'voice:',
      voiceIdentifier || 'system-default'
    );
    if (wasSpeaking) {
      await Speech.stop();
      // Pausa breve para garantizar que el servicio nativo de Android TTS haya purgado la cola previa (TextToSpeech.QUEUE_ADD)
      await new Promise((res) => setTimeout(res, 40));
    }
    // Mientras se preparaba llegó otro pedido o se pidió silencio: este ya no habla
    if (generation !== speakGeneration) {
      options?.onStopped?.();
      return;
    }
    Speech.speak(cleanText, {
      language: targetLang,
      voice: voiceIdentifier,
      rate: 1.0,
      pitch: 1.0,
      onStart: () => {
        options?.onStart?.();
      },
      onDone: () => {
        options?.onDone?.();
      },
      onStopped: () => {
        options?.onStopped?.();
      },
      onError: (err) => {
        console.warn('Error en Speech.speak:', err);
        options?.onError?.(err);
      },
    });
  } catch (error) {
    console.warn('Excepción en TTS:', error);
    options?.onError?.(error);
  }
}

/**
 * Detiene cualquier audio en reproducción (tanto TTS como archivos multimedia nativos).
 */
export async function stopSpeech(): Promise<void> {
  speakGeneration++;
  stopMediaAudio();
  try {
    await Speech.stop();
  } catch (e) {}
}

/**
 * Punto de entrada unificado para reproducir el audio de una tarjeta.
 * Con useCardMedia (solo mazos personalizados) reproduce el audio que trae la tarjeta, si lo tiene; si no, o en
 * los mazos de idioma (que son siempre de Yomi, sin nada del mazo), la voz de Yomi (TTS).
 */
export async function speakCard(
  card: {
    displayText?: string;
    simplified?: string;
    displayReading?: string;
    pinyinDisplay?: string;
    auxiliaryInfo?: string | null;
  },
  languageCode: string = 'zh-CN',
  opts?: SpeakOptions & { side?: 'front' | 'back'; reading?: string; role?: 'word' | 'sentence'; useCardMedia?: boolean }
): Promise<void> {
  if (opts?.useCardMedia) {
    const aux = parseAux(card.auxiliaryInfo);
    const audioUri = opts.role === 'sentence' ? getCardSentenceAudio(aux) : getCardAudio(aux, opts.side);
    if (audioUri) {
      await stopSpeech();
      if (await playMediaAudio(audioUri, opts)) return;
    }
  }

  const text = card.displayText || card.simplified || '';
  await speakText(text, languageCode, opts?.reading || card.displayReading || card.pinyinDisplay, opts);
}

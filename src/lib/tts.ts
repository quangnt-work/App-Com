/**
 * Shared Text-to-Speech utility for Russian language audio playback.
 * Priority: DB audio URL (if provided) -> Edge/Google TTS (/api/tts) -> Browser SpeechSynthesis (ru-RU).
 */

export interface SpeakRussianOptions {
  dbAudioUrl?: string;
  onLoadingStart?: () => void;
  onPlayStart?: (source: 'db' | 'edge' | 'google' | 'browser') => void;
  onAutoplayBlocked?: () => void;
  onError?: (error: unknown) => void;
}

interface CachedAudio {
  blob: Blob;
  provider: 'edge' | 'google';
}

let currentAudio: HTMLAudioElement | null = null;
let currentObjectUrl: string | null = null;
let currentSpeechToken = 0;

// Bộ nhớ đệm in-memory cho âm thanh TTS (giữ tối đa 100 audio blobs)
const audioBlobCache = new Map<string, CachedAudio>();
const MAX_CACHE_SIZE = 100;

function toEdgeRate(rate: number): string {
  if (Math.abs(rate - 1) < 0.01) return 'default';
  const pct = Math.round((rate - 1) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

function setCacheEntry(key: string, entry: CachedAudio): void {
  if (audioBlobCache.size >= MAX_CACHE_SIZE) {
    const firstKey = audioBlobCache.keys().next().value;
    if (firstKey) audioBlobCache.delete(firstKey);
  }
  audioBlobCache.set(key, entry);
}

function pickBestRussianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  return (
    voices.find(
      (v) =>
        v.lang === 'ru-RU' &&
        /google|microsoft|natural|dmitry|svetlana|milena|yuri/i.test(v.name)
    ) ||
    voices.find((v) => v.lang === 'ru-RU' && v.localService) ||
    voices.find((v) => v.lang === 'ru-RU') ||
    voices.find((v) => v.lang.startsWith('ru')) ||
    null
  );
}

async function fetchTtsAudio(text: string, rate: number): Promise<CachedAudio> {
  const cleanText = text.trim();
  const cacheKey = `${cleanText}_${rate.toFixed(2)}`;
  const cached = audioBlobCache.get(cacheKey);
  if (cached) return cached;

  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: cleanText,
      rate: toEdgeRate(rate),
      voice: 'ru-RU-DmitryNeural',
    }),
  });

  if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);

  const blob = await res.blob();
  if (blob.size === 0) throw new Error('TTS returned empty audio');

  const provider = res.headers.get('X-TTS-Provider') === 'google' ? 'google' : 'edge';
  const entry: CachedAudio = { blob, provider };
  setCacheEntry(cacheKey, entry);
  return entry;
}

export function cancelSpeech(): void {
  currentSpeechToken++; // Vô hiệu hóa các tiến trình fetch/play cũ đang chờ
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
}

export async function prefetchRussian(text: string, rate: number = 1.0): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText) return;
  try {
    await fetchTtsAudio(cleanText, rate);
  } catch {
    // Prefetch silently ignores errors
  }
}

function speakWithBrowserTTS(text: string, rate: number): boolean {
  if (typeof window === 'undefined' || !window.speechSynthesis) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ru-RU';
  utterance.rate = rate;
  const bestVoice = pickBestRussianVoice();
  if (bestVoice) utterance.voice = bestVoice;
  window.speechSynthesis.speak(utterance);
  return true;
}

export async function speakRussian(
  text: string,
  rate: number = 1.0,
  options?: SpeakRussianOptions
): Promise<void> {
  cancelSpeech();
  const token = currentSpeechToken;
  const cleanText = text.trim();
  if (!cleanText) return;

  // 1. Thử phát từ dbAudioUrl nếu có
  if (options?.dbAudioUrl) {
    try {
      const audio = new Audio(options.dbAudioUrl);
      audio.playbackRate = rate;
      currentAudio = audio;
      await audio.play();
      if (token !== currentSpeechToken) return;
      options.onPlayStart?.('db');
      return;
    } catch (dbErr: unknown) {
      if (token !== currentSpeechToken) return;
      const errName = dbErr instanceof Error ? dbErr.name : '';
      if (errName === 'AbortError') return;
      if (errName === 'NotAllowedError') {
        options.onAutoplayBlocked?.();
        return;
      }
      console.warn('dbAudioUrl playback failed, falling back to /api/tts:', dbErr);
    }
  }

  // 2. Thử phát qua /api/tts (EdgeTTS -> Google TTS fallback)
  try {
    const cacheKey = `${cleanText}_${rate.toFixed(2)}`;
    if (!audioBlobCache.has(cacheKey)) {
      options?.onLoadingStart?.();
    }

    const { blob, provider } = await fetchTtsAudio(cleanText, rate);
    if (token !== currentSpeechToken) return;

    const url = URL.createObjectURL(blob);
    currentObjectUrl = url;
    const audio = new Audio(url);
    // Google TTS fallback does not apply SSML rate on server, so adjust playbackRate on client
    if (provider === 'google' && Math.abs(rate - 1) >= 0.01) {
      audio.playbackRate = rate;
    }
    currentAudio = audio;

    audio.onended = () => {
      if (currentObjectUrl === url) {
        URL.revokeObjectURL(url);
        currentObjectUrl = null;
      }
    };

    await audio.play();
    if (token !== currentSpeechToken) return;
    options?.onPlayStart?.(provider);
  } catch (error: unknown) {
    if (token !== currentSpeechToken) return;
    const errName = error instanceof Error ? error.name : '';
    if (errName === 'AbortError') return;
    if (errName === 'NotAllowedError') {
      console.warn('Audio autoplay blocked by browser:', errName);
      options?.onAutoplayBlocked?.();
      return;
    }

    console.warn('Server TTS failed, falling back to browser SpeechSynthesis:', error);
    const spoken = speakWithBrowserTTS(cleanText, rate);
    if (spoken) {
      options?.onPlayStart?.('browser');
    } else {
      options?.onError?.(error);
    }
  }
}

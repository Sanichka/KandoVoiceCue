import type { SpeechLanguage } from '@/types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export const SPEECH_LANGUAGES: Array<{ code: SpeechLanguage; label: string }> = [
  { code: 'uk-UA', label: 'Українська (uk-UA)' },
  { code: 'en-US', label: 'English US (en-US)' },
  { code: 'en-GB', label: 'English UK (en-GB)' },
  { code: 'pl-PL', label: 'Polski (pl-PL)' },
  { code: 'de-DE', label: 'Deutsch (de-DE)' },
];

export function suggestSpeechLanguage(projectLanguage?: string): SpeechLanguage {
  const lower = (projectLanguage || '').toLowerCase();
  if (lower.startsWith('uk') || lower.startsWith('ua')) return 'uk-UA';
  if (lower.startsWith('pl')) return 'pl-PL';
  if (lower.startsWith('de')) return 'de-DE';
  if (lower === 'en-gb') return 'en-GB';
  return 'en-US';
}

export interface SpeechTrackerCallbacks {
  onTranscript: (chunk: string, isFinal: boolean) => void;
  onStateChange: (listening: boolean) => void;
  onError?: (errorCode: string) => void;
}

export class SpeechTracker {
  private recognition: SpeechRecognitionLike | null = null;
  private shouldKeepRunning = false;
  private currentLang: SpeechLanguage = 'en-US';
  private callbacks: SpeechTrackerCallbacks;

  constructor(callbacks: SpeechTrackerCallbacks) {
    this.callbacks = callbacks;
  }

  start(lang: SpeechLanguage): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return false;

    this.stop();
    this.currentLang = lang;
    this.shouldKeepRunning = true;

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = lang;

    rec.onstart = () => {
      this.callbacks.onStateChange(true);
    };

    rec.onresult = (ev) => {
      let chunk = '';
      let isFinal = false;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res && res[0]) {
          chunk += ' ' + res[0].transcript;
          if (res.isFinal) isFinal = true;
        }
      }
      const trimmed = chunk.trim();
      if (trimmed) {
        this.callbacks.onTranscript(trimmed, isFinal);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.shouldKeepRunning = false;
        this.callbacks.onStateChange(false);
      }
      this.callbacks.onError?.(ev.error);
    };

    rec.onend = () => {
      if (this.shouldKeepRunning) {
        try {
          rec.lang = this.currentLang;
          rec.start();
        } catch {
          this.shouldKeepRunning = false;
          this.callbacks.onStateChange(false);
        }
      } else {
        this.callbacks.onStateChange(false);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
      return true;
    } catch {
      this.shouldKeepRunning = false;
      this.callbacks.onStateChange(false);
      return false;
    }
  }

  setLanguage(lang: SpeechLanguage): void {
    this.currentLang = lang;
    if (this.shouldKeepRunning) {
      this.start(lang);
    }
  }

  stop(): void {
    this.shouldKeepRunning = false;
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // Ignore stop errors
      }
      this.recognition = null;
    }
    this.callbacks.onStateChange(false);
  }
}

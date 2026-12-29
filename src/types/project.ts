export type WorkspaceMode = 'video' | 'script';

export type ScriptPacingMode = 'voice' | 'wpm' | 'self';

export type SpeechEngine = 'webspeech' | 'tinyasr';

export type SpeechLanguage = 'uk-UA' | 'en-US' | 'en-GB' | 'pl-PL' | 'de-DE';

export type SpeedAdjustmentAction =
  | 'slow_down'
  | 'speed_up_or_trim'
  | 'slow_down_or_freeze';

export type SpeedAdjustmentPriority = 'required' | 'recommended' | 'optional';

export interface SpeedAdjustment {
  chapterId?: string;
  chapterTitle?: string;
  action: SpeedAdjustmentAction;
  priority: SpeedAdjustmentPriority;
  rangeStartSec?: number;
  rangeEndSec?: number;
  rangeLabel?: string;
  recommendedSpeed?: number;
  freezeHoldAtSec?: number;
  freezeHoldSec?: number;
  chapterSpeedFallback?: number;
  deltaSec?: number;
  reason: string;
}

export interface Chapter {
  id: string;
  title: string;
  startSec?: number;
  startLabel?: string;
  endSec?: number;
  endLabel?: string;
  durationSec?: number;
  voiceoverText: string;
  wordCount: number;
  estimatedSpeakSec: number;
  pacingRatio?: number | null;
  speedAdjustment?: SpeedAdjustment | null;
}

export interface Project {
  id: string;
  name: string;
  mode: WorkspaceMode;
  flow?: string;
  language?: string;
  videoFile?: string;
  voiceoverFile?: string;
  resolution?: string;
  fps?: number;
  readingSpeedWordsPerSec: number;
  totalDurationSec?: number;
  totalDurationLabel?: string;
  totalWords: number;
  estimatedVoiceoverSec: number;
  speedAdjustments: SpeedAdjustment[];
  chapters: Chapter[];
  createdAt: number;
  updatedAt: number;
  isDemo?: boolean;
}

export interface TextToken {
  type: 'word' | 'direction' | 'space';
  raw: string;
  normalized?: string;
  wordIndex?: number;
  weight?: number;
  startNorm?: number;
  endNorm?: number;
}

export interface ParsedLine {
  tokens: TextToken[];
}

export interface ParsedParagraph {
  lines: ParsedLine[];
}

export interface ParsedScript {
  paragraphs: ParsedParagraph[];
  words: Array<{
    wordIndex: number;
    raw: string;
    normalized: string;
    startNorm: number;
    endNorm: number;
  }>;
  wordCount: number;
}

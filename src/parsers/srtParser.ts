import type { Chapter, Project, WorkspaceMode } from '@/types';
import { countSpeakableWords, estimateSpeakDurationSec } from './stageDirections';
import { detectLanguageHint } from './markdownParser';
import { formatTimeShort, sanitizeSlug } from '@/utils/time';

export interface SrtParseOptions {
  projectName?: string;
  wpm?: number;
  mode?: WorkspaceMode;
}

const TIMING_LINE_RE =
  /^((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{1,3})(?:\s+.*)?$/;

function parseTimestampSec(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]) || 0;
    const m = Number(parts[1]) || 0;
    const s = Number(parts[2]) || 0;
    return Number((h * 3600 + m * 60 + s).toFixed(3));
  }
  if (parts.length === 2) {
    const m = Number(parts[0]) || 0;
    const s = Number(parts[1]) || 0;
    return Number((m * 60 + s).toFixed(3));
  }
  return 0;
}

function cleanSubtitleText(rawLines: string[]): string {
  return rawLines
    .join('\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .trim();
}

function buildCueTitle(text: string, index: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return `Cue ${index + 1}`;
  if (flat.length <= 44) return flat;
  const cut = flat.slice(0, 44).replace(/\s+\S*$/, '');
  return `${cut || flat.slice(0, 44)}…`;
}

/**
 * Parses .SRT or .VTT subtitle files into structured chapters with timing and pacing metrics.
 * Works seamlessly for dubbing / localization in Video-Synced or Script-Only mode.
 */
export function parseSrtOrVttToProject(
  rawContent: string,
  options: SrtParseOptions = {},
): Project {
  const wpm = options.wpm ?? 135;
  const wps = Number((wpm / 60).toFixed(3));
  const cleaned = rawContent
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  const blocks = cleaned.split(/\n{2,}/);
  const cues: Array<{ startSec: number; endSec: number; text: string }> = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;

    // Skip WebVTT header and metadata blocks
    const firstUpper = lines[0].trim().toUpperCase();
    if (
      firstUpper.startsWith('WEBVTT') ||
      firstUpper.startsWith('NOTE') ||
      firstUpper.startsWith('STYLE') ||
      firstUpper.startsWith('REGION')
    ) {
      continue;
    }

    const timingIdx = lines.findIndex((l) => TIMING_LINE_RE.test(l.trim()));
    if (timingIdx === -1) continue;

    const match = TIMING_LINE_RE.exec(lines[timingIdx].trim());
    if (!match) continue;

    const startSec = parseTimestampSec(match[1]);
    const endSec = Math.max(startSec + 0.1, parseTimestampSec(match[2]));
    const text = cleanSubtitleText(lines.slice(timingIdx + 1));
    if (!text) continue;

    cues.push({ startSec, endSec, text });
  }

  if (cues.length === 0) {
    throw new Error('No valid SRT or VTT subtitle cues found.');
  }

  let totalWords = 0;
  let totalEst = 0;

  const chapters: Chapter[] = cues.map((cue, idx) => {
    const durationSec = Math.max(0.1, Number((cue.endSec - cue.startSec).toFixed(2)));
    const wordCount = countSpeakableWords(cue.text);
    const estimatedSpeakSec = estimateSpeakDurationSec(wordCount, wps);
    const pacingRatio = durationSec > 0 ? Number((estimatedSpeakSec / durationSec).toFixed(2)) : null;
    totalWords += wordCount;
    totalEst += estimatedSpeakSec;

    const title = buildCueTitle(cue.text, idx);
    const prefix = String(idx + 1).padStart(2, '0');

    return {
      id: `${prefix}_${sanitizeSlug(title, 'cue')}`,
      title,
      startSec: cue.startSec,
      startLabel: formatTimeShort(cue.startSec),
      endSec: cue.endSec,
      endLabel: formatTimeShort(cue.endSec),
      durationSec,
      voiceoverText: cue.text,
      wordCount,
      estimatedSpeakSec,
      pacingRatio,
      speedAdjustment: null,
    };
  });

  const lastEnd = chapters.reduce((m, c) => Math.max(m, c.endSec ?? 0), 0);
  const totalDurationSec = Number(lastEnd.toFixed(1));
  const now = Date.now();
  const fullText = cues.map((c) => c.text).join(' ');

  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: options.projectName || 'Imported Subtitles',
    mode: options.mode ?? 'video',
    language: detectLanguageHint(fullText),
    fps: 30,
    readingSpeedWordsPerSec: wps,
    totalDurationSec,
    totalDurationLabel: formatTimeShort(totalDurationSec),
    totalWords,
    estimatedVoiceoverSec: Number(totalEst.toFixed(1)),
    speedAdjustments: [],
    chapters,
    createdAt: now,
    updatedAt: now,
  };
}

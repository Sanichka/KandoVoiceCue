import type { Chapter, Project } from '@/types';
import { countSpeakableWords } from './stageDirections';

export type LintIssueKind = 'dense_chapter' | 'long_breath' | 'readability_hazard';

export interface LintIssue {
  kind: LintIssueKind;
  severity: 'warning' | 'info';
  chapterId: string;
  chapterIndex: number;
  chapterTitle: string;
  message: string;
  tokens?: string[];
  metric?: number;
}

export interface ChapterLintSummary {
  chapterId: string;
  chapterIndex: number;
  issues: LintIssue[];
  dense: boolean;
  longBreathCount: number;
  hazards: string[];
}

export interface ProjectLintReport {
  totalIssues: number;
  byChapterId: Record<string, ChapterLintSummary>;
  allIssues: LintIssue[];
}

const LONG_BREATH_WORD_LIMIT = 25;
const PAUSE_DIRECTION_RE = /\[[^\]]*pause[^\]]*\]/gi;
const ANY_DIRECTION_RE = /\[[^\]\n]+\]/g;
const BREATH_SPLIT_RE = /[.!?;—–]+|\n\s*\n/;

// Matches dimensions (1920x1080), decimals (4.2), currencies (₴/$€£), percentages, units (80Hz, 3MF), or uppercase acronyms (STL, OBS)
const HAZARD_TOKEN_RE =
  /(?:\b\d+[x×]\d+\b|\b\d+[.,]\d+[a-zA-Z%x×]*\b|[₴$€£¥]\s*\d+|\d+\s*[₴$€£¥%]|\b\d+[A-Za-zА-Яа-яІіЇїЄєҐґ]{1,4}\b|\b\d{2,}\b|\b[A-Z]{2,}[0-9A-Z]*\b)/g;

export function lintChapter(chapter: Chapter, chapterIndex: number): ChapterLintSummary {
  const issues: LintIssue[] = [];
  const text = chapter.voiceoverText || '';

  // 1. Dense chapter: pacingRatio > 1.0
  let dense = false;
  if (typeof chapter.pacingRatio === 'number' && chapter.pacingRatio > 1.0) {
    dense = true;
    const pct = Math.round(chapter.pacingRatio * 100);
    issues.push({
      kind: 'dense_chapter',
      severity: 'warning',
      chapterId: chapter.id,
      chapterIndex,
      chapterTitle: chapter.title,
      metric: chapter.pacingRatio,
      message: `${pct}% density (~${chapter.estimatedSpeakSec}s text in ${(chapter.durationSec ?? 0).toFixed(1)}s)`,
    });
  }

  // 2. Long breath runs (> 25 speakable words without sentence break, dash, semicolon, or [pause])
  const withPauseMarkers = text
    .replace(PAUSE_DIRECTION_RE, ' . ')
    .replace(ANY_DIRECTION_RE, ' ');
  const breathSegments = withPauseMarkers.split(BREATH_SPLIT_RE);
  let longBreathCount = 0;

  for (const seg of breathSegments) {
    const clean = seg.trim();
    if (!clean) continue;
    const words = countSpeakableWords(clean);
    if (words > LONG_BREATH_WORD_LIMIT) {
      longBreathCount += 1;
      const snippet = clean.replace(/\s+/g, ' ').slice(0, 56);
      issues.push({
        kind: 'long_breath',
        severity: 'warning',
        chapterId: chapter.id,
        chapterIndex,
        chapterTitle: chapter.title,
        metric: words,
        message: `${words} words without a breath break: "${snippet}…"`,
      });
    }
  }

  // 3. Readability hazards (numbers, dimensions, decimals, currencies, acronyms)
  const textWithoutDirections = text.replace(ANY_DIRECTION_RE, ' ');
  const rawMatches = textWithoutDirections.match(HAZARD_TOKEN_RE) || [];
  const uniqueHazards = Array.from(new Set(rawMatches.map((m) => m.trim()).filter(Boolean)));

  if (uniqueHazards.length > 0) {
    issues.push({
      kind: 'readability_hazard',
      severity: 'info',
      chapterId: chapter.id,
      chapterIndex,
      chapterTitle: chapter.title,
      tokens: uniqueHazards,
      message: `Check pronunciation: ${uniqueHazards.slice(0, 8).join(', ')}${uniqueHazards.length > 8 ? '…' : ''}`,
    });
  }

  return {
    chapterId: chapter.id,
    chapterIndex,
    issues,
    dense,
    longBreathCount,
    hazards: uniqueHazards,
  };
}

export function lintProjectScript(project: Project): ProjectLintReport {
  const byChapterId: Record<string, ChapterLintSummary> = {};
  const allIssues: LintIssue[] = [];

  project.chapters.forEach((ch, idx) => {
    const summary = lintChapter(ch, idx);
    byChapterId[ch.id] = summary;
    allIssues.push(...summary.issues);
  });

  return {
    totalIssues: allIssues.length,
    byChapterId,
    allIssues,
  };
}

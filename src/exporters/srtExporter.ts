import type { Chapter, Project, SilenceGapSec, TakeRecord } from '@/types';
import type { StitchedChapterSpan } from '@/audio/stitcher';
import { getEffectiveTakeDuration } from '@/audio/autoTrim';
import { stripStageDirections } from '@/parsers/stageDirections';
import { formatSrtTime } from '@/utils/time';

export interface ChapterTimingSpan {
  chapter: Chapter;
  startSec: number;
  endSec: number;
}

/**
 * Computes chapter timing spans for SRT and DaVinci exports.
 * - Video-Synced Mode: uses chapter startSec/endSec (or stitched spans when provided).
 * - Script-Only Mode: uses actual approved take durations + silence gaps,
 *   falling back to estimated speaking duration for unrecorded parts.
 */
export function computeExportSpans(
  project: Project,
  approvedTakeByChapter: Map<string, TakeRecord>,
  silenceGapSec: SilenceGapSec,
  stitchedSpans?: StitchedChapterSpan[],
): ChapterTimingSpan[] {
  if (stitchedSpans && stitchedSpans.length > 0 && project.mode === 'script') {
    return stitchedSpans.map((s) => ({
      chapter: s.chapter,
      startSec: s.startSec,
      endSec: s.endSec,
    }));
  }

  if (project.mode === 'video') {
    let cursor = 0;
    return project.chapters.map((ch) => {
      const startSec = typeof ch.startSec === 'number' ? ch.startSec : cursor;
      const endSec =
        typeof ch.endSec === 'number' && ch.endSec > startSec
          ? ch.endSec
          : startSec + (ch.durationSec || ch.estimatedSpeakSec || 2);
      cursor = Math.max(cursor, endSec);
      return { chapter: ch, startSec, endSec };
    });
  }

  let cursor = 0;
  return project.chapters.map((ch, idx) => {
    if (idx > 0 && silenceGapSec > 0) {
      cursor += silenceGapSec;
    }
    const take = approvedTakeByChapter.get(ch.id);
    const dur = take
      ? Math.max(0.2, getEffectiveTakeDuration(take))
      : Math.max(0.5, ch.estimatedSpeakSec || 2);
    const startSec = cursor;
    const endSec = cursor + dur;
    cursor = endSec;
    return { chapter: ch, startSec, endSec };
  });
}

/**
 * Generates UTF-8 with BOM (.srt) subtitles.
 */
export function generateSrtContent(spans: ChapterTimingSpan[]): string {
  const blocks = spans.map((span, idx) => {
    const cleanText = stripStageDirections(span.chapter.voiceoverText || span.chapter.title);
    return `${idx + 1}\n${formatSrtTime(span.startSec)} --> ${formatSrtTime(span.endSec)}\n${cleanText}\n`;
  });
  return '\uFEFF' + blocks.join('\n');
}

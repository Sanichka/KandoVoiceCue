import type { Chapter, Project, SpeedAdjustment, WorkspaceMode } from '@/types';
import { countSpeakableWords, estimateSpeakDurationSec } from './stageDirections';
import { formatTimeShort, sanitizeSlug } from '@/utils/time';

interface RawJsonProject {
  id?: string;
  name?: string;
  title?: string;
  flow?: string;
  mode?: WorkspaceMode;
  language?: string;
  videoFile?: string;
  voiceoverFile?: string;
  resolution?: string;
  fps?: number;
  readingSpeedWordsPerSec?: number;
  totalDurationSec?: number;
  totalDurationLabel?: string;
  totalWords?: number;
  estimatedVoiceoverSec?: number;
  speedAdjustments?: SpeedAdjustment[];
  chapters?: Array<Partial<Chapter>>;
}

/**
 * Validates and normalizes JSON projects.
 * 100% backward-compatible with legacy teleprompter.html JSON (chapters[] + speedAdjustments[]),
 * and also supports Script-Only JSON where startSec/endSec are omitted.
 */
export function parseJsonToProject(rawInput: string | unknown, fileName?: string): Project {
  const parsed: RawJsonProject =
    typeof rawInput === 'string' ? (JSON.parse(rawInput) as RawJsonProject) : (rawInput as RawJsonProject);

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.chapters) || parsed.chapters.length === 0) {
    throw new Error('JSON must include a non-empty "chapters" array.');
  }

  const wps =
    typeof parsed.readingSpeedWordsPerSec === 'number' && parsed.readingSpeedWordsPerSec > 0
      ? parsed.readingSpeedWordsPerSec
      : 2.25;

  const topAdjustments = Array.isArray(parsed.speedAdjustments) ? parsed.speedAdjustments : [];
  const adjByChapterId = new Map<string, SpeedAdjustment>();
  for (const adj of topAdjustments) {
    if (adj && adj.chapterId) {
      adjByChapterId.set(adj.chapterId, adj);
    }
  }

  const hasTimedChapters = parsed.chapters.some(
    (ch) => typeof ch.startSec === 'number' && typeof ch.endSec === 'number' && ch.endSec > ch.startSec,
  );

  const inferredMode: WorkspaceMode =
    parsed.mode === 'script' || parsed.mode === 'video'
      ? parsed.mode
      : hasTimedChapters || Boolean(parsed.videoFile) || topAdjustments.length > 0
        ? 'video'
        : 'script';

  let cursorSec = 0;
  let totalWords = 0;
  let totalEstimated = 0;
  const collectedAdjustments: SpeedAdjustment[] = [];

  const chapters: Chapter[] = parsed.chapters.map((raw, idx) => {
    const title = String(raw.title || `Chapter ${idx + 1}`).trim();
    const id = String(raw.id || `${String(idx + 1).padStart(2, '0')}_${sanitizeSlug(title, 'chapter')}`);
    const voiceoverText = String(raw.voiceoverText ?? '');
    const wordCount =
      typeof raw.wordCount === 'number' && raw.wordCount >= 0
        ? raw.wordCount
        : countSpeakableWords(voiceoverText);
    const estimatedSpeakSec =
      typeof raw.estimatedSpeakSec === 'number' && raw.estimatedSpeakSec >= 0
        ? raw.estimatedSpeakSec
        : estimateSpeakDurationSec(wordCount, wps);

    const startSec = typeof raw.startSec === 'number' ? raw.startSec : Number(cursorSec.toFixed(1));
    const endSec =
      typeof raw.endSec === 'number'
        ? raw.endSec
        : Number((startSec + (typeof raw.durationSec === 'number' ? raw.durationSec : estimatedSpeakSec)).toFixed(1));
    const durationSec =
      typeof raw.durationSec === 'number' && raw.durationSec > 0
        ? raw.durationSec
        : Math.max(0.1, Number((endSec - startSec).toFixed(1)));

    cursorSec = Math.max(cursorSec, endSec);
    totalWords += wordCount;
    totalEstimated += estimatedSpeakSec;

    const speedAdjustment = raw.speedAdjustment ?? adjByChapterId.get(id) ?? null;
    if (speedAdjustment) {
      collectedAdjustments.push({
        ...speedAdjustment,
        chapterId: speedAdjustment.chapterId || id,
        chapterTitle: speedAdjustment.chapterTitle || title,
      });
    }

    const pacingRatio =
      typeof raw.pacingRatio === 'number'
        ? raw.pacingRatio
        : durationSec > 0 && hasTimedChapters
          ? Number((estimatedSpeakSec / durationSec).toFixed(2))
          : null;

    return {
      id,
      title,
      startSec,
      startLabel: raw.startLabel || formatTimeShort(startSec),
      endSec,
      endLabel: raw.endLabel || formatTimeShort(endSec),
      durationSec,
      voiceoverText,
      wordCount,
      estimatedSpeakSec,
      pacingRatio,
      speedAdjustment,
    };
  });

  const lastEnd = chapters.reduce((max, c) => Math.max(max, c.endSec ?? 0), 0);
  const totalDurationSec =
    typeof parsed.totalDurationSec === 'number' && parsed.totalDurationSec > 0
      ? parsed.totalDurationSec
      : Number(lastEnd.toFixed(1));

  const fallbackName = fileName
    ? fileName.replace(/\.json$/i, '')
    : parsed.flow
      ? `Project: ${parsed.flow}`
      : 'Imported Project';

  const now = Date.now();
  return {
    id: parsed.id || `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: parsed.name || parsed.title || fallbackName,
    mode: inferredMode,
    flow: parsed.flow,
    language: parsed.language || 'en',
    videoFile: parsed.videoFile,
    voiceoverFile: parsed.voiceoverFile,
    resolution: parsed.resolution,
    fps: parsed.fps || 30,
    readingSpeedWordsPerSec: wps,
    totalDurationSec,
    totalDurationLabel: parsed.totalDurationLabel || formatTimeShort(totalDurationSec),
    totalWords: parsed.totalWords ?? totalWords,
    estimatedVoiceoverSec: parsed.estimatedVoiceoverSec ?? Number(totalEstimated.toFixed(1)),
    speedAdjustments: topAdjustments.length > 0 ? topAdjustments : collectedAdjustments,
    chapters,
    createdAt: now,
    updatedAt: now,
  };
}

export function recalculateProjectMetrics(project: Project, wpm?: number): Project {
  const wps = wpm ? Number((wpm / 60).toFixed(3)) : project.readingSpeedWordsPerSec || 2.25;
  let totalWords = 0;
  let totalEst = 0;
  let cursor = 0;

  const chapters = project.chapters.map((ch) => {
    const wordCount = countSpeakableWords(ch.voiceoverText);
    const estimatedSpeakSec = estimateSpeakDurationSec(wordCount, wps);
    totalWords += wordCount;
    totalEst += estimatedSpeakSec;

    if (project.mode === 'script') {
      const startSec = Number(cursor.toFixed(1));
      const endSec = Number((cursor + estimatedSpeakSec).toFixed(1));
      cursor = endSec;
      return {
        ...ch,
        wordCount,
        estimatedSpeakSec,
        startSec,
        startLabel: formatTimeShort(startSec),
        endSec,
        endLabel: formatTimeShort(endSec),
        durationSec: estimatedSpeakSec,
      };
    }

    const dur = ch.durationSec ?? ((ch.endSec ?? 0) - (ch.startSec ?? 0));
    const pacingRatio = dur > 0 ? Number((estimatedSpeakSec / dur).toFixed(2)) : ch.pacingRatio;
    return {
      ...ch,
      wordCount,
      estimatedSpeakSec,
      pacingRatio,
    };
  });

  const totalDurationSec =
    project.mode === 'script'
      ? Number(totalEst.toFixed(1))
      : project.totalDurationSec ?? chapters.reduce((m, c) => Math.max(m, c.endSec ?? 0), 0);

  return {
    ...project,
    readingSpeedWordsPerSec: wps,
    chapters,
    totalWords,
    estimatedVoiceoverSec: Number(totalEst.toFixed(1)),
    totalDurationSec,
    totalDurationLabel: formatTimeShort(totalDurationSec),
    updatedAt: Date.now(),
  };
}

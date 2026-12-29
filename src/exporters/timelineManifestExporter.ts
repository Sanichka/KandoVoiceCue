import type {
  AudioFilterChainConfig,
  LufsTarget,
  Project,
  SilenceGapSec,
  SpeedAdjustment,
  TakeRecord,
  VideoStitchStrategy,
} from '@/types';
import type { StitchedChapterSpan } from '@/audio/stitcher';
import { getEffectiveTakeDuration, resolveTakeTrimBounds } from '@/audio/autoTrim';
import { stripStageDirections } from '@/parsers/stageDirections';
import { buildTakeWavFilename } from './ffmpegExporter';
import { computeExportSpans } from './srtExporter';

export interface TimelineManifestChapter {
  index: number;
  id: string;
  title: string;
  takeFile: string | null;
  hasApprovedTake: boolean;
  scriptStartSec: number | null;
  scriptEndSec: number | null;
  masterStartSec: number;
  masterEndSec: number;
  masterDurationSec: number;
  rawTakeDurationSec: number | null;
  trimStartSec: number | null;
  trimEndSec: number | null;
  trimmedDurationSec: number | null;
  wordCount: number;
  spokenText: string;
  rawVoiceoverText: string;
  speedAdjustment: SpeedAdjustment | null;
}

export interface TimelineManifest {
  schemaVersion: '1.1';
  generator: 'KandoVoiceCue';
  exportedAt: string;
  projectId: string;
  projectName: string;
  mode: Project['mode'];
  language: string;
  fps: number;
  silenceGapSec: SilenceGapSec;
  stitchStrategy: VideoStitchStrategy;
  audioProcessing: {
    applyFilterChain: boolean;
    lufsTarget: LufsTarget;
    preset: AudioFilterChainConfig['preset'];
  };
  totalMasterDurationSec: number;
  chapters: TimelineManifestChapter[];
}

/**
 * Generates an automation-ready timeline.json manifest containing ordered chapters,
 * trim bounds, master timeline offsets, spoken text, and speedAdjustment metadata
 * for downstream editors (local-video-editor, FFmpeg, HyperFrames).
 */
export function generateTimelineManifest(params: {
  project: Project;
  approvedTakeByChapter: Map<string, TakeRecord>;
  filterConfig: AudioFilterChainConfig;
  applyFilterChain: boolean;
  silenceGapSec: SilenceGapSec;
  stitchStrategy: VideoStitchStrategy;
  fps: number;
  stitchedSpans?: StitchedChapterSpan[];
}): TimelineManifest {
  const {
    project,
    approvedTakeByChapter,
    filterConfig,
    applyFilterChain,
    silenceGapSec,
    stitchStrategy,
    fps,
    stitchedSpans,
  } = params;

  const spans = computeExportSpans(
    project,
    approvedTakeByChapter,
    silenceGapSec,
    stitchedSpans,
  );

  const chapters: TimelineManifestChapter[] = project.chapters.map((ch, idx) => {
    const take = approvedTakeByChapter.get(ch.id);
    const span = spans[idx];
    const masterStartSec = Number((span?.startSec ?? 0).toFixed(3));
    const masterEndSec = Number((span?.endSec ?? masterStartSec).toFixed(3));
    const masterDurationSec = Number(Math.max(0, masterEndSec - masterStartSec).toFixed(3));

    const bounds = take
      ? resolveTakeTrimBounds(take.durationSec, take.trimStartSec, take.trimEndSec)
      : null;

    return {
      index: idx + 1,
      id: ch.id,
      title: ch.title,
      takeFile: take ? `takes/${buildTakeWavFilename(idx, ch)}` : null,
      hasApprovedTake: Boolean(take),
      scriptStartSec: typeof ch.startSec === 'number' ? ch.startSec : null,
      scriptEndSec: typeof ch.endSec === 'number' ? ch.endSec : null,
      masterStartSec,
      masterEndSec,
      masterDurationSec,
      rawTakeDurationSec: take ? Number(take.durationSec.toFixed(3)) : null,
      trimStartSec: bounds ? bounds.trimStartSec : null,
      trimEndSec: bounds ? bounds.trimEndSec : null,
      trimmedDurationSec: take ? getEffectiveTakeDuration(take) : null,
      wordCount: ch.wordCount,
      spokenText: stripStageDirections(ch.voiceoverText || ''),
      rawVoiceoverText: ch.voiceoverText || '',
      speedAdjustment: ch.speedAdjustment ?? null,
    };
  });

  const totalMasterDurationSec = Number(
    chapters.reduce((max, c) => Math.max(max, c.masterEndSec), 0).toFixed(3),
  );

  return {
    schemaVersion: '1.1',
    generator: 'KandoVoiceCue',
    exportedAt: new Date().toISOString(),
    projectId: project.id,
    projectName: project.name,
    mode: project.mode,
    language: project.language || 'en',
    fps: fps || project.fps || 30,
    silenceGapSec,
    stitchStrategy,
    audioProcessing: {
      applyFilterChain,
      lufsTarget: applyFilterChain ? filterConfig.lufsTarget ?? 'off' : 'off',
      preset: filterConfig.preset,
    },
    totalMasterDurationSec,
    chapters,
  };
}

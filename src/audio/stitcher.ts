import type {
  AudioFilterChainConfig,
  Chapter,
  SilenceGapSec,
  TakeRecord,
  VideoStitchStrategy,
} from '@/types';
import { decodeBlobToAudioBuffer } from './wavEncoder';
import { renderFilteredAudioBuffer } from './filterChain';
import { resolveTakeTrimBounds, sliceAudioBuffer } from './autoTrim';
import { normalizeBufferToLufs } from './lufsNormalizer';

export interface StitchedChapterSpan {
  chapter: Chapter;
  take?: TakeRecord;
  startSec: number;
  endSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
  processedBuffer?: AudioBuffer;
}

export interface StitchResult {
  masterBuffer: AudioBuffer | null;
  spans: StitchedChapterSpan[];
  sampleRate: number;
  channels: number;
}

async function resampleBufferIfNeeded(
  buffer: AudioBuffer,
  targetSampleRate: number,
  targetChannels: number,
): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetSampleRate && buffer.numberOfChannels === targetChannels) {
    return buffer;
  }
  const targetLength = Math.max(1, Math.ceil((buffer.length * targetSampleRate) / buffer.sampleRate));
  const offline = new OfflineAudioContext(targetChannels, targetLength, targetSampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

export async function stitchApprovedTakes(params: {
  chapters: Chapter[];
  approvedTakeByChapter: Map<string, TakeRecord>;
  filterConfig: AudioFilterChainConfig;
  applyFilterChain: boolean;
  strategy: VideoStitchStrategy;
  silenceGapSec: SilenceGapSec;
  targetSampleRate?: number;
}): Promise<StitchResult> {
  const {
    chapters,
    approvedTakeByChapter,
    filterConfig,
    applyFilterChain,
    strategy,
    silenceGapSec,
    targetSampleRate = 48000,
  } = params;

  const decodedItems: Array<{
    chapter: Chapter;
    take?: TakeRecord;
    trimStartSec?: number;
    trimEndSec?: number;
    buffer?: AudioBuffer;
  }> = [];

  let maxChannels = 1;

  for (const ch of chapters) {
    const take = approvedTakeByChapter.get(ch.id);
    if (!take) {
      decodedItems.push({ chapter: ch });
      continue;
    }
    const raw = await decodeBlobToAudioBuffer(take.blob);
    const bounds = resolveTakeTrimBounds(raw.duration, take.trimStartSec, take.trimEndSec);
    const trimmed = sliceAudioBuffer(raw, bounds.trimStartSec, bounds.trimEndSec);
    const processed = await renderFilteredAudioBuffer(trimmed, filterConfig, applyFilterChain);
    maxChannels = Math.max(maxChannels, Math.min(2, processed.numberOfChannels));
    decodedItems.push({
      chapter: ch,
      take,
      trimStartSec: bounds.trimStartSec,
      trimEndSec: bounds.trimEndSec,
      buffer: processed,
    });
  }

  const normalizedItems = await Promise.all(
    decodedItems.map(async (item) => ({
      ...item,
      buffer: item.buffer
        ? await resampleBufferIfNeeded(item.buffer, targetSampleRate, maxChannels)
        : undefined,
    })),
  );

  const hasAnyAudio = normalizedItems.some((i) => Boolean(i.buffer));
  const spans: StitchedChapterSpan[] = [];

  const finalizeMasterLoudness = async (buf: AudioBuffer): Promise<AudioBuffer> => {
    const targetLufs = filterConfig.lufsTarget ?? 'off';
    if (!applyFilterChain || targetLufs === 'off') return buf;
    const ceilingDb = filterConfig.limiter.enabled ? filterConfig.limiter.ceilingDb : -1.0;
    const { buffer } = await normalizeBufferToLufs(buf, targetLufs, ceilingDb);
    return buffer;
  };

  if (strategy === 'timeline') {
    let totalEndSec = 0;
    for (const item of normalizedItems) {
      const startSec = item.chapter.startSec ?? totalEndSec;
      const dur = item.buffer
        ? item.buffer.duration
        : item.chapter.durationSec ?? item.chapter.estimatedSpeakSec;
      const endSec = startSec + dur;
      totalEndSec = Math.max(totalEndSec, endSec, item.chapter.endSec ?? 0);
      spans.push({
        chapter: item.chapter,
        take: item.take,
        startSec,
        endSec,
        trimStartSec: item.trimStartSec,
        trimEndSec: item.trimEndSec,
        processedBuffer: item.buffer,
      });
    }

    if (!hasAnyAudio || totalEndSec <= 0) {
      return { masterBuffer: null, spans, sampleRate: targetSampleRate, channels: maxChannels };
    }

    const totalFrames = Math.max(1, Math.ceil(totalEndSec * targetSampleRate));
    const offline = new OfflineAudioContext(maxChannels, totalFrames, targetSampleRate);
    for (const span of spans) {
      if (!span.processedBuffer) continue;
      const src = offline.createBufferSource();
      src.buffer = span.processedBuffer;
      src.connect(offline.destination);
      src.start(Math.max(0, span.startSec));
    }
    const rawMaster = await offline.startRendering();
    const masterBuffer = await finalizeMasterLoudness(rawMaster);
    return { masterBuffer, spans, sampleRate: targetSampleRate, channels: maxChannels };
  }

  // Sequential concatenation with silence gaps
  let cursorSec = 0;
  let audioIndex = 0;
  for (const item of normalizedItems) {
    if (item.buffer) {
      if (audioIndex > 0 && silenceGapSec > 0) {
        cursorSec += silenceGapSec;
      }
      const startSec = cursorSec;
      const endSec = startSec + item.buffer.duration;
      cursorSec = endSec;
      audioIndex++;
      spans.push({
        chapter: item.chapter,
        take: item.take,
        startSec,
        endSec,
        trimStartSec: item.trimStartSec,
        trimEndSec: item.trimEndSec,
        processedBuffer: item.buffer,
      });
    } else {
      const startSec = cursorSec;
      const fallbackDur = item.chapter.estimatedSpeakSec || item.chapter.durationSec || 2;
      const endSec = startSec + fallbackDur;
      cursorSec = endSec + (silenceGapSec > 0 ? silenceGapSec : 0);
      spans.push({
        chapter: item.chapter,
        startSec,
        endSec,
      });
    }
  }

  if (!hasAnyAudio) {
    return { masterBuffer: null, spans, sampleRate: targetSampleRate, channels: maxChannels };
  }

  const audioSpans = spans.filter((s) => Boolean(s.processedBuffer));
  let seqCursor = 0;
  const placements: Array<{ startSec: number; buffer: AudioBuffer }> = [];
  audioSpans.forEach((span, idx) => {
    if (idx > 0 && silenceGapSec > 0) seqCursor += silenceGapSec;
    placements.push({ startSec: seqCursor, buffer: span.processedBuffer! });
    seqCursor += span.processedBuffer!.duration;
  });

  const totalFrames = Math.max(1, Math.ceil(seqCursor * targetSampleRate));
  const offline = new OfflineAudioContext(maxChannels, totalFrames, targetSampleRate);
  for (const p of placements) {
    const src = offline.createBufferSource();
    src.buffer = p.buffer;
    src.connect(offline.destination);
    src.start(p.startSec);
  }
  const rawMaster = await offline.startRendering();
  const masterBuffer = await finalizeMasterLoudness(rawMaster);

  return { masterBuffer, spans, sampleRate: targetSampleRate, channels: maxChannels };
}

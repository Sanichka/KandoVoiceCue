import { strToU8, zipSync } from 'fflate';
import type {
  AudioFilterChainConfig,
  ExportBundleOptions,
  Project,
  TakeRecord,
} from '@/types';
import {
  createSilenceWavBytes,
  encodeAudioBufferToWavBytes,
  stitchApprovedTakes,
} from '@/audio';
import { computeExportSpans, generateSrtContent } from './srtExporter';
import { generateDaVinciCsv, generateDaVinciEdl } from './davinciExporter';
import {
  buildTakeWavFilename,
  generateFfmpegBashScript,
  generateFfmpegConcatTxt,
  generateFfmpegPowerShellScript,
} from './ffmpegExporter';
import { generateTimelineManifest } from './timelineManifestExporter';

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function triggerTextDownload(
  text: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([text], { type: mimeType });
  triggerBlobDownload(blob, filename);
}

export interface BundleBuildResult {
  zipBlob: Blob;
  fileList: string[];
}

export async function buildProjectZipBundle(params: {
  project: Project;
  approvedTakeByChapter: Map<string, TakeRecord>;
  filterConfig: AudioFilterChainConfig;
  options: ExportBundleOptions;
}): Promise<BundleBuildResult> {
  const { project, approvedTakeByChapter, filterConfig, options } = params;
  const archive: Record<string, Uint8Array> = {};

  const strategy = project.mode === 'video' ? options.videoStitchStrategy : 'sequential';
  const needAudioRender =
    options.includeTakesWav || options.includeMasterWav || options.includeFfmpegScripts;

  let stitchResult = null;
  if (needAudioRender && approvedTakeByChapter.size > 0) {
    stitchResult = await stitchApprovedTakes({
      chapters: project.chapters,
      approvedTakeByChapter,
      filterConfig,
      applyFilterChain: options.applyFilterChain,
      strategy,
      silenceGapSec: options.silenceGapSec,
    });
  }

  const takeFilenames: string[] = [];

  if (stitchResult && (options.includeTakesWav || options.includeFfmpegScripts)) {
    stitchResult.spans.forEach((span, idx) => {
      const filename = buildTakeWavFilename(idx, span.chapter);
      if (span.processedBuffer) {
        takeFilenames.push(filename);
        if (options.includeTakesWav) {
          archive[`takes/${filename}`] = encodeAudioBufferToWavBytes(span.processedBuffer);
        }
      }
    });

    if (options.silenceGapSec > 0 && takeFilenames.length > 1) {
      archive['takes/silence.wav'] = createSilenceWavBytes(
        options.silenceGapSec,
        stitchResult.sampleRate,
        stitchResult.channels,
      );
    }
  } else if (options.includeFfmpegScripts) {
    // Still generate concat list referencing expected chapter filenames even before recording
    project.chapters.forEach((ch, idx) => {
      takeFilenames.push(buildTakeWavFilename(idx, ch));
    });
    if (options.silenceGapSec > 0 && takeFilenames.length > 1) {
      archive['takes/silence.wav'] = createSilenceWavBytes(options.silenceGapSec, 48000, 1);
    }
  }

  if (options.includeMasterWav && stitchResult?.masterBuffer) {
    archive['master.wav'] = encodeAudioBufferToWavBytes(stitchResult.masterBuffer);
  }

  const exportSpans = computeExportSpans(
    project,
    approvedTakeByChapter,
    options.silenceGapSec,
    stitchResult?.spans,
  );

  if (options.includeSrt) {
    archive['subtitles.srt'] = strToU8(generateSrtContent(exportSpans));
  }

  if (options.includeDavinciEdl) {
    archive['davinci_markers.edl'] = strToU8(
      generateDaVinciEdl(project, exportSpans, options.fps),
    );
  }

  if (options.includeDavinciCsv) {
    archive['davinci_markers.csv'] = strToU8(
      generateDaVinciCsv(project, exportSpans, options.fps),
    );
  }

  if (options.includeFfmpegScripts) {
    // Inside ffmpeg/concat.txt, paths resolve relative to ffmpeg/, so ../takes/ points to archive takes/
    archive['ffmpeg/concat.txt'] = strToU8(
      generateFfmpegConcatTxt(takeFilenames, options.silenceGapSec, '../takes'),
    );
    archive['ffmpeg/stitch_ffmpeg.sh'] = strToU8(generateFfmpegBashScript());
    archive['ffmpeg/stitch_ffmpeg.ps1'] = strToU8(generateFfmpegPowerShellScript());
  }

  if (options.includeTimelineJson) {
    const manifest = generateTimelineManifest({
      project,
      approvedTakeByChapter,
      filterConfig,
      applyFilterChain: options.applyFilterChain,
      silenceGapSec: options.silenceGapSec,
      stitchStrategy: strategy,
      fps: options.fps,
      stitchedSpans: stitchResult?.spans,
    });
    archive['timeline.json'] = strToU8(JSON.stringify(manifest, null, 2));
  }

  if (options.includeProjectJson) {
    archive['project.json'] = strToU8(JSON.stringify(project, null, 2));
  }

  const zipped = zipSync(archive, { level: 1 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);

  return {
    zipBlob: new Blob([copy.buffer], { type: 'application/zip' }),
    fileList: Object.keys(archive),
  };
}

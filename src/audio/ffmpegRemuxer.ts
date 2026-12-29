import type { RemuxAudioMode } from '@/types';

export interface RemuxVideoParams {
  videoSource: File | Blob | string;
  videoFileName: string;
  voiceoverWavBytes: Uint8Array;
  audioMode: RemuxAudioMode;
  duckDb?: number;
  onProgress?: (percent: number, stage: string) => void;
}

export interface RemuxVideoResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

const FFMPEG_CORE_VERSION = '0.12.6';
const FFMPEG_CORE_CDN = `https://unpkg.com/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`;

/**
 * Strictly lazy-loaded browser FFmpeg.wasm video + voiceover remuxer.
 * Uses single-threaded @ffmpeg/core so it runs on Cloudflare Workers Static Assets
 * without requiring SharedArrayBuffer / COOP-COEP response headers.
 */
export async function remuxVideoWithVoiceover(
  params: RemuxVideoParams,
): Promise<RemuxVideoResult> {
  const {
    videoSource,
    videoFileName,
    voiceoverWavBytes,
    audioMode,
    duckDb = -18,
    onProgress,
  } = params;

  onProgress?.(5, 'Loading FFmpeg.wasm module…');

  const [{ FFmpeg }, { fetchFile, toBlobURL }] = await Promise.all([
    import('@ffmpeg/ffmpeg'),
    import('@ffmpeg/util'),
  ]);

  const ffmpeg = new FFmpeg();
  ffmpeg.on('progress', ({ progress }) => {
    const pct = Math.max(20, Math.min(95, Math.round(20 + progress * 75)));
    onProgress?.(pct, 'Muxing video + voiceover…');
  });

  onProgress?.(10, 'Loading single-threaded FFmpeg core…');

  const [coreURL, wasmURL] = await Promise.all([
    toBlobURL(`${FFMPEG_CORE_CDN}/ffmpeg-core.js`, 'text/javascript'),
    toBlobURL(`${FFMPEG_CORE_CDN}/ffmpeg-core.wasm`, 'application/wasm'),
  ]);

  await ffmpeg.load({ coreURL, wasmURL });

  onProgress?.(18, 'Writing media inputs…');

  const extMatch = /\.([a-z0-9]+)$/i.exec(videoFileName);
  const inputExt = extMatch ? extMatch[1].toLowerCase() : 'mp4';
  const isWebm = inputExt === 'webm';
  const inputVideoName = `input.${inputExt}`;
  const voiceoverName = 'voiceover.wav';
  const outputExt = isWebm ? 'webm' : 'mp4';
  const outputName = `output.${outputExt}`;

  const videoBytes = await fetchFile(videoSource);
  await ffmpeg.writeFile(inputVideoName, videoBytes);
  await ffmpeg.writeFile(voiceoverName, voiceoverWavBytes);

  const audioCodecArgs = isWebm
    ? ['-c:a', 'libopus', '-b:a', '128k']
    : ['-c:a', 'aac', '-b:a', '192k'];

  const runMux = async (duckOriginal: boolean): Promise<number> => {
    if (!duckOriginal) {
      return ffmpeg.exec([
        '-i',
        inputVideoName,
        '-i',
        voiceoverName,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        ...audioCodecArgs,
        '-shortest',
        outputName,
      ]);
    }

    const duckFilter = `[0:a]volume=${duckDb}dB[orig];[orig][1:a]amix=inputs=2:duration=longest:normalize=0[aout]`;
    return ffmpeg.exec([
      '-i',
      inputVideoName,
      '-i',
      voiceoverName,
      '-filter_complex',
      duckFilter,
      '-map',
      '0:v:0',
      '-map',
      '[aout]',
      '-c:v',
      'copy',
      ...audioCodecArgs,
      '-shortest',
      outputName,
    ]);
  };

  onProgress?.(22, 'Muxing video + voiceover…');
  let exitCode = await runMux(audioMode === 'duck');

  // If the source video has no audio stream, ducking filter fails; gracefully fall back to mute/replace mode
  if (exitCode !== 0 && audioMode === 'duck') {
    onProgress?.(35, 'Source video has no audio track — switching to voiceover-only mux…');
    exitCode = await runMux(false);
  }

  if (exitCode !== 0) {
    ffmpeg.terminate();
    throw new Error(`FFmpeg remux exited with code ${exitCode}.`);
  }

  onProgress?.(96, 'Reading muxed video…');
  const rawOut = await ffmpeg.readFile(outputName);
  ffmpeg.terminate();

  const outBytes =
    typeof rawOut === 'string'
      ? new TextEncoder().encode(rawOut)
      : new Uint8Array(rawOut);

  const mimeType = isWebm ? 'video/webm' : 'video/mp4';
  const baseName = videoFileName.replace(/\.[^.]+$/, '') || 'kandovoicecue';

  onProgress?.(100, 'Complete');
  return {
    blob: new Blob([outBytes], { type: mimeType }),
    filename: `${baseName}_voiceover.${outputExt}`,
    mimeType,
  };
}

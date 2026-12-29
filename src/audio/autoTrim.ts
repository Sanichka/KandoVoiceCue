export interface TrimBounds {
  trimStartSec: number;
  trimEndSec: number;
}

export interface AutoTrimOptions {
  /** RMS threshold in dBFS below which audio counts as silence (default -42 dB). */
  thresholdDb?: number;
  /** Safety padding preserved before speech starts and after speech ends (default 150 ms). */
  paddingMs?: number;
  /** Analysis window in milliseconds (default 15 ms). */
  windowMs?: number;
  /** Minimum resulting duration in seconds (default 0.2 s). */
  minDurationSec?: number;
}

/**
 * Resolves safe normalized trim bounds for a take, staying backward-compatible
 * with v1 IndexedDB takes where trimStartSec / trimEndSec are undefined.
 */
export function resolveTakeTrimBounds(
  durationSec: number,
  trimStartSec?: number,
  trimEndSec?: number,
): TrimBounds {
  const safeDur = Math.max(0.05, Number(durationSec) || 0.05);
  const rawStart = typeof trimStartSec === 'number' && isFinite(trimStartSec) ? trimStartSec : 0;
  const rawEnd = typeof trimEndSec === 'number' && isFinite(trimEndSec) ? trimEndSec : safeDur;
  const clampedStart = Math.max(0, Math.min(safeDur - 0.05, rawStart));
  const clampedEnd = Math.max(clampedStart + 0.05, Math.min(safeDur, rawEnd));
  return {
    trimStartSec: Number(clampedStart.toFixed(3)),
    trimEndSec: Number(clampedEnd.toFixed(3)),
  };
}

export function getEffectiveTakeDuration(take: {
  durationSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
}): number {
  const { trimStartSec, trimEndSec } = resolveTakeTrimBounds(
    take.durationSec,
    take.trimStartSec,
    take.trimEndSec,
  );
  return Math.max(0.05, Number((trimEndSec - trimStartSec).toFixed(3)));
}

/**
 * Detects leading and trailing silence using sliding-window RMS energy
 * with configurable safety padding (default 150ms).
 */
export function detectSilenceTrimBounds(
  buffer: AudioBuffer,
  options: AutoTrimOptions = {},
): TrimBounds {
  const thresholdDb = options.thresholdDb ?? -42;
  const paddingSec = (options.paddingMs ?? 150) / 1000;
  const windowSec = (options.windowMs ?? 15) / 1000;
  const minDurationSec = options.minDurationSec ?? 0.2;

  const duration = buffer.duration;
  if (duration <= minDurationSec) {
    return { trimStartSec: 0, trimEndSec: Number(duration.toFixed(3)) };
  }

  const thresholdLinear = Math.pow(10, thresholdDb / 20);
  const sampleRate = buffer.sampleRate;
  const windowFrames = Math.max(16, Math.floor(sampleRate * windowSec));
  const numChannels = buffer.numberOfChannels;
  const totalFrames = buffer.length;

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  const windowRms = (startFrame: number, endFrame: number): number => {
    const count = Math.max(1, endFrame - startFrame);
    let maxChannelRms = 0;
    for (let c = 0; c < numChannels; c++) {
      const data = channels[c];
      let sumSq = 0;
      for (let i = startFrame; i < endFrame; i++) {
        const s = data[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / count);
      if (rms > maxChannelRms) maxChannelRms = rms;
    }
    return maxChannelRms;
  };

  let firstActiveFrame = -1;
  for (let start = 0; start < totalFrames; start += windowFrames) {
    const end = Math.min(totalFrames, start + windowFrames);
    if (windowRms(start, end) >= thresholdLinear) {
      firstActiveFrame = start;
      break;
    }
  }

  if (firstActiveFrame === -1) {
    return { trimStartSec: 0, trimEndSec: Number(duration.toFixed(3)) };
  }

  let lastActiveFrame = totalFrames;
  for (let end = totalFrames; end > firstActiveFrame; end -= windowFrames) {
    const start = Math.max(0, end - windowFrames);
    if (windowRms(start, end) >= thresholdLinear) {
      lastActiveFrame = end;
      break;
    }
  }

  let trimStartSec = Math.max(0, firstActiveFrame / sampleRate - paddingSec);
  let trimEndSec = Math.min(duration, lastActiveFrame / sampleRate + paddingSec);

  if (trimEndSec - trimStartSec < minDurationSec) {
    const mid = (trimStartSec + trimEndSec) / 2;
    trimStartSec = Math.max(0, mid - minDurationSec / 2);
    trimEndSec = Math.min(duration, trimStartSec + minDurationSec);
  }

  return {
    trimStartSec: Number(trimStartSec.toFixed(3)),
    trimEndSec: Number(trimEndSec.toFixed(3)),
  };
}

/**
 * Non-destructively slices an AudioBuffer to [trimStartSec, trimEndSec]
 * with a tiny 4ms edge fade to prevent clicks at trim boundaries.
 */
export function sliceAudioBuffer(
  buffer: AudioBuffer,
  trimStartSec?: number,
  trimEndSec?: number,
): AudioBuffer {
  const { trimStartSec: startSec, trimEndSec: endSec } = resolveTakeTrimBounds(
    buffer.duration,
    trimStartSec,
    trimEndSec,
  );

  if (startSec <= 0.002 && endSec >= buffer.duration - 0.002) {
    return buffer;
  }

  const startFrame = Math.max(0, Math.floor(startSec * buffer.sampleRate));
  const endFrame = Math.min(buffer.length, Math.ceil(endSec * buffer.sampleRate));
  const frameCount = Math.max(1, endFrame - startFrame);

  const sliced = new AudioBuffer({
    length: frameCount,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
  });

  const fadeFrames = Math.min(Math.floor(frameCount / 4), Math.round(buffer.sampleRate * 0.004));

  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = sliced.getChannelData(c);
    dst.set(src.subarray(startFrame, startFrame + frameCount));

    for (let i = 0; i < fadeFrames; i++) {
      const gain = i / fadeFrames;
      dst[i] *= gain;
      dst[frameCount - 1 - i] *= gain;
    }
  }

  return sliced;
}

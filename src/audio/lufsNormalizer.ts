import type { LufsTarget } from '@/types';

/**
 * Measures integrated loudness (LUFS) using ITU-R BS.1770-4 K-weighting:
 * Stage 1: Pre-filter high-shelf (+4 dB, midpoint ~1500 Hz)
 * Stage 2: Revised Low-frequency B-weighting high-pass (~38 Hz)
 * followed by gated 400ms overlapping mean-square loudness integration.
 */
export async function measureIntegratedLufs(buffer: AudioBuffer): Promise<number> {
  if (buffer.length === 0 || buffer.duration < 0.05) return -70;

  const offline = new OfflineAudioContext(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate,
  );
  const src = offline.createBufferSource();
  src.buffer = buffer;

  // Stage 1: ITU-R BS.1770-4 shelf pre-filter
  const shelf = offline.createBiquadFilter();
  shelf.type = 'highshelf';
  // BS.1770 gives the pole frequency (1682 Hz); WebAudio expects the shelf midpoint below it.
  shelf.frequency.setValueAtTime(1500, 0);
  shelf.gain.setValueAtTime(3.9998, 0);

  // Stage 2: RLB high-pass weighting filter
  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.setValueAtTime(38.135, 0);
  // BS.1770 specifies a linear Q of 0.5003, while WebAudio reads a highpass Q in decibels.
  highpass.Q.setValueAtTime(20 * Math.log10(0.5003270373238773), 0);

  src.connect(shelf);
  shelf.connect(highpass);
  highpass.connect(offline.destination);
  src.start(0);

  const weighted = await offline.startRendering();

  const numCh = weighted.numberOfChannels;
  const channels: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) {
    channels.push(weighted.getChannelData(c));
  }

  const blockFrames = Math.max(1, Math.round(weighted.sampleRate * 0.4));
  const stepFrames = Math.max(1, Math.round(weighted.sampleRate * 0.1));
  const totalFrames = weighted.length;

  const blockPowers: number[] = [];

  if (totalFrames <= blockFrames) {
    let power = 0;
    for (let c = 0; c < numCh; c++) {
      let sum = 0;
      const data = channels[c];
      for (let i = 0; i < totalFrames; i++) sum += data[i] * data[i];
      power += sum / totalFrames;
    }
    blockPowers.push(power);
  } else {
    for (let start = 0; start + blockFrames <= totalFrames; start += stepFrames) {
      let power = 0;
      for (let c = 0; c < numCh; c++) {
        let sum = 0;
        const data = channels[c];
        for (let i = start; i < start + blockFrames; i++) {
          sum += data[i] * data[i];
        }
        power += sum / blockFrames;
      }
      blockPowers.push(power);
    }
  }

  // Absolute gate: -70 LKFS
  const absThreshold = Math.pow(10, (-70 + 0.691) / 10);
  const aboveAbs = blockPowers.filter((p) => p > absThreshold);
  if (aboveAbs.length === 0) return -70;

  const ungatedMean = aboveAbs.reduce((a, b) => a + b, 0) / aboveAbs.length;
  const ungatedLufs = -0.691 + 10 * Math.log10(ungatedMean);

  // Relative gate: -10 LU below ungated loudness
  const relThreshold = Math.pow(10, (ungatedLufs - 10 + 0.691) / 10);
  const gated = aboveAbs.filter((p) => p > relThreshold);
  const finalPool = gated.length > 0 ? gated : aboveAbs;
  const gatedMean = finalPool.reduce((a, b) => a + b, 0) / finalPool.length;

  if (gatedMean <= 1e-12) return -70;
  return Number((-0.691 + 10 * Math.log10(gatedMean)).toFixed(2));
}

/**
 * Normalizes an AudioBuffer to a target integrated loudness (-14 or -16 LUFS)
 * while enforcing a sample-peak ceiling (-1.0 dBFS default) with soft-knee limiting.
 */
export async function normalizeBufferToLufs(
  buffer: AudioBuffer,
  targetLufs: LufsTarget,
  ceilingDb = -1.0,
): Promise<{ buffer: AudioBuffer; measuredLufs: number; appliedGainDb: number }> {
  const measuredLufs = await measureIntegratedLufs(buffer);
  if (targetLufs === 'off' || measuredLufs <= -65) {
    return { buffer, measuredLufs, appliedGainDb: 0 };
  }

  const rawGainDb = targetLufs - measuredLufs;
  const clampedGainDb = Math.max(-18, Math.min(24, rawGainDb));
  const linearGain = Math.pow(10, clampedGainDb / 20);
  const ceiling = Math.min(0.999, Math.pow(10, ceilingDb / 20));

  const out = new AudioBuffer({
    length: buffer.length,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
  });

  // Soft-knee limiter above 85% of ceiling so loudness gain never harshly clips
  const kneeStart = ceiling * 0.85;
  const kneeRange = Math.max(0.01, ceiling - kneeStart);

  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = out.getChannelData(c);
    for (let i = 0; i < src.length; i++) {
      let s = src[i] * linearGain;
      const abs = Math.abs(s);
      if (abs > kneeStart) {
        const excess = abs - kneeStart;
        const shaped = kneeStart + kneeRange * Math.tanh(excess / kneeRange);
        s = Math.sign(s) * Math.min(ceiling, shaped);
      }
      dst[i] = s;
    }
  }

  return {
    buffer: out,
    measuredLufs,
    appliedGainDb: Number(clampedGainDb.toFixed(2)),
  };
}

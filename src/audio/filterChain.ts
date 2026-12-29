import type {
  AudioFilterChainConfig,
  FilterPluginDescriptor,
  FilterPresetId,
} from '@/types';
import { normalizeBufferToLufs } from './lufsNormalizer';

export const FILTER_PLUGIN_REGISTRY: FilterPluginDescriptor[] = [
  {
    id: 'highpass',
    phase: 1,
    name: 'High-Pass Filter',
    description: 'Removes low-frequency desk rumble, HVAC hum, and plosive pops.',
    available: true,
  },
  {
    id: 'compressor',
    phase: 1,
    name: 'Compressor',
    description: 'Smooths vocal dynamics so quiet and loud phrases sit evenly.',
    available: true,
  },
  {
    id: 'gain',
    phase: 1,
    name: 'Gain',
    description: 'Clean makeup gain stage (-12 dB to +18 dB).',
    available: true,
  },
  {
    id: 'limiter',
    phase: 1,
    name: 'Limiter & Peak Normalize',
    description: 'Brickwall ceiling (-1 dB default) and peak normalization on export.',
    available: true,
  },
  {
    id: 'noise_gate',
    phase: 2,
    name: 'Noise Gate (AudioWorklet)',
    description: 'Phase 2 plugin slot: silence floor gating between spoken phrases.',
    available: false,
  },
  {
    id: 'rnnoise_denoise',
    phase: 2,
    name: 'RNNoise AI Suppression (WASM)',
    description: 'Phase 2 plugin slot: real-time neural background noise removal.',
    available: false,
  },
  {
    id: 'parametric_eq_3band',
    phase: 2,
    name: '3-Band Parametric EQ',
    description: 'Phase 2 plugin slot: vocal presence shelf and sibilance control.',
    available: false,
  },
];

export const FILTER_PRESETS: Record<Exclude<FilterPresetId, 'custom'>, AudioFilterChainConfig> = {
  raw: {
    preset: 'raw',
    bypassAll: false,
    lufsTarget: 'off',
    order: ['highpass', 'compressor', 'gain', 'limiter'],
    highpass: { id: 'highpass', enabled: false, frequencyHz: 80, q: 0.707 },
    compressor: {
      id: 'compressor',
      enabled: false,
      thresholdDb: -18,
      kneeDb: 12,
      ratio: 3,
      attackSec: 0.008,
      releaseSec: 0.18,
    },
    gain: { id: 'gain', enabled: false, gainDb: 0 },
    limiter: { id: 'limiter', enabled: false, ceilingDb: -1, normalizePeak: false },
  },
  podcast: {
    preset: 'podcast',
    bypassAll: false,
    lufsTarget: -16,
    order: ['highpass', 'compressor', 'gain', 'limiter'],
    highpass: { id: 'highpass', enabled: true, frequencyHz: 80, q: 0.707 },
    compressor: {
      id: 'compressor',
      enabled: true,
      thresholdDb: -20,
      kneeDb: 14,
      ratio: 3.5,
      attackSec: 0.006,
      releaseSec: 0.16,
    },
    gain: { id: 'gain', enabled: true, gainDb: 3.0 },
    limiter: { id: 'limiter', enabled: true, ceilingDb: -1.0, normalizePeak: true },
  },
  broadcast: {
    preset: 'broadcast',
    bypassAll: false,
    lufsTarget: -14,
    order: ['highpass', 'compressor', 'gain', 'limiter'],
    highpass: { id: 'highpass', enabled: true, frequencyHz: 100, q: 0.8 },
    compressor: {
      id: 'compressor',
      enabled: true,
      thresholdDb: -24,
      kneeDb: 10,
      ratio: 5.0,
      attackSec: 0.003,
      releaseSec: 0.12,
    },
    gain: { id: 'gain', enabled: true, gainDb: 5.5 },
    limiter: { id: 'limiter', enabled: true, ceilingDb: -1.0, normalizePeak: true },
  },
};

export function createDefaultFilterChain(): AudioFilterChainConfig {
  return structuredClone(FILTER_PRESETS.podcast);
}

export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

export function countActiveFilters(config: AudioFilterChainConfig): number {
  if (config.bypassAll) return 0;
  let count = 0;
  if (config.highpass.enabled) count++;
  if (config.compressor.enabled) count++;
  if (config.gain.enabled) count++;
  if (config.limiter.enabled) count++;
  return count;
}

/**
 * Connects a source AudioNode to a destination AudioNode through the active
 * OBS-style filter chain. Works identically on live AudioContext and OfflineAudioContext.
 */
export function connectFilterChain(
  ctx: BaseAudioContext,
  source: AudioNode,
  destination: AudioNode,
  config: AudioFilterChainConfig,
): AudioNode[] {
  const nodes: AudioNode[] = [];
  if (config.bypassAll) {
    source.connect(destination);
    return nodes;
  }

  let current: AudioNode = source;

  for (const id of config.order) {
    if (id === 'highpass' && config.highpass.enabled) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(
        Math.max(40, Math.min(200, config.highpass.frequencyHz)),
        0,
      );
      hp.Q.setValueAtTime(config.highpass.q || 0.707, 0);
      current.connect(hp);
      current = hp;
      nodes.push(hp);
    } else if (id === 'compressor' && config.compressor.enabled) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(config.compressor.thresholdDb, 0);
      comp.knee.setValueAtTime(config.compressor.kneeDb, 0);
      comp.ratio.setValueAtTime(config.compressor.ratio, 0);
      comp.attack.setValueAtTime(config.compressor.attackSec, 0);
      comp.release.setValueAtTime(config.compressor.releaseSec, 0);
      current.connect(comp);
      current = comp;
      nodes.push(comp);
    } else if (id === 'gain' && config.gain.enabled) {
      const gain = ctx.createGain();
      const clampedDb = Math.max(-12, Math.min(18, config.gain.gainDb));
      gain.gain.setValueAtTime(dbToLinear(clampedDb), 0);
      current.connect(gain);
      current = gain;
      nodes.push(gain);
    } else if (id === 'limiter' && config.limiter.enabled) {
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.setValueAtTime(config.limiter.ceilingDb, 0);
      lim.knee.setValueAtTime(0, 0);
      lim.ratio.setValueAtTime(20, 0);
      lim.attack.setValueAtTime(0.001, 0);
      lim.release.setValueAtTime(0.06, 0);
      current.connect(lim);
      current = lim;
      nodes.push(lim);
    }
  }

  current.connect(destination);
  return nodes;
}

/**
 * Renders an AudioBuffer offline through the OBS filter chain.
 * If applyChain is false, returns the raw buffer untouched.
 */
export async function renderFilteredAudioBuffer(
  rawBuffer: AudioBuffer,
  config: AudioFilterChainConfig,
  applyChain: boolean,
): Promise<AudioBuffer> {
  const lufsTarget = config.lufsTarget ?? 'off';
  const hasFilters = !config.bypassAll && countActiveFilters(config) > 0;

  if (!applyChain || (!hasFilters && lufsTarget === 'off')) {
    return rawBuffer;
  }

  let working = rawBuffer;

  if (hasFilters) {
    const offlineCtx = new OfflineAudioContext(
      rawBuffer.numberOfChannels,
      rawBuffer.length,
      rawBuffer.sampleRate,
    );
    const src = offlineCtx.createBufferSource();
    src.buffer = rawBuffer;
    connectFilterChain(offlineCtx, src, offlineCtx.destination, config);
    src.start(0);

    working = await offlineCtx.startRendering();

    if (config.limiter.enabled && lufsTarget === 'off') {
      applyBrickwallLimiterAndNormalize(
        working,
        config.limiter.ceilingDb,
        config.limiter.normalizePeak,
      );
    }
  }

  if (lufsTarget !== 'off') {
    const ceilingDb = config.limiter.enabled ? config.limiter.ceilingDb : -1.0;
    const { buffer: normalized } = await normalizeBufferToLufs(working, lufsTarget, ceilingDb);
    working = normalized;
  }

  return working;
}

function applyBrickwallLimiterAndNormalize(
  buffer: AudioBuffer,
  ceilingDb: number,
  normalizePeak: boolean,
): void {
  const ceiling = Math.min(0.999, Math.max(0.1, dbToLinear(ceilingDb)));
  let peak = 0;

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
  }

  if (peak <= 1e-6) return;

  const scale = normalizePeak
    ? Math.min(dbToLinear(12), ceiling / peak)
    : peak > ceiling
      ? ceiling / peak
      : 1;

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      let s = data[i] * scale;
      if (s > ceiling) s = ceiling;
      else if (s < -ceiling) s = -ceiling;
      data[i] = s;
    }
  }
}

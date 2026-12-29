export type LufsTarget = 'off' | -14 | -16;

export interface TakeRecord {
  id: string;
  projectId: string;
  chapterId: string;
  takeNumber: number;
  mimeType: string;
  blob: Blob;
  durationSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
  sampleRate?: number;
  waveformPeaks: number[];
  approved: boolean;
  createdAt: number;
}

export interface MicConstraintsConfig {
  deviceId: string;
  studioRaw: boolean;
}

export type FilterKind =
  | 'highpass'
  | 'compressor'
  | 'gain'
  | 'limiter'
  | 'noise_gate'
  | 'rnnoise_denoise'
  | 'parametric_eq_3band';

export interface HighPassFilterConfig {
  id: 'highpass';
  enabled: boolean;
  frequencyHz: number;
  q: number;
}

export interface CompressorFilterConfig {
  id: 'compressor';
  enabled: boolean;
  thresholdDb: number;
  kneeDb: number;
  ratio: number;
  attackSec: number;
  releaseSec: number;
}

export interface GainFilterConfig {
  id: 'gain';
  enabled: boolean;
  gainDb: number;
}

export interface LimiterFilterConfig {
  id: 'limiter';
  enabled: boolean;
  ceilingDb: number;
  normalizePeak: boolean;
}

export type Phase1FilterConfig =
  | HighPassFilterConfig
  | CompressorFilterConfig
  | GainFilterConfig
  | LimiterFilterConfig;

export type FilterPresetId = 'raw' | 'podcast' | 'broadcast' | 'custom';

export interface AudioFilterChainConfig {
  preset: FilterPresetId;
  bypassAll: boolean;
  lufsTarget?: LufsTarget;
  order: Array<Phase1FilterConfig['id']>;
  highpass: HighPassFilterConfig;
  compressor: CompressorFilterConfig;
  gain: GainFilterConfig;
  limiter: LimiterFilterConfig;
}

export interface FilterPluginDescriptor {
  id: FilterKind;
  phase: 1 | 2;
  name: string;
  description: string;
  available: boolean;
}

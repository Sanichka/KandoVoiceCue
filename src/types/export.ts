export type SilenceGapSec = 0 | 0.3 | 0.5 | 1.0;

export type VideoStitchStrategy = 'timeline' | 'sequential';

export interface ExportBundleOptions {
  applyFilterChain: boolean;
  silenceGapSec: SilenceGapSec;
  videoStitchStrategy: VideoStitchStrategy;
  includeTakesWav: boolean;
  includeMasterWav: boolean;
  includeSrt: boolean;
  includeDavinciEdl: boolean;
  includeDavinciCsv: boolean;
  includeFfmpegScripts: boolean;
  includeProjectJson: boolean;
  fps: number;
}

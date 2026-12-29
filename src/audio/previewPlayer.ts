import type { AudioFilterChainConfig } from '@/types';
import { connectFilterChain } from './filterChain';
import { decodeBlobToAudioBuffer } from './wavEncoder';
import { resolveTakeTrimBounds } from './autoTrim';

export class FilteredTakePreviewPlayer {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private activeTakeId: string | null = null;
  private onEndedCallback: (() => void) | null = null;
  private segmentResolve: ((completed: boolean) => void) | null = null;

  getPlayingTakeId(): string | null {
    return this.activeTakeId;
  }

  private async ensureContext(): Promise<AudioContext> {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  async play(
    takeId: string,
    blob: Blob,
    filterConfig: AudioFilterChainConfig,
    applyFilters: boolean,
    onEnded?: () => void,
    trim?: { trimStartSec?: number; trimEndSec?: number },
  ): Promise<void> {
    this.stop();
    const ctx = await this.ensureContext();
    const decoded = await decodeBlobToAudioBuffer(blob);
    const { trimStartSec, trimEndSec } = resolveTakeTrimBounds(
      decoded.duration,
      trim?.trimStartSec,
      trim?.trimEndSec,
    );
    const playDuration = Math.max(0.05, trimEndSec - trimStartSec);

    const source = ctx.createBufferSource();
    source.buffer = decoded;

    if (applyFilters && !filterConfig.bypassAll) {
      connectFilterChain(ctx, source, ctx.destination, filterConfig);
    } else {
      source.connect(ctx.destination);
    }

    this.source = source;
    this.activeTakeId = takeId;
    this.onEndedCallback = onEnded ?? null;

    source.onended = () => {
      if (this.activeTakeId === takeId) {
        this.activeTakeId = null;
        this.source = null;
        const cb = this.onEndedCallback;
        this.onEndedCallback = null;
        cb?.();
      }
    };

    source.start(0, trimStartSec, playDuration);
  }

  /**
   * Plays the tail segment of a take (used by Punch-and-Roll pre-roll).
   * Resolves true when playback completes naturally, or false if stopped early.
   */
  async playTailSegment(
    blob: Blob,
    preRollSec: number,
    filterConfig: AudioFilterChainConfig,
    applyFilters: boolean,
    trim?: { trimStartSec?: number; trimEndSec?: number },
  ): Promise<boolean> {
    this.stop();
    const ctx = await this.ensureContext();
    const decoded = await decodeBlobToAudioBuffer(blob);
    const { trimStartSec, trimEndSec } = resolveTakeTrimBounds(
      decoded.duration,
      trim?.trimStartSec,
      trim?.trimEndSec,
    );

    const segStart = Math.max(trimStartSec, trimEndSec - preRollSec);
    const segDuration = Math.max(0.1, trimEndSec - segStart);

    const source = ctx.createBufferSource();
    source.buffer = decoded;

    if (applyFilters && !filterConfig.bypassAll) {
      connectFilterChain(ctx, source, ctx.destination, filterConfig);
    } else {
      source.connect(ctx.destination);
    }

    this.source = source;
    this.activeTakeId = '__preroll__';

    return new Promise<boolean>((resolve) => {
      this.segmentResolve = resolve;
      source.onended = () => {
        if (this.activeTakeId === '__preroll__') {
          this.activeTakeId = null;
          this.source = null;
          const res = this.segmentResolve;
          this.segmentResolve = null;
          res?.(true);
        }
      };
      source.start(0, segStart, segDuration);
    });
  }

  stop(): void {
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.stop();
      } catch {
        // Ignore already-stopped AudioBufferSourceNode
      }
      this.source.disconnect();
      this.source = null;
    }
    this.activeTakeId = null;
    this.onEndedCallback = null;
    if (this.segmentResolve) {
      const res = this.segmentResolve;
      this.segmentResolve = null;
      res(false);
    }
  }
}

export const previewPlayer = new FilteredTakePreviewPlayer();

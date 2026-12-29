import type { AudioFilterChainConfig } from '@/types';
import { connectFilterChain } from './filterChain';
import { decodeBlobToAudioBuffer } from './wavEncoder';

export class FilteredTakePreviewPlayer {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private activeTakeId: string | null = null;
  private onEndedCallback: (() => void) | null = null;

  getPlayingTakeId(): string | null {
    return this.activeTakeId;
  }

  async play(
    takeId: string,
    blob: Blob,
    filterConfig: AudioFilterChainConfig,
    applyFilters: boolean,
    onEnded?: () => void,
  ): Promise<void> {
    this.stop();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const decoded = await decodeBlobToAudioBuffer(blob);
    const source = this.ctx.createBufferSource();
    source.buffer = decoded;

    if (applyFilters && !filterConfig.bypassAll) {
      connectFilterChain(this.ctx, source, this.ctx.destination, filterConfig);
    } else {
      source.connect(this.ctx.destination);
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

    source.start(0);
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
  }
}

export const previewPlayer = new FilteredTakePreviewPlayer();

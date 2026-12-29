import type { MicConstraintsConfig, SpeechLanguage } from '@/types';
import type { TinyAsrEvent } from './tinyAsrWorker';
import {
  fetchCachedTinyAsrAsset,
  getTinyAsrSpec,
  TINYASR_VAD_FILE,
} from './tinyAsrModels';

export interface TinyAsrStatus {
  phase: 'idle' | 'downloading' | 'loading' | 'listening' | 'error';
  progressPercent?: number;
  detail?: string;
}

export interface TinyAsrTrackerCallbacks {
  onTranscript: (chunk: string, isFinal: boolean) => void;
  onStateChange: (listening: boolean) => void;
  onStatus?: (status: TinyAsrStatus) => void;
  onError?: (message: string) => void;
}

export function isTinyAsrSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof WebAssembly === 'object' &&
    typeof Worker !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

const RESAMPLER_WORKLET_CODE = `
class TinyAsrResampler extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.t = 0;
    this.prev1 = 0;
    this.prev2 = 0;
    this.out = [];
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    const r = this.ratio;
    const n = ch.length;
    const filtered = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? ch[j - 1] : this.prev1;
      const b = ch[j];
      const d = j + 1 < n ? ch[j + 1] : ch[j];
      filtered[j] = r >= 2 ? (a + b + d) / 3 : b;
    }
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t);
      const frac = t - k;
      const a = k < 0 ? this.prev2 : filtered[k];
      this.out.push(a + (filtered[k + 1] - a) * frac);
      t += r;
    }
    this.t = t - n;
    this.prev1 = ch[n - 1];
    this.prev2 = filtered[n - 1];
    if (this.out.length >= 640) {
      const chunk = Float32Array.from(this.out);
      this.out = [];
      this.port.postMessage(chunk, [chunk.buffer]);
    }
    return true;
  }
}
registerProcessor('tinyasr-resampler', TinyAsrResampler);
`;

async function fetchBestWasmBinary(): Promise<ArrayBuffer> {
  const base = import.meta.env.BASE_URL || '/';
  const relaxedUrl = `${base}wasm/tinyasr-relaxed.wasm`;
  const standardUrl = `${base}wasm/tinyasr.wasm`;

  try {
    const r = await fetch(relaxedUrl);
    if (r.ok) {
      const buf = await r.arrayBuffer();
      if (WebAssembly.validate(buf)) return buf;
    }
  } catch {
    // Fall back to standard SIMD128 build
  }

  const stdRes = await fetch(standardUrl);
  if (!stdRes.ok) {
    throw new Error(`Could not load TinyASR WASM (${stdRes.status})`);
  }
  return stdRes.arrayBuffer();
}

function joinWords(words: Array<{ text: string; join?: boolean }>): string {
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w?.text || w.text === '\n' || w.text === '\n\n') continue;
    if (out.length > 0 && !w.join) out += ' ';
    out += w.text;
  }
  return out.trim();
}

export class TinyAsrTracker {
  private callbacks: TinyAsrTrackerCallbacks;
  private worker: Worker | null = null;
  private workerReadyPromise: Promise<void> | null = null;
  private loadedFiles = new Set<string>();
  private loadingModelPromises = new Map<string, Promise<void>>();

  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletUrl: string | null = null;

  private active = false;
  private startingId = 0;
  private currentLang: SpeechLanguage = 'en-US';
  private currentMicConfig: MicConstraintsConfig = { deviceId: '', studioRaw: true };

  constructor(callbacks: TinyAsrTrackerCallbacks) {
    this.callbacks = callbacks;
  }

  private async ensureWorker(): Promise<Worker> {
    if (this.worker && this.workerReadyPromise) {
      await this.workerReadyPromise;
      return this.worker;
    }

    this.callbacks.onStatus?.({
      phase: 'downloading',
      progressPercent: 5,
      detail: 'Loading TinyASR WASM & Silero VAD…',
    });

    const [wasm, vad] = await Promise.all([
      fetchBestWasmBinary(),
      fetchCachedTinyAsrAsset(TINYASR_VAD_FILE, 1.9),
    ]);

    const worker = new Worker(new URL('./tinyAsrWorker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker = worker;

    this.workerReadyPromise = new Promise<void>((resolve, reject) => {
      const onInitMsg = (ev: MessageEvent) => {
        const data = ev.data;
        if (data?.type === 'ready') {
          worker.removeEventListener('message', onInitMsg);
          resolve();
        } else if (data?.type === 'error') {
          worker.removeEventListener('message', onInitMsg);
          reject(new Error(data.message || 'TinyASR worker init failed'));
        }
      };
      worker.addEventListener('message', onInitMsg);
      worker.addEventListener('error', (err) => {
        reject(new Error(err.message || 'TinyASR worker crashed'));
      });
    });

    worker.addEventListener('message', (ev: MessageEvent) => {
      this.handleWorkerMessage(ev.data);
    });

    worker.postMessage({ type: 'init', wasm, vad }, [wasm, vad]);
    await this.workerReadyPromise;
    return worker;
  }

  private async ensureModelLoaded(lang: SpeechLanguage): Promise<string> {
    const spec = getTinyAsrSpec(lang);
    if (this.loadedFiles.has(spec.file)) {
      return spec.file;
    }

    const existing = this.loadingModelPromises.get(spec.file);
    if (existing) {
      await existing;
      return spec.file;
    }

    const loadTask = (async () => {
      const worker = await this.ensureWorker();
      const buf = await fetchCachedTinyAsrAsset(spec.file, spec.sizeMb, (pct, loadedMb, totalMb) => {
        this.callbacks.onStatus?.({
          phase: 'downloading',
          progressPercent: pct,
          detail: `${spec.file} (${loadedMb.toFixed(1)} / ${totalMb.toFixed(1)} MB)`,
        });
      });

      this.callbacks.onStatus?.({
        phase: 'loading',
        progressPercent: 100,
        detail: `Initializing ${spec.file} in WASM…`,
      });

      await new Promise<void>((resolve, reject) => {
        const onLoaded = (ev: MessageEvent) => {
          const d = ev.data;
          if (d?.type === 'loaded' && d.file === spec.file) {
            worker.removeEventListener('message', onLoaded);
            this.loadedFiles.add(spec.file);
            resolve();
          } else if (d?.type === 'error') {
            worker.removeEventListener('message', onLoaded);
            reject(new Error(d.message || 'Model load error'));
          }
        };
        worker.addEventListener('message', onLoaded);
        worker.postMessage({ type: 'model', file: spec.file, buf }, [buf]);
      });
    })();

    this.loadingModelPromises.set(spec.file, loadTask);
    try {
      await loadTask;
      return spec.file;
    } finally {
      this.loadingModelPromises.delete(spec.file);
    }
  }

  private handleWorkerMessage(data: { type?: string; events?: TinyAsrEvent[]; message?: string }): void {
    if (!data) return;
    if (data.type === 'error' && data.message) {
      this.callbacks.onStatus?.({ phase: 'error', detail: data.message });
      this.callbacks.onError?.(data.message);
      return;
    }
    if (data.type === 'events' && Array.isArray(data.events)) {
      for (const e of data.events) {
        if (e.type === 'commit' || e.type === 'replace') {
          const text = joinWords(e.words || []);
          if (text) this.callbacks.onTranscript(text, true);
        } else if (e.type === 'partial') {
          const combined = joinWords([...(e.open || []), ...(e.tail || [])]);
          if (combined) this.callbacks.onTranscript(combined, false);
        }
      }
    }
  }

  async start(lang: SpeechLanguage, micConfig?: MicConstraintsConfig): Promise<boolean> {
    if (!isTinyAsrSupported()) {
      this.callbacks.onError?.('TinyASR requires WebAssembly, Workers, and AudioWorklet.');
      return false;
    }

    this.stopAudioOnly();
    const runId = ++this.startingId;
    this.currentLang = lang;
    if (micConfig) this.currentMicConfig = micConfig;

    try {
      const spec = getTinyAsrSpec(lang);
      const modelFile = await this.ensureModelLoaded(lang);
      if (runId !== this.startingId) return false;

      const worker = await this.ensureWorker();
      if (runId !== this.startingId) return false;

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: !this.currentMicConfig.studioRaw,
        noiseSuppression: !this.currentMicConfig.studioRaw,
        autoGainControl: !this.currentMicConfig.studioRaw,
        ...(this.currentMicConfig.deviceId
          ? { deviceId: { exact: this.currentMicConfig.deviceId } }
          : {}),
      };

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (runId !== this.startingId) {
        stream.getTracks().forEach((tr) => tr.stop());
        return false;
      }

      const ctx = new AudioContext();
      const workletUrl = URL.createObjectURL(
        new Blob([RESAMPLER_WORKLET_CODE], { type: 'text/javascript' }),
      );
      await ctx.audioWorklet.addModule(workletUrl);

      if (runId !== this.startingId) {
        URL.revokeObjectURL(workletUrl);
        stream.getTracks().forEach((tr) => tr.stop());
        void ctx.close();
        return false;
      }

      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'tinyasr-resampler');

      this.stream = stream;
      this.audioCtx = ctx;
      this.workletNode = node;
      this.workletUrl = workletUrl;
      this.active = true;

      worker.postMessage({ type: 'start', file: modelFile, lang: spec.langCode });

      node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
        if (!this.active || !this.worker) return;
        const pcm = ev.data;
        this.worker.postMessage({ type: 'audio', x: pcm }, [pcm.buffer]);
      };

      src.connect(node);
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      this.callbacks.onStatus?.({
        phase: 'listening',
        detail: `TinyASR (${spec.langCode.toUpperCase()})`,
      });
      this.callbacks.onStateChange(true);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.stopAudioOnly();
      this.callbacks.onStatus?.({ phase: 'error', detail: msg });
      this.callbacks.onError?.(msg);
      this.callbacks.onStateChange(false);
      return false;
    }
  }

  setLanguage(lang: SpeechLanguage): void {
    const changed = lang !== this.currentLang;
    this.currentLang = lang;
    if (changed && this.active) {
      void this.start(lang, this.currentMicConfig);
    }
  }

  private stopAudioOnly(): void {
    this.active = false;
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((tr) => tr.stop());
      this.stream = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close();
    }
    this.audioCtx = null;
  }

  stop(): void {
    this.startingId++;
    this.stopAudioOnly();
    if (this.worker) {
      this.worker.postMessage({ type: 'stop' });
    }
    this.callbacks.onStatus?.({ phase: 'idle' });
    this.callbacks.onStateChange(false);
  }

  destroy(): void {
    this.stop();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.workerReadyPromise = null;
    this.loadedFiles.clear();
  }
}

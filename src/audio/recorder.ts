import type { MicConstraintsConfig } from '@/types';
import { decodeBlobToAudioBuffer } from './wavEncoder';
import { extractWaveformPeaks } from './waveform';
import { detectSilenceTrimBounds } from './autoTrim';

export interface RecordedTakeResult {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
  sampleRate?: number;
  waveformPeaks: number[];
}

export async function listAudioInputDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  } catch {
    return [];
  }
}

export class StudioRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private meterData: Uint8Array<ArrayBuffer> | null = null;
  private startedAtMs = 0;

  isRecording(): boolean {
    return this.recorder?.state === 'recording';
  }

  getPeakLevel(): { percent: number; clipped: boolean } {
    if (!this.analyser || !this.meterData) {
      return { percent: 0, clipped: false };
    }
    this.analyser.getByteTimeDomainData(this.meterData);
    let peak = 0;
    for (let i = 0; i < this.meterData.length; i++) {
      const v = Math.abs(this.meterData[i] - 128) / 128;
      if (v > peak) peak = v;
    }
    const percent = Math.min(100, Math.round(peak * 135));
    return { percent, clipped: peak >= 0.96 };
  }

  async start(config: MicConstraintsConfig): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone API is unavailable in this browser context.');
    }
    if (this.isRecording()) return;

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: !config.studioRaw,
      noiseSuppression: !config.studioRaw,
      autoGainControl: !config.studioRaw,
      ...(config.deviceId ? { deviceId: { exact: config.deviceId } } : {}),
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    } catch {
      // Fallback without exact deviceId if device changed
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: !config.studioRaw,
          noiseSuppression: !config.studioRaw,
          autoGainControl: !config.studioRaw,
        },
      });
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx();
    const source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 512;
    this.meterData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    source.connect(this.analyser);

    this.chunks = [];
    const preferredMimes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    const mimeType = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    this.recorder = mimeType
      ? new MediaRecorder(this.stream, { mimeType, audioBitsPerSecond: 192000 })
      : new MediaRecorder(this.stream);

    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    this.startedAtMs = performance.now();
    this.recorder.start(200);
  }

  async stop(options: { autoTrim?: boolean } = {}): Promise<RecordedTakeResult | null> {
    if (!this.recorder || this.recorder.state === 'inactive') {
      this.cleanup();
      return null;
    }

    const activeRecorder = this.recorder;
    const elapsedSec = Math.max(0.1, (performance.now() - this.startedAtMs) / 1000);

    const blob = await new Promise<Blob>((resolve) => {
      activeRecorder.onstop = () => {
        resolve(new Blob(this.chunks, { type: activeRecorder.mimeType || 'audio/webm' }));
      };
      activeRecorder.stop();
    });

    this.cleanup();

    let durationSec = Number(elapsedSec.toFixed(2));
    let trimStartSec: number | undefined;
    let trimEndSec: number | undefined;
    let sampleRate: number | undefined;
    let waveformPeaks: number[] = Array(56).fill(0.15);

    try {
      const decoded = await decodeBlobToAudioBuffer(blob);
      durationSec = Number(decoded.duration.toFixed(2));
      sampleRate = decoded.sampleRate;
      waveformPeaks = extractWaveformPeaks(decoded, 56);
      if (options.autoTrim) {
        const bounds = detectSilenceTrimBounds(decoded, { paddingMs: 150 });
        trimStartSec = bounds.trimStartSec;
        trimEndSec = bounds.trimEndSec;
      }
    } catch {
      // Keep fallback duration and flat preview if browser cannot decode immediately
    }

    return {
      blob,
      mimeType: blob.type || 'audio/webm',
      durationSec,
      trimStartSec,
      trimEndSec,
      sampleRate,
      waveformPeaks,
    };
  }

  /**
   * Immediately cancels and discards an in-progress recording without saving.
   */
  abort(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.ondataavailable = null;
        this.recorder.onstop = null;
        this.recorder.stop();
      } catch {
        // Ignore stop errors during abort
      }
    }
    this.chunks = [];
    this.cleanup();
  }

  cleanup(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((tr) => tr.stop());
      this.stream = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close();
    }
    this.audioCtx = null;
    this.analyser = null;
    this.meterData = null;
    this.recorder = null;
  }
}

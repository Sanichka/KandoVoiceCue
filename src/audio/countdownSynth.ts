let synthCtx: AudioContext | null = null;

function getSynthContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!synthCtx || synthCtx.state === 'closed') {
    synthCtx = new Ctor();
  }
  if (synthCtx.state === 'suspended') {
    void synthCtx.resume().catch(() => {});
  }
  return synthCtx;
}

/**
 * Plays a short, clean Web Audio sine beep with smooth attack/release envelope.
 * Designed for headphone countdown cues (660 Hz on 3-2-1, 880 Hz cue before capture).
 */
export function playCountdownTone(kind: 'tick' | 'go'): Promise<void> {
  const ctx = getSynthContext();
  if (!ctx) return Promise.resolve();

  const freq = kind === 'go' ? 880 : 660;
  const durSec = kind === 'go' ? 0.085 : 0.068;
  const peakGain = kind === 'go' ? 0.18 : 0.13;
  const now = ctx.currentTime + 0.005;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durSec + 0.015);

  return new Promise<void>((resolve) => {
    window.setTimeout(() => {
      osc.disconnect();
      gain.disconnect();
      resolve();
    }, Math.ceil((durSec + 0.03) * 1000));
  });
}

/**
 * Synthesizes a sharp, high-contrast 18ms sync clap impulse at recording start
 * for aligning external audio recorders or OBS tracks.
 */
export function playSyncClap(): void {
  const ctx = getSynthContext();
  if (!ctx) return;

  const now = ctx.currentTime + 0.002;
  const durSec = 0.022;
  const frameCount = Math.max(1, Math.floor(ctx.sampleRate * durSec));
  const noiseBuffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);

  for (let i = 0; i < frameCount; i++) {
    const env = Math.exp((-i / frameCount) * 8.5);
    const tone = Math.sin((2 * Math.PI * 2400 * i) / ctx.sampleRate);
    data[i] = ((Math.random() * 2 - 1) * 0.65 + tone * 0.35) * env;
  }

  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2200, now);
  filter.Q.setValueAtTime(1.1, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.45, now);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(now);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
}

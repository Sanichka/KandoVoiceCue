import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectSilenceTrimBounds } from '../src/audio/autoTrim.ts';
import { measureIntegratedLufs, normalizeBufferToLufs } from '../src/audio/lufsNormalizer.ts';
import { extractWaveformPeaks } from '../src/audio/waveform.ts';

const RATE = 48000;

class FakeAudioBuffer {
  length: number;
  numberOfChannels: number;
  sampleRate: number;
  data: Float32Array[];
  constructor(o: { length: number; numberOfChannels: number; sampleRate: number }) {
    this.length = o.length;
    this.numberOfChannels = o.numberOfChannels;
    this.sampleRate = o.sampleRate;
    this.data = Array.from({ length: o.numberOfChannels }, () => new Float32Array(o.length));
  }
  get duration() {
    return this.length / this.sampleRate;
  }
  getChannelData(c: number) {
    return this.data[c];
  }
}

/** Biquad with the coefficient formulas of the Web Audio spec, where a highpass Q is in dB. */
class FakeBiquad {
  type = '';
  values = { frequency: 350, gain: 0, Q: 1 };
  frequency = { setValueAtTime: (v: number) => void (this.values.frequency = v) };
  gain = { setValueAtTime: (v: number) => void (this.values.gain = v) };
  Q = { setValueAtTime: (v: number) => void (this.values.Q = v) };
  next: unknown;
  connect(node: unknown) {
    this.next = node;
  }
  process(x: Float32Array): Float32Array {
    const w = (2 * Math.PI * this.values.frequency) / RATE;
    const cos = Math.cos(w);
    let b: number[];
    let a: number[];
    if (this.type === 'highpass') {
      const alpha = Math.sin(w) / (2 * 10 ** (this.values.Q / 20));
      b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
      a = [1 + alpha, -2 * cos, 1 - alpha];
    } else if (this.type === 'highshelf') {
      const A = 10 ** (this.values.gain / 40);
      const s = 2 * Math.sqrt(A) * (Math.sin(w) / 2) * Math.SQRT2;
      b = [A * (A + 1 + (A - 1) * cos + s), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - s)];
      a = [A + 1 - (A - 1) * cos + s, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - s];
    } else {
      throw new Error(`Unexpected filter type "${this.type}"`);
    }
    const y = new Float32Array(x.length);
    let z1 = 0;
    let z2 = 0;
    for (let i = 0; i < x.length; i++) {
      const out = (b[0] * x[i] + z1) / a[0];
      z1 = b[1] * x[i] - a[1] * out + z2;
      z2 = b[2] * x[i] - a[2] * out;
      y[i] = out;
    }
    return y;
  }
}

class FakeOfflineAudioContext {
  destination = {};
  source = { buffer: null as FakeAudioBuffer | null, next: null as unknown, connect: (n: unknown) => void (this.source.next = n), start() {} };
  createBufferSource() {
    return this.source;
  }
  createBiquadFilter() {
    return new FakeBiquad();
  }
  async startRendering() {
    const input = this.source.buffer!;
    const out = new FakeAudioBuffer(input);
    out.data = input.data.map((channel) => {
      let signal = channel;
      for (let node = this.source.next; node instanceof FakeBiquad; node = node.next) signal = node.process(signal);
      return signal;
    });
    return out;
  }
}

Object.assign(globalThis, { AudioBuffer: FakeAudioBuffer, OfflineAudioContext: FakeOfflineAudioContext });

function makeBuffer(seconds: number, channels: number, sample: (i: number, c: number) => number): AudioBuffer {
  const buffer = new FakeAudioBuffer({ length: Math.round(seconds * RATE), numberOfChannels: channels, sampleRate: RATE });
  buffer.data.forEach((data, c) => data.forEach((_, i) => (data[i] = sample(i, c))));
  return buffer as unknown as AudioBuffer;
}

const sine = (hz: number, amp: number, seconds = 3, channels = 1) =>
  makeBuffer(seconds, channels, (i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));

/** Loudness of a full-scale mono sine, from the 48 kHz coefficient tables in BS.1770-4. */
function referenceLufs(hz: number): number {
  const w = (2 * Math.PI * hz) / RATE;
  const power = ([c0, c1, c2]: number[]) =>
    (c0 + c1 * Math.cos(w) + c2 * Math.cos(2 * w)) ** 2 + (c1 * Math.sin(w) + c2 * Math.sin(2 * w)) ** 2;
  const shelf =
    power([1.53512485958697, -2.69169618940638, 1.19839281085285]) /
    power([1, -1.69065929318241, 0.73248077421585]);
  const highpass = power([1, -2, 1]) / power([1, -1.99004745483398, 0.99007225036621]);
  return -0.691 + 10 * Math.log10(0.5 * shelf * highpass);
}

for (const hz of [40, 60, 100, 200, 997, 4000]) {
  test(`loudness of a ${hz} Hz tone matches BS.1770-4`, async () => {
    const measured = await measureIntegratedLufs(sine(hz, 1, 5));
    assert.ok(Math.abs(measured - referenceLufs(hz)) < 0.1, `${measured} vs ${referenceLufs(hz)}`);
  });
}

test('loudness sums channel power, so equal stereo reads 3 LU above mono', async () => {
  const mono = await measureIntegratedLufs(sine(997, 0.5));
  const stereo = await measureIntegratedLufs(sine(997, 0.5, 3, 2));
  assert.ok(Math.abs(stereo - mono - 3.01) < 0.05);
});

test('normalization reaches the target and keeps the source intact', async () => {
  const source = sine(440, 0.05);
  const before = source.getChannelData(0).slice();
  const { buffer } = await normalizeBufferToLufs(source, -16);
  assert.ok(Math.abs((await measureIntegratedLufs(buffer)) + 16) < 0.1);
  assert.deepEqual(source.getChannelData(0), before);
});

test('normalization never exceeds the sample-peak ceiling', async () => {
  const spiky = makeBuffer(3, 1, (i) => (i % 4800 < 48 ? 0.9 : 0.02) * Math.sin(i * 0.3));
  const { buffer } = await normalizeBufferToLufs(spiky, -14, -1);
  const peak = buffer.getChannelData(0).reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  assert.ok(peak <= 10 ** (-1 / 20) + 1e-6, `peak ${peak}`);
});

test('near-silence is not amplified', async () => {
  const source = sine(440, 0.0001);
  const result = await normalizeBufferToLufs(source, -14);
  assert.equal(result.buffer, source);
  assert.equal(result.appliedGainDb, 0);
});

test('auto-trim cuts silence down to the padding around speech', () => {
  const take = makeBuffer(4, 1, (i) => (i >= RATE && i < 3 * RATE ? 0.3 * Math.sin(i * 0.1) : 0));
  const { trimStartSec, trimEndSec } = detectSilenceTrimBounds(take);
  assert.ok(trimStartSec >= 0.83 && trimStartSec <= 0.85, `start ${trimStartSec}`);
  assert.ok(trimEndSec >= 3.15 && trimEndSec <= 3.17, `end ${trimEndSec}`);
});

test('auto-trim follows the louder channel and keeps silent takes whole', () => {
  const rightOnly = makeBuffer(3, 2, (i, c) => (c === 1 && i >= RATE && i < 2 * RATE ? 0.3 : 0));
  const bounds = detectSilenceTrimBounds(rightOnly);
  assert.ok(bounds.trimStartSec > 0.8 && bounds.trimEndSec < 2.2);
  assert.deepEqual(detectSilenceTrimBounds(makeBuffer(2, 1, () => 0)), { trimStartSec: 0, trimEndSec: 2 });
});

test('waveform peaks follow the signal and stay drawable', () => {
  const peaks = extractWaveformPeaks(makeBuffer(2, 1, (i) => (i < RATE ? -0.5 : 0)), 10);
  assert.deepEqual(peaks, [1, 1, 1, 1, 1, 0.06, 0.06, 0.06, 0.06, 0.06]);
});

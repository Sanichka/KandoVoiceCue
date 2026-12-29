/**
 * Web Worker running dkaraush/tinyasr WebAssembly (single-threaded SIMD128 / Relaxed SIMD).
 * Keeps neural speech inference completely off the main UI thread.
 */

interface TinyAsrWasmExports {
  memory: WebAssembly.Memory;
  tinyasr_alloc(n: number): number;
  tinyasr_dealloc(p: number, n: number): void;
  tinyasr_clock(): number;
  tinyasr_load(
    modelPtr: number,
    modelLen: number,
    vadPtr: number,
    vadLen: number,
    errPtr: number,
    errLen: number,
  ): number;
  tinyasr_session_new(
    modelPtr: number,
    langPtr: number,
    clockFn: number,
    beam: number,
    flags: number,
    errPtr: number,
    errLen: number,
  ): number;
  tinyasr_session_push(session: number, pcmPtr: number, pcmLen: number): number;
  tinyasr_session_finish(session: number): number;
  tinyasr_session_free(session: number): void;
}

interface WordEventItem {
  text: string;
  start?: number;
  end?: number;
  join?: boolean;
}

export type TinyAsrEvent =
  | { type: 'commit'; words: WordEventItem[] }
  | { type: 'replace'; words: WordEventItem[] }
  | { type: 'partial'; open: WordEventItem[]; tail: WordEventItem[] };

type WorkerInMessage =
  | { type: 'init'; wasm: ArrayBuffer; vad: ArrayBuffer }
  | { type: 'model'; file: string; buf: ArrayBuffer }
  | { type: 'start'; file: string; lang: string }
  | { type: 'audio'; x: Float32Array }
  | { type: 'stop' };

let exportsObj: TinyAsrWasmExports | null = null;
let vadBytes: Uint8Array | null = null;
const loadedModels: Record<string, number> = {};
let activeModelPtr = 0;
let activeSessionPtr = 0;

const BEAM_WIDTH = 1; // Greedy beam for lowest real-time latency in WASM
const decoder = new TextDecoder();
const encoder = new TextEncoder();

function memU8(): Uint8Array {
  return new Uint8Array(exportsObj!.memory.buffer);
}

function readCString(ptr: number): string {
  if (!ptr || !exportsObj) return '';
  const m = memU8();
  let end = ptr;
  while (m[end] !== 0) end++;
  return decoder.decode(m.subarray(ptr, end));
}

function allocBytes(bytes: Uint8Array): [number, number] {
  const ptr = exportsObj!.tinyasr_alloc(bytes.length);
  memU8().set(bytes, ptr);
  return [ptr, bytes.length];
}

function allocCString(text: string): [number, number] {
  return allocBytes(encoder.encode(`${text}\0`));
}

function freeAlloc([ptr, len]: [number, number]): void {
  exportsObj!.tinyasr_dealloc(ptr, len);
}

function withPcm<T>(pcm: Float32Array, fn: (ptr: number) => T): T {
  const byteLen = pcm.length * 4;
  const ptr = exportsObj!.tinyasr_alloc(byteLen);
  new Float32Array(exportsObj!.memory.buffer, ptr, pcm.length).set(pcm);
  try {
    return fn(ptr);
  } finally {
    exportsObj!.tinyasr_dealloc(ptr, byteLen);
  }
}

function parseEventsJson(ptr: number): TinyAsrEvent[] {
  const raw = readCString(ptr);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TinyAsrEvent[]) : [];
  } catch {
    return [];
  }
}

function stopSession(): void {
  if (!exportsObj || !activeSessionPtr) return;
  const evPtr = exportsObj.tinyasr_session_finish(activeSessionPtr);
  const events = parseEventsJson(evPtr);
  exportsObj.tinyasr_session_free(activeSessionPtr);
  activeSessionPtr = 0;
  if (events.length > 0) {
    self.postMessage({ type: 'events', events });
  }
}

self.onmessage = async (ev: MessageEvent<WorkerInMessage>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      vadBytes = new Uint8Array(msg.vad);
      const mod = await WebAssembly.compile(msg.wasm);
      const instance = await WebAssembly.instantiate(mod, {
        env: {
          now: () => performance.now() / 1000,
        },
      });
      exportsObj = instance.exports as unknown as TinyAsrWasmExports;
      self.postMessage({ type: 'ready' });
    } else if (msg.type === 'model') {
      if (!exportsObj || !vadBytes) {
        throw new Error('TinyASR WASM not initialized.');
      }
      if (loadedModels[msg.file]) {
        self.postMessage({ type: 'loaded', file: msg.file });
        return;
      }
      const modelAlloc = allocBytes(new Uint8Array(msg.buf));
      const vadAlloc = allocBytes(vadBytes);
      const errPtr = exportsObj.tinyasr_alloc(256);
      memU8()[errPtr] = 0;

      const modelPtr = exportsObj.tinyasr_load(
        modelAlloc[0],
        modelAlloc[1],
        vadAlloc[0],
        vadAlloc[1],
        errPtr,
        256,
      );
      freeAlloc(modelAlloc);
      freeAlloc(vadAlloc);
      const errText = readCString(errPtr);
      exportsObj.tinyasr_dealloc(errPtr, 256);

      if (!modelPtr) {
        throw new Error(errText || `Failed to load TinyASR model ${msg.file}`);
      }
      loadedModels[msg.file] = modelPtr;
      self.postMessage({ type: 'loaded', file: msg.file });
    } else if (msg.type === 'start') {
      if (!exportsObj) throw new Error('TinyASR WASM not initialized.');
      stopSession();
      const modelPtr = loadedModels[msg.file];
      if (!modelPtr) {
        throw new Error(`TinyASR model ${msg.file} is not loaded.`);
      }
      activeModelPtr = modelPtr;
      const langAlloc = allocCString(msg.lang);
      const errPtr = exportsObj.tinyasr_alloc(512);
      memU8()[errPtr] = 0;
      const sessionPtr = exportsObj.tinyasr_session_new(
        activeModelPtr,
        langAlloc[0],
        exportsObj.tinyasr_clock(),
        BEAM_WIDTH,
        0,
        errPtr,
        512,
      );
      freeAlloc(langAlloc);
      const errText = readCString(errPtr);
      exportsObj.tinyasr_dealloc(errPtr, 512);

      if (!sessionPtr) {
        throw new Error(errText || 'Failed to start TinyASR recognition session.');
      }
      activeSessionPtr = sessionPtr;
      self.postMessage({ type: 'started' });
    } else if (msg.type === 'audio') {
      if (!exportsObj || !activeSessionPtr) return;
      const evPtr = withPcm(msg.x, (p) =>
        exportsObj!.tinyasr_session_push(activeSessionPtr, p, msg.x.length),
      );
      const events = parseEventsJson(evPtr);
      if (events.length > 0) {
        self.postMessage({ type: 'events', events });
      }
    } else if (msg.type === 'stop') {
      stopSession();
      self.postMessage({ type: 'stopped' });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};

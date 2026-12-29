import { gunzipSync } from 'fflate';
import type { SpeechLanguage } from '@/types';

export interface TinyAsrModelSpec {
  file: string;
  langCode: string;
  label: string;
  sizeMb: number;
}

export const TINYASR_CACHE_NAME = 'kandovoicecue-tinyasr-v1';

const MODEL_MIRRORS = [
  'https://dkaraush.github.io/tinyasr/models/',
  'https://raw.githubusercontent.com/dkaraush/tinyasr/main/models/',
];

export const TINYASR_VAD_FILE = 'silero_vad.onnx';

export const TINYASR_MODEL_BY_LANG: Record<SpeechLanguage, TinyAsrModelSpec> = {
  'uk-UA': {
    file: 'en-ru-uk.tzf',
    langCode: 'uk',
    label: 'EN / UK (33 MB)',
    sizeMb: 33.4,
  },
  'en-US': {
    file: 'en-ru-uk.tzf',
    langCode: 'en',
    label: 'EN / UK (33 MB)',
    sizeMb: 33.4,
  },
  'en-GB': {
    file: 'en-ru-uk.tzf',
    langCode: 'en',
    label: 'EN / UK (33 MB)',
    sizeMb: 33.4,
  },
  'pl-PL': {
    file: 'pl-cs-sk.tzf',
    langCode: 'pl',
    label: 'PL (32 MB)',
    sizeMb: 31.8,
  },
  'de-DE': {
    file: 'fr-de.tzf',
    langCode: 'de',
    label: 'DE / FR (32 MB)',
    sizeMb: 32.3,
  },
};

export function getTinyAsrSpec(lang: SpeechLanguage): TinyAsrModelSpec {
  return TINYASR_MODEL_BY_LANG[lang] || TINYASR_MODEL_BY_LANG['en-US'];
}

export async function isTinyAsrModelCached(lang: SpeechLanguage): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const spec = getTinyAsrSpec(lang);
    const cache = await caches.open(TINYASR_CACHE_NAME);
    const key = new Request(`${MODEL_MIRRORS[0]}${spec.file}.gz`);
    const match = await cache.match(key);
    return Boolean(match);
  } catch {
    return false;
  }
}

export async function clearTinyAsrModelCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(TINYASR_CACHE_NAME);
  } catch {
    // Ignore cache errors
  }
}

async function gunzipBuffer(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;

  if (typeof DecompressionStream !== 'undefined') {
    try {
      const ds = new DecompressionStream('gzip');
      return await new Response(new Blob([buf]).stream().pipeThrough(ds)).arrayBuffer();
    } catch {
      // Fall back to fflate gunzipSync below
    }
  }

  const out = gunzipSync(new Uint8Array(buf));
  const copy = new Uint8Array(out.byteLength);
  copy.set(out);
  return copy.buffer;
}

/**
 * Fetches a gzipped TinyASR model or Silero VAD binary, caching the compressed payload
 * in the Browser Cache API for instant offline reuse on subsequent sessions.
 */
export async function fetchCachedTinyAsrAsset(
  baseFile: string,
  expectedMb: number,
  onProgress?: (percent: number, loadedMb: number, totalMb: number) => void,
): Promise<ArrayBuffer> {
  const gzName = `${baseFile}.gz`;
  const canonicalUrl = `${MODEL_MIRRORS[0]}${gzName}`;

  // 1. Check Cache API first
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(TINYASR_CACHE_NAME);
      const cached = await cache.match(canonicalUrl);
      if (cached) {
        onProgress?.(100, expectedMb, expectedMb);
        const compressed = await cached.arrayBuffer();
        return gunzipBuffer(compressed);
      }
    } catch {
      // Continue to network fetch if Cache API is unavailable in private contexts
    }
  }

  // 2. Stream download from primary mirror with fallback
  let response: Response | null = null;
  let lastErr: unknown = null;
  for (const base of MODEL_MIRRORS) {
    try {
      const res = await fetch(`${base}${gzName}`);
      if (res.ok) {
        response = res;
        break;
      }
      lastErr = new Error(`${gzName}: HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }

  if (!response) {
    throw lastErr instanceof Error ? lastErr : new Error(`Failed to fetch ${gzName}`);
  }

  const totalBytes = Number(response.headers.get('content-length')) || Math.round(expectedMb * 1e6);
  const reader = response.body?.getReader();
  let compressedBuffer: ArrayBuffer;

  if (reader) {
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    onProgress?.(0, 0, totalBytes / 1e6);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const pct = Math.min(99, Math.round((loaded / Math.max(1, totalBytes)) * 100));
        onProgress?.(pct, loaded / 1e6, totalBytes / 1e6);
      }
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    compressedBuffer = merged.buffer;
  } else {
    compressedBuffer = await response.arrayBuffer();
  }

  onProgress?.(100, totalBytes / 1e6, totalBytes / 1e6);

  // 3. Persist compressed bytes into Cache API for offline reuse
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(TINYASR_CACHE_NAME);
      await cache.put(
        canonicalUrl,
        new Response(compressedBuffer.slice(0), {
          headers: { 'Content-Type': 'application/octet-stream' },
        }),
      );
    } catch {
      // Ignore quota / private mode cache errors
    }
  }

  return gunzipBuffer(compressedBuffer);
}

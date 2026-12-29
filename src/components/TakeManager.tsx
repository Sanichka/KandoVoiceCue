import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Mic,
  Play,
  Settings2,
  Sliders,
  Square,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import type { TakeRecord } from '@/types';
import {
  decodeBlobToAudioBuffer,
  encodeAudioBufferToWav,
  listAudioInputDevices,
  previewPlayer,
  renderFilteredAudioBuffer,
} from '@/audio';
import { triggerBlobDownload } from '@/exporters/zipPackager';

interface TakeManagerProps {
  isRecording: boolean;
  recordingElapsedSec: number;
  vuPercent: number;
  vuClipped: boolean;
  recError: string | null;
  onToggleRecord: () => void;
}

function WaveformCanvas({ peaks, active }: { peaks: number[]; active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = peaks.length > 0 ? peaks : Array(40).fill(0.12);
    const gap = 1.5;
    const barW = Math.max(1.5, (w - gap * (bars.length - 1)) / bars.length);
    const styles = getComputedStyle(document.documentElement);
    const color = active
      ? styles.getPropertyValue('--accent').trim() || '#60a5fa'
      : styles.getPropertyValue('--text-muted').trim() || '#94a3b8';

    ctx.fillStyle = color;
    bars.forEach((p, idx) => {
      const barH = Math.max(3, Math.round(p * (h - 4)));
      const x = idx * (barW + gap);
      const y = (h - barH) / 2;
      ctx.fillRect(x, y, barW, barH);
    });
  }, [peaks, active]);

  return (
    <canvas
      ref={canvasRef}
      width={150}
      height={26}
      className="h-[26px] w-full max-w-[150px] shrink"
      aria-hidden="true"
    />
  );
}

export function TakeManager({
  isRecording,
  recordingElapsedSec,
  vuPercent,
  vuClipped,
  recError,
  onToggleRecord,
}: TakeManagerProps) {
  const {
    activeProject,
    activeChapterIdx,
    takesByChapter,
    filterConfig,
    micConfig,
    previewWithFilters,
    locale,
    setMicConfig,
    setPreviewWithFilters,
    approveTake,
    deleteTake,
    announce,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];
  const chapter = activeProject.chapters[activeChapterIdx];
  const chapterTakes: TakeRecord[] = chapter ? takesByChapter[chapter.id] || [] : [];

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [showMicSettings, setShowMicSettings] = useState(false);
  const [playingTakeId, setPlayingTakeId] = useState<string | null>(null);
  const [busyDownloadId, setBusyDownloadId] = useState<string | null>(null);

  useEffect(() => {
    void listAudioInputDevices().then(setDevices);
    const handleDeviceChange = () => {
      void listAudioInputDevices().then(setDevices);
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
      previewPlayer.stop();
    };
  }, []);

  // Stop preview when switching chapter
  useEffect(() => {
    previewPlayer.stop();
    setPlayingTakeId(null);
  }, [chapter?.id]);

  const handleTogglePlayTake = async (take: TakeRecord) => {
    if (playingTakeId === take.id) {
      previewPlayer.stop();
      setPlayingTakeId(null);
      return;
    }
    try {
      setPlayingTakeId(take.id);
      await previewPlayer.play(take.id, take.blob, filterConfig, previewWithFilters, () => {
        setPlayingTakeId(null);
      });
    } catch {
      setPlayingTakeId(null);
    }
  };

  const handleDownloadTakeWav = async (take: TakeRecord) => {
    setBusyDownloadId(take.id);
    try {
      const raw = await decodeBlobToAudioBuffer(take.blob);
      const rendered = await renderFilteredAudioBuffer(raw, filterConfig, previewWithFilters);
      const wav = encodeAudioBufferToWav(rendered);
      const suffix = previewWithFilters && !filterConfig.bypassAll ? 'fx' : 'raw';
      triggerBlobDownload(wav, `${chapter?.id || 'take'}_t${take.takeNumber}_${suffix}.wav`);
      announce('Downloaded take WAV');
    } finally {
      setBusyDownloadId(null);
    }
  };

  const handleDownloadTakeWebm = (take: TakeRecord) => {
    triggerBlobDownload(take.blob, `${chapter?.id || 'take'}_t${take.takeNumber}.webm`);
  };

  const meterColor =
    vuClipped || vuPercent > 88 ? '#ef4444' : vuPercent > 65 ? '#f59e0b' : '#22c55e';

  return (
    <section
      aria-label="Recording studio and take manager"
      className="flex flex-col gap-2.5 rounded-xl p-3"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
      }}
    >
      {/* Primary Record + Peak VU Row */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-studio btn-studio-rec"
          aria-pressed={isRecording}
          onClick={onToggleRecord}
        >
          {isRecording ? (
            <Square size={13} fill="currentColor" aria-hidden="true" />
          ) : (
            <Mic size={14} aria-hidden="true" />
          )}
          <span>
            {isRecording
              ? `${t.recordStop} · ${recordingElapsedSec.toFixed(1)}s`
              : t.recordStart}
          </span>
        </button>

        {/* Peak VU Meter */}
        <div className="flex min-w-[100px] flex-1 items-center gap-2">
          <label htmlFor="studio-vu-meter" className="visually-hidden">
            Microphone peak level
          </label>
          <progress
            id="studio-vu-meter"
            className="studio-progress"
            max={100}
            value={vuPercent}
            style={{ '--progress-fill': meterColor } as React.CSSProperties}
          />
          {vuClipped && (
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white"
              style={{ background: 'var(--rec)' }}
            >
              {t.micClip}
            </span>
          )}
        </div>

        <button
          type="button"
          className="btn-studio px-2"
          aria-expanded={showMicSettings}
          aria-label={t.micDevice}
          title={t.micDevice}
          onClick={() => {
            setShowMicSettings((v) => !v);
            void listAudioInputDevices().then(setDevices);
          }}
        >
          <Settings2 size={14} aria-hidden="true" />
          {showMicSettings ? (
            <ChevronUp size={12} aria-hidden="true" />
          ) : (
            <ChevronDown size={12} aria-hidden="true" />
          )}
        </button>
      </div>

      {recError && (
        <p
          role="alert"
          className="m-0 rounded-md px-2.5 py-1.5 text-xs"
          style={{
            background: 'var(--warn-bg)',
            border: '1px solid var(--warn-border)',
            color: 'var(--warn-text)',
          }}
        >
          {recError}
        </p>
      )}

      {/* Collapsible Mic Input Picker & Studio Raw Constraints */}
      {showMicSettings && (
        <div
          className="flex flex-col gap-2 rounded-lg p-2.5 text-xs"
          style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
        >
          <label htmlFor="sel-mic-device" className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-muted)' }}>{t.micDevice}</span>
            <select
              id="sel-mic-device"
              value={micConfig.deviceId}
              onChange={(e) => setMicConfig({ deviceId: e.target.value })}
              className="w-full rounded-md px-2 py-1.5 text-xs"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            >
              <option value="">{t.defaultMic}</option>
              {devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Microphone ${i + 1}`}
                </option>
              ))}
            </select>
          </label>

          <label
            htmlFor="chk-studio-raw"
            className="inline-flex cursor-pointer items-center gap-2"
          >
            <input
              id="chk-studio-raw"
              type="checkbox"
              checked={micConfig.studioRaw}
              onChange={(e) => setMicConfig({ studioRaw: e.target.checked })}
            />
            <span>{t.studioRawAudio}</span>
          </label>
        </div>
      )}

      {/* Takes List Header */}
      <div
        className="flex items-center justify-between gap-2 pt-1 text-xs"
        style={{ borderTop: '1px solid var(--border)' }}
      >
        <span className="font-bold">
          {t.takesTitle} ({chapterTakes.length})
        </span>

        {chapterTakes.length > 0 && (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold"
            style={{
              background: previewWithFilters ? 'var(--ok-bg)' : 'var(--surface-2)',
              border: `1px solid ${previewWithFilters ? 'var(--ok-border)' : 'var(--border)'}`,
              color: previewWithFilters ? 'var(--ok-text)' : 'var(--text-muted)',
            }}
            aria-pressed={previewWithFilters}
            onClick={() => setPreviewWithFilters(!previewWithFilters)}
          >
            <Sliders size={11} aria-hidden="true" />
            <span>{previewWithFilters ? t.previewFiltered : t.previewRaw}</span>
          </button>
        )}
      </div>

      {/* Multi-Take List */}
      {chapterTakes.length === 0 ? (
        <p className="m-0 text-xs" style={{ color: 'var(--text-muted)' }}>
          {t.noTakesYet}
        </p>
      ) : (
        <ul className="studio-scroll m-0 flex max-h-[156px] list-none flex-col gap-1.5 overflow-y-auto p-0">
          {chapterTakes.map((take) => {
            const isPlaying = playingTakeId === take.id;
            const timeStr = new Date(take.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <li
                key={take.id}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs"
                style={{
                  background: 'var(--surface-2)',
                  border: `1px solid ${take.approved ? 'var(--ok-border)' : 'var(--border)'}`,
                }}
              >
                <button
                  type="button"
                  className="btn-studio px-2"
                  style={{ minBlockSize: '28px' }}
                  aria-label={isPlaying ? t.stopTake : `${t.playTake} ${take.takeNumber}`}
                  onClick={() => void handleTogglePlayTake(take)}
                >
                  {isPlaying ? (
                    <Square size={11} fill="currentColor" aria-hidden="true" />
                  ) : (
                    <Play size={11} fill="currentColor" aria-hidden="true" />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold">Take {take.takeNumber}</span>
                    <span
                      className="font-mono text-[11px] tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {take.durationSec.toFixed(1)}s · {timeStr}
                    </span>
                  </div>
                  <WaveformCanvas peaks={take.waveformPeaks} active={take.approved} />
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    className="btn-studio px-1.5 text-[11px]"
                    style={{
                      minBlockSize: '26px',
                      background: take.approved ? 'var(--ok-bg)' : undefined,
                      borderColor: take.approved ? 'var(--ok-border)' : undefined,
                      color: take.approved ? 'var(--ok-text)' : undefined,
                    }}
                    aria-pressed={take.approved}
                    aria-label={`${t.approveTake} Take ${take.takeNumber}`}
                    title={take.approved ? t.approvedBadge : t.approveTake}
                    onClick={() => chapter && void approveTake(chapter.id, take.id)}
                  >
                    <Check size={12} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className="btn-studio px-1.5 text-[11px]"
                    style={{ minBlockSize: '26px' }}
                    disabled={busyDownloadId === take.id}
                    aria-label={`Download Take ${take.takeNumber} WAV`}
                    title={t.downloadTakeWav}
                    onClick={() => void handleDownloadTakeWav(take)}
                  >
                    <Download size={11} aria-hidden="true" />
                    <span>WAV</span>
                  </button>

                  <button
                    type="button"
                    className="btn-studio px-1.5 text-[11px]"
                    style={{ minBlockSize: '26px' }}
                    aria-label={`Download Take ${take.takeNumber} WEBM`}
                    title={t.downloadTakeWebm}
                    onClick={() => handleDownloadTakeWebm(take)}
                  >
                    WEBM
                  </button>

                  <button
                    type="button"
                    className="btn-studio px-1.5"
                    style={{ minBlockSize: '26px', color: 'var(--text-muted)' }}
                    aria-label={`${t.deleteTake} Take ${take.takeNumber}`}
                    title={t.deleteTake}
                    onClick={() => chapter && void deleteTake(chapter.id, take.id)}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

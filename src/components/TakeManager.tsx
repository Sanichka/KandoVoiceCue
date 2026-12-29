import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Mic,
  Play,
  Radio,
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
  detectSilenceTrimBounds,
  encodeAudioBufferToWav,
  listAudioInputDevices,
  previewPlayer,
  renderFilteredAudioBuffer,
  sliceAudioBuffer,
} from '@/audio';
import { triggerBlobDownload } from '@/exporters/zipPackager';
import { WaveformTrimmer } from './WaveformTrimmer';

interface TakeManagerProps {
  isRecording: boolean;
  isPreRolling: boolean;
  recordingElapsedSec: number;
  vuPercent: number;
  vuClipped: boolean;
  recError: string | null;
  onToggleRecord: () => void;
}

export function TakeManager({
  isRecording,
  isPreRolling,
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
    autoTrimSilence,
    punchAndRollEnabled,
    punchAndRollSec,
    audioCountdownEnabled,
    syncClapEnabled,
    locale,
    setMicConfig,
    setPreviewWithFilters,
    setAutoTrimSilence,
    setPunchAndRollEnabled,
    setPunchAndRollSec,
    setAudioCountdownEnabled,
    setSyncClapEnabled,
    updateTakeTrim,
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
      await previewPlayer.play(
        take.id,
        take.blob,
        filterConfig,
        previewWithFilters,
        () => {
          setPlayingTakeId(null);
        },
        { trimStartSec: take.trimStartSec, trimEndSec: take.trimEndSec },
      );
    } catch {
      setPlayingTakeId(null);
    }
  };

  const handleAutoTrimTake = async (take: TakeRecord) => {
    if (!chapter) return;
    try {
      const decoded = await decodeBlobToAudioBuffer(take.blob);
      const bounds = detectSilenceTrimBounds(decoded, { paddingMs: 150 });
      await updateTakeTrim(chapter.id, take.id, bounds.trimStartSec, bounds.trimEndSec);
      announce(`Auto-trimmed Take ${take.takeNumber}`);
    } catch {
      // Ignore decode failures on non-decodable blobs
    }
  };

  const handleResetTrimTake = async (take: TakeRecord) => {
    if (!chapter) return;
    await updateTakeTrim(chapter.id, take.id, 0, take.durationSec);
    announce(`Reset trim on Take ${take.takeNumber}`);
  };

  const handleDownloadTakeWav = async (take: TakeRecord) => {
    setBusyDownloadId(take.id);
    try {
      const raw = await decodeBlobToAudioBuffer(take.blob);
      const sliced = sliceAudioBuffer(raw, take.trimStartSec, take.trimEndSec);
      const rendered = await renderFilteredAudioBuffer(sliced, filterConfig, previewWithFilters);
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
          aria-pressed={isRecording || isPreRolling}
          onClick={onToggleRecord}
        >
          {isPreRolling ? (
            <Radio size={14} aria-hidden="true" />
          ) : isRecording ? (
            <Square size={13} fill="currentColor" aria-hidden="true" />
          ) : (
            <Mic size={14} aria-hidden="true" />
          )}
          <span>
            {isPreRolling
              ? t.preRollBadge
              : isRecording
                ? `${t.recordStop} · ${recordingElapsedSec.toFixed(1)}s`
                : t.recordStart}
          </span>
        </button>

        {/* Peak VU Meter */}
        <div className="flex min-w-[90px] flex-1 items-center gap-2">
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

      {/* Live Recording / Pre-Roll Hint Pills */}
      {(isRecording || isPreRolling) && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {isPreRolling && (
            <span
              className="rounded-full px-2 py-0.5 font-bold"
              style={{
                background: 'var(--speed-bg)',
                border: '1px solid var(--speed-border)',
                color: 'var(--speed-text)',
              }}
            >
              {t.preRollBadge} ({punchAndRollSec}s)
            </span>
          )}
          {isRecording && (
            <span
              className="rounded-full px-2 py-0.5 font-semibold"
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
            >
              {t.retakeHint}
            </span>
          )}
        </div>
      )}

      {/* Compact Studio Recording Toggles Row (Punch-and-Roll, Beep, Clap, Auto-trim) */}
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]"
        style={{ color: 'var(--text-muted)' }}
      >
        <div className="inline-flex items-center gap-1.5">
          <label
            htmlFor="chk-punch-roll"
            className="inline-flex cursor-pointer items-center gap-1"
            style={{ color: 'var(--text)' }}
          >
            <input
              id="chk-punch-roll"
              type="checkbox"
              checked={punchAndRollEnabled}
              onChange={(e) => setPunchAndRollEnabled(e.target.checked)}
            />
            <span>{t.punchAndRoll}</span>
          </label>
          {punchAndRollEnabled && (
            <select
              aria-label="Pre-roll duration"
              value={String(punchAndRollSec)}
              onChange={(e) => setPunchAndRollSec(Number(e.target.value) === 3 ? 3 : 2)}
              className="rounded px-1 py-0.5 text-[11px] font-semibold"
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            >
              <option value="2">2s</option>
              <option value="3">3s</option>
            </select>
          )}
        </div>

        <label
          htmlFor="chk-auto-trim"
          className="inline-flex cursor-pointer items-center gap-1"
          style={{ color: 'var(--text)' }}
        >
          <input
            id="chk-auto-trim"
            type="checkbox"
            checked={autoTrimSilence}
            onChange={(e) => setAutoTrimSilence(e.target.checked)}
          />
          <span>{t.autoTrimSilence}</span>
        </label>

        <label
          htmlFor="chk-audio-countdown"
          className="inline-flex cursor-pointer items-center gap-1"
          style={{ color: 'var(--text)' }}
        >
          <input
            id="chk-audio-countdown"
            type="checkbox"
            checked={audioCountdownEnabled}
            onChange={(e) => setAudioCountdownEnabled(e.target.checked)}
          />
          <span>{t.audioCountdown}</span>
        </label>

        <label
          htmlFor="chk-sync-clap"
          className="inline-flex cursor-pointer items-center gap-1"
          style={{ color: 'var(--text)' }}
        >
          <input
            id="chk-sync-clap"
            type="checkbox"
            checked={syncClapEnabled}
            onChange={(e) => setSyncClapEnabled(e.target.checked)}
          />
          <span>{t.syncClap}</span>
        </label>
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

      {/* Multi-Take List with Interactive Waveform Trimmer */}
      {chapterTakes.length === 0 ? (
        <p className="m-0 text-xs" style={{ color: 'var(--text-muted)' }}>
          {t.noTakesYet}
        </p>
      ) : (
        <ul className="studio-scroll m-0 flex max-h-[220px] list-none flex-col gap-2 overflow-y-auto p-0">
          {chapterTakes.map((take) => {
            const isPlaying = playingTakeId === take.id;
            const timeStr = new Date(take.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <li
                key={take.id}
                className="flex flex-col gap-1.5 rounded-lg p-2 text-xs"
                style={{
                  background: 'var(--surface-2)',
                  border: `1px solid ${take.approved ? 'var(--ok-border)' : 'var(--border)'}`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-studio px-2"
                      style={{ minBlockSize: '26px' }}
                      aria-label={isPlaying ? t.stopTake : `${t.playTake} ${take.takeNumber}`}
                      onClick={() => void handleTogglePlayTake(take)}
                    >
                      {isPlaying ? (
                        <Square size={11} fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play size={11} fill="currentColor" aria-hidden="true" />
                      )}
                    </button>
                    <span className="whitespace-nowrap font-bold">Take {take.takeNumber}</span>
                    <span
                      className="truncate font-mono text-[11px] tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {take.durationSec.toFixed(1)}s · {timeStr}
                    </span>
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
                </div>

                <WaveformTrimmer
                  peaks={take.waveformPeaks}
                  durationSec={take.durationSec}
                  trimStartSec={take.trimStartSec}
                  trimEndSec={take.trimEndSec}
                  active={take.approved}
                  onChangeTrim={(startSec, endSec) =>
                    chapter && void updateTakeTrim(chapter.id, take.id, startSec, endSec)
                  }
                  onAutoTrim={() => void handleAutoTrimTake(take)}
                  onResetTrim={() => void handleResetTrimTake(take)}
                  labels={{
                    trimStart: t.trimStartLabel,
                    trimEnd: t.trimEndLabel,
                    autoTrim: t.autoTrimBtn,
                    resetTrim: t.resetTrimBtn,
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

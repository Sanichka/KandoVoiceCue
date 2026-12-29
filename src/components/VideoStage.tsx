import type { RefObject } from 'react';
import {
  Film,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Rewind,
  FastForward,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import { isSpeechRecognitionSupported, isTinyAsrSupported } from '@/speech';
import type { SpeechEngine } from '@/types';
import { formatTimeShort, formatTimeTenths } from '@/utils/time';

export interface AutoPaceOverlayState {
  visible: boolean;
  kind: 'slow' | 'fast' | 'freeze';
  text: string;
}

interface VideoStageProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
  currentTimeSec: number;
  totalDurationSec: number;
  countdownValue: number | null;
  autoPaceOverlay: AutoPaceOverlayState;
  videoError: string | null;
  onTogglePlay: () => void;
  onPrevChapter: () => void;
  onRestartChapter: () => void;
  onNextChapter: () => void;
  onSeekRelative: (deltaSec: number) => void;
  onSeekAbsolute: (sec: number) => void;
  onPickVideoFile: (file: File) => void;
}

export function VideoStage({
  videoRef,
  isPlaying,
  currentTimeSec,
  totalDurationSec,
  countdownValue,
  autoPaceOverlay,
  videoError,
  onTogglePlay,
  onPrevChapter,
  onRestartChapter,
  onNextChapter,
  onSeekRelative,
  onSeekAbsolute,
  onPickVideoFile,
}: VideoStageProps) {
  const {
    activeProject,
    locale,
    videoObjectUrl,
    videoFileName,
    autoPaceEnabled,
    countdownEnabled,
    loopChapter,
    karaokeEnabled,
    syncedRecordPlay,
    videoVoiceDriftEnabled,
    speechEngine,
    baseSpeed,
    setAutoPaceEnabled,
    setCountdownEnabled,
    setLoopChapter,
    setKaraokeEnabled,
    setSyncedRecordPlay,
    setVideoVoiceDriftEnabled,
    setSpeechEngine,
    setBaseSpeed,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];
  const sliderVal =
    totalDurationSec > 0
      ? Math.max(0, Math.min(1000, Math.round((currentTimeSec / totalDurationSec) * 1000)))
      : 0;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Video Player Card */}
      <div
        className="relative aspect-video overflow-hidden rounded-xl bg-black"
        style={{ border: '1px solid var(--border)' }}
      >
        <video
          ref={videoRef}
          src={videoObjectUrl ?? undefined}
          playsInline
          muted
          preload="metadata"
          className="block h-full w-full bg-black object-contain"
        />

        {/* Auto-Pace Overlay Badge */}
        {autoPaceOverlay.visible && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
            <span
              className="rounded-full px-3 py-1 text-xs font-bold text-white shadow-lg backdrop-blur-md"
              style={{
                background:
                  autoPaceOverlay.kind === 'fast'
                    ? 'rgba(8, 145, 178, 0.92)'
                    : 'rgba(217, 119, 6, 0.92)',
              }}
            >
              {autoPaceOverlay.text}
            </span>
          </div>
        )}

        {/* 3-2-1 Countdown Overlay */}
        {countdownValue !== null && (
          <div
            className="pointer-events-none absolute inset-0 grid place-items-center bg-black/65 text-7xl font-extrabold text-white tabular-nums"
            aria-live="assertive"
          >
            {countdownValue}
          </div>
        )}

        {/* Empty / Error Video State */}
        {(!videoObjectUrl || videoError) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/92 p-4 text-center text-slate-200">
            <Film size={28} className="text-blue-400" aria-hidden="true" />
            <p className="m-0 text-sm font-semibold">
              {videoError || t.videoPlaceholderTitle}
            </p>
            <p className="m-0 max-w-xs text-xs text-slate-400">
              {t.videoPlaceholderDesc}
            </p>
            <label
              htmlFor="video-card-file-input"
              className="btn-studio btn-studio-primary mt-1 text-xs"
            >
              <Film size={13} aria-hidden="true" />
              <span>{t.chooseVideo}</span>
              <input
                id="video-card-file-input"
                type="file"
                className="visually-hidden"
                accept="video/*,.mp4,.webm,.mov,.mkv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onPickVideoFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        )}

        {videoFileName && !videoError && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/65 px-2 py-0.5 text-[11px] font-medium text-slate-200 backdrop-blur-sm">
            {videoFileName}
          </div>
        )}
      </div>

      {/* Transport Controls Card */}
      <section
        aria-label="Video transport controls"
        className="flex flex-col gap-2.5 rounded-xl p-3"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
        }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="btn-studio btn-studio-primary"
            onClick={onTogglePlay}
          >
            {isPlaying ? (
              <Pause size={14} aria-hidden="true" />
            ) : (
              <Play size={14} aria-hidden="true" />
            )}
            <span>{isPlaying ? t.pause : t.play}</span>
          </button>

          <button
            type="button"
            className="btn-studio px-2"
            aria-label={t.prevChapter}
            title={t.prevChapter}
            onClick={onPrevChapter}
          >
            <SkipBack size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-studio px-2"
            aria-label={t.seekBack}
            title="-3s (←)"
            onClick={() => onSeekRelative(-3)}
          >
            <Rewind size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-studio px-2"
            aria-label={t.restartChapter}
            title={`${t.restartChapter} (R)`}
            onClick={onRestartChapter}
          >
            <RotateCcw size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-studio px-2"
            aria-label={t.seekForward}
            title="+3s (→)"
            onClick={() => onSeekRelative(3)}
          >
            <FastForward size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-studio px-2"
            aria-label={t.nextChapter}
            title={t.nextChapter}
            onClick={onNextChapter}
          >
            <SkipForward size={14} aria-hidden="true" />
          </button>

          <span className="ml-auto font-mono text-xs font-bold tabular-nums sm:text-sm">
            {formatTimeTenths(currentTimeSec)} /{' '}
            {activeProject.totalDurationLabel || formatTimeShort(totalDurationSec)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="video-seek-slider" className="visually-hidden">
            Timeline position
          </label>
          <input
            id="video-seek-slider"
            type="range"
            min={0}
            max={1000}
            step={1}
            value={sliderVal}
            onChange={(e) => {
              const targetSec = (Number(e.target.value) / 1000) * Math.max(1, totalDurationSec);
              onSeekAbsolute(targetSec);
            }}
            className="w-full cursor-pointer"
          />
        </div>

        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <label
            htmlFor="chk-auto-pace"
            className="inline-flex cursor-pointer items-center gap-1.5"
            style={{ color: 'var(--text)' }}
          >
            <input
              id="chk-auto-pace"
              type="checkbox"
              checked={autoPaceEnabled}
              onChange={(e) => setAutoPaceEnabled(e.target.checked)}
            />
            <span>{t.autoPace}</span>
          </label>

          <label
            htmlFor="chk-countdown"
            className="inline-flex cursor-pointer items-center gap-1.5"
            style={{ color: 'var(--text)' }}
          >
            <input
              id="chk-countdown"
              type="checkbox"
              checked={countdownEnabled}
              onChange={(e) => setCountdownEnabled(e.target.checked)}
            />
            <span>{t.countdown321}</span>
          </label>

          <label
            htmlFor="chk-loop-ch"
            className="inline-flex cursor-pointer items-center gap-1.5"
            style={{ color: 'var(--text)' }}
          >
            <input
              id="chk-loop-ch"
              type="checkbox"
              checked={loopChapter}
              onChange={(e) => setLoopChapter(e.target.checked)}
            />
            <span>{t.loopChapter}</span>
          </label>

          <label
            htmlFor="chk-karaoke"
            className="inline-flex cursor-pointer items-center gap-1.5"
            style={{ color: 'var(--text)' }}
          >
            <input
              id="chk-karaoke"
              type="checkbox"
              checked={karaokeEnabled}
              onChange={(e) => setKaraokeEnabled(e.target.checked)}
            />
            <span>{t.karaokeHighlight}</span>
          </label>

          <label
            htmlFor="chk-sync-rec"
            className="inline-flex cursor-pointer items-center gap-1.5"
            style={{ color: 'var(--text)' }}
          >
            <input
              id="chk-sync-rec"
              type="checkbox"
              checked={syncedRecordPlay}
              onChange={(e) => setSyncedRecordPlay(e.target.checked)}
            />
            <span>{t.syncedRecPlay}</span>
          </label>

          <label
            htmlFor="chk-live-drift"
            className="inline-flex cursor-pointer items-center gap-1.5"
            style={{ color: 'var(--text)' }}
          >
            <input
              id="chk-live-drift"
              type="checkbox"
              checked={videoVoiceDriftEnabled}
              onChange={(e) => setVideoVoiceDriftEnabled(e.target.checked)}
            />
            <span>{t.liveDriftToggle}</span>
          </label>

          {videoVoiceDriftEnabled && (
            <select
              aria-label={t.speechEngineLabel}
              value={speechEngine}
              onChange={(e) => setSpeechEngine(e.target.value as SpeechEngine)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            >
              <option value="webspeech" disabled={!isSpeechRecognitionSupported()}>
                Web Speech
              </option>
              <option value="tinyasr" disabled={!isTinyAsrSupported()}>
                TinyASR (Offline)
              </option>
            </select>
          )}

          <label htmlFor="sel-base-speed" className="ml-auto inline-flex items-center gap-1.5">
            <span>{t.speed}:</span>
            <select
              id="sel-base-speed"
              value={String(baseSpeed)}
              onChange={(e) => setBaseSpeed(Number(e.target.value) || 1)}
              className="rounded-md px-1.5 py-1 text-xs font-semibold"
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
              }}
            >
              <option value="0.75">0.75x</option>
              <option value="0.85">0.85x</option>
              <option value="0.9">0.90x</option>
              <option value="1">1.00x</option>
              <option value="1.1">1.10x</option>
              <option value="1.25">1.25x</option>
            </select>
          </label>
        </div>
      </section>
    </div>
  );
}

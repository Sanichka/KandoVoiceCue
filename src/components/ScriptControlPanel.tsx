import { useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Gauge,
  Hand,
  HardDrive,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import {
  clearTinyAsrModelCache,
  getTinyAsrSpec,
  isSpeechRecognitionSupported,
  isTinyAsrModelCached,
  isTinyAsrSupported,
  SPEECH_LANGUAGES,
  type TinyAsrStatus,
} from '@/speech';
import type { ScriptPacingMode, SpeechEngine, SpeechLanguage } from '@/types';

interface ScriptControlPanelProps {
  isWpmPlaying: boolean;
  isVoiceListening: boolean;
  voiceError: string | null;
  tinyAsrStatus: TinyAsrStatus;
  onToggleWpmPlay: () => void;
  onToggleVoiceTracking: () => void;
  onRestartPart: () => void;
  onPrevPart: () => void;
  onNextPart: () => void;
}

export function ScriptControlPanel({
  isWpmPlaying,
  isVoiceListening,
  voiceError,
  tinyAsrStatus,
  onToggleWpmPlay,
  onToggleVoiceTracking,
  onRestartPart,
  onPrevPart,
  onNextPart,
}: ScriptControlPanelProps) {
  const {
    locale,
    scriptPacingMode,
    scriptWpm,
    speechEngine,
    speechLang,
    karaokeEnabled,
    autoAdvanceOnStop,
    setScriptPacingMode,
    setScriptWpm,
    setSpeechEngine,
    setSpeechLang,
    setKaraokeEnabled,
    setAutoAdvanceOnStop,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];
  const webSpeechSupported = isSpeechRecognitionSupported();
  const tinyAsrSupported = isTinyAsrSupported();
  const activeEngineSupported =
    speechEngine === 'tinyasr' ? tinyAsrSupported : webSpeechSupported;
  const tinySpec = getTinyAsrSpec(speechLang);

  const [modelCached, setModelCached] = useState(false);

  useEffect(() => {
    if (speechEngine !== 'tinyasr') return;
    let cancelled = false;
    void isTinyAsrModelCached(speechLang).then((ok) => {
      if (!cancelled) setModelCached(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [speechEngine, speechLang, tinyAsrStatus.phase]);

  const modes: Array<{ id: ScriptPacingMode; label: string; icon: typeof Radio }> = [
    { id: 'voice', label: t.pacingVoice, icon: Radio },
    { id: 'wpm', label: t.pacingWpm, icon: Gauge },
    { id: 'self', label: t.pacingSelf, icon: Hand },
  ];

  const isBusyTinyAsr =
    speechEngine === 'tinyasr' &&
    (tinyAsrStatus.phase === 'downloading' || tinyAsrStatus.phase === 'loading');

  return (
    <section
      aria-label="Script-only pacing controls"
      className="flex flex-col gap-2.5 rounded-xl p-3"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
      }}
    >
      {/* Pacing Mode Switch */}
      <div className="flex flex-col gap-1.5">
        <div
          role="group"
          aria-label={t.pacingModeLabel}
          className="grid grid-cols-3 gap-1 rounded-lg p-1"
          style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
        >
          {modes.map(({ id, label, icon: Icon }) => {
            const active = scriptPacingMode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setScriptPacingMode(id)}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  background: active ? 'var(--accent-strong)' : 'transparent',
                  color: active ? '#ffffff' : 'var(--text-muted)',
                  border: 'none',
                }}
              >
                <Icon size={13} aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {scriptPacingMode === 'voice' && !activeEngineSupported && (
          <p
            className="m-0 rounded-md px-2.5 py-1.5 text-xs"
            style={{
              background: 'var(--warn-bg)',
              border: '1px solid var(--warn-border)',
              color: 'var(--warn-text)',
            }}
          >
            {t.voiceUnsupported}
          </p>
        )}

        {isBusyTinyAsr && (
          <div
            className="flex flex-col gap-1 rounded-md px-2.5 py-1.5 text-xs"
            style={{
              background: 'var(--speed-bg)',
              border: '1px solid var(--speed-border)',
              color: 'var(--speed-text)',
            }}
          >
            <div className="flex items-center justify-between gap-2 font-semibold tabular-nums">
              <span className="truncate">{tinyAsrStatus.detail || 'Loading TinyASR…'}</span>
              {typeof tinyAsrStatus.progressPercent === 'number' && (
                <span>{tinyAsrStatus.progressPercent}%</span>
              )}
            </div>
            <progress
              className="studio-progress"
              max={100}
              value={tinyAsrStatus.progressPercent ?? 10}
              style={{ blockSize: '5px' }}
            />
          </div>
        )}

        {voiceError && (
          <p
            className="m-0 rounded-md px-2.5 py-1.5 text-xs"
            style={{
              background: 'var(--warn-bg)',
              border: '1px solid var(--warn-border)',
              color: 'var(--warn-text)',
            }}
          >
            Speech: {voiceError}
          </p>
        )}
      </div>

      {/* Mode-Specific Primary Action + Navigation */}
      <div className="flex flex-wrap items-center gap-1.5">
        {scriptPacingMode === 'voice' && activeEngineSupported ? (
          <button
            type="button"
            className={`btn-studio ${isVoiceListening ? 'btn-studio-active' : 'btn-studio-primary'}`}
            aria-pressed={isVoiceListening}
            disabled={isBusyTinyAsr}
            onClick={onToggleVoiceTracking}
          >
            <Activity size={14} aria-hidden="true" />
            <span>{isVoiceListening ? t.stopVoiceTracking : t.startVoiceTracking}</span>
          </button>
        ) : scriptPacingMode === 'wpm' || (scriptPacingMode === 'voice' && !activeEngineSupported) ? (
          <button
            type="button"
            className="btn-studio btn-studio-primary"
            onClick={onToggleWpmPlay}
          >
            {isWpmPlaying ? (
              <Pause size={14} aria-hidden="true" />
            ) : (
              <Play size={14} aria-hidden="true" />
            )}
            <span>{isWpmPlaying ? t.pause : t.play}</span>
          </button>
        ) : null}

        <button
          type="button"
          className="btn-studio px-2"
          aria-label={t.prevChapter}
          title={t.prevChapter}
          onClick={onPrevPart}
        >
          <SkipBack size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn-studio px-2"
          aria-label={t.restartChapter}
          title={`${t.restartChapter} (R)`}
          onClick={onRestartPart}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn-studio px-2"
          aria-label={t.nextChapter}
          title={t.nextChapter}
          onClick={onNextPart}
        >
          <SkipForward size={14} aria-hidden="true" />
        </button>

        {scriptPacingMode === 'voice' && activeEngineSupported && (
          <span
            className="ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
            style={
              isVoiceListening
                ? {
                    background: 'var(--ok-bg)',
                    border: '1px solid var(--ok-border)',
                    color: 'var(--ok-text)',
                  }
                : {
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-muted)',
                  }
            }
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: isVoiceListening ? 'var(--ok-border)' : 'var(--text-muted)' }}
              aria-hidden="true"
            />
            {isVoiceListening ? t.voiceListening : t.voiceIdle}
          </span>
        )}
      </div>

      {/* Mode Settings Row */}
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        {scriptPacingMode === 'voice' && (
          <>
            <label htmlFor="sel-speech-engine" className="inline-flex items-center gap-1.5">
              <Cpu size={12} aria-hidden="true" />
              <span>{t.speechEngineLabel}:</span>
              <select
                id="sel-speech-engine"
                value={speechEngine}
                onChange={(e) => setSpeechEngine(e.target.value as SpeechEngine)}
                className="rounded-md px-2 py-1 text-xs font-semibold"
                style={{
                  background: 'var(--surface-2)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                }}
              >
                <option value="webspeech" disabled={!webSpeechSupported}>
                  {t.engineWebSpeech}
                </option>
                <option value="tinyasr" disabled={!tinyAsrSupported}>
                  {t.engineTinyAsr}
                </option>
              </select>
            </label>

            <label htmlFor="sel-speech-lang" className="inline-flex items-center gap-1.5">
              <span>{t.speechLangLabel}:</span>
              <select
                id="sel-speech-lang"
                value={speechLang}
                onChange={(e) => setSpeechLang(e.target.value as SpeechLanguage)}
                className="rounded-md px-2 py-1 text-xs font-semibold"
                style={{
                  background: 'var(--surface-2)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                }}
              >
                {SPEECH_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        {scriptPacingMode === 'voice' && speechEngine === 'tinyasr' && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-[11px]">
            <span
              className="inline-flex items-center gap-1 font-medium"
              style={{ color: modelCached ? 'var(--ok-text)' : 'var(--text-muted)' }}
            >
              <HardDrive size={11} aria-hidden="true" />
              <span>
                {tinySpec.label} · {modelCached ? t.tinyAsrCached : t.tinyAsrFirstDownload}
              </span>
            </span>
            {modelCached && (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-[11px] underline"
                style={{ color: 'var(--text-muted)' }}
                onClick={() => {
                  void clearTinyAsrModelCache().then(() => setModelCached(false));
                }}
              >
                {t.tinyAsrClearCache}
              </button>
            )}
          </div>
        )}

        {(scriptPacingMode === 'wpm' || !activeEngineSupported) && (
          <label htmlFor="rng-script-wpm" className="inline-flex items-center gap-2">
            <span style={{ color: 'var(--text)' }}>{t.wpmLabel}:</span>
            <input
              id="rng-script-wpm"
              type="range"
              min={90}
              max={200}
              step={5}
              value={scriptWpm}
              onChange={(e) => setScriptWpm(Number(e.target.value))}
              className="w-24 cursor-pointer"
            />
            <span className="w-10 font-mono font-bold tabular-nums" style={{ color: 'var(--text)' }}>
              {scriptWpm}
            </span>
          </label>
        )}

        <label
          htmlFor="chk-script-karaoke"
          className="inline-flex cursor-pointer items-center gap-1.5"
          style={{ color: 'var(--text)' }}
        >
          <input
            id="chk-script-karaoke"
            type="checkbox"
            checked={karaokeEnabled}
            onChange={(e) => setKaraokeEnabled(e.target.checked)}
          />
          <span>{t.karaokeHighlight}</span>
        </label>

        <label
          htmlFor="chk-auto-advance"
          className="inline-flex cursor-pointer items-center gap-1.5"
          style={{ color: 'var(--text)' }}
        >
          <input
            id="chk-auto-advance"
            type="checkbox"
            checked={autoAdvanceOnStop}
            onChange={(e) => setAutoAdvanceOnStop(e.target.checked)}
          />
          <span>{t.autoAdvanceOnStop}</span>
        </label>
      </div>
    </section>
  );
}

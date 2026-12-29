import { SlidersHorizontal, Sparkles, Volume2 } from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import { FILTER_PLUGIN_REGISTRY } from '@/audio/filterChain';
import type { LufsTarget } from '@/types';
import { StudioDialog } from './StudioDialog';

export function FilterRackModal() {
  const {
    filterRackOpen,
    setFilterRackOpen,
    filterConfig,
    updateFilterConfig,
    applyFilterPreset,
    setLufsTarget,
    locale,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];
  const phase2Plugins = FILTER_PLUGIN_REGISTRY.filter((p) => p.phase === 2);
  const activeLufs: LufsTarget = filterConfig.lufsTarget ?? 'off';

  return (
    <StudioDialog
      open={filterRackOpen}
      onClose={() => setFilterRackOpen(false)}
      title={t.filterRackTitle}
      subtitle={t.filterRackSubtitle}
      closeLabel={t.close}
      footer={
        <button
          type="button"
          className="btn-studio btn-studio-primary"
          onClick={() => setFilterRackOpen(false)}
        >
          {t.close}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Preset Selector + Bypass All */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl p-3"
          style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter presets">
            <button
              type="button"
              className={`btn-studio text-xs ${filterConfig.preset === 'raw' ? 'btn-studio-active' : ''}`}
              onClick={() => void applyFilterPreset('raw')}
            >
              {t.presetRaw}
            </button>
            <button
              type="button"
              className={`btn-studio text-xs ${filterConfig.preset === 'podcast' ? 'btn-studio-active' : ''}`}
              onClick={() => void applyFilterPreset('podcast')}
            >
              {t.presetPodcast}
            </button>
            <button
              type="button"
              className={`btn-studio text-xs ${filterConfig.preset === 'broadcast' ? 'btn-studio-active' : ''}`}
              onClick={() => void applyFilterPreset('broadcast')}
            >
              {t.presetBroadcast}
            </button>
          </div>

          <label
            htmlFor="chk-bypass-all"
            className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold"
          >
            <input
              id="chk-bypass-all"
              type="checkbox"
              checked={filterConfig.bypassAll}
              onChange={(e) =>
                void updateFilterConfig((prev) => ({
                  ...prev,
                  bypassAll: e.target.checked,
                }))
              }
            />
            <span>{t.bypassAll}</span>
          </label>
        </div>

        {/* Phase 1 Filter Cards */}
        <div
          className={`flex flex-col gap-3 transition-opacity ${
            filterConfig.bypassAll ? 'opacity-50' : ''
          }`}
        >
          {/* 1. High-Pass Filter */}
          <div
            className="rounded-xl p-3.5"
            style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="flt-hp-en"
                className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold"
              >
                <input
                  id="flt-hp-en"
                  type="checkbox"
                  checked={filterConfig.highpass.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      highpass: { ...prev.highpass, enabled: e.target.checked },
                    }))
                  }
                />
                <span>1. {t.filterHighPass}</span>
              </label>
              <span className="font-mono text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                {filterConfig.highpass.frequencyHz} Hz
              </span>
            </div>
            <p className="mt-1 mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              {t.filterHighPassDesc}
            </p>
            <label htmlFor="flt-hp-freq" className="flex items-center gap-3 text-xs">
              <span className="w-32 shrink-0">{t.cutoffFreq}</span>
              <input
                id="flt-hp-freq"
                type="range"
                min={40}
                max={200}
                step={5}
                value={filterConfig.highpass.frequencyHz}
                disabled={!filterConfig.highpass.enabled}
                onChange={(e) =>
                  void updateFilterConfig((prev) => ({
                    ...prev,
                    preset: 'custom',
                    highpass: { ...prev.highpass, frequencyHz: Number(e.target.value) },
                  }))
                }
                className="flex-1 cursor-pointer"
              />
              <span className="w-14 text-right font-mono tabular-nums">
                {filterConfig.highpass.frequencyHz} Hz
              </span>
            </label>
          </div>

          {/* 2. Compressor */}
          <div
            className="rounded-xl p-3.5"
            style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="flt-comp-en"
                className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold"
              >
                <input
                  id="flt-comp-en"
                  type="checkbox"
                  checked={filterConfig.compressor.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      compressor: { ...prev.compressor, enabled: e.target.checked },
                    }))
                  }
                />
                <span>2. {t.filterCompressor}</span>
              </label>
              <span className="font-mono text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                {filterConfig.compressor.thresholdDb} dB · {filterConfig.compressor.ratio}:1
              </span>
            </div>
            <p className="mt-1 mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              {t.filterCompressorDesc}
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label htmlFor="flt-comp-thresh" className="flex items-center gap-2 text-xs">
                <span className="w-20 shrink-0">{t.threshold}</span>
                <input
                  id="flt-comp-thresh"
                  type="range"
                  min={-48}
                  max={0}
                  step={1}
                  value={filterConfig.compressor.thresholdDb}
                  disabled={!filterConfig.compressor.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      compressor: { ...prev.compressor, thresholdDb: Number(e.target.value) },
                    }))
                  }
                  className="flex-1 cursor-pointer"
                />
                <span className="w-12 text-right font-mono tabular-nums">
                  {filterConfig.compressor.thresholdDb} dB
                </span>
              </label>

              <label htmlFor="flt-comp-ratio" className="flex items-center gap-2 text-xs">
                <span className="w-20 shrink-0">{t.ratio}</span>
                <input
                  id="flt-comp-ratio"
                  type="range"
                  min={1.5}
                  max={12}
                  step={0.5}
                  value={filterConfig.compressor.ratio}
                  disabled={!filterConfig.compressor.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      compressor: { ...prev.compressor, ratio: Number(e.target.value) },
                    }))
                  }
                  className="flex-1 cursor-pointer"
                />
                <span className="w-12 text-right font-mono tabular-nums">
                  {filterConfig.compressor.ratio}:1
                </span>
              </label>

              <label htmlFor="flt-comp-attack" className="flex items-center gap-2 text-xs">
                <span className="w-20 shrink-0">{t.attack}</span>
                <input
                  id="flt-comp-attack"
                  type="range"
                  min={1}
                  max={50}
                  step={1}
                  value={Math.round(filterConfig.compressor.attackSec * 1000)}
                  disabled={!filterConfig.compressor.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      compressor: {
                        ...prev.compressor,
                        attackSec: Number(e.target.value) / 1000,
                      },
                    }))
                  }
                  className="flex-1 cursor-pointer"
                />
                <span className="w-12 text-right font-mono tabular-nums">
                  {Math.round(filterConfig.compressor.attackSec * 1000)} ms
                </span>
              </label>

              <label htmlFor="flt-comp-release" className="flex items-center gap-2 text-xs">
                <span className="w-20 shrink-0">{t.release}</span>
                <input
                  id="flt-comp-release"
                  type="range"
                  min={40}
                  max={500}
                  step={10}
                  value={Math.round(filterConfig.compressor.releaseSec * 1000)}
                  disabled={!filterConfig.compressor.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      compressor: {
                        ...prev.compressor,
                        releaseSec: Number(e.target.value) / 1000,
                      },
                    }))
                  }
                  className="flex-1 cursor-pointer"
                />
                <span className="w-12 text-right font-mono tabular-nums">
                  {Math.round(filterConfig.compressor.releaseSec * 1000)} ms
                </span>
              </label>
            </div>
          </div>

          {/* 3. Gain */}
          <div
            className="rounded-xl p-3.5"
            style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="flt-gain-en"
                className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold"
              >
                <input
                  id="flt-gain-en"
                  type="checkbox"
                  checked={filterConfig.gain.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      gain: { ...prev.gain, enabled: e.target.checked },
                    }))
                  }
                />
                <span>3. {t.filterGain}</span>
              </label>
              <span className="font-mono text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                {filterConfig.gain.gainDb > 0 ? '+' : ''}
                {filterConfig.gain.gainDb.toFixed(1)} dB
              </span>
            </div>
            <p className="mt-1 mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              {t.filterGainDesc}
            </p>
            <label htmlFor="flt-gain-db" className="flex items-center gap-3 text-xs">
              <span className="w-32 shrink-0">{t.gainDb}</span>
              <input
                id="flt-gain-db"
                type="range"
                min={-12}
                max={18}
                step={0.5}
                value={filterConfig.gain.gainDb}
                disabled={!filterConfig.gain.enabled}
                onChange={(e) =>
                  void updateFilterConfig((prev) => ({
                    ...prev,
                    preset: 'custom',
                    gain: { ...prev.gain, gainDb: Number(e.target.value) },
                  }))
                }
                className="flex-1 cursor-pointer"
              />
              <span className="w-14 text-right font-mono tabular-nums">
                {filterConfig.gain.gainDb > 0 ? '+' : ''}
                {filterConfig.gain.gainDb.toFixed(1)} dB
              </span>
            </label>
          </div>

          {/* 4. Limiter / Peak Normalization */}
          <div
            className="rounded-xl p-3.5"
            style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="flt-lim-en"
                className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold"
              >
                <input
                  id="flt-lim-en"
                  type="checkbox"
                  checked={filterConfig.limiter.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      limiter: { ...prev.limiter, enabled: e.target.checked },
                    }))
                  }
                />
                <span>4. {t.filterLimiter}</span>
              </label>
              <span className="font-mono text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                {filterConfig.limiter.ceilingDb.toFixed(1)} dB
              </span>
            </div>
            <p className="mt-1 mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              {t.filterLimiterDesc}
            </p>
            <div className="flex flex-col gap-2.5">
              <label htmlFor="flt-lim-ceil" className="flex items-center gap-3 text-xs">
                <span className="w-32 shrink-0">{t.ceiling}</span>
                <input
                  id="flt-lim-ceil"
                  type="range"
                  min={-6}
                  max={-0.1}
                  step={0.1}
                  value={filterConfig.limiter.ceilingDb}
                  disabled={!filterConfig.limiter.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      limiter: { ...prev.limiter, ceilingDb: Number(e.target.value) },
                    }))
                  }
                  className="flex-1 cursor-pointer"
                />
                <span className="w-14 text-right font-mono tabular-nums">
                  {filterConfig.limiter.ceilingDb.toFixed(1)} dB
                </span>
              </label>

              <label
                htmlFor="flt-lim-norm"
                className="inline-flex cursor-pointer items-center gap-2 text-xs"
              >
                <input
                  id="flt-lim-norm"
                  type="checkbox"
                  checked={filterConfig.limiter.normalizePeak}
                  disabled={!filterConfig.limiter.enabled}
                  onChange={(e) =>
                    void updateFilterConfig((prev) => ({
                      ...prev,
                      preset: 'custom',
                      limiter: { ...prev.limiter, normalizePeak: e.target.checked },
                    }))
                  }
                />
                <span>{t.normalizePeak}</span>
              </label>
            </div>
          </div>
        </div>

        {/* Loudness Normalization (ITU-R BS.1770-4 LUFS) */}
        <div
          className="rounded-xl p-3.5"
          style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-bold">
              <Volume2 size={15} style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>{t.lufsTitle}</span>
            </span>
            <span className="font-mono text-xs font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
              {activeLufs === 'off' ? t.lufsOff : `${activeLufs} LUFS`}
            </span>
          </div>
          <p className="mt-1 mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
            {t.lufsDesc}
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.lufsTitle}>
            {(
              [
                { value: 'off', label: t.lufsOff },
                { value: -14, label: t.lufsYoutube },
                { value: -16, label: t.lufsPodcast },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                aria-pressed={activeLufs === opt.value}
                className={`btn-studio text-xs ${activeLufs === opt.value ? 'btn-studio-active' : ''}`}
                onClick={() => void setLufsTarget(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Phase 2 Extensibility Slots */}
        <div
          className="rounded-xl p-3.5"
          style={{
            background: 'var(--surface-2)',
            border: '1px dashed var(--border)',
          }}
        >
          <div className="mb-2 flex items-center gap-2 text-xs font-bold">
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>{t.phase2Title}</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {phase2Plugins.map((plugin) => (
              <div
                key={plugin.id}
                className="rounded-lg p-2.5 text-xs"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
              >
                <div className="flex items-center justify-between gap-1 font-semibold">
                  <span className="truncate">{plugin.name}</span>
                  <span
                    className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold"
                    style={{
                      background: 'var(--surface-2)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <Sparkles size={9} aria-hidden="true" />
                    {t.phase2Badge}
                  </span>
                </div>
                <p className="mt-1 mb-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {plugin.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </StudioDialog>
  );
}

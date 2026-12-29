import { useMemo, useState } from 'react';
import {
  Archive,
  Clapperboard,
  Download,
  FileAudio,
  FileCode2,
  FileJson,
  FileText,
  Film,
} from 'lucide-react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import type {
  ExportBundleOptions,
  LufsTarget,
  RemuxAudioMode,
  SilenceGapSec,
  TakeRecord,
  VideoStitchStrategy,
} from '@/types';
import {
  countActiveFilters,
  decodeBlobToAudioBuffer,
  encodeAudioBufferToWav,
  encodeAudioBufferToWavBytes,
  renderFilteredAudioBuffer,
  sliceAudioBuffer,
  stitchApprovedTakes,
} from '@/audio';
import {
  buildProjectZipBundle,
  buildTakeWavFilename,
  computeExportSpans,
  generateDaVinciCsv,
  generateDaVinciEdl,
  generateFfmpegConcatTxt,
  generateSrtContent,
  generateTimelineManifest,
  triggerBlobDownload,
  triggerTextDownload,
} from '@/exporters';
import { sanitizeSlug } from '@/utils/time';
import { StudioDialog } from './StudioDialog';

const SILENCE_GAPS: SilenceGapSec[] = [0, 0.3, 0.5, 1.0];

export function ExportModal() {
  const {
    exportModalOpen,
    setExportModalOpen,
    activeProject,
    activeChapterIdx,
    takesByChapter,
    filterConfig,
    videoFileBlob,
    videoObjectUrl,
    videoFileName,
    locale,
    setLufsTarget,
    announce,
  } = useStudioStore();

  const t = TRANSLATIONS[locale];

  const [options, setOptions] = useState<ExportBundleOptions>({
    applyFilterChain: true,
    silenceGapSec: 0.5,
    videoStitchStrategy: 'timeline',
    includeTakesWav: true,
    includeMasterWav: true,
    includeSrt: true,
    includeDavinciEdl: true,
    includeDavinciCsv: true,
    includeFfmpegScripts: true,
    includeTimelineJson: true,
    includeProjectJson: true,
    fps: activeProject.fps || 30,
  });

  const [remuxAudioMode, setRemuxAudioMode] = useState<RemuxAudioMode>('mute');
  const [remuxProgress, setRemuxProgress] = useState<number | null>(null);
  const [remuxStage, setRemuxStage] = useState<string>('');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const approvedTakeByChapter = useMemo(() => {
    const map = new Map<string, TakeRecord>();
    for (const ch of activeProject.chapters) {
      const list = takesByChapter[ch.id] || [];
      const approved = list.find((tk) => tk.approved) || list[list.length - 1];
      if (approved) map.set(ch.id, approved);
    }
    return map;
  }, [activeProject.chapters, takesByChapter]);

  const currentChapter = activeProject.chapters[activeChapterIdx];
  const currentApprovedTake = currentChapter ? approvedTakeByChapter.get(currentChapter.id) : undefined;
  const projectSlug = sanitizeSlug(activeProject.name || activeProject.flow || 'kandovoicecue');
  const activeFilterCount = countActiveFilters(filterConfig);
  const activeLufs: LufsTarget = filterConfig.lufsTarget ?? 'off';
  const hasLoadedVideo = Boolean(videoFileBlob || videoObjectUrl);

  const handleExportCurrentWav = async () => {
    if (!currentApprovedTake || !currentChapter) return;
    setBusyLabel(t.renderingStatus);
    setStatusMessage(null);
    setErrorMsg(null);
    try {
      const raw = await decodeBlobToAudioBuffer(currentApprovedTake.blob);
      const sliced = sliceAudioBuffer(
        raw,
        currentApprovedTake.trimStartSec,
        currentApprovedTake.trimEndSec,
      );
      const rendered = await renderFilteredAudioBuffer(sliced, filterConfig, options.applyFilterChain);
      const wav = encodeAudioBufferToWav(rendered);
      const suffix = options.applyFilterChain && (activeFilterCount > 0 || activeLufs !== 'off') ? 'filtered' : 'raw';
      triggerBlobDownload(wav, `${projectSlug}_${currentChapter.id}_${suffix}.wav`);
      setStatusMessage(`Exported ${currentChapter.id} (.wav)`);
      announce('Exported current take WAV');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportCurrentWebm = () => {
    if (!currentApprovedTake || !currentChapter) return;
    triggerBlobDownload(currentApprovedTake.blob, `${projectSlug}_${currentChapter.id}.webm`);
    setStatusMessage(`Exported ${currentChapter.id} (.webm)`);
  };

  const handleExportMasterWav = async () => {
    if (approvedTakeByChapter.size === 0) return;
    setBusyLabel(t.renderingStatus);
    setStatusMessage(null);
    setErrorMsg(null);
    try {
      const strategy: VideoStitchStrategy =
        activeProject.mode === 'video' ? options.videoStitchStrategy : 'sequential';
      const result = await stitchApprovedTakes({
        chapters: activeProject.chapters,
        approvedTakeByChapter,
        filterConfig,
        applyFilterChain: options.applyFilterChain,
        strategy,
        silenceGapSec: options.silenceGapSec,
      });
      if (!result.masterBuffer) return;
      const wav = encodeAudioBufferToWav(result.masterBuffer);
      triggerBlobDownload(wav, `${projectSlug}_master.wav`);
      setStatusMessage(`Exported stitched master WAV (${result.masterBuffer.duration.toFixed(1)}s)`);
      announce('Exported master stitched WAV');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExportSrt = () => {
    const spans = computeExportSpans(activeProject, approvedTakeByChapter, options.silenceGapSec);
    const content = generateSrtContent(spans);
    triggerTextDownload(content, `${projectSlug}_subtitles.srt`, 'text/plain;charset=utf-8');
    setStatusMessage('Exported UTF-8 BOM subtitles (.srt)');
    announce('Exported SRT subtitles');
  };

  const handleExportEdl = () => {
    const spans = computeExportSpans(activeProject, approvedTakeByChapter, options.silenceGapSec);
    const edl = generateDaVinciEdl(activeProject, spans, options.fps);
    triggerTextDownload(edl, 'davinci_markers.edl', 'text/plain;charset=utf-8');
    setStatusMessage('Exported DaVinci Resolve CMX 3600 markers (.edl)');
    announce('Exported DaVinci EDL');
  };

  const handleExportCsv = () => {
    const spans = computeExportSpans(activeProject, approvedTakeByChapter, options.silenceGapSec);
    const csv = generateDaVinciCsv(activeProject, spans, options.fps);
    triggerTextDownload(csv, 'davinci_markers.csv', 'text/csv;charset=utf-8');
    setStatusMessage('Exported DaVinci Resolve markers (.csv)');
    announce('Exported DaVinci CSV');
  };

  const handleExportConcat = () => {
    const filenames = activeProject.chapters
      .map((ch, idx) => ({ ch, name: buildTakeWavFilename(idx, ch) }))
      .filter(({ ch }) => approvedTakeByChapter.size === 0 || approvedTakeByChapter.has(ch.id))
      .map((x) => x.name);
    const txt = generateFfmpegConcatTxt(filenames, options.silenceGapSec, 'takes');
    triggerTextDownload(txt, 'concat.txt', 'text/plain;charset=utf-8');
    setStatusMessage('Exported FFmpeg concat.txt');
    announce('Exported FFmpeg concat.txt');
  };

  const handleExportTimelineJson = () => {
    const strategy: VideoStitchStrategy =
      activeProject.mode === 'video' ? options.videoStitchStrategy : 'sequential';
    const manifest = generateTimelineManifest({
      project: activeProject,
      approvedTakeByChapter,
      filterConfig,
      applyFilterChain: options.applyFilterChain,
      silenceGapSec: options.silenceGapSec,
      stitchStrategy: strategy,
      fps: options.fps,
    });
    triggerTextDownload(
      JSON.stringify(manifest, null, 2),
      'timeline.json',
      'application/json;charset=utf-8',
    );
    setStatusMessage('Exported automation manifest (timeline.json)');
    announce('Exported timeline.json manifest');
  };

  const handleExportZip = async () => {
    setBusyLabel(t.renderingStatus);
    setStatusMessage(null);
    setErrorMsg(null);
    try {
      const { zipBlob, fileList } = await buildProjectZipBundle({
        project: activeProject,
        approvedTakeByChapter,
        filterConfig,
        options,
      });
      triggerBlobDownload(zipBlob, `${projectSlug}_studio_bundle.zip`);
      setStatusMessage(`Bundled ${fileList.length} files into ${projectSlug}_studio_bundle.zip`);
      announce(`Downloaded project ZIP with ${fileList.length} files`);
    } finally {
      setBusyLabel(null);
    }
  };

  const handleRemuxVideo = async () => {
    const videoSource = videoFileBlob || videoObjectUrl;
    if (!videoSource || approvedTakeByChapter.size === 0) return;

    setBusyLabel('Remuxing…');
    setStatusMessage(null);
    setErrorMsg(null);
    setRemuxProgress(2);
    setRemuxStage('Rendering stitched master.wav…');

    try {
      const strategy: VideoStitchStrategy =
        activeProject.mode === 'video' ? options.videoStitchStrategy : 'sequential';
      const stitched = await stitchApprovedTakes({
        chapters: activeProject.chapters,
        approvedTakeByChapter,
        filterConfig,
        applyFilterChain: options.applyFilterChain,
        strategy,
        silenceGapSec: options.silenceGapSec,
      });
      if (!stitched.masterBuffer) {
        throw new Error('No audio available to mux.');
      }

      const wavBytes = encodeAudioBufferToWavBytes(stitched.masterBuffer);

      // Strictly lazy-load FFmpeg.wasm ONLY on user click
      const { remuxVideoWithVoiceover } = await import('@/audio/ffmpegRemuxer');
      const result = await remuxVideoWithVoiceover({
        videoSource,
        videoFileName: videoFileName || `${projectSlug}.mp4`,
        voiceoverWavBytes: wavBytes,
        audioMode: remuxAudioMode,
        duckDb: -18,
        onProgress: (percent, stage) => {
          setRemuxProgress(percent);
          setRemuxStage(stage);
        },
      });

      triggerBlobDownload(result.blob, result.filename);
      setStatusMessage(`Downloaded remuxed video: ${result.filename}`);
      announce(`Remuxed video downloaded: ${result.filename}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Browser video remux failed.');
    } finally {
      setBusyLabel(null);
      setRemuxProgress(null);
      setRemuxStage('');
    }
  };

  return (
    <StudioDialog
      open={exportModalOpen}
      onClose={() => setExportModalOpen(false)}
      title={t.exportTitle}
      subtitle={t.exportSubtitle}
      wide
      closeLabel={t.close}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium" style={{ color: 'var(--ok-text)' }} role="status">
            {busyLabel || statusMessage || ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-studio"
              onClick={() => setExportModalOpen(false)}
            >
              {t.close}
            </button>
            <button
              type="button"
              className="btn-studio btn-studio-primary"
              disabled={Boolean(busyLabel)}
              onClick={() => void handleExportZip()}
            >
              <Archive size={14} aria-hidden="true" />
              <span>{busyLabel || t.buildZipBtn}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg px-3 py-2 text-xs font-medium"
            style={{
              background: 'var(--warn-bg)',
              border: '1px solid var(--warn-border)',
              color: 'var(--warn-text)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Audio Processing, LUFS & Timing Options */}
        <div
          className="grid gap-3 rounded-xl p-3.5 sm:grid-cols-2"
          style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
        >
          <div className="flex flex-col gap-2">
            <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              {t.audioProcessingMode}
            </span>
            <div className="flex flex-col gap-1.5 text-xs">
              <label htmlFor="exp-proc-obs" className="inline-flex cursor-pointer items-center gap-2">
                <input
                  id="exp-proc-obs"
                  type="radio"
                  name="exp-proc-mode"
                  checked={options.applyFilterChain}
                  onChange={() => setOptions((o) => ({ ...o, applyFilterChain: true }))}
                />
                <span>
                  {t.applyObsFilters} ({activeFilterCount} FX
                  {activeLufs !== 'off' ? ` · ${activeLufs} LUFS` : ''})
                </span>
              </label>
              <label htmlFor="exp-proc-raw" className="inline-flex cursor-pointer items-center gap-2">
                <input
                  id="exp-proc-raw"
                  type="radio"
                  name="exp-proc-mode"
                  checked={!options.applyFilterChain}
                  onChange={() => setOptions((o) => ({ ...o, applyFilterChain: false }))}
                />
                <span>{t.exportRawUnprocessed}</span>
              </label>
            </div>

            {/* LUFS Target Selector */}
            <div className="mt-1 flex flex-col gap-1">
              <span className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                {t.lufsTitle}
              </span>
              <div className="flex flex-wrap gap-1" role="group" aria-label={t.lufsTitle}>
                {(
                  [
                    { value: 'off', label: t.lufsOff },
                    { value: -14, label: '-14 LUFS' },
                    { value: -16, label: '-16 LUFS' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={String(opt.value)}
                    type="button"
                    aria-pressed={activeLufs === opt.value}
                    disabled={!options.applyFilterChain}
                    className={`btn-studio px-2 text-[11px] ${
                      activeLufs === opt.value && options.applyFilterChain ? 'btn-studio-active' : ''
                    }`}
                    style={{ minBlockSize: '26px' }}
                    onClick={() => void setLufsTarget(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                {t.silenceGapLabel}
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.silenceGapLabel}>
                {SILENCE_GAPS.map((gap) => (
                  <button
                    key={gap}
                    type="button"
                    className={`btn-studio px-2.5 text-xs ${
                      options.silenceGapSec === gap ? 'btn-studio-active' : ''
                    }`}
                    style={{ minBlockSize: '28px' }}
                    onClick={() => setOptions((o) => ({ ...o, silenceGapSec: gap }))}
                  >
                    {gap}s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label htmlFor="exp-fps" className="inline-flex items-center gap-1.5">
                <span style={{ color: 'var(--text-muted)' }}>{t.fpsLabel}:</span>
                <select
                  id="exp-fps"
                  value={options.fps}
                  onChange={(e) => setOptions((o) => ({ ...o, fps: Number(e.target.value) }))}
                  className="rounded-md px-2 py-1 text-xs font-semibold"
                  style={{
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  <option value={24}>24 fps</option>
                  <option value={25}>25 fps</option>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </label>

              {activeProject.mode === 'video' && (
                <label htmlFor="exp-vid-align" className="inline-flex items-center gap-1.5">
                  <span style={{ color: 'var(--text-muted)' }}>{t.videoAlignmentLabel}:</span>
                  <select
                    id="exp-vid-align"
                    value={options.videoStitchStrategy}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        videoStitchStrategy: e.target.value as VideoStitchStrategy,
                      }))
                    }
                    className="rounded-md px-2 py-1 text-xs font-semibold"
                    style={{
                      background: 'var(--surface-2)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="timeline">{t.alignTimeline}</option>
                    <option value="sequential">{t.alignSequential}</option>
                  </select>
                </label>
              )}
            </div>
          </div>
        </div>

        {approvedTakeByChapter.size === 0 && (
          <p
            className="m-0 rounded-lg px-3 py-2 text-xs"
            style={{
              background: 'var(--surface-2)',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            {t.noApprovedTakesHint}
          </p>
        )}

        {/* Quick Single File Downloads */}
        <div className="flex flex-col gap-2">
          <h2 className="m-0 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {t.quickSingleExports}
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              disabled={!currentApprovedTake || Boolean(busyLabel)}
              onClick={() => void handleExportCurrentWav()}
            >
              <FileAudio size={14} aria-hidden="true" />
              <span>{t.downloadCurrentWav}</span>
            </button>
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              disabled={!currentApprovedTake}
              onClick={handleExportCurrentWebm}
            >
              <Download size={14} aria-hidden="true" />
              <span>{t.downloadCurrentWebm}</span>
            </button>
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              disabled={approvedTakeByChapter.size === 0 || Boolean(busyLabel)}
              onClick={() => void handleExportMasterWav()}
            >
              <FileAudio size={14} aria-hidden="true" />
              <span>
                {t.downloadMasterWav} ({approvedTakeByChapter.size}/{activeProject.chapters.length})
              </span>
            </button>
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              onClick={handleExportSrt}
            >
              <FileText size={14} aria-hidden="true" />
              <span>{t.downloadSrt}</span>
            </button>
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              onClick={handleExportEdl}
            >
              <Film size={14} aria-hidden="true" />
              <span>{t.downloadEdl}</span>
            </button>
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              onClick={handleExportCsv}
            >
              <Film size={14} aria-hidden="true" />
              <span>{t.downloadCsv}</span>
            </button>
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              onClick={handleExportConcat}
            >
              <FileCode2 size={14} aria-hidden="true" />
              <span>{t.downloadConcat}</span>
            </button>
            <button
              type="button"
              className="btn-studio justify-start text-xs"
              onClick={handleExportTimelineJson}
            >
              <FileJson size={14} aria-hidden="true" />
              <span>{t.downloadTimelineJson}</span>
            </button>
          </div>
        </div>

        {/* Browser Video + Voiceover Remux (Strictly Lazy-Loaded FFmpeg.wasm) */}
        <div
          className="flex flex-col gap-2.5 rounded-xl p-3.5"
          style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                <Clapperboard size={14} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span>{t.remuxTitle}</span>
              </h2>
              <p className="mt-0.5 mb-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                {t.remuxDesc}
              </p>
            </div>
            <button
              type="button"
              className="btn-studio btn-studio-primary text-xs"
              disabled={!hasLoadedVideo || approvedTakeByChapter.size === 0 || Boolean(busyLabel)}
              onClick={() => void handleRemuxVideo()}
            >
              <Clapperboard size={13} aria-hidden="true" />
              <span>{t.remuxBtn}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label htmlFor="remux-mute" className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                id="remux-mute"
                type="radio"
                name="remux-audio-mode"
                checked={remuxAudioMode === 'mute'}
                onChange={() => setRemuxAudioMode('mute')}
              />
              <span>{t.remuxMuteOrig}</span>
            </label>
            <label htmlFor="remux-duck" className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                id="remux-duck"
                type="radio"
                name="remux-audio-mode"
                checked={remuxAudioMode === 'duck'}
                onChange={() => setRemuxAudioMode('duck')}
              />
              <span>{t.remuxDuckOrig}</span>
            </label>
          </div>

          {(!hasLoadedVideo || approvedTakeByChapter.size === 0) && (
            <p className="m-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t.remuxNeedVideoAndAudio}
            </p>
          )}

          {remuxProgress !== null && (
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[11px] font-medium tabular-nums">
                <span>{remuxStage}</span>
                <span>{remuxProgress}%</span>
              </div>
              <progress className="studio-progress" max={100} value={remuxProgress} />
            </div>
          )}
        </div>

        {/* ZIP Bundle Checklist */}
        <div
          className="flex flex-col gap-2.5 rounded-xl p-3.5"
          style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
        >
          <h2 className="m-0 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {t.zipBundleTitle}
          </h2>
          <div className="grid gap-2 text-xs sm:grid-cols-2">
            {(
              [
                ['includeTakesWav', t.includeTakesWav],
                ['includeMasterWav', t.includeMasterWav],
                ['includeSrt', t.includeSrt],
                ['includeDavinciEdl', t.includeDavinciEdl],
                ['includeDavinciCsv', t.includeDavinciCsv],
                ['includeFfmpegScripts', t.includeFfmpegScripts],
                ['includeTimelineJson', t.includeTimelineJson],
                ['includeProjectJson', t.includeProjectJson],
              ] as const
            ).map(([key, label]) => (
              <label key={key} htmlFor={`zip-${key}`} className="inline-flex cursor-pointer items-center gap-2">
                <input
                  id={`zip-${key}`}
                  type="checkbox"
                  checked={options[key]}
                  onChange={(e) => setOptions((o) => ({ ...o, [key]: e.target.checked }))}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </StudioDialog>
  );
}

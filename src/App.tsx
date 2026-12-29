import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { TRANSLATIONS } from '@/i18n';
import type { Chapter, TakeRecord } from '@/types';
import { parseJsonToProject, parseMarkdownToProject, parseVoiceoverScript } from '@/parsers';
import { StudioRecorder } from '@/audio';
import {
  advanceWordIndexFromTranscript,
  isSpeechRecognitionSupported,
  SpeechTracker,
} from '@/speech';
import { Topbar } from '@/components/Topbar';
import { VideoStage, type AutoPaceOverlayState } from '@/components/VideoStage';
import { ScriptControlPanel } from '@/components/ScriptControlPanel';
import { TakeManager } from '@/components/TakeManager';
import { ChapterSidebar } from '@/components/ChapterSidebar';
import { PrompterStage } from '@/components/PrompterStage';
import { FilterRackModal } from '@/components/FilterRackModal';
import { ScriptEditorModal } from '@/components/ScriptEditorModal';
import { ExportModal } from '@/components/ExportModal';
import { ShortcutsModal } from '@/components/ShortcutsModal';

interface FreezeState {
  chapterId: string;
  totalSec: number;
  endAtPerfMs: number;
}

function computeVideoChapterPacing(
  ch: Chapter,
  t: number,
  baseSpeed: number,
  autoPaceEnabled: boolean,
  freezeState: FreezeState | null,
  freezeRemaining: number,
  freezeDoneFor: Set<string>,
) {
  const S = ch.startSec ?? 0;
  const E = ch.endSec ?? S + (ch.durationSec || ch.estimatedSpeakSec || 5);
  const clampedT = Math.max(S, Math.min(E, t));
  const adj = autoPaceEnabled ? ch.speedAdjustment : null;

  if (adj && adj.freezeHoldSec) {
    const freezeTotal = adj.freezeHoldSec;
    const freezeElapsed = freezeState
      ? Math.max(0, freezeState.totalSec - freezeRemaining)
      : freezeDoneFor.has(ch.id)
        ? freezeTotal
        : 0;
    const total = (E - S) / baseSpeed + freezeTotal;
    const elapsed = (clampedT - S) / baseSpeed + freezeElapsed;
    return { elapsed, total, remaining: Math.max(0, total - elapsed) };
  }

  if (adj && adj.rangeStartSec != null && adj.rangeEndSec != null && adj.recommendedSpeed) {
    const A = Math.max(S, Math.min(E, adj.rangeStartSec));
    const B = Math.max(A, Math.min(E, adj.rangeEndSec));
    const R = Math.max(0.25, Math.min(4.0, adj.recommendedSpeed));
    const spanTime = (from: number, to: number) => {
      if (to <= from) return 0;
      const before = Math.max(0, Math.min(to, A) - from) / baseSpeed;
      const inside = Math.max(0, Math.min(to, B) - Math.max(from, A)) / (R * baseSpeed);
      const after = Math.max(0, to - Math.max(from, B)) / baseSpeed;
      return before + inside + after;
    };
    const total = spanTime(S, E);
    const elapsed = spanTime(S, clampedT);
    return { elapsed, total, remaining: Math.max(0, total - elapsed) };
  }

  const total = Math.max(0.1, (E - S) / baseSpeed);
  const elapsed = (clampedT - S) / baseSpeed;
  return { elapsed, total, remaining: Math.max(0, total - elapsed) };
}

export function App() {
  const store = useStudioStore();
  const {
    activeProject,
    activeChapterIdx,
    takesByChapter,
    locale,
    zenMode,
    autoPaceEnabled,
    countdownEnabled,
    loopChapter,
    baseSpeed,
    syncedRecordPlay,
    scriptPacingMode,
    scriptWpm,
    speechLang,
    autoAdvanceOnStop,
    micConfig,
    announcement,
    init,
    syncColorSchemeFromStorage,
    setActiveChapterIdx,
    updateActiveProject,
    selectProject,
    setVideoSource,
    addTake,
    setLoopChapter,
    toggleZenMode,
    setFontSize,
    announce,
  } = store;

  const t = TRANSLATIONS[locale];
  const activeChapter = activeProject.chapters[activeChapterIdx];

  // Video refs & live state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const freezeStateRef = useRef<FreezeState | null>(null);
  const freezeDoneRef = useRef<Set<string>>(new Set());
  const countdownTimerRef = useRef<number | null>(null);

  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [videoTimeSec, setVideoTimeSec] = useState(0);
  const [videoDurationSec, setVideoDurationSec] = useState(activeProject.totalDurationSec || 0);
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [autoPaceOverlay, setAutoPaceOverlay] = useState<AutoPaceOverlayState>({
    visible: false,
    kind: 'slow',
    text: '',
  });

  // Script-Only pacing & speech state
  const [isWpmPlaying, setIsWpmPlaying] = useState(false);
  const [wpmElapsedSec, setWpmElapsedSec] = useState(0);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceWordIndex, setVoiceWordIndex] = useState<number>(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const speechTrackerRef = useRef<SpeechTracker | null>(null);
  const voiceWordIndexRef = useRef(0);

  // Recorder & VU meter state
  const recorderRef = useRef<StudioRecorder | null>(null);
  const recStartPerfRef = useRef<number>(0);
  const recChapterIdRef = useRef<string>('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingElapsedSec, setRecordingElapsedSec] = useState(0);
  const [vuPercent, setVuPercent] = useState(0);
  const [vuClipped, setVuClipped] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);

  // Drag-and-drop overlay state
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);

  // Parsed words for active chapter (used by Voice Tracking matcher)
  const parsedActiveScript = useMemo(
    () => parseVoiceoverScript(activeChapter?.voiceoverText || ''),
    [activeChapter?.voiceoverText],
  );
  const parsedScriptRef = useRef(parsedActiveScript);
  parsedScriptRef.current = parsedActiveScript;

  // Initialize IndexedDB & cross-tab color scheme listener
  useEffect(() => {
    void init();
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'kvc-color-scheme') syncColorSchemeFromStorage();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [init, syncColorSchemeFromStorage]);

  // Sync document title and language
  useEffect(() => {
    document.title = `${activeProject.name} · KandoVoiceCue`;
    document.documentElement.lang = locale;
  }, [activeProject.name, locale]);

  // Reset per-chapter timers & voice cursor when switching chapters or mode
  useEffect(() => {
    setWpmElapsedSec(0);
    setIsWpmPlaying(false);
    voiceWordIndexRef.current = 0;
    setVoiceWordIndex(0);
  }, [activeChapter?.id, activeProject.id, activeProject.mode]);

  // Reset video duration on project change
  useEffect(() => {
    freezeStateRef.current = null;
    freezeDoneRef.current.clear();
    setVideoDurationSec(activeProject.totalDurationSec || 0);
  }, [activeProject.id, activeProject.totalDurationSec]);

  // SpeechTracker lifecycle
  useEffect(() => {
    const tracker = new SpeechTracker({
      onTranscript: (chunk) => {
        const words = parsedScriptRef.current.words;
        const nextIdx = advanceWordIndexFromTranscript(
          chunk,
          words,
          voiceWordIndexRef.current,
          8,
        );
        if (nextIdx !== voiceWordIndexRef.current) {
          voiceWordIndexRef.current = nextIdx;
          setVoiceWordIndex(nextIdx);
        }
      },
      onStateChange: (listening) => {
        setIsVoiceListening(listening);
      },
      onError: (code) => {
        if (code !== 'no-speech' && code !== 'aborted') {
          setVoiceError(code);
        }
      },
    });
    speechTrackerRef.current = tracker;
    return () => {
      tracker.stop();
      speechTrackerRef.current = null;
    };
  }, []);

  // Update speech language if already listening
  useEffect(() => {
    speechTrackerRef.current?.setLanguage(speechLang);
  }, [speechLang]);

  // Stop voice tracking if leaving Script-Only voice mode
  useEffect(() => {
    if (activeProject.mode !== 'script' || scriptPacingMode !== 'voice') {
      speechTrackerRef.current?.stop();
    }
  }, [activeProject.mode, scriptPacingMode]);

  const cancelCountdown = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdownValue(null);
  }, []);

  const startVideoPlaybackWithCountdown = useCallback(
    (onStarted?: () => void) => {
      const video = videoRef.current;
      freezeStateRef.current = null;
      setAutoPaceOverlay({ visible: false, kind: 'slow', text: '' });

      if (!countdownEnabled) {
        if (video) {
          video.playbackRate = baseSpeed;
          void video.play().catch(() => {});
        }
        setIsVideoPlaying(true);
        onStarted?.();
        return;
      }

      cancelCountdown();
      let count = 3;
      setCountdownValue(count);
      countdownTimerRef.current = window.setInterval(() => {
        count -= 1;
        if (count <= 0) {
          cancelCountdown();
          if (video) {
            video.playbackRate = baseSpeed;
            void video.play().catch(() => {});
          }
          setIsVideoPlaying(true);
          onStarted?.();
        } else {
          setCountdownValue(count);
        }
      }, 650);
    },
    [baseSpeed, cancelCountdown, countdownEnabled],
  );

  const toggleVideoPlayPause = useCallback(() => {
    const video = videoRef.current;
    if (countdownTimerRef.current !== null) {
      cancelCountdown();
      setIsVideoPlaying(false);
      return;
    }
    if (freezeStateRef.current) {
      freezeStateRef.current = null;
      setAutoPaceOverlay({ visible: false, kind: 'slow', text: '' });
      video?.pause();
      setIsVideoPlaying(false);
      return;
    }
    if (!video || video.paused) {
      startVideoPlaybackWithCountdown();
    } else {
      video.pause();
      setIsVideoPlaying(false);
    }
  }, [cancelCountdown, startVideoPlaybackWithCountdown]);

  const jumpToChapter = useCallback(
    (idx: number, autoPlay = false) => {
      const clamped = Math.max(0, Math.min(activeProject.chapters.length - 1, idx));
      const ch = activeProject.chapters[clamped];
      if (!ch) return;

      cancelCountdown();
      freezeStateRef.current = null;
      freezeDoneRef.current.delete(ch.id);
      setAutoPaceOverlay({ visible: false, kind: 'slow', text: '' });

      if (activeProject.mode === 'video') {
        const start = ch.startSec ?? 0;
        if (videoRef.current) {
          videoRef.current.currentTime = start;
        }
        setVideoTimeSec(start);
        setActiveChapterIdx(clamped);
        if (autoPlay) startVideoPlaybackWithCountdown();
      } else {
        setActiveChapterIdx(clamped);
        setWpmElapsedSec(0);
        voiceWordIndexRef.current = 0;
        setVoiceWordIndex(0);
      }
    },
    [
      activeProject.chapters,
      activeProject.mode,
      cancelCountdown,
      setActiveChapterIdx,
      startVideoPlaybackWithCountdown,
    ],
  );

  // Sync video element listeners
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => setIsVideoPlaying(true);
    const onPause = () => {
      if (!freezeStateRef.current) setIsVideoPlaying(false);
    };
    const onEnded = () => {
      freezeStateRef.current = null;
      setAutoPaceOverlay({ visible: false, kind: 'slow', text: '' });
      setIsVideoPlaying(false);
    };
    const onLoadedMetadata = () => {
      setVideoError(null);
      if (isFinite(video.duration) && video.duration > 0) {
        setVideoDurationSec(video.duration);
      }
    };
    const onError = () => {
      if (video.getAttribute('src')) {
        setVideoError('Could not load local video. Drop an .mp4 / .webm file to sync.');
      }
    };
    const onSeeked = () => {
      freezeStateRef.current = null;
      setAutoPaceOverlay({ visible: false, kind: 'slow', text: '' });
      setVideoTimeSec(video.currentTime);
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('error', onError);
    video.addEventListener('seeked', onSeeked);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('error', onError);
      video.removeEventListener('seeked', onSeeked);
    };
  }, [activeProject.mode]);

  // Apply baseSpeed immediately when changed
  useEffect(() => {
    if (videoRef.current && !freezeStateRef.current) {
      videoRef.current.playbackRate = baseSpeed;
    }
  }, [baseSpeed]);

  // Recording toggle (supports Synced Rec+Play in Video Mode & Auto-Advance in Script Mode)
  const startActualRecording = useCallback(async () => {
    setRecError(null);
    const ch = activeProject.chapters[activeChapterIdx];
    if (!ch) return;

    try {
      if (!recorderRef.current) recorderRef.current = new StudioRecorder();
      await recorderRef.current.start(micConfig);
      recStartPerfRef.current = performance.now();
      recChapterIdRef.current = ch.id;
      setIsRecording(true);
      setRecordingElapsedSec(0);
      announce(`Recording started for ${ch.title}`);

      if (activeProject.mode === 'script' && scriptPacingMode === 'voice' && isSpeechRecognitionSupported()) {
        setVoiceError(null);
        speechTrackerRef.current?.start(speechLang);
      } else if (activeProject.mode === 'script' && scriptPacingMode === 'wpm') {
        setIsWpmPlaying(true);
      }
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Failed to access microphone.');
    }
  }, [
    activeChapterIdx,
    activeProject.chapters,
    activeProject.mode,
    announce,
    micConfig,
    scriptPacingMode,
    speechLang,
  ]);

  const stopActualRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder || !recorder.isRecording()) return;

    if (activeProject.mode === 'video' && syncedRecordPlay) {
      videoRef.current?.pause();
      freezeStateRef.current = null;
      setIsVideoPlaying(false);
    }

    if (activeProject.mode === 'script') {
      setIsWpmPlaying(false);
      speechTrackerRef.current?.stop();
    }

    setIsRecording(false);
    setVuPercent(0);
    setVuClipped(false);

    const result = await recorder.stop();
    if (!result) return;

    const chId = recChapterIdRef.current || activeChapter?.id;
    if (!chId) return;

    const existing = takesByChapter[chId] || [];
    const maxNum = existing.reduce((m, tk) => Math.max(m, tk.takeNumber), 0);

    const newTake: TakeRecord = {
      id: `take_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      projectId: activeProject.id,
      chapterId: chId,
      takeNumber: maxNum + 1,
      mimeType: result.mimeType,
      blob: result.blob,
      durationSec: result.durationSec,
      sampleRate: result.sampleRate,
      waveformPeaks: result.waveformPeaks,
      approved: true,
      createdAt: Date.now(),
    };

    await addTake(newTake);
    announce(`Saved Take ${newTake.takeNumber} (${newTake.durationSec.toFixed(1)}s)`);

    if (
      activeProject.mode === 'script' &&
      autoAdvanceOnStop &&
      activeChapterIdx < activeProject.chapters.length - 1
    ) {
      jumpToChapter(activeChapterIdx + 1, false);
    }
  }, [
    activeChapter?.id,
    activeChapterIdx,
    activeProject.chapters.length,
    activeProject.id,
    activeProject.mode,
    addTake,
    announce,
    autoAdvanceOnStop,
    jumpToChapter,
    syncedRecordPlay,
    takesByChapter,
  ]);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      void stopActualRecording();
      return;
    }

    if (activeProject.mode === 'video' && syncedRecordPlay && videoRef.current?.src) {
      startVideoPlaybackWithCountdown(() => {
        void startActualRecording();
      });
      return;
    }

    void startActualRecording();
  }, [
    activeProject.mode,
    isRecording,
    startActualRecording,
    startVideoPlaybackWithCountdown,
    stopActualRecording,
    syncedRecordPlay,
  ]);

  // Unified Animation Frame Loop: Video Auto-Pace + WPM Auto-Scroll + Live VU Meter
  const [livePacingMetrics, setLivePacingMetrics] = useState({
    norm: 0,
    elapsed: 0,
    total: 10,
    remaining: 10,
  });

  useEffect(() => {
    let rafId = 0;
    let lastPerf = performance.now();

    const frame = (nowPerf: number) => {
      const dtSec = Math.min(0.25, Math.max(0, (nowPerf - lastPerf) / 1000));
      lastPerf = nowPerf;

      // 1. Live VU meter + recording timer
      if (recorderRef.current?.isRecording()) {
        const { percent, clipped } = recorderRef.current.getPeakLevel();
        setVuPercent(percent);
        setVuClipped(clipped);
        setRecordingElapsedSec((nowPerf - recStartPerfRef.current) / 1000);
      }

      // 2. Video-Synced Auto-Pace & Freeze-Frame Engine
      if (activeProject.mode === 'video') {
        const video = videoRef.current;
        const curT = video ? video.currentTime || 0 : videoTimeSec;
        setVideoTimeSec(curT);

        // Find matching chapter by timestamp
        const chapters = activeProject.chapters;
        let matchedIdx = activeChapterIdx;
        if (video && !video.paused) {
          for (let i = 0; i < chapters.length; i++) {
            const end = chapters[i].endSec ?? 999999;
            if (curT < end - 0.05 || i === chapters.length - 1) {
              matchedIdx = i;
              break;
            }
          }
          if (matchedIdx !== activeChapterIdx) {
            setActiveChapterIdx(matchedIdx);
          }
        }

        const ch = chapters[matchedIdx];
        if (ch) {
          let freezeRem = 0;
          const adj = ch.speedAdjustment;

          if (freezeStateRef.current) {
            freezeRem = (freezeStateRef.current.endAtPerfMs - nowPerf) / 1000;
            if (freezeRem <= 0) {
              freezeStateRef.current = null;
              setAutoPaceOverlay({ visible: false, kind: 'slow', text: '' });
              if (video) {
                video.playbackRate = baseSpeed;
                void video.play().catch(() => {});
              }
            } else {
              setAutoPaceOverlay({
                visible: true,
                kind: 'freeze',
                text: `⏸ ${t.freezeHoldBadge} · ${freezeRem.toFixed(1)}s`,
              });
            }
          } else if (autoPaceEnabled && adj && video && !video.paused) {
            if (
              adj.freezeHoldSec &&
              adj.freezeHoldAtSec != null &&
              !freezeDoneRef.current.has(ch.id) &&
              curT >= adj.freezeHoldAtSec &&
              curT <= adj.freezeHoldAtSec + 0.6
            ) {
              freezeDoneRef.current.add(ch.id);
              video.pause();
              freezeStateRef.current = {
                chapterId: ch.id,
                totalSec: adj.freezeHoldSec,
                endAtPerfMs: nowPerf + adj.freezeHoldSec * 1000,
              };
              freezeRem = adj.freezeHoldSec;
              setAutoPaceOverlay({
                visible: true,
                kind: 'freeze',
                text: `⏸ ${t.freezeHoldBadge} · ${adj.freezeHoldSec.toFixed(1)}s`,
              });
            } else if (
              !adj.freezeHoldSec &&
              adj.rangeStartSec != null &&
              adj.rangeEndSec != null &&
              adj.recommendedSpeed &&
              curT >= adj.rangeStartSec &&
              curT <= adj.rangeEndSec
            ) {
              const targetRate = Math.max(0.25, Math.min(4.0, adj.recommendedSpeed * baseSpeed));
              if (Math.abs(video.playbackRate - targetRate) > 0.01) {
                video.playbackRate = targetRate;
              }
              const isFast = adj.action === 'speed_up_or_trim';
              setAutoPaceOverlay({
                visible: true,
                kind: isFast ? 'fast' : 'slow',
                text: isFast
                  ? `⚡ ${t.autoFastBadge} ${adj.recommendedSpeed}x (${adj.rangeLabel || ''})`
                  : `🐢 ${t.autoSlowBadge} ${adj.recommendedSpeed}x (${adj.rangeLabel || ''})`,
              });
            } else {
              if (Math.abs(video.playbackRate - baseSpeed) > 0.01) {
                video.playbackRate = baseSpeed;
              }
              setAutoPaceOverlay((prev) =>
                prev.visible ? { visible: false, kind: 'slow', text: '' } : prev,
              );
            }
          } else if (video && !freezeStateRef.current) {
            if (Math.abs(video.playbackRate - baseSpeed) > 0.01) {
              video.playbackRate = baseSpeed;
            }
            setAutoPaceOverlay((prev) =>
              prev.visible ? { visible: false, kind: 'slow', text: '' } : prev,
            );
          }

          // Chapter Loop check
          const chEnd = ch.endSec ?? 999999;
          if (loopChapter && video && !video.paused && !freezeStateRef.current && curT >= chEnd - 0.08) {
            freezeDoneRef.current.delete(ch.id);
            video.currentTime = ch.startSec ?? 0;
          }

          const { elapsed, total, remaining } = computeVideoChapterPacing(
            ch,
            curT,
            baseSpeed,
            autoPaceEnabled,
            freezeStateRef.current,
            freezeRem,
            freezeDoneRef.current,
          );
          const norm = total > 0 ? Math.max(0, Math.min(1, elapsed / total)) : 0;
          setLivePacingMetrics({ norm, elapsed, total, remaining });
        }
      } else {
        // 3. Script-Only WPM Auto-Scroll timer
        const wordsCount = parsedScriptRef.current.wordCount;
        const totalEst = Math.max(1, (wordsCount / Math.max(90, scriptWpm)) * 60);

        if (isWpmPlaying) {
          setWpmElapsedSec((prev) => {
            const next = prev + dtSec;
            if (next >= totalEst) {
              if (loopChapter) return 0;
              setIsWpmPlaying(false);
              return totalEst;
            }
            return next;
          });
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [
    activeChapterIdx,
    activeProject.chapters,
    activeProject.mode,
    autoPaceEnabled,
    baseSpeed,
    isWpmPlaying,
    loopChapter,
    scriptWpm,
    setActiveChapterIdx,
    t.autoFastBadge,
    t.autoSlowBadge,
    t.freezeHoldBadge,
    videoTimeSec,
  ]);

  // Compute Script-Only display metrics
  const scriptMetrics = useMemo(() => {
    const wordsCount = parsedActiveScript.wordCount;
    const total = Math.max(1, (wordsCount / Math.max(90, scriptWpm)) * 60);
    if (scriptPacingMode === 'voice' && isSpeechRecognitionSupported()) {
      const norm = wordsCount > 0 ? Math.min(1, voiceWordIndex / wordsCount) : 0;
      const elapsed = norm * total;
      return { norm, elapsed, total, remaining: Math.max(0, total - elapsed) };
    }
    const norm = Math.max(0, Math.min(1, wpmElapsedSec / total));
    return {
      norm,
      elapsed: wpmElapsedSec,
      total,
      remaining: Math.max(0, total - wpmElapsedSec),
    };
  }, [parsedActiveScript.wordCount, scriptPacingMode, scriptWpm, voiceWordIndex, wpmElapsedSec]);

  // File import handler (JSON, Markdown, or local Video)
  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const arr = Array.from(files);
      for (const file of arr) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.json')) {
          try {
            const text = await file.text();
            const proj = parseJsonToProject(text, file.name);
            await updateActiveProject(proj);
            await selectProject(proj);
            announce(`Imported JSON project: ${proj.name}`);
          } catch (err) {
            announce(`JSON error: ${err instanceof Error ? err.message : 'invalid'}`);
          }
        } else if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
          try {
            const text = await file.text();
            const proj = parseMarkdownToProject(text, {
              projectName: file.name.replace(/\.(md|markdown|txt)$/i, ''),
              wpm: scriptWpm,
            });
            await updateActiveProject(proj);
            await selectProject(proj);
            announce(`Imported Markdown script: ${proj.name}`);
          } catch (err) {
            announce(`Markdown error: ${err instanceof Error ? err.message : 'invalid'}`);
          }
        } else if (file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(lower)) {
          const url = URL.createObjectURL(file);
          setVideoError(null);
          setVideoSource(url, file.name);
          if (activeProject.mode !== 'video') {
            await updateActiveProject({ ...activeProject, mode: 'video', updatedAt: Date.now() });
          }
          announce(`Loaded local video: ${file.name}`);
        }
      }
    },
    [activeProject, announce, scriptWpm, selectProject, setVideoSource, updateActiveProject],
  );

  // Global drag-and-drop listeners
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current += 1;
      setDragActive(true);
    };
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDragLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragActive(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragActive(false);
      if (e.dataTransfer?.files?.length) {
        void handleImportFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleImportFiles]);

  // Layout-independent keyboard shortcuts via KeyboardEvent.code (works on EN & UK layouts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          if (activeProject.mode === 'video') {
            toggleVideoPlayPause();
          } else if (scriptPacingMode === 'self') {
            toggleRecording();
          } else if (scriptPacingMode === 'voice' && isSpeechRecognitionSupported()) {
            if (isVoiceListening) {
              speechTrackerRef.current?.stop();
            } else {
              setVoiceError(null);
              speechTrackerRef.current?.start(speechLang);
            }
          } else {
            setIsWpmPlaying((v) => !v);
          }
          break;

        case 'KeyM':
          e.preventDefault();
          toggleRecording();
          break;

        case 'KeyR':
          e.preventDefault();
          jumpToChapter(activeChapterIdx, activeProject.mode === 'video' && isVideoPlaying);
          break;

        case 'ArrowUp':
        case 'BracketLeft':
          e.preventDefault();
          jumpToChapter(activeChapterIdx - 1, false);
          break;

        case 'ArrowDown':
        case 'BracketRight':
          e.preventDefault();
          jumpToChapter(activeChapterIdx + 1, false);
          break;

        case 'ArrowLeft':
          if (activeProject.mode === 'video' && videoRef.current) {
            e.preventDefault();
            videoRef.current.currentTime = Math.max(0, (videoRef.current.currentTime || 0) - 3);
          }
          break;

        case 'ArrowRight':
          if (activeProject.mode === 'video' && videoRef.current) {
            e.preventDefault();
            const maxDur = videoRef.current.duration || videoDurationSec || 9999;
            videoRef.current.currentTime = Math.min(maxDur, (videoRef.current.currentTime || 0) + 3);
          }
          break;

        case 'KeyL':
          e.preventDefault();
          setLoopChapter(!loopChapter);
          break;

        case 'KeyF':
          e.preventDefault();
          toggleZenMode();
          break;

        case 'Equal':
        case 'NumpadAdd':
          e.preventDefault();
          setFontSize(useStudioStore.getState().fontSize + 2);
          break;

        case 'Minus':
        case 'NumpadSubtract':
          e.preventDefault();
          setFontSize(useStudioStore.getState().fontSize - 2);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeChapterIdx,
    activeProject.mode,
    isVideoPlaying,
    isVoiceListening,
    jumpToChapter,
    loopChapter,
    scriptPacingMode,
    setFontSize,
    setLoopChapter,
    speechLang,
    toggleRecording,
    toggleVideoPlayPause,
    toggleZenMode,
    videoDurationSec,
  ]);

  const metrics = activeProject.mode === 'video' ? livePacingMetrics : scriptMetrics;
  const activeWordIdxForStage =
    activeProject.mode === 'script' &&
    scriptPacingMode === 'voice' &&
    isSpeechRecognitionSupported()
      ? voiceWordIndex
      : null;

  return (
    <div className="kvc-shell">
      <a href="#teleprompter-stage" className="skip-link visually-hidden">
        {t.skipToPrompter}
      </a>

      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>

      {dragActive && (
        <div
          className="pointer-events-none fixed inset-0 z-50 grid place-items-center text-center text-lg font-bold text-white"
          style={{
            background: 'rgba(11, 14, 20, 0.86)',
            border: '4px dashed var(--accent)',
          }}
        >
          {t.dropOverlay}
        </div>
      )}

      <Topbar onImportFiles={(files) => void handleImportFiles(files)} />

      <main
        className={`kvc-workspace ${
          activeProject.mode === 'script' ? 'kvc-script-mode' : ''
        } ${zenMode ? 'kvc-zen' : ''}`}
      >
        {/* Left Studio Column */}
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          {activeProject.mode === 'video' ? (
            <VideoStage
              videoRef={videoRef}
              isPlaying={isVideoPlaying}
              currentTimeSec={videoTimeSec}
              totalDurationSec={videoDurationSec}
              countdownValue={countdownValue}
              autoPaceOverlay={autoPaceOverlay}
              videoError={videoError}
              onTogglePlay={toggleVideoPlayPause}
              onPrevChapter={() => jumpToChapter(activeChapterIdx - 1, false)}
              onRestartChapter={() => jumpToChapter(activeChapterIdx, isVideoPlaying)}
              onNextChapter={() => jumpToChapter(activeChapterIdx + 1, false)}
              onSeekRelative={(delta) => {
                if (!videoRef.current) return;
                const maxDur = videoRef.current.duration || videoDurationSec || 9999;
                videoRef.current.currentTime = Math.max(
                  0,
                  Math.min(maxDur, (videoRef.current.currentTime || 0) + delta),
                );
              }}
              onSeekAbsolute={(sec) => {
                if (videoRef.current) videoRef.current.currentTime = sec;
                setVideoTimeSec(sec);
              }}
              onPickVideoFile={(file) => void handleImportFiles([file])}
            />
          ) : (
            <ScriptControlPanel
              isWpmPlaying={isWpmPlaying}
              isVoiceListening={isVoiceListening}
              voiceError={voiceError}
              onToggleWpmPlay={() => setIsWpmPlaying((v) => !v)}
              onToggleVoiceTracking={() => {
                if (isVoiceListening) {
                  speechTrackerRef.current?.stop();
                } else {
                  setVoiceError(null);
                  speechTrackerRef.current?.start(speechLang);
                }
              }}
              onRestartPart={() => jumpToChapter(activeChapterIdx, false)}
              onPrevPart={() => jumpToChapter(activeChapterIdx - 1, false)}
              onNextPart={() => jumpToChapter(activeChapterIdx + 1, false)}
            />
          )}

          <TakeManager
            isRecording={isRecording}
            recordingElapsedSec={recordingElapsedSec}
            vuPercent={vuPercent}
            vuClipped={vuClipped}
            recError={recError}
            onToggleRecord={toggleRecording}
          />

          <ChapterSidebar onSelectChapter={(idx) => jumpToChapter(idx, false)} />
        </div>

        {/* Right Teleprompter Stage */}
        <PrompterStage
          chapterProgressNorm={metrics.norm}
          elapsedSec={metrics.elapsed}
          totalEffectiveSec={metrics.total}
          remainingSec={metrics.remaining}
          activeWordIndex={activeWordIdxForStage}
          isTrackingActive={
            activeProject.mode === 'video'
              ? isVideoPlaying
              : isWpmPlaying || isVoiceListening
          }
          onWordClick={
            activeProject.mode === 'script'
              ? (wordIdx) => {
                  voiceWordIndexRef.current = wordIdx;
                  setVoiceWordIndex(wordIdx);
                  const count = parsedActiveScript.wordCount || 1;
                  const totalEst = Math.max(1, (count / Math.max(90, scriptWpm)) * 60);
                  setWpmElapsedSec((wordIdx / count) * totalEst);
                }
              : undefined
          }
        />
      </main>

      {/* Native <dialog> Modals */}
      <FilterRackModal />
      <ScriptEditorModal />
      <ExportModal />
      <ShortcutsModal />
    </div>
  );
}

export default App;

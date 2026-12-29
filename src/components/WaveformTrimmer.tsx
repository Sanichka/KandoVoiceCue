import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Wand2 } from 'lucide-react';
import { resolveTakeTrimBounds } from '@/audio/autoTrim';
import { useStudioStore } from '@/store/useStudioStore';

interface WaveformTrimmerProps {
  peaks: number[];
  durationSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
  active: boolean;
  onChangeTrim: (startSec: number, endSec: number) => void;
  onAutoTrim: () => void;
  onResetTrim: () => void;
  labels: {
    trimStart: string;
    trimEnd: string;
    autoTrim: string;
    resetTrim: string;
  };
}

export function WaveformTrimmer({
  peaks,
  durationSec,
  trimStartSec,
  trimEndSec,
  active,
  onChangeTrim,
  onAutoTrim,
  onResetTrim,
  labels,
}: WaveformTrimmerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | null>(null);
  const resolvedTheme = useStudioStore((s) => s.resolvedTheme);

  const safeDur = Math.max(0.1, durationSec);
  const bounds = resolveTakeTrimBounds(safeDur, trimStartSec, trimEndSec);
  const startRatio = bounds.trimStartSec / safeDur;
  const endRatio = bounds.trimEndSec / safeDur;
  const trimmedDur = Math.max(0.05, bounds.trimEndSec - bounds.trimStartSec);
  const isTrimmed = bounds.trimStartSec > 0.01 || bounds.trimEndSec < safeDur - 0.01;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = peaks.length > 0 ? peaks : Array(48).fill(0.15);
    const gap = 1.5;
    const barW = Math.max(1.5, (w - gap * (bars.length - 1)) / bars.length);
    const isLight = resolvedTheme === 'light';
    const activeColor = active
      ? isLight
        ? '#2563eb'
        : '#60a5fa'
      : isLight
        ? '#475569'
        : '#cbd5e1';
    const mutedColor = isLight ? '#94a3b8' : '#475569';

    bars.forEach((p, idx) => {
      const ratio = (idx + 0.5) / bars.length;
      const inBounds = ratio >= startRatio && ratio <= endRatio;
      const barH = Math.max(3, Math.round(p * (h - 6)));
      const x = idx * (barW + gap);
      const y = (h - barH) / 2;
      ctx.fillStyle = inBounds ? activeColor : mutedColor;
      ctx.globalAlpha = inBounds ? 0.95 : 0.4;
      ctx.fillRect(x, y, barW, barH);
    });

    ctx.globalAlpha = 1;

    // Subtle dimmed trimmed regions
    ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(0, 0, 0, 0.34)';
    if (startRatio > 0) ctx.fillRect(0, 0, Math.round(startRatio * w), h);
    if (endRatio < 1) {
      const xEnd = Math.round(endRatio * w);
      ctx.fillRect(xEnd, 0, w - xEnd, h);
    }
  }, [peaks, active, startRatio, endRatio, resolvedTheme]);

  const ratioFromClientX = (clientX: number): number => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const updateHandleFromClientX = (handle: 'start' | 'end', clientX: number) => {
    const sec = ratioFromClientX(clientX) * safeDur;
    if (handle === 'start') {
      const clamped = Math.max(0, Math.min(bounds.trimEndSec - 0.1, sec));
      onChangeTrim(Number(clamped.toFixed(3)), bounds.trimEndSec);
    } else {
      const clamped = Math.min(safeDur, Math.max(bounds.trimStartSec + 0.1, sec));
      onChangeTrim(bounds.trimStartSec, Number(clamped.toFixed(3)));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = ratioFromClientX(e.clientX);
    const distStart = Math.abs(ratio - startRatio);
    const distEnd = Math.abs(ratio - endRatio);
    const chosen: 'start' | 'end' = distStart <= distEnd ? 'start' : 'end';
    setDraggingHandle(chosen);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateHandleFromClientX(chosen, e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingHandle) return;
    updateHandleFromClientX(draggingHandle, e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingHandle) return;
    setDraggingHandle(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleSliderKeyDown = (handle: 'start' | 'end', e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.25 : 0.05;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (handle === 'start') {
        onChangeTrim(Number(Math.max(0, bounds.trimStartSec - step).toFixed(3)), bounds.trimEndSec);
      } else {
        onChangeTrim(
          bounds.trimStartSec,
          Number(Math.max(bounds.trimStartSec + 0.1, bounds.trimEndSec - step).toFixed(3)),
        );
      }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (handle === 'start') {
        onChangeTrim(
          Number(Math.min(bounds.trimEndSec - 0.1, bounds.trimStartSec + step).toFixed(3)),
          bounds.trimEndSec,
        );
      } else {
        onChangeTrim(
          bounds.trimStartSec,
          Number(Math.min(safeDur, bounds.trimEndSec + step).toFixed(3)),
        );
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (handle === 'start') onChangeTrim(0, bounds.trimEndSec);
    } else if (e.key === 'End') {
      e.preventDefault();
      if (handle === 'end') onChangeTrim(bounds.trimStartSec, safeDur);
    }
  };

  return (
    <div className="flex flex-col gap-1" data-waveform-trimmer="true">
      <div
        ref={containerRef}
        className="relative h-8 w-full cursor-ew-resize select-none overflow-hidden rounded"
        style={{
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          touchAction: 'pan-y',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <canvas
          ref={canvasRef}
          width={240}
          height={32}
          className="block h-full w-full"
          aria-hidden="true"
        />

        {/* Start Trim Handle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={labels.trimStart}
          aria-valuemin={0}
          aria-valuemax={Number(Math.max(0, bounds.trimEndSec - 0.1).toFixed(2))}
          aria-valuenow={Number(bounds.trimStartSec.toFixed(2))}
          aria-valuetext={`${bounds.trimStartSec.toFixed(2)}s`}
          onKeyDown={(e) => handleSliderKeyDown('start', e)}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDraggingHandle('start');
            containerRef.current?.setPointerCapture(e.pointerId);
          }}
          className="absolute top-0 bottom-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize"
          style={{
            left: `${startRatio * 100}%`,
            background: 'var(--accent)',
            boxShadow: '0 0 0 1px var(--bg)',
          }}
        />

        {/* End Trim Handle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={labels.trimEnd}
          aria-valuemin={Number(Math.min(safeDur, bounds.trimStartSec + 0.1).toFixed(2))}
          aria-valuemax={Number(safeDur.toFixed(2))}
          aria-valuenow={Number(bounds.trimEndSec.toFixed(2))}
          aria-valuetext={`${bounds.trimEndSec.toFixed(2)}s`}
          onKeyDown={(e) => handleSliderKeyDown('end', e)}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDraggingHandle('end');
            containerRef.current?.setPointerCapture(e.pointerId);
          }}
          className="absolute top-0 bottom-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize"
          style={{
            left: `${endRatio * 100}%`,
            background: 'var(--ok-border)',
            boxShadow: '0 0 0 1px var(--bg)',
          }}
        />
      </div>

      {/* Trim Readout + Auto-trim / Reset buttons */}
      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
        <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {bounds.trimStartSec.toFixed(2)}s–{bounds.trimEndSec.toFixed(2)}s ({trimmedDur.toFixed(2)}s)
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
            }}
            onClick={onAutoTrim}
          >
            <Wand2 size={10} aria-hidden="true" />
            <span>{labels.autoTrim}</span>
          </button>
          {isTrimmed && (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}
              onClick={onResetTrim}
            >
              <RotateCcw size={10} aria-hidden="true" />
              <span>{labels.resetTrim}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

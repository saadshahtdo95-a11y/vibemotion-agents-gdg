import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Check,
  Play,
  Scissors,
  Square,
  X,
} from 'lucide-react';
import {
  formatAudioClock,
  getAudioBuffer,
  parseAudioClockInput,
  slicePeaksForWindow,
} from '../engine/audioEngine';
import { AudioClip } from '../types/motion';

interface SongSectionDrawerProps {
  clip: AudioClip | null;
  totalProjectDurationSeconds: number;
  onUpdateClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onClose: () => void;
}

export const SongSectionDrawer: React.FC<SongSectionDrawerProps> = ({
  clip,
  totalProjectDurationSeconds,
  onUpdateClip,
  onClose,
}) => {
  const waveRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    mode: 'move' | 'left' | 'right';
    startClientX: number;
    origOffset: number;
    origDuration: number;
  } | null>(null);

  const [startInput, setStartInput] = useState('00:00');
  const [lengthInput, setLengthInput] = useState('15.0');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewProgressSec, setPreviewProgressSec] = useState<number | null>(null);

  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const previewGainRef = useRef<GainNode | null>(null);
  const previewRafRef = useRef<number>(0);

  const stopPreview = useCallback(() => {
    if (previewRafRef.current) {
      cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = 0;
    }
    const ctx = previewCtxRef.current;
    const src = previewSrcRef.current;
    const gain = previewGainRef.current;

    if (ctx && gain) {
      try {
        const t = ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
        gain.gain.linearRampToValueAtTime(0.0001, t + 0.02);
      } catch {
        // ignore
      }
    }
    if (src) {
      try {
        src.stop((ctx?.currentTime ?? 0) + 0.025);
      } catch {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
    }
    setTimeout(() => {
      try {
        src?.disconnect();
        gain?.disconnect();
      } catch {
        // ignore
      }
    }, 40);

    previewSrcRef.current = null;
    previewGainRef.current = null;
    setIsPreviewing(false);
    setPreviewProgressSec(null);
  }, []);

  // Sync numeric text inputs whenever clip changes
  useEffect(() => {
    if (!clip) {
      stopPreview();
      return;
    }
    setStartInput(formatAudioClock(clip.sourceOffset, clip.sourceOffset % 1 !== 0));
    setLengthInput(clip.clipDuration.toFixed(1));
  }, [clip?.id, clip?.sourceOffset, clip?.clipDuration, clip, stopPreview]);

  // Cleanup audio context on unmount
  useEffect(() => {
    return () => {
      stopPreview();
      previewCtxRef.current?.close().catch(() => {});
      previewCtxRef.current = null;
    };
  }, [stopPreview]);

  if (!clip) return null;

  const totalDur = Math.max(0.5, clip.sourceTotalDuration);
  const isBeat = clip.sourceType === 'beat';
  const safeOffset = Math.max(0, Math.min(totalDur - 0.25, clip.sourceOffset));
  const visibleSliceDur = isBeat
    ? Math.min(totalDur - safeOffset, Math.max(0.5, Math.min(clip.clipDuration, totalDur)))
    : Math.max(0.5, Math.min(clip.clipDuration, totalDur - safeOffset));

  const commitSlice = (nextOffsetRaw: number, nextDurRaw: number) => {
    const clampedOffset = Math.max(0, Math.min(totalDur - 0.5, +nextOffsetRaw.toFixed(2)));
    const maxDur = isBeat
      ? Math.max(totalProjectDurationSeconds * 1.5, 180)
      : Math.max(0.5, totalDur - clampedOffset);
    const clampedDur = Math.max(0.5, Math.min(maxDur, +nextDurRaw.toFixed(2)));

    const nextPeaks = slicePeaksForWindow(
      clip.fullSourcePeaks,
      clampedOffset,
      clampedDur,
      totalDur,
      clip.sourceType,
      96
    );

    onUpdateClip(clip.id, {
      sourceOffset: clampedOffset,
      clipDuration: clampedDur,
      peaks: nextPeaks,
    });
  };

  const handleTogglePreview = async () => {
    if (isPreviewing) {
      stopPreview();
      return;
    }

    const buffer = getAudioBuffer(clip.sourceBufferId);
    if (!buffer) return;

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return;

    if (!previewCtxRef.current || previewCtxRef.current.state === 'closed') {
      previewCtxRef.current = new AudioCtxCtor();
    }
    const ctx = previewCtxRef.current;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = isBeat;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const playDur = Math.max(0.25, clip.clipDuration);
    const targetVol = Math.max(0.1, Math.min(1.5, clip.volume));

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(targetVol, now + 0.02);
    gain.gain.setValueAtTime(targetVol, now + Math.max(0.03, playDur - 0.025));
    gain.gain.linearRampToValueAtTime(0.0001, now + playDur);

    src.connect(gain);
    gain.connect(ctx.destination);

    const startOffset = isBeat
      ? safeOffset % Math.max(0.1, buffer.duration)
      : Math.min(Math.max(0, buffer.duration - 0.05), safeOffset);

    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
      if (previewSrcRef.current === src) {
        previewSrcRef.current = null;
        previewGainRef.current = null;
        setIsPreviewing(false);
        setPreviewProgressSec(null);
      }
    };

    previewSrcRef.current = src;
    previewGainRef.current = gain;
    setIsPreviewing(true);

    src.start(now, startOffset, playDur + 0.02);

    const wallStart = performance.now();
    const tick = (tNow: number) => {
      const elapsed = (tNow - wallStart) / 1000;
      if (elapsed >= playDur || !previewSrcRef.current) {
        setPreviewProgressSec(null);
        return;
      }
      setPreviewProgressSec(safeOffset + (isBeat ? elapsed % totalDur : elapsed));
      previewRafRef.current = requestAnimationFrame(tick);
    };
    previewRafRef.current = requestAnimationFrame(tick);
  };

  const handleWavePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !waveRef.current) return;
    const rect = waveRef.current.getBoundingClientRect();
    const deltaSec = ((e.clientX - dragRef.current.startClientX) / Math.max(1, rect.width)) * totalDur;
    const { mode, origOffset, origDuration } = dragRef.current;

    if (mode === 'move') {
      const maxStart = Math.max(0, totalDur - Math.min(origDuration, totalDur));
      const nextOffset = Math.max(0, Math.min(maxStart, origOffset + deltaSec));
      commitSlice(nextOffset, origDuration);
    } else if (mode === 'left') {
      const origEnd = Math.min(totalDur, origOffset + origDuration);
      const nextOffset = Math.max(0, Math.min(origEnd - 0.5, origOffset + deltaSec));
      const nextDur = Math.max(0.5, origEnd - nextOffset);
      commitSlice(nextOffset, nextDur);
    } else if (mode === 'right') {
      const maxDur = isBeat ? Math.max(totalDur, totalProjectDurationSeconds) : totalDur - origOffset;
      const nextDur = Math.max(0.5, Math.min(maxDur, origDuration + deltaSec));
      commitSlice(origOffset, nextDur);
    }
  };

  const handleWavePointerUp = () => {
    dragRef.current = null;
  };

  const handleWaveBackgroundDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!waveRef.current) return;
    if (isPreviewing) stopPreview();
    const rect = waveRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const clickedSec = ratio * totalDur;
    const desiredStart = Math.max(
      0,
      Math.min(Math.max(0, totalDur - visibleSliceDur), clickedSec - visibleSliceDur / 2)
    );
    commitSlice(desiredStart, clip.clipDuration);
  };

  const handleApplyStartInput = () => {
    const parsed = parseAudioClockInput(startInput);
    if (parsed === null) {
      setStartInput(formatAudioClock(clip.sourceOffset, clip.sourceOffset % 1 !== 0));
      return;
    }
    if (isPreviewing) stopPreview();
    const maxOffset = Math.max(0, totalDur - 0.5);
    const nextOffset = Math.max(0, Math.min(maxOffset, parsed));
    const adjustedDur = isBeat
      ? clip.clipDuration
      : Math.min(clip.clipDuration, Math.max(0.5, totalDur - nextOffset));
    commitSlice(nextOffset, adjustedDur);
  };

  const handleApplyLengthInput = () => {
    const parsed = parseFloat(lengthInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setLengthInput(clip.clipDuration.toFixed(1));
      return;
    }
    if (isPreviewing) stopPreview();
    commitSlice(clip.sourceOffset, parsed);
  };

  const leftPct = (safeOffset / totalDur) * 100;
  const widthPct = Math.max(1.5, Math.min(100 - leftPct, (visibleSliceDur / totalDur) * 100));
  const previewPct =
    previewProgressSec !== null
      ? Math.max(0, Math.min(100, (previewProgressSec / totalDur) * 100))
      : null;

  const tickCount = Math.min(8, Math.max(4, Math.round(totalDur / 25)));
  const bars = clip.fullSourcePeaks.length > 0 ? clip.fullSourcePeaks : clip.peaks;

  return (
    <div
      onPointerUp={handleWavePointerUp}
      className="bg-[#12141B] border-t border-[#2A2F3D] px-3.5 py-2.5 shrink-0 select-none shadow-[0_-8px_28px_rgba(0,0,0,0.45)] z-30"
    >
      {/* Top Drawer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <AudioWaveform className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white truncate max-w-[220px]">
                Pick Song Section · {clip.name}
              </span>
              <span className="font-mono text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded px-1.5 py-0.5 tabular-nums whitespace-nowrap">
                {formatAudioClock(safeOffset, true)} →{' '}
                {formatAudioClock(Math.min(totalDur, safeOffset + clip.clipDuration), true)}
              </span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums whitespace-nowrap hidden sm:inline">
                Full Track: {formatAudioClock(totalDur, false)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleTogglePreview()}
            className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              isPreviewing
                ? 'bg-rose-500/20 border-rose-500 text-rose-200 hover:bg-rose-500/30'
                : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-400 text-slate-950'
            }`}
          >
            {isPreviewing ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>Stop Preview</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Preview Selected Slice</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="h-7 px-2.5 rounded-md bg-[#6366F1] hover:bg-[#5558E6] text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Done</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            title="Close Song Section Picker"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#191C26] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Full-Song Waveform Bar (0:00 to Full Source Duration) */}
      <div
        ref={waveRef}
        onPointerMove={handleWavePointerMove}
        onPointerDown={handleWaveBackgroundDown}
        className="relative h-16 bg-[#0B0C10] border border-[#1E212B] rounded-lg overflow-hidden cursor-pointer"
        title="Click or drag the highlighted window anywhere inside the full song"
      >
        {/* Full Song Waveform Bars */}
        <div className="absolute inset-0 flex items-center gap-[2px] px-1.5 pointer-events-none">
          {bars.map((pk, idx) => (
            <div
              key={idx}
              style={{ height: `${Math.max(12, Math.round(pk * 78))}%` }}
              className="flex-1 rounded-full bg-slate-600/55"
            />
          ))}
        </div>

        {/* Left Dimmed Unselected Region */}
        <div
          style={{ width: `${leftPct}%` }}
          className="absolute left-0 top-0 bottom-0 bg-[#07080C]/70 pointer-events-none"
        />

        {/* Right Dimmed Unselected Region */}
        <div
          style={{ left: `${leftPct + widthPct}%`, right: 0 }}
          className="absolute top-0 bottom-0 bg-[#07080C]/70 pointer-events-none"
        />

        {/* Highlighted Draggable Selection Window */}
        <div
          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (isPreviewing) stopPreview();
            dragRef.current = {
              mode: 'move',
              startClientX: e.clientX,
              origOffset: safeOffset,
              origDuration: clip.clipDuration,
            };
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
          }}
          className="absolute top-0 bottom-0 bg-emerald-500/20 border-y-2 border-x-2 border-emerald-400 cursor-grab active:cursor-grabbing z-10 flex items-center justify-between"
        >
          {/* Left Handle */}
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              if (isPreviewing) stopPreview();
              dragRef.current = {
                mode: 'left',
                startClientX: e.clientX,
                origOffset: safeOffset,
                origDuration: clip.clipDuration,
              };
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
            }}
            title="Drag left edge to shift Start Inside Song"
            className="w-2.5 h-full bg-emerald-400/90 hover:bg-white cursor-ew-resize flex items-center justify-center shrink-0"
          >
            <div className="w-0.5 h-5 bg-[#0B0C10] rounded-full" />
          </div>

          <span className="px-1.5 py-0.5 rounded bg-[#0B0C10]/85 border border-emerald-500/40 font-mono text-[10px] font-semibold text-emerald-300 pointer-events-none whitespace-nowrap tabular-nums">
            {clip.clipDuration.toFixed(1)}s slice
          </span>

          {/* Right Handle */}
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              if (isPreviewing) stopPreview();
              dragRef.current = {
                mode: 'right',
                startClientX: e.clientX,
                origOffset: safeOffset,
                origDuration: clip.clipDuration,
              };
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
            }}
            title="Drag right edge to resize Clip Length"
            className="w-2.5 h-full bg-emerald-400/90 hover:bg-white cursor-ew-resize flex items-center justify-center shrink-0"
          >
            <div className="w-0.5 h-5 bg-[#0B0C10] rounded-full" />
          </div>
        </div>

        {/* Live Audition Playhead */}
        {previewPct !== null && (
          <div
            style={{ left: `${previewPct}%` }}
            className="absolute top-0 bottom-0 w-0.5 bg-cyan-300 shadow-[0_0_8px_#22D3EE] pointer-events-none z-20"
          />
        )}
      </div>

      {/* Time Ticks under Full-Song Waveform */}
      <div className="relative h-4 mt-0.5 mb-2 flex items-center justify-between text-[9px] font-mono text-slate-500 tabular-nums px-0.5">
        {Array.from({ length: tickCount + 1 }, (_, i) => {
          const sec = (i / tickCount) * totalDur;
          return <span key={i}>{formatAudioClock(sec, false)}</span>;
        })}
      </div>

      {/* Bottom Precision Controls: Start Inside Song, Clip Length, Quick Slice Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-slate-300">
            <Scissors className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="text-slate-400">Start Inside Song:</span>
            <input
              type="text"
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              onBlur={handleApplyStartInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplyStartInput();
              }}
              aria-label="Start Inside Song MM:SS"
              placeholder="01:12"
              className="w-20 bg-[#0B0C10] border border-[#2A2F3D] focus:border-emerald-400 rounded px-2 py-0.5 font-mono text-[11px] text-white focus:outline-none select-text tabular-nums"
            />
          </label>

          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="text-slate-400">Clip Length (s):</span>
            <input
              type="number"
              min={0.5}
              max={isBeat ? 300 : +Math.max(0.5, totalDur - safeOffset).toFixed(1)}
              step={0.5}
              value={lengthInput}
              onChange={(e) => setLengthInput(e.target.value)}
              onBlur={handleApplyLengthInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplyLengthInput();
              }}
              aria-label="Clip Length in Seconds"
              className="w-20 bg-[#0B0C10] border border-[#2A2F3D] focus:border-emerald-400 rounded px-2 py-0.5 font-mono text-[11px] text-white focus:outline-none select-text tabular-nums"
            />
          </label>
        </div>

        {/* Quick Non-Destructive Length Presets */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-slate-500 mr-0.5">Quick Length:</span>
          {[
            {
              label: `Match Video (${totalProjectDurationSeconds.toFixed(1)}s)`,
              dur: totalProjectDurationSeconds,
            },
            { label: '15s', dur: 15 },
            { label: '30s', dur: 30 },
            { label: 'Full Song', dur: totalDur },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                if (isPreviewing) stopPreview();
                const targetDur = isBeat
                  ? preset.dur
                  : Math.min(preset.dur, Math.max(0.5, totalDur - safeOffset));
                commitSlice(safeOffset, targetDur);
              }}
              className="px-2 py-0.5 rounded bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] hover:border-emerald-500/50 text-[10px] font-mono text-slate-300 hover:text-emerald-300 cursor-pointer whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

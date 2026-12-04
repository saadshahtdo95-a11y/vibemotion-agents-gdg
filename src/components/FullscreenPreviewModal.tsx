import React, { useEffect, useRef, useState } from 'react';
import { Captions, Pause, Play, RotateCcw, X } from 'lucide-react';
import { renderSceneAtFrame } from '../engine/canvasRenderer';
import { ASPECT_RATIOS, AspectRatioKey, MotionScene } from '../types/motion';
import { WheelSlider } from './WheelSlider';

interface FullscreenPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenes: MotionScene[];
  activeSceneIndex: number;
  currentFrame: number;
  aspectRatio: AspectRatioKey;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onScrubGlobalFrame: (globalFrame: number) => void;
  onRestart: () => void;
  showCaptions: boolean;
  onToggleCaptions: () => void;
}

function formatCinemaTime(frame: number): string {
  const totalSec = Math.max(0, frame) / 30;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((totalSec % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const FullscreenPreviewModal: React.FC<FullscreenPreviewModalProps> = ({
  isOpen,
  onClose,
  scenes,
  activeSceneIndex,
  currentFrame,
  aspectRatio,
  isPlaying,
  onTogglePlay,
  onScrubGlobalFrame,
  onRestart,
  showCaptions,
  onToggleCaptions,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stageBounds, setStageBounds] = useState({ width: 1200, height: 675 });

  const spec = ASPECT_RATIOS[aspectRatio];
  const activeScene = scenes[activeSceneIndex] || scenes[0];

  const totalProjectFrames = Math.max(
    1,
    scenes.reduce((sum, sc) => sum + sc.durationInFrames, 0)
  );
  const framesBeforeActive = scenes
    .slice(0, activeSceneIndex)
    .reduce((sum, sc) => sum + sc.durationInFrames, 0);
  const globalFrame = Math.min(totalProjectFrames, framesBeforeActive + currentFrame);

  // Escape closes modal (Space playback toggle is handled globally by App)
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  // Measure available cinema stage area (95% viewport)
  useEffect(() => {
    if (!isOpen) return;
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setStageBounds({
        width: Math.max(320, Math.floor(entry.contentRect.width - 24)),
        height: Math.max(220, Math.floor(entry.contentRect.height - 24)),
      });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOpen]);

  // Paint live frame synchronized with App's 30 FPS clock & global Web Audio engine
  useEffect(() => {
    if (!isOpen || !activeScene) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderSceneAtFrame(ctx, activeScene, currentFrame, spec.width, spec.height, {
      showCaptions,
    });
  }, [isOpen, activeScene, currentFrame, spec.width, spec.height, showCaptions]);

  if (!isOpen || !activeScene) return null;

  const scale = Math.min(stageBounds.width / spec.width, stageBounds.height / spec.height);
  const displayW = Math.floor(spec.width * scale);
  const displayH = Math.floor(spec.height * scale);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen Cinema Preview"
      className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-3 sm:p-5 select-none"
      onClick={onClose}
    >
      <div
        className="w-[95vw] h-[94vh] flex flex-col items-center justify-between gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Floating Cinema Header */}
        <div className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#12141B]/85 border border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2 py-0.5 rounded bg-[#6366F1]/20 border border-[#6366F1]/50 font-mono text-[10px] font-semibold text-[#A5B4FC] shrink-0">
              CINEMA PREVIEW
            </span>
            <span className="text-xs font-semibold text-white truncate">
              {activeScene.title}
            </span>
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              Scene {activeSceneIndex + 1}/{scenes.length} · {spec.width}×{spec.height}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Fullscreen Preview"
            title="Exit Fullscreen (Esc)"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
            <kbd className="text-[9px] font-mono text-slate-400 bg-black/40 px-1 rounded">Esc</kbd>
          </button>
        </div>

        {/* Sharp Scaled Live Canvas Stage */}
        <div
          ref={stageRef}
          className="flex-1 w-full flex items-center justify-center min-h-0 overflow-hidden"
        >
          <div
            style={{ width: `${displayW}px`, height: `${displayH}px` }}
            className="relative rounded-lg overflow-hidden border border-white/15 shadow-[0_28px_90px_rgba(0,0,0,0.85)] bg-[#090A0F] shrink-0 cursor-pointer"
            onClick={onTogglePlay}
          >
            <canvas
              ref={canvasRef}
              width={spec.width}
              height={spec.height}
              className="w-full h-full block"
            />
          </div>
        </div>

        {/* Bottom Floating Playback & Global Scrub Bar */}
        <div className="w-full max-w-3xl px-4 py-2.5 rounded-xl bg-[#12141B]/90 border border-white/12 shadow-2xl flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onRestart}
            title="Restart from 00:00.0"
            className="w-8 h-8 rounded-lg bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="w-9 h-8 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          {/* Interactive Global Timeline Scrubber (Mouse-Wheel Enabled) */}
          <div className="flex-1 flex flex-col gap-1 min-w-0">
            <WheelSlider
              min={0}
              max={totalProjectFrames}
              step={1}
              value={globalFrame}
              onValueChange={(nextFrame) => onScrubGlobalFrame(Math.round(nextFrame))}
              glowColor="cyan"
              aria-label="Cinema Preview Global Scrubber"
              title="Scrub Cinema Timeline"
              className="w-full h-1.5 bg-[#0B0D14]"
            />
          </div>

          <div className="font-mono text-[11px] tabular-nums text-slate-200 whitespace-nowrap shrink-0">
            <span className="text-white font-semibold">{formatCinemaTime(globalFrame)}</span>
            <span className="text-slate-500 mx-1">/</span>
            <span className="text-slate-400">{formatCinemaTime(totalProjectFrames)}</span>
          </div>

          <button
            type="button"
            onClick={onToggleCaptions}
            title={showCaptions ? 'Hide Captions' : 'Show Captions'}
            className={`px-2 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
              showCaptions
                ? 'bg-[#10B981]/15 border-[#10B981]/60 text-[#10B981]'
                : 'bg-[#0B0C10] border-[#1E212B] text-slate-400 hover:text-white'
            }`}
          >
            <Captions className="w-3.5 h-3.5" />
            <span>CC</span>
          </button>
        </div>
      </div>
    </div>
  );
};

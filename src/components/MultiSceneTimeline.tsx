import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Copy,
  CopyPlus,
  Crop,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  Slice,
  Square,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { STUDIO_BEATS } from '../engine/audioEngine';
import { formatTimecode } from '../engine/interpolation';
import { AudioClip, MotionScene, StudioBeatPreset } from '../types/motion';

interface MultiSceneTimelineProps {
  scenes: MotionScene[];
  activeSceneIndex: number;
  onSelectScene: (index: number) => void;
  onAddScene: () => void;
  onDuplicateScene: () => void;
  onDeleteScene: (index: number) => void;
  onUpdateSceneDuration: (durationInFrames: number) => void;
  currentFrame: number;
  onScrubFrame: (frame: number) => void;
  onStepFrame: (delta: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  isLooping: boolean;
  onToggleLoop: () => void;
  selectedLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onUpdateLayerTiming: (layerId: string, startFrame: number, endFrame: number) => void;
  onSplitLayer: (layerId?: string, explicitFrame?: number) => void;
  onTrimLayerIn: (layerId?: string) => void;
  onTrimLayerOut: (layerId?: string) => void;
  onDuplicateLayer: (layerId?: string) => void;
  onDeleteLayer: (layerId: string) => void;
  onToggleLockLayer: (layerId: string) => void;
  onToggleHideLayer: (layerId: string) => void;
  cropMode: boolean;
  onToggleCropMode: () => void;
  onRippleCutRange: (startFrame: number, endFrame: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  // Audio & Music Track Props
  audioClips: AudioClip[];
  selectedAudioClipId: string | null;
  onSelectAudioClip: (id: string | null) => void;
  onUploadMusic: (file: File) => void;
  onAddStudioBeat: (preset: StudioBeatPreset) => void;
  onUpdateAudioClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onSplitAudioClip: (clipId: string, explicitGlobalFrame?: number) => void;
  onDeleteAudioClip: (clipId: string) => void;
  isSynthesizingAudio: boolean;
}

export const MultiSceneTimeline: React.FC<MultiSceneTimelineProps> = ({
  scenes,
  activeSceneIndex,
  onSelectScene,
  onAddScene,
  onDuplicateScene,
  onDeleteScene,
  onUpdateSceneDuration,
  currentFrame,
  onScrubFrame,
  onStepFrame,
  isPlaying,
  onTogglePlay,
  onStop,
  isLooping,
  onToggleLoop,
  selectedLayerId,
  onSelectLayer,
  onUpdateLayerTiming,
  onSplitLayer,
  onTrimLayerIn,
  onTrimLayerOut,
  onDuplicateLayer,
  onDeleteLayer,
  onToggleLockLayer,
  onToggleHideLayer,
  cropMode,
  onToggleCropMode,
  onRippleCutRange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  audioClips,
  selectedAudioClipId,
  onSelectAudioClip,
  onUploadMusic,
  onAddStudioBeat,
  onUpdateAudioClip,
  onSplitAudioClip,
  onDeleteAudioClip,
  isSynthesizingAudio,
}) => {
  const activeScene = scenes[activeSceneIndex] || scenes[0];
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [razorMode, setRazorMode] = useState<boolean>(false);
  const [cutRangeState, setCutRangeState] = useState<{
    sceneId: string;
    start: number;
    end: number;
  } | null>(null);
  const [showBeatPicker, setShowBeatPicker] = useState<boolean>(false);

  const cutRange =
    cutRangeState && cutRangeState.sceneId === activeScene.id
      ? {
          start: Math.max(0, Math.min(activeScene.durationInFrames - 5, cutRangeState.start)),
          end: Math.max(
            Math.max(0, Math.min(activeScene.durationInFrames - 5, cutRangeState.start)) + 5,
            Math.min(activeScene.durationInFrames, cutRangeState.end)
          ),
        }
      : null;

  const setCutRange = (
    next:
      | { start: number; end: number }
      | null
      | ((prev: { start: number; end: number } | null) => { start: number; end: number } | null)
  ) => {
    setCutRangeState((prevRaw) => {
      const currentForScene =
        prevRaw && prevRaw.sceneId === activeScene.id
          ? { start: prevRaw.start, end: prevRaw.end }
          : null;
      const resolved = typeof next === 'function' ? next(currentForScene) : next;
      if (!resolved) return null;
      return { sceneId: activeScene.id, start: resolved.start, end: resolved.end };
    });
  };

  const barDragRef = useRef<{
    mode: 'move' | 'trim-start' | 'trim-end';
    layerId: string;
    startClientX: number;
    origStart: number;
    origEnd: number;
  } | null>(null);

  const audioDragRef = useRef<{
    mode: 'move' | 'trim-start' | 'trim-end';
    clipId: string;
    startClientX: number;
    origStart: number;
    origEnd: number;
    origTrimOffset: number;
  } | null>(null);

  const rangeDragRef = useRef<{
    mode: 'create' | 'start' | 'end' | 'move';
    anchorFrame: number;
    origStart: number;
    origEnd: number;
  } | null>(null);

  const scrubDragRef = useRef<boolean>(false);

  const totalProjectFrames = scenes.reduce((sum, s) => sum + s.durationInFrames, 0);
  const framesBeforeActive = scenes
    .slice(0, activeSceneIndex)
    .reduce((sum, s) => sum + s.durationInFrames, 0);
  const sceneEndGlobalFrame = framesBeforeActive + activeScene.durationInFrames;
  const globalFrame = framesBeforeActive + currentFrame;

  const clientXToFrame = (clientX: number) => {
    const el = trackContainerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(ratio * activeScene.durationInFrames);
  };

  const snapToGrid = (rawFrame: number) => {
    if (!snapEnabled) return rawFrame;
    if (Math.abs(rawFrame - currentFrame) <= 4) return currentFrame;
    return Math.round(rawFrame / 5) * 5;
  };

  const currentFrameRef = useRef<number>(currentFrame);
  currentFrameRef.current = currentFrame;
  const activeSceneRef = useRef<MotionScene>(activeScene);
  activeSceneRef.current = activeScene;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      const cf = currentFrameRef.current;
      const sc = activeSceneRef.current;
      if (key === 'i') {
        e.preventDefault();
        setCutRangeState((prevRaw) => {
          const prev = prevRaw && prevRaw.sceneId === sc.id ? prevRaw : null;
          const end = prev && prev.end > cf + 5 ? prev.end : sc.durationInFrames;
          return { sceneId: sc.id, start: Math.min(cf, end - 5), end };
        });
      } else if (key === 'o') {
        e.preventDefault();
        setCutRangeState((prevRaw) => {
          const prev = prevRaw && prevRaw.sceneId === sc.id ? prevRaw : null;
          const start = prev && prev.start < cf - 5 ? prev.start : 0;
          return { sceneId: sc.id, start, end: Math.max(cf, start + 5) };
        });
      } else if (e.key === 'Escape') {
        setCutRangeState(null);
        setShowBeatPicker(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleCutRange = () => {
    if (cutRange) {
      setCutRange(null);
      return;
    }
    const dur = activeScene.durationInFrames;
    const defaultStart =
      currentFrame >= 10 && currentFrame <= dur - 15
        ? currentFrame
        : Math.max(0, dur - 60);
    setCutRange({ start: defaultStart, end: dur });
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubDragRef.current) {
      onScrubFrame(clientXToFrame(e.clientX));
      return;
    }

    if (rangeDragRef.current) {
      const maxF = activeScene.durationInFrames;
      const rawF = snapToGrid(clientXToFrame(e.clientX));
      const { mode, anchorFrame, origStart, origEnd } = rangeDragRef.current;

      if (mode === 'create') {
        const s = Math.max(0, Math.min(anchorFrame, rawF));
        const end = Math.min(maxF, Math.max(anchorFrame, rawF));
        setCutRange({ start: s, end: Math.max(s + 5, end) });
      } else if (mode === 'start') {
        const nextStart = Math.max(0, Math.min(origEnd - 5, rawF));
        setCutRange({ start: nextStart, end: origEnd });
      } else if (mode === 'end') {
        const nextEnd = Math.max(origStart + 5, Math.min(maxF, rawF));
        setCutRange({ start: origStart, end: nextEnd });
      } else if (mode === 'move') {
        const span = origEnd - origStart;
        const delta = rawF - anchorFrame;
        const nextStart = Math.max(0, Math.min(maxF - span, origStart + delta));
        setCutRange({ start: nextStart, end: nextStart + span });
      }
      return;
    }

    if (audioDragRef.current) {
      const el = trackContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const deltaPx = e.clientX - audioDragRef.current.startClientX;
      const deltaFrames = Math.round(
        (deltaPx / Math.max(1, rect.width)) * activeScene.durationInFrames
      );
      const { mode, clipId, origStart, origEnd, origTrimOffset } = audioDragRef.current;
      const span = origEnd - origStart;
      const maxGlobal = Math.max(totalProjectFrames, origEnd);

      if (mode === 'move') {
        const nextStart = Math.max(0, Math.min(maxGlobal - 10, origStart + deltaFrames));
        onUpdateAudioClip(clipId, { startFrame: nextStart, endFrame: nextStart + span });
      } else if (mode === 'trim-start') {
        const nextStart = Math.max(0, Math.min(origEnd - 15, origStart + deltaFrames));
        const shift = nextStart - origStart;
        onUpdateAudioClip(clipId, {
          startFrame: nextStart,
          trimOffsetFrames: Math.max(0, origTrimOffset + shift),
        });
      } else if (mode === 'trim-end') {
        const nextEnd = Math.max(origStart + 15, origEnd + deltaFrames);
        onUpdateAudioClip(clipId, { endFrame: nextEnd });
      }
      return;
    }

    if (!barDragRef.current) return;
    const el = trackContainerRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const deltaPx = e.clientX - barDragRef.current.startClientX;
    const deltaFrames = Math.round(
      (deltaPx / Math.max(1, rect.width)) * activeScene.durationInFrames
    );

    const { mode, layerId, origStart, origEnd } = barDragRef.current;
    const maxF = activeScene.durationInFrames;
    const span = origEnd - origStart;

    if (mode === 'move') {
      const snappedStart = snapToGrid(origStart + deltaFrames);
      const nextStart = Math.max(0, Math.min(maxF - span, snappedStart));
      onUpdateLayerTiming(layerId, nextStart, nextStart + span);
    } else if (mode === 'trim-start') {
      const snappedStart = snapToGrid(origStart + deltaFrames);
      const nextStart = Math.max(0, Math.min(origEnd - 8, snappedStart));
      onUpdateLayerTiming(layerId, nextStart, origEnd);
    } else if (mode === 'trim-end') {
      const snappedEnd = snapToGrid(origEnd + deltaFrames);
      const nextEnd = Math.max(origStart + 8, Math.min(maxF, snappedEnd));
      onUpdateLayerTiming(layerId, origStart, nextEnd);
    }
  };

  const handleTrackPointerUp = () => {
    barDragRef.current = null;
    audioDragRef.current = null;
    rangeDragRef.current = null;
    scrubDragRef.current = false;
  };

  const playheadPct =
    (currentFrame / Math.max(1, activeScene.durationInFrames)) * 100;

  const targetLayer =
    activeScene.layers.find((l) => l.id === selectedLayerId) ||
    activeScene.layers[0] ||
    null;
  const targetLayerId = targetLayer?.id || null;
  const hasLayers = activeScene.layers.length > 0;
  const selectedAudioClip =
    audioClips.find((c) => c.id === selectedAudioClipId) || audioClips[0] || null;

  return (
    <section className="h-72 bg-[#12141D] border-t border-[#1E2230] flex flex-col shrink-0 select-none">
      {/* Row 1: Transport Controls + Editor Action Toolbar + Master Multi-Scene Strip */}
      <div className="h-11 px-3 border-b border-[#1E2230] flex items-center justify-between gap-2 overflow-x-auto">
        {/* Left: Transport, Timecode & Real Video Editor Action Toolbar */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Transport Cluster */}
          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            aria-label="Previous Frame"
            title="Step Back 1 Frame (Left Arrow)"
            className="w-7 h-7 rounded-md bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="w-8 h-7 rounded-md bg-[#6366F1] hover:bg-[#5558E6] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={onStop}
            aria-label="Stop"
            title="Stop & Reset to Frame 0"
            className="w-7 h-7 rounded-md bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Square className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => onStepFrame(1)}
            aria-label="Next Frame"
            title="Step Forward 1 Frame (Right Arrow)"
            className="w-7 h-7 rounded-md bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            aria-label="Toggle Loop"
            title={isLooping ? 'Loop Playback Enabled' : 'Play Once'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isLooping
                ? 'bg-[#6366F1]/20 border-[#6366F1] text-white'
                : 'bg-[#090A0F] border-[#1E2230] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          {/* Timecode Display */}
          <div className="ml-1 flex items-center gap-1.5 font-mono text-[11px] tabular-nums bg-[#090A0F] border border-[#1E2230] rounded-md px-2 h-7 whitespace-nowrap shrink-0">
            <span className="text-white font-semibold">{formatTimecode(globalFrame, 30)}</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-400">{formatTimecode(totalProjectFrames, 30)}</span>
            <span className="text-slate-600">·</span>
            <span className="text-[#10B981]">
              F{String(currentFrame).padStart(3, '0')}
            </span>
          </div>

          <div className="h-5 w-px bg-[#1E2230] mx-1 shrink-0" aria-hidden="true" />

          {/* Editor Action Toolbar: Split, Razor, Trim In/Out, Crop, Cut Range, Duplicate, Delete, Lock, Hide, Snap, Undo/Redo */}
          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onSplitLayer(targetLayerId || undefined)}
            title="Split / Cut Selected Layer at Playhead (S)"
            className="h-7 px-2 rounded-md bg-[#090A0F] hover:bg-[#191C28] disabled:opacity-40 border border-[#1E2230] hover:border-[#6366F1]/60 text-xs font-medium text-slate-200 flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3.5 h-3.5 text-[#6366F1]" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={() => setRazorMode((r) => !r)}
            aria-pressed={razorMode}
            title={
              razorMode
                ? 'Razor Blade Active — Click any layer or audio clip to cut'
                : 'Razor Blade Tool — Click anywhere on a clip to cut'
            }
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              razorMode
                ? 'bg-[#6366F1] border-[#6366F1] text-white'
                : 'bg-[#090A0F] border-[#1E2230] text-slate-300 hover:bg-[#191C28] hover:text-white'
            }`}
          >
            <Slice className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onTrimLayerIn(targetLayerId || undefined)}
            aria-label="Trim Start to Playhead"
            title="Trim Start to Playhead ([)"
            className="h-7 px-1.5 rounded-md bg-[#090A0F] hover:bg-[#191C28] disabled:opacity-40 border border-[#1E2230] text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowRightToLine className="w-3.5 h-3.5 text-[#10B981]" />
            <span className="hidden 2xl:inline">Trim In</span>
          </button>

          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onTrimLayerOut(targetLayerId || undefined)}
            aria-label="Trim End to Playhead"
            title="Trim End to Playhead (])"
            className="h-7 px-1.5 rounded-md bg-[#090A0F] hover:bg-[#191C28] disabled:opacity-40 border border-[#1E2230] text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeftToLine className="w-3.5 h-3.5 text-[#10B981]" />
            <span className="hidden 2xl:inline">Trim Out</span>
          </button>

          <button
            type="button"
            onClick={onToggleCropMode}
            aria-pressed={cropMode}
            title="Crop Tool — Interactive visual crop handles on selected layer or canvas (C)"
            className={`h-7 px-2 rounded-md border text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              cropMode
                ? 'bg-[#10B981] border-[#10B981] text-slate-950 font-semibold'
                : 'bg-[#090A0F] border-[#1E2230] text-slate-300 hover:bg-[#191C28] hover:text-white'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            <span>Crop</span>
          </button>

          <button
            type="button"
            onClick={handleToggleCutRange}
            aria-pressed={Boolean(cutRange)}
            title="Select a time range (or Shift+Drag / press I & O) to Ripple Cut out of scene"
            className={`h-7 px-2 rounded-md border text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              cutRange
                ? 'bg-rose-600 border-rose-500 text-white'
                : 'bg-[#090A0F] border-[#1E2230] text-rose-300 hover:bg-rose-500/15 hover:border-rose-500/50'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Cut Range</span>
          </button>

          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onDuplicateLayer(targetLayerId || undefined)}
            aria-label="Duplicate Layer"
            title="Duplicate Layer (Ctrl+D)"
            className="w-7 h-7 rounded-md bg-[#090A0F] hover:bg-[#191C28] disabled:opacity-40 border border-[#1E2230] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <CopyPlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!targetLayerId}
            onClick={() => {
              if (targetLayerId) onDeleteLayer(targetLayerId);
            }}
            aria-label="Delete Layer"
            title="Delete Selected Layer (Delete)"
            className="w-7 h-7 rounded-md bg-[#090A0F] hover:bg-rose-500/20 disabled:opacity-40 border border-[#1E2230] hover:border-rose-500/40 text-slate-300 hover:text-rose-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!targetLayer}
            onClick={() => {
              if (targetLayer) onToggleLockLayer(targetLayer.id);
            }}
            aria-label="Lock or Unlock Layer"
            title={targetLayer?.locked ? 'Unlock Selected Layer' : 'Lock Selected Layer'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
              targetLayer?.locked
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : 'bg-[#090A0F] border-[#1E2230] text-slate-300 hover:text-white'
            }`}
          >
            {targetLayer?.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            disabled={!targetLayer}
            onClick={() => {
              if (targetLayer) onToggleHideLayer(targetLayer.id);
            }}
            aria-label="Hide or Show Layer"
            title={targetLayer?.hidden ? 'Show Selected Layer' : 'Hide Selected Layer'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
              targetLayer?.hidden
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                : 'bg-[#090A0F] border-[#1E2230] text-slate-300 hover:text-white'
            }`}
          >
            {targetLayer?.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setSnapEnabled((s) => !s)}
            aria-pressed={snapEnabled}
            aria-label="Toggle Timeline Snapping"
            title={snapEnabled ? 'Snapping On (5f grid & playhead)' : 'Snapping Off (Free frame drag)'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              snapEnabled
                ? 'bg-[#10B981]/15 border-[#10B981]/60 text-[#10B981]'
                : 'bg-[#090A0F] border-[#1E2230] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          <div className="h-5 w-px bg-[#1E2230] mx-0.5 shrink-0" aria-hidden="true" />

          {/* 20-step History Controls */}
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z · 20-step history)"
            className="w-7 h-7 rounded-md bg-[#090A0F] hover:bg-[#191C28] disabled:opacity-35 border border-[#1E2230] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            className="w-7 h-7 rounded-md bg-[#090A0F] hover:bg-[#191C28] disabled:opacity-35 border border-[#1E2230] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Master Multi-Scene Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-1 shrink-0">
          {scenes.map((sc, idx) => {
            const isCurrent = idx === activeSceneIndex;
            return (
              <div
                key={sc.id}
                onClick={() => onSelectScene(idx)}
                className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  isCurrent
                    ? 'bg-[#6366F1] border-[#6366F1] text-white'
                    : 'bg-[#090A0F] border-[#1E2230] text-slate-300 hover:border-[#2E344A]'
                }`}
              >
                <span>Scene {idx + 1}</span>
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    isCurrent ? 'text-indigo-100' : 'text-slate-500'
                  }`}
                >
                  {(sc.durationInFrames / 30).toFixed(1)}s
                </span>
                {scenes.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteScene(idx);
                    }}
                    aria-label={`Delete Scene ${idx + 1}`}
                    className={`ml-0.5 opacity-70 hover:opacity-100 ${
                      isCurrent ? 'text-white' : 'text-slate-500 hover:text-rose-400'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={onAddScene}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[#6366F1]" />
            <span>Add Scene</span>
          </button>

          <button
            type="button"
            onClick={onDuplicateScene}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-xs font-medium text-slate-300 whitespace-nowrap cursor-pointer transition-colors"
            title="Duplicate Active Scene"
          >
            <Copy className="w-3 h-3 text-slate-400" />
            <span className="hidden xl:inline">Duplicate</span>
          </button>

          <div className="flex items-center gap-1 ml-1 pl-2 border-l border-[#1E2230] text-[11px] text-slate-400 whitespace-nowrap">
            <select
              value={activeScene.durationInFrames}
              onChange={(e) => onUpdateSceneDuration(Number(e.target.value))}
              aria-label="Active Scene Duration"
              className="bg-[#090A0F] border border-[#1E2230] rounded px-1.5 py-0.5 font-mono text-[11px] text-slate-200 focus:outline-none cursor-pointer"
            >
              {![90, 150, 210, 300].includes(activeScene.durationInFrames) && (
                <option value={activeScene.durationInFrames}>
                  {(activeScene.durationInFrames / 30).toFixed(1)}s ({activeScene.durationInFrames}f)
                </option>
              )}
              <option value={90}>3.0s (90f)</option>
              <option value={150}>5.0s (150f)</option>
              <option value={210}>7.0s (210f)</option>
              <option value={300}>10.0s (300f)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Row 2: Scrubber + Video Layer Tracks + Dedicated Audio & Music Waveform Lane */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Track Headers Column */}
        <div className="w-60 border-r border-[#1E2230] flex flex-col shrink-0 bg-[#12141D]">
          <div className="h-7 px-3 border-b border-[#1E2230] flex items-center justify-between text-[10px] font-mono text-slate-500 shrink-0">
            <span>LAYER TRACK</span>
            <span>TIMING</span>
          </div>

          {/* Scrollable Layer Track Headers */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#1E2230]/60 min-h-0">
            {activeScene.layers.map((layer) => {
              const isSelected = layer.id === selectedLayerId;
              return (
                <div
                  key={layer.id}
                  onClick={() => onSelectLayer(layer.id)}
                  className={`h-9 px-2.5 flex items-center justify-between gap-1.5 text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#6366F1]/15 text-white font-medium'
                      : 'text-slate-300 hover:bg-[#191C28]'
                  } ${layer.hidden ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleHideLayer(layer.id);
                      }}
                      title={layer.hidden ? 'Show Layer' : 'Hide Layer'}
                      className={`p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0 ${
                        layer.hidden ? 'text-rose-400' : 'text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      {layer.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLockLayer(layer.id);
                      }}
                      title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
                      className={`p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0 ${
                        layer.locked ? 'text-amber-400' : 'text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      {layer.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                    <span className="truncate">{layer.name}</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                    {layer.startFrame}–{layer.endFrame}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Dedicated Audio & Music Track Header */}
          <div className="h-[68px] border-t border-emerald-500/35 bg-[#0B1418] px-2.5 py-1.5 flex flex-col justify-between shrink-0 relative">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold text-emerald-400 flex items-center gap-1.5">
                <Music className="w-3 h-3 text-cyan-400" />
                AUDIO &amp; MUSIC
              </span>
              <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                {audioClips.length} {audioClips.length === 1 ? 'clip' : 'clips'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,.ogg,audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadMusic(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 h-6 px-2 rounded bg-[#090A0F] hover:bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-medium text-emerald-300 flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                title="Upload local .mp3, .wav, or .ogg audio"
              >
                <Upload className="w-3 h-3" />
                <span>+ Upload</span>
              </button>

              <button
                type="button"
                disabled={isSynthesizingAudio}
                onClick={() => setShowBeatPicker((v) => !v)}
                className={`flex-1 h-6 px-2 rounded border text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                  showBeatPicker
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-[#090A0F] hover:bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                }`}
              >
                <Music className="w-3 h-3" />
                <span>{isSynthesizingAudio ? 'Loading...' : 'Studio Beats'}</span>
              </button>
            </div>

            {/* Instant Studio Beats Picker Popover */}
            {showBeatPicker && (
              <div className="absolute bottom-[70px] left-2 w-64 bg-[#12141D] border border-cyan-500/40 rounded-lg shadow-2xl p-2 z-40 space-y-1">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-[#1E2230]">
                  <span className="text-[11px] font-semibold text-cyan-300">
                    Instant Studio Beats (Web Audio)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowBeatPicker(false)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {STUDIO_BEATS.map((beat) => (
                  <button
                    key={beat.id}
                    type="button"
                    onClick={() => {
                      onAddStudioBeat(beat.id);
                      setShowBeatPicker(false);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md bg-[#090A0F] hover:bg-emerald-500/15 border border-[#1E2230] hover:border-emerald-500/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs font-medium text-white">
                      <span>{beat.label}</span>
                      <span className="font-mono text-[10px] text-emerald-400">{beat.bpm} BPM</span>
                    </div>
                    <div className="text-[10px] text-slate-400">{beat.vibe}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Interactive Timeline Ruler, Layer Bars & Audio Waveform Track */}
        <div
          ref={trackContainerRef}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerLeave={handleTrackPointerUp}
          className="flex-1 relative flex flex-col bg-[#090A0F] overflow-hidden min-w-0"
        >
          {/* Frame & Global Seconds Ruler Scrubber */}
          <div
            onPointerDown={(e) => {
              if (e.shiftKey) {
                const startF = snapToGrid(clientXToFrame(e.clientX));
                rangeDragRef.current = {
                  mode: 'create',
                  anchorFrame: startF,
                  origStart: startF,
                  origEnd: startF + 5,
                };
                setCutRange({ start: startF, end: Math.min(activeScene.durationInFrames, startF + 5) });
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                return;
              }
              scrubDragRef.current = true;
              onScrubFrame(clientXToFrame(e.clientX));
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
            }}
            title="Click/Drag to scrub · Shift+Drag to select a Cut Range"
            className="h-7 border-b border-[#1E2230] bg-[#12141D]/80 relative cursor-ew-resize shrink-0"
          >
            {(() => {
              const dur = Math.max(1, activeScene.durationInFrames);
              const totalSec = dur / 30;
              const tickCount = Math.max(2, Math.min(10, Math.round(totalSec)));
              return Array.from({ length: tickCount + 1 }, (_, i) => {
                const pct = i / tickCount;
                const localF = Math.round(pct * dur);
                const globalSec = (framesBeforeActive + localF) / 30;
                const isFirst = i === 0;
                const isLast = i === tickCount;
                return (
                  <div
                    key={i}
                    style={{ left: `${pct * 100}%` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  >
                    <div className="h-2 w-px bg-[#2E344A]" />
                    <span
                      className={`text-[10px] font-mono text-slate-400 pb-0.5 tabular-nums whitespace-nowrap ${
                        isFirst
                          ? 'translate-x-1'
                          : isLast
                          ? '-translate-x-full pr-1'
                          : '-translate-x-1/2'
                      }`}
                    >
                      {globalSec.toFixed(1)}s
                    </span>
                  </div>
                );
              });
            })()}
          </div>

          {/* Horizontal Video Layer Timing Bars */}
          <div
            className="flex-1 divide-y divide-[#1E2230]/50 relative overflow-y-auto overflow-x-hidden min-h-0"
            onPointerDown={(e) => {
              if (e.shiftKey) {
                e.stopPropagation();
                const startF = snapToGrid(clientXToFrame(e.clientX));
                rangeDragRef.current = {
                  mode: 'create',
                  anchorFrame: startF,
                  origStart: startF,
                  origEnd: startF + 5,
                };
                setCutRange({ start: startF, end: Math.min(activeScene.durationInFrames, startF + 5) });
                return;
              }
              if (e.target === e.currentTarget) {
                onScrubFrame(clientXToFrame(e.clientX));
              }
            }}
          >
            {activeScene.layers.map((layer) => {
              const isSelected = layer.id === selectedLayerId;
              const leftPct =
                (layer.startFrame / Math.max(1, activeScene.durationInFrames)) * 100;
              const widthPct =
                ((layer.endFrame - layer.startFrame) /
                  Math.max(1, activeScene.durationInFrames)) *
                100;

              return (
                <div key={layer.id} className="h-9 relative flex items-center">
                  <div
                    style={{
                      left: `${leftPct}%`,
                      width: `${Math.max(3, widthPct)}%`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (razorMode) {
                        const clickedFrame = clientXToFrame(e.clientX);
                        onSplitLayer(layer.id, clickedFrame);
                        return;
                      }
                      onSelectLayer(layer.id);
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (razorMode || layer.locked) return;
                      onSelectLayer(layer.id);
                      barDragRef.current = {
                        mode: 'move',
                        layerId: layer.id,
                        startClientX: e.clientX,
                        origStart: layer.startFrame,
                        origEnd: layer.endFrame,
                      };
                    }}
                    className={`h-6 rounded-md border flex items-center justify-between px-1.5 relative transition-colors ${
                      razorMode
                        ? 'cursor-crosshair'
                        : layer.locked
                        ? 'cursor-not-allowed opacity-80'
                        : 'cursor-grab active:cursor-grabbing'
                    } ${layer.hidden ? 'opacity-40' : ''} ${
                      isSelected
                        ? 'bg-[#6366F1]/35 border-[#6366F1] text-white'
                        : 'bg-[#191C28] border-[#2E344A] text-slate-300 hover:border-[#6366F1]/60'
                    }`}
                  >
                    {/* Left Trim Handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (layer.locked) return;
                        onSelectLayer(layer.id);
                        barDragRef.current = {
                          mode: 'trim-start',
                          layerId: layer.id,
                          startClientX: e.clientX,
                          origStart: layer.startFrame,
                          origEnd: layer.endFrame,
                        };
                      }}
                      className="w-1.5 h-3.5 rounded-sm bg-white/60 hover:bg-white cursor-ew-resize shrink-0"
                    />

                    <span className="text-[11px] font-medium truncate px-1.5 pointer-events-none">
                      {layer.name} · {layer.motionCurve.preset}
                    </span>

                    {/* Right Trim Handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (layer.locked) return;
                        onSelectLayer(layer.id);
                        barDragRef.current = {
                          mode: 'trim-end',
                          layerId: layer.id,
                          startClientX: e.clientX,
                          origStart: layer.startFrame,
                          origEnd: layer.endFrame,
                        };
                      }}
                      className="w-1.5 h-3.5 rounded-sm bg-white/60 hover:bg-white cursor-ew-resize shrink-0"
                    />
                  </div>
                </div>
              );
            })}

            {/* Interactive Cut Range Overlay */}
            {cutRange && (() => {
              const dur = Math.max(1, activeScene.durationInFrames);
              const leftPct = (cutRange.start / dur) * 100;
              const widthPct = Math.max(1, ((cutRange.end - cutRange.start) / dur) * 100);
              const sceneStartSec = framesBeforeActive / 30;
              const sceneEndSec = (framesBeforeActive + dur) / 30;
              const startSec = +((framesBeforeActive + cutRange.start) / 30).toFixed(1);
              const endSec = +((framesBeforeActive + cutRange.end) / 30).toFixed(1);
              const cutSec = ((cutRange.end - cutRange.start) / 30).toFixed(1);
              const canRippleCut = dur - (cutRange.end - cutRange.start) >= 15;

              return (
                <>
                  <div
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      rangeDragRef.current = {
                        mode: 'move',
                        anchorFrame: clientXToFrame(e.clientX),
                        origStart: cutRange.start,
                        origEnd: cutRange.end,
                      };
                    }}
                    className="absolute top-0 bottom-0 bg-rose-500/20 border-x-2 border-rose-500 z-20 cursor-grab active:cursor-grabbing"
                  >
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        rangeDragRef.current = {
                          mode: 'start',
                          anchorFrame: cutRange.start,
                          origStart: cutRange.start,
                          origEnd: cutRange.end,
                        };
                      }}
                      title="Drag Cut Start"
                      className="absolute left-0 top-0 bottom-0 w-2.5 -translate-x-1/2 cursor-ew-resize flex items-center justify-center group"
                    >
                      <div className="w-1.5 h-6 rounded-sm bg-rose-400 group-hover:bg-white shadow" />
                    </div>

                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        rangeDragRef.current = {
                          mode: 'end',
                          anchorFrame: cutRange.end,
                          origStart: cutRange.start,
                          origEnd: cutRange.end,
                        };
                      }}
                      title="Drag Cut End"
                      className="absolute right-0 top-0 bottom-0 w-2.5 translate-x-1/2 cursor-ew-resize flex items-center justify-center group"
                    >
                      <div className="w-1.5 h-6 rounded-sm bg-rose-400 group-hover:bg-white shadow" />
                    </div>
                  </div>

                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute bottom-2 right-3 z-30 flex items-center gap-2 bg-[#12141D] border border-rose-500/60 rounded-lg px-2.5 py-1.5 shadow-xl"
                  >
                    <span className="text-[11px] font-medium text-rose-300 whitespace-nowrap">
                      Cut Range:
                    </span>
                    <div className="flex items-center gap-1 font-mono text-[11px] tabular-nums">
                      <input
                        type="number"
                        step={0.1}
                        min={sceneStartSec}
                        max={+(endSec - 0.2).toFixed(1)}
                        value={startSec}
                        aria-label="Cut Start Seconds"
                        onChange={(e) => {
                          const valSec = parseFloat(e.target.value);
                          if (Number.isNaN(valSec)) return;
                          const localF = Math.round(valSec * 30) - framesBeforeActive;
                          const clamped = Math.max(0, Math.min(cutRange.end - 5, localF));
                          setCutRange({ start: clamped, end: cutRange.end });
                        }}
                        className="w-14 bg-[#090A0F] border border-[#1E2230] focus:border-rose-500 rounded px-1.5 py-0.5 text-slate-100 focus:outline-none text-right"
                      />
                      <span className="text-slate-500">s –</span>
                      <input
                        type="number"
                        step={0.1}
                        min={+(startSec + 0.2).toFixed(1)}
                        max={sceneEndSec}
                        value={endSec}
                        aria-label="Cut End Seconds"
                        onChange={(e) => {
                          const valSec = parseFloat(e.target.value);
                          if (Number.isNaN(valSec)) return;
                          const localF = Math.round(valSec * 30) - framesBeforeActive;
                          const clamped = Math.max(cutRange.start + 5, Math.min(dur, localF));
                          setCutRange({ start: cutRange.start, end: clamped });
                        }}
                        className="w-14 bg-[#090A0F] border border-[#1E2230] focus:border-rose-500 rounded px-1.5 py-0.5 text-slate-100 focus:outline-none text-right"
                      />
                      <span className="text-slate-500">s</span>
                    </div>

                    <button
                      type="button"
                      disabled={!canRippleCut}
                      onClick={() => {
                        onRippleCutRange(cutRange.start, cutRange.end);
                        setCutRange(null);
                      }}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>Cut Out (-{cutSec}s)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCutRange(null)}
                      aria-label="Cancel Cut Range"
                      className="p-1 rounded text-slate-400 hover:text-white hover:bg-[#191C28] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Dedicated Green/Cyan Audio & Music Waveform Track Lane */}
          <div className="h-[68px] border-t border-emerald-500/35 bg-[#081216] relative flex flex-col justify-between shrink-0">
            {/* Waveform Clip Lane */}
            <div className="h-10 relative flex items-center px-0">
              {audioClips.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center gap-2 text-[11px] text-slate-500">
                  <span>Drop or upload music (.mp3/.wav/.ogg) or click</span>
                  <button
                    type="button"
                    onClick={() => onAddStudioBeat('upbeat-tech')}
                    className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2 cursor-pointer"
                  >
                    + Upbeat Tech Beat
                  </button>
                  <span>to score your timeline</span>
                </div>
              ) : (
                audioClips.map((clip) => {
                  // Project global audio clip bounds onto active scene's visible window
                  const visibleStart = Math.max(clip.startFrame, framesBeforeActive);
                  const visibleEnd = Math.min(clip.endFrame, sceneEndGlobalFrame);
                  if (visibleEnd <= visibleStart) return null;

                  const dur = Math.max(1, activeScene.durationInFrames);
                  const leftPct = ((visibleStart - framesBeforeActive) / dur) * 100;
                  const widthPct = ((visibleEnd - visibleStart) / dur) * 100;
                  const isClipSelected = clip.id === (selectedAudioClip?.id ?? null);

                  return (
                    <div
                      key={clip.id}
                      style={{
                        left: `${leftPct}%`,
                        width: `${Math.max(4, widthPct)}%`,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (razorMode) {
                          const clickedLocalF = clientXToFrame(e.clientX);
                          onSplitAudioClip(clip.id, framesBeforeActive + clickedLocalF);
                          return;
                        }
                        onSelectAudioClip(clip.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (razorMode) return;
                        onSelectAudioClip(clip.id);
                        audioDragRef.current = {
                          mode: 'move',
                          clipId: clip.id,
                          startClientX: e.clientX,
                          origStart: clip.startFrame,
                          origEnd: clip.endFrame,
                          origTrimOffset: clip.trimOffsetFrames,
                        };
                      }}
                      className={`absolute top-1 bottom-1 rounded-md border overflow-hidden flex items-center justify-between px-1 transition-colors ${
                        razorMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                      } ${clip.muted ? 'opacity-45' : ''} ${
                        isClipSelected
                          ? 'bg-emerald-500/20 border-cyan-400 shadow-sm'
                          : 'bg-emerald-950/50 border-emerald-500/50 hover:border-cyan-400/80'
                      }`}
                    >
                      {/* Visual Waveform Bars */}
                      <div className="absolute inset-0 flex items-center gap-[2px] px-2 pointer-events-none opacity-75">
                        {clip.peaks.slice(0, 96).map((pk, idx) => (
                          <div
                            key={idx}
                            style={{ height: `${Math.max(14, Math.round(pk * 84))}%` }}
                            className="flex-1 rounded-full bg-gradient-to-t from-emerald-400 to-cyan-300"
                          />
                        ))}
                      </div>

                      {/* Left Audio Trim Handle */}
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectAudioClip(clip.id);
                          audioDragRef.current = {
                            mode: 'trim-start',
                            clipId: clip.id,
                            startClientX: e.clientX,
                            origStart: clip.startFrame,
                            origEnd: clip.endFrame,
                            origTrimOffset: clip.trimOffsetFrames,
                          };
                        }}
                        title="Drag to Trim Audio Start"
                        className="relative z-10 w-1.5 h-5 rounded-sm bg-cyan-300 hover:bg-white cursor-ew-resize shrink-0"
                      />

                      <span className="relative z-10 text-[10px] font-semibold text-white bg-[#081216]/75 px-1.5 py-0.5 rounded truncate pointer-events-none">
                        {clip.name} · {Math.round(clip.volume * 100)}%
                      </span>

                      {/* Right Audio Trim Handle */}
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectAudioClip(clip.id);
                          audioDragRef.current = {
                            mode: 'trim-end',
                            clipId: clip.id,
                            startClientX: e.clientX,
                            origStart: clip.startFrame,
                            origEnd: clip.endFrame,
                            origTrimOffset: clip.trimOffsetFrames,
                          };
                        }}
                        title="Drag to Trim Audio End"
                        className="relative z-10 w-1.5 h-5 rounded-sm bg-cyan-300 hover:bg-white cursor-ew-resize shrink-0"
                      />
                    </div>
                  );
                })
              )}
            </div>

            {/* Inline Audio Mixer Controls Bar (Volume 0-150%, Fade-In, Fade-Out, Split, Mute, Delete) */}
            <div className="h-7 px-3 border-t border-emerald-500/20 bg-[#0A161B] flex items-center justify-between gap-3 text-[11px] overflow-x-auto">
              {selectedAudioClip ? (
                <>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-medium text-emerald-300 truncate max-w-[140px]">
                      {selectedAudioClip.name}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAudioClip(selectedAudioClip.id, {
                            muted: !selectedAudioClip.muted,
                          })
                        }
                        title={selectedAudioClip.muted ? 'Unmute Track' : 'Mute Track'}
                        className="text-slate-300 hover:text-white cursor-pointer"
                      >
                        {selectedAudioClip.muted ? (
                          <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                      </button>
                      <span className="text-slate-400">Vol</span>
                      <input
                        type="range"
                        min={0}
                        max={150}
                        step={5}
                        value={Math.round(selectedAudioClip.volume * 100)}
                        onChange={(e) =>
                          onUpdateAudioClip(selectedAudioClip.id, {
                            volume: parseInt(e.target.value, 10) / 100,
                          })
                        }
                        className="w-16 accent-emerald-400 cursor-pointer h-1"
                      />
                      <span className="font-mono text-[10px] text-slate-300 tabular-nums w-8">
                        {Math.round(selectedAudioClip.volume * 100)}%
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400">Fade In</span>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.1}
                        value={selectedAudioClip.fadeInSec}
                        onChange={(e) =>
                          onUpdateAudioClip(selectedAudioClip.id, {
                            fadeInSec: parseFloat(e.target.value),
                          })
                        }
                        className="w-14 accent-cyan-400 cursor-pointer h-1"
                      />
                      <span className="font-mono text-[10px] text-slate-300 tabular-nums w-6">
                        {selectedAudioClip.fadeInSec.toFixed(1)}s
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400">Fade Out</span>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.1}
                        value={selectedAudioClip.fadeOutSec}
                        onChange={(e) =>
                          onUpdateAudioClip(selectedAudioClip.id, {
                            fadeOutSec: parseFloat(e.target.value),
                          })
                        }
                        className="w-14 accent-cyan-400 cursor-pointer h-1"
                      />
                      <span className="font-mono text-[10px] text-slate-300 tabular-nums w-6">
                        {selectedAudioClip.fadeOutSec.toFixed(1)}s
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSplitAudioClip(selectedAudioClip.id, globalFrame)}
                      className="px-2 py-0.5 rounded bg-[#090A0F] hover:bg-cyan-500/20 border border-cyan-500/40 text-[10px] font-medium text-cyan-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title="Split Audio Clip at Playhead"
                    >
                      <Scissors className="w-3 h-3" />
                      <span>Split Audio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAudioClip(selectedAudioClip.id)}
                      className="p-1 rounded bg-[#090A0F] hover:bg-rose-500/20 border border-[#1E2230] text-slate-400 hover:text-rose-400 cursor-pointer"
                      title="Remove Audio Clip"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-2 text-[10px] text-slate-500">
                  <span>Audio synced with live playback &amp; muxed directly into .webm exports</span>
                </div>
              )}
            </div>
          </div>

          {/* Vertical Playhead Needle Spanning Ruler + Layers + Audio Track */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="absolute top-0 bottom-0 w-0.5 bg-[#10B981] pointer-events-none z-20"
          >
            <div className="w-3 h-3 rounded-sm bg-[#10B981] -translate-x-[5px] rotate-45 -mt-1" />
          </div>
        </div>
      </div>
    </section>
  );
};

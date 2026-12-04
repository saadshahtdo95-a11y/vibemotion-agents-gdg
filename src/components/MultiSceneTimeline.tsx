import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  AudioWaveform,
  Copy,
  CopyPlus,
  Crop,
  Eye,
  EyeOff,
  GripVertical,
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
  ZoomIn,
} from 'lucide-react';
import {
  formatAudioClock,
  slicePeaksForWindow,
  STUDIO_BEATS,
} from '../engine/audioEngine';
import { formatTimecode } from '../engine/interpolation';
import { AudioClip, AudioTrack, MotionScene, StudioBeatPreset } from '../types/motion';
import { SongSectionDrawer } from './SongSectionDrawer';
import { WheelSlider } from './WheelSlider';

const SCENE_ACCENTS = ['#6366F1', '#10B981', '#F59E0B', '#38BDF8', '#EC4899', '#A855F7'];

interface MultiSceneTimelineProps {
  scenes: MotionScene[];
  activeSceneIndex: number;
  onSelectScene: (index: number) => void;
  onAddScene: () => void;
  onDuplicateScene: (index?: number) => void;
  onDeleteScene: (index: number) => void;
  onReorderScene: (fromIndex: number, toIndex: number) => void;
  onUpdateSceneDuration: (durationInFrames: number) => void;
  currentFrame: number;
  onScrubFrame: (frame: number) => void;
  onScrubGlobalFrame: (globalFrame: number) => void;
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
  // Multi-Track Audio Engine Props
  audioTracks: AudioTrack[];
  selectedAudioTrackId: string;
  onSelectAudioTrack: (trackId: string) => void;
  onAddAudioTrack: () => void;
  onUpdateAudioTrack: (trackId: string, patch: Partial<AudioTrack>) => void;
  onDeleteAudioTrack: (trackId: string) => void;
  audioClips: AudioClip[];
  selectedAudioClipId: string | null;
  onSelectAudioClip: (id: string | null) => void;
  onUploadMusic: (file: File) => void;
  onAddStudioBeat: (preset: StudioBeatPreset) => void;
  onUpdateAudioClip: (clipId: string, patch: Partial<AudioClip>) => void;
  onSplitAudioClip: (clipId: string, explicitGlobalSeconds?: number) => void;
  onDeleteAudioClip: (clipId: string) => void;
  songPickerClipId: string | null;
  onOpenSongSectionPicker: (clipId: string | null) => void;
  isSynthesizingAudio: boolean;
}

export const MultiSceneTimeline: React.FC<MultiSceneTimelineProps> = ({
  scenes,
  activeSceneIndex,
  onSelectScene,
  onAddScene,
  onDuplicateScene,
  onDeleteScene,
  onReorderScene,
  onUpdateSceneDuration,
  currentFrame,
  onScrubFrame,
  onScrubGlobalFrame,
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
  audioTracks,
  selectedAudioTrackId,
  onSelectAudioTrack,
  onAddAudioTrack,
  onUpdateAudioTrack,
  onDeleteAudioTrack,
  audioClips,
  selectedAudioClipId,
  onSelectAudioClip,
  onUploadMusic,
  onAddStudioBeat,
  onUpdateAudioClip,
  onSplitAudioClip,
  onDeleteAudioClip,
  songPickerClipId,
  onOpenSongSectionPicker,
  isSynthesizingAudio,
}) => {
  const activeScene = scenes[activeSceneIndex] || scenes[0];
  const videoTrackRef = useRef<HTMLDivElement | null>(null);
  const audioGridRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneStripScrollRef = useRef<HTMLDivElement | null>(null);
  const videoTrackScrollRef = useRef<HTMLDivElement | null>(null);
  const audioTrackScrollRef = useRef<HTMLDivElement | null>(null);

  // Smooth vertical mouse-wheel -> horizontal scroll on Scene Strip & Timeline Track Scrollers
  useEffect(() => {
    const attachWheel = (el: HTMLDivElement | null, alwaysHorizontal: boolean) => {
      if (!el) return () => {};
      const onWheel = (e: WheelEvent) => {
        if (Math.abs(e.deltaY) === 0) return;
        const canScrollX = el.scrollWidth > el.clientWidth + 2;
        if (!canScrollX) return;
        const canScrollY = !alwaysHorizontal && el.scrollHeight > el.clientHeight + 2;
        if (!canScrollY || e.shiftKey) {
          e.preventDefault();
          el.scrollLeft += e.deltaY;
        }
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    };

    const cleanScene = attachWheel(sceneStripScrollRef.current, true);
    const cleanVideo = attachWheel(videoTrackScrollRef.current, false);
    const cleanAudio = attachWheel(audioTrackScrollRef.current, true);

    return () => {
      cleanScene();
      cleanVideo();
      cleanAudio();
    };
  }, []);

  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [razorMode, setRazorMode] = useState<boolean>(false);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [draggedSceneIdx, setDraggedSceneIdx] = useState<number | null>(null);
  const [dragOverSceneIdx, setDragOverSceneIdx] = useState<number | null>(null);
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
    mode: 'move' | 'trim-start' | 'trim-end' | 'fade-in' | 'fade-out';
    clipId: string;
    startClientX: number;
    origTimelineStart: number;
    origSourceOffset: number;
    origClipDuration: number;
    sourceTotalDuration: number;
    sourceType: 'upload' | 'beat';
    fullSourcePeaks: number[];
    origFadeIn: number;
    origFadeOut: number;
  } | null>(null);

  const rangeDragRef = useRef<{
    mode: 'create' | 'start' | 'end' | 'move';
    anchorFrame: number;
    origStart: number;
    origEnd: number;
  } | null>(null);

  const scrubDragRef = useRef<boolean>(false);
  const audioScrubDragRef = useRef<boolean>(false);

  const totalProjectFrames = Math.max(
    1,
    scenes.reduce((sum, s) => sum + s.durationInFrames, 0)
  );
  const totalProjectDurationSeconds = totalProjectFrames / 30;
  const framesBeforeActive = scenes
    .slice(0, activeSceneIndex)
    .reduce((sum, s) => sum + s.durationInFrames, 0);
  const globalFrame = framesBeforeActive + currentFrame;
  const globalTimeSeconds = globalFrame / 30;

  const clientXToSceneFrame = (clientX: number) => {
    const el = videoTrackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.round(ratio * activeScene.durationInFrames);
  };

  const clientXToGlobalSeconds = (clientX: number) => {
    const el = audioGridRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * totalProjectDurationSeconds;
  };

  const clientXToGlobalFrame = (clientX: number) => {
    return Math.round(clientXToGlobalSeconds(clientX) * 30);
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

  const handleVideoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubDragRef.current) {
      onScrubFrame(clientXToSceneFrame(e.clientX));
      return;
    }

    if (rangeDragRef.current) {
      const maxF = activeScene.durationInFrames;
      const rawF = snapToGrid(clientXToSceneFrame(e.clientX));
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

    if (!barDragRef.current) return;
    const el = videoTrackRef.current;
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

  const handleAudioPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (audioScrubDragRef.current) {
      onScrubGlobalFrame(clientXToGlobalFrame(e.clientX));
      return;
    }

    if (!audioDragRef.current) return;
    const el = audioGridRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const deltaPx = e.clientX - audioDragRef.current.startClientX;
    const deltaSec =
      (deltaPx / Math.max(1, rect.width)) * totalProjectDurationSeconds;
    const {
      mode,
      clipId,
      origTimelineStart,
      origSourceOffset,
      origClipDuration,
      sourceTotalDuration,
      sourceType,
      fullSourcePeaks,
      origFadeIn,
      origFadeOut,
    } = audioDragRef.current;

    if (mode === 'move') {
      const maxStart = Math.max(0, totalProjectDurationSeconds - 0.5);
      const nextStart = Math.max(0, Math.min(maxStart, +(origTimelineStart + deltaSec).toFixed(2)));
      onUpdateAudioClip(clipId, { timelineStart: nextStart });
    } else if (mode === 'trim-start') {
      // Non-destructive Left Trim: shifts BOTH timelineStart AND sourceOffset while keeping end pinned.
      // Dragging left back out restores earlier audio down to sourceOffset = 0 or timelineStart = 0!
      const minDelta = Math.max(-origTimelineStart, -origSourceOffset);
      const maxDelta = origClipDuration - 0.5;
      const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec));
      const nextTimelineStart = +(origTimelineStart + clampedDelta).toFixed(2);
      const nextSourceOffset = +(origSourceOffset + clampedDelta).toFixed(2);
      const nextClipDuration = Math.max(0.5, +(origClipDuration - clampedDelta).toFixed(2));
      const nextPeaks = slicePeaksForWindow(
        fullSourcePeaks,
        nextSourceOffset,
        nextClipDuration,
        sourceTotalDuration,
        sourceType,
        96
      );
      onUpdateAudioClip(clipId, {
        timelineStart: nextTimelineStart,
        sourceOffset: nextSourceOffset,
        clipDuration: nextClipDuration,
        peaks: nextPeaks,
      });
    } else if (mode === 'trim-end') {
      const maxDur =
        sourceType === 'beat'
          ? Math.max(totalProjectDurationSeconds * 1.5, 180)
          : Math.max(0.5, sourceTotalDuration - origSourceOffset);
      const nextClipDuration = Math.max(
        0.5,
        Math.min(maxDur, +(origClipDuration + deltaSec).toFixed(2))
      );
      const nextPeaks = slicePeaksForWindow(
        fullSourcePeaks,
        origSourceOffset,
        nextClipDuration,
        sourceTotalDuration,
        sourceType,
        96
      );
      onUpdateAudioClip(clipId, {
        clipDuration: nextClipDuration,
        peaks: nextPeaks,
      });
    } else if (mode === 'fade-in') {
      const nextFadeIn = Math.max(
        0,
        Math.min(Math.min(4, origClipDuration * 0.45), +(origFadeIn + deltaSec).toFixed(1))
      );
      onUpdateAudioClip(clipId, { fadeInSec: nextFadeIn });
    } else if (mode === 'fade-out') {
      const nextFadeOut = Math.max(
        0,
        Math.min(Math.min(4, origClipDuration * 0.45), +(origFadeOut - deltaSec).toFixed(1))
      );
      onUpdateAudioClip(clipId, { fadeOutSec: nextFadeOut });
    }
  };

  const handlePointerUpAll = () => {
    barDragRef.current = null;
    audioDragRef.current = null;
    rangeDragRef.current = null;
    scrubDragRef.current = false;
    audioScrubDragRef.current = false;
  };

  const playheadPct =
    (currentFrame / Math.max(1, activeScene.durationInFrames)) * 100;
  const globalPlayheadPct = (globalFrame / totalProjectFrames) * 100;

  const targetLayer =
    activeScene.layers.find((l) => l.id === selectedLayerId) ||
    activeScene.layers[0] ||
    null;
  const targetLayerId = targetLayer?.id || null;
  const hasLayers = activeScene.layers.length > 0;
  const selectedAudioClip =
    audioClips.find((c) => c.id === selectedAudioClipId) || null;
  const songPickerClip =
    audioClips.find((c) => c.id === songPickerClipId) || null;
  const anyTrackSolo = audioTracks.some((t) => t.solo);

  // Scene boundary markers for the Global Master Audio Timeline
  const sceneSegments = scenes.reduce<
    Array<{ idx: number; id: string; startSec: number; durSec: number; color: string }>
  >((acc, sc, idx) => {
    const startSec =
      acc.length === 0 ? 0 : acc[acc.length - 1].startSec + acc[acc.length - 1].durSec;
    acc.push({
      idx,
      id: sc.id,
      startSec,
      durSec: sc.durationInFrames / 30,
      color: SCENE_ACCENTS[idx % SCENE_ACCENTS.length],
    });
    return acc;
  }, []);

  return (
    <div className="flex flex-col shrink-0">
      {/* CapCut-Style Full-Song Section Picker / Source Trimmer Drawer */}
      <SongSectionDrawer
        clip={songPickerClip}
        totalProjectDurationSeconds={totalProjectDurationSeconds}
        onUpdateClip={onUpdateAudioClip}
        onClose={() => onOpenSongSectionPicker(null)}
      />

      <section
        onPointerUp={handlePointerUpAll}
        className="h-[305px] bg-[#12141B] border-t border-white/10 flex flex-col shrink-0 select-none"
      >
      {/* ROW 1: Dedicated Always-Visible Scene Navigator Strip */}
      <div className="h-9 px-3 border-b border-white/10 bg-[#0F1117] flex items-center justify-between gap-2 shrink-0">
        <div
          ref={sceneStripScrollRef}
          className="flex items-center gap-1.5 overflow-x-auto py-0.5 min-w-0"
        >
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mr-1 shrink-0">
            Scenes
          </span>

          {scenes.map((sc, idx) => {
            const isCurrent = idx === activeSceneIndex;
            const accent = SCENE_ACCENTS[idx % SCENE_ACCENTS.length];
            const isDragTarget = dragOverSceneIdx === idx && draggedSceneIdx !== idx;

            return (
              <div
                key={sc.id}
                draggable
                onDragStart={() => setDraggedSceneIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverSceneIdx(idx);
                }}
                onDragLeave={() => setDragOverSceneIdx(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedSceneIdx !== null && draggedSceneIdx !== idx) {
                    onReorderScene(draggedSceneIdx, idx);
                  }
                  setDraggedSceneIdx(null);
                  setDragOverSceneIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedSceneIdx(null);
                  setDragOverSceneIdx(null);
                }}
                onClick={() => onSelectScene(idx)}
                title={`${sc.title} · Drag to reorder`}
                className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                  isCurrent
                    ? 'bg-cyan-500/12 border-cyan-400/40 text-white'
                    : 'bg-[#12141B] border-white/10 text-slate-300 hover:border-white/20 hover:text-white'
                } ${isDragTarget ? 'ring-1 ring-emerald-400' : ''}`}
              >
                <GripVertical className="w-2.5 h-2.5 text-slate-600 group-hover:text-slate-400 cursor-grab shrink-0" />
                <span
                  style={{ backgroundColor: accent }}
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                />
                <span>Scene {idx + 1}</span>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                  ({(sc.durationInFrames / 30).toFixed(1)}s)
                </span>

                <div className="flex items-center gap-0.5 ml-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateScene(idx);
                    }}
                    title={`Duplicate Scene ${idx + 1}`}
                    aria-label={`Duplicate Scene ${idx + 1}`}
                    className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <Copy className="w-2.5 h-2.5" />
                  </button>
                  {scenes.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteScene(idx);
                      }}
                      title={`Delete Scene ${idx + 1}`}
                      aria-label={`Delete Scene ${idx + 1}`}
                      className="p-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onAddScene}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#12141B] hover:bg-[#191C26] border border-dashed border-[#2A2F3D] hover:border-[#6366F1] text-[11px] font-medium text-slate-200 whitespace-nowrap cursor-pointer transition-colors shrink-0"
          >
            <Plus className="w-3 h-3 text-[#6366F1]" />
            <span>Add Scene</span>
          </button>
        </div>

        {/* Right: Active Scene Duration Selector */}
        <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-white/10">
          <span className="text-[10px] text-slate-500 hidden sm:inline whitespace-nowrap">
            Scene Duration
          </span>
          <select
            value={activeScene.durationInFrames}
            onChange={(e) => onUpdateSceneDuration(Number(e.target.value))}
            aria-label="Active Scene Duration"
            className="bg-[#0B0C10] border border-white/10 hover:border-white/20 rounded-lg px-2 py-0.5 font-mono text-[11px] text-slate-200 focus:outline-none cursor-pointer"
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

      {/* ROW 2: Clean Edit & Transport Toolbar + Timeline Zoom Slider */}
      <div className="h-10 px-3 border-b border-white/10 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
        {/* Left: Transport + Timecode */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            aria-label="Previous Frame"
            title="Step Back 1 Frame (Left Arrow)"
            className="w-7 h-7 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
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
            className="w-7 h-7 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Square className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => onStepFrame(1)}
            aria-label="Next Frame"
            title="Step Forward 1 Frame (Right Arrow)"
            className="w-7 h-7 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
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
                : 'bg-[#0B0C10] border-[#1E212B] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <div className="ml-1 flex items-center gap-1.5 font-mono text-[11px] tabular-nums bg-[#0B0C10] border border-[#1E212B] rounded-md px-2 h-7 whitespace-nowrap shrink-0">
            <span className="text-white font-semibold">{formatTimecode(globalFrame, 30)}</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-400">{formatTimecode(totalProjectFrames, 30)}</span>
            <span className="text-slate-600">·</span>
            <span className="text-[#10B981]">F{String(currentFrame).padStart(3, '0')}</span>
          </div>
        </div>

        {/* Center: Clean Edit Tools (Cyan/Sky editing family + Rose destructive family) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onSplitLayer(targetLayerId || undefined)}
            title="Split Selected Layer at Playhead (S)"
            className="h-7 px-2.5 rounded-lg bg-[#0B0D14] hover:bg-cyan-500/15 disabled:opacity-40 border border-white/10 hover:border-cyan-400/50 text-[11px] font-medium text-cyan-100 flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3.5 h-3.5 text-cyan-400" />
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
            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              razorMode
                ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                : 'bg-[#0B0D14] border-white/10 text-cyan-300/80 hover:bg-cyan-500/12 hover:border-cyan-400/40 hover:text-cyan-100'
            }`}
          >
            <Slice className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onTrimLayerIn(targetLayerId || undefined)}
            title="Trim Start to Playhead ([)"
            className="h-7 px-2 rounded-lg bg-[#0B0D14] hover:bg-cyan-500/15 disabled:opacity-40 border border-white/10 hover:border-cyan-400/45 text-[11px] font-medium text-slate-200 hover:text-cyan-100 flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowRightToLine className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden xl:inline">Trim In</span>
          </button>

          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onTrimLayerOut(targetLayerId || undefined)}
            title="Trim End to Playhead (])"
            className="h-7 px-2 rounded-lg bg-[#0B0D14] hover:bg-cyan-500/15 disabled:opacity-40 border border-white/10 hover:border-cyan-400/45 text-[11px] font-medium text-slate-200 hover:text-cyan-100 flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeftToLine className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden xl:inline">Trim Out</span>
          </button>

          <button
            type="button"
            onClick={onToggleCropMode}
            aria-pressed={cropMode}
            title="Crop Tool (C)"
            className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              cropMode
                ? 'bg-cyan-500 border-cyan-400 text-slate-950 font-semibold'
                : 'bg-[#0B0D14] border-white/10 text-cyan-200 hover:bg-cyan-500/15 hover:border-cyan-400/50'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            <span>Crop</span>
          </button>

          <button
            type="button"
            onClick={handleToggleCutRange}
            aria-pressed={Boolean(cutRange)}
            title="Ripple Cut Range (Shift+Drag or I / O)"
            className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              cutRange
                ? 'bg-rose-500 border-rose-400 text-white'
                : 'bg-rose-500/10 border-rose-400/25 text-rose-300 hover:bg-rose-500/20 hover:border-rose-400/50'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Cut Range</span>
          </button>

          <div className="h-4 w-px bg-white/10 mx-0.5 shrink-0" aria-hidden="true" />

          <button
            type="button"
            disabled={!hasLayers}
            onClick={() => onDuplicateLayer(targetLayerId || undefined)}
            title="Duplicate Layer (Ctrl+D)"
            className="w-7 h-7 rounded-lg bg-[#0B0D14] hover:bg-cyan-500/12 disabled:opacity-40 border border-white/10 hover:border-cyan-400/40 text-slate-300 hover:text-cyan-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <CopyPlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!targetLayerId}
            onClick={() => targetLayerId && onDeleteLayer(targetLayerId)}
            title="Delete Selected Layer (Delete)"
            className="w-7 h-7 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 border border-rose-400/25 hover:border-rose-400/50 text-rose-300 hover:text-rose-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!targetLayer}
            onClick={() => targetLayer && onToggleLockLayer(targetLayer.id)}
            title={targetLayer?.locked ? 'Unlock Selected Layer' : 'Lock Selected Layer'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
              targetLayer?.locked
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : 'bg-[#0B0C10] border-[#1E212B] text-slate-300 hover:text-white'
            }`}
          >
            {targetLayer?.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            disabled={!targetLayer}
            onClick={() => targetLayer && onToggleHideLayer(targetLayer.id)}
            title={targetLayer?.hidden ? 'Show Selected Layer' : 'Hide Selected Layer'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
              targetLayer?.hidden
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                : 'bg-[#0B0C10] border-[#1E212B] text-slate-300 hover:text-white'
            }`}
          >
            {targetLayer?.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setSnapEnabled((s) => !s)}
            aria-pressed={snapEnabled}
            title={snapEnabled ? 'Snapping On (5f grid)' : 'Snapping Off'}
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              snapEnabled
                ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                : 'bg-[#0B0C10] border-[#1E212B] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-[#1E212B] mx-0.5 shrink-0" aria-hidden="true" />

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            className="w-7 h-7 rounded-md bg-[#0B0C10] hover:bg-[#191C26] disabled:opacity-35 border border-[#1E212B] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="w-7 h-7 rounded-md bg-[#0B0C10] hover:bg-[#191C26] disabled:opacity-35 border border-[#1E212B] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Timeline Zoom Slider (Mouse-Wheel Enabled) */}
        <div className="flex items-center gap-2 shrink-0 pl-2.5 border-l border-white/10">
          <ZoomIn className="w-3.5 h-3.5 text-cyan-400/80 shrink-0" />
          <WheelSlider
            min={100}
            max={300}
            step={10}
            value={Math.round(timelineZoom * 100)}
            onValueChange={(v) => setTimelineZoom(v / 100)}
            glowColor="cyan"
            aria-label="Timeline Zoom"
            title="Timeline Zoom"
            className="w-20 h-1.5 bg-[#0B0D14]"
          />
          <span className="font-mono text-[10px] text-slate-300 tabular-nums w-8 text-right">
            {Math.round(timelineZoom * 100)}%
          </span>
        </div>
      </div>

      {/* MAIN TIMELINE BODY: Video Layer Section + Unlimited Multi-Track Audio Stack */}
      <div className="flex-1 flex flex-col overflow-hidden min-h-0">
        {/* UPPER SECTION: Active Scene Video Layer Tracks */}
        <div className="flex-[1.15] flex overflow-hidden min-h-[88px] border-b border-[#1E212B]">
          {/* Left Video Track Headers */}
          <div className="w-60 border-r border-[#1E212B] flex flex-col shrink-0 bg-[#12141B]">
            <div className="h-6 px-3 border-b border-[#1E212B] flex items-center justify-between text-[10px] font-mono text-slate-500 shrink-0">
              <span>SCENE {activeSceneIndex + 1} LAYERS</span>
              <span>FRAMES</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#1E212B]/60 min-h-0">
              {activeScene.layers.map((layer) => {
                const isSelected = layer.id === selectedLayerId;
                return (
                  <div
                    key={layer.id}
                    onClick={() => onSelectLayer(layer.id)}
                    className={`h-8 px-2.5 flex items-center justify-between gap-1.5 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#6366F1]/15 text-white font-medium'
                        : 'text-slate-300 hover:bg-[#191C26]'
                    } ${layer.hidden ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleHideLayer(layer.id);
                        }}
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
                        className={`p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0 ${
                          layer.locked ? 'text-amber-400' : 'text-slate-500 hover:text-slate-200'
                        }`}
                      >
                        {layer.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                      <span className="truncate text-[11px]">{layer.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                      {layer.startFrame}–{layer.endFrame}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Video Ruler + Layer Timing Bars (Zoomable) */}
          <div
            ref={videoTrackScrollRef}
            className="flex-1 overflow-x-auto overflow-y-auto bg-[#0B0C10] min-w-0"
          >
            <div
              ref={videoTrackRef}
              style={{ width: `${timelineZoom * 100}%`, minWidth: '100%' }}
              onPointerMove={handleVideoPointerMove}
              className="relative flex flex-col min-h-full"
            >
              {/* Frame Ruler */}
              <div
                onPointerDown={(e) => {
                  if (e.shiftKey) {
                    const startF = snapToGrid(clientXToSceneFrame(e.clientX));
                    rangeDragRef.current = {
                      mode: 'create',
                      anchorFrame: startF,
                      origStart: startF,
                      origEnd: startF + 5,
                    };
                    setCutRange({
                      start: startF,
                      end: Math.min(activeScene.durationInFrames, startF + 5),
                    });
                    (e.currentTarget as Element).setPointerCapture(e.pointerId);
                    return;
                  }
                  scrubDragRef.current = true;
                  onScrubFrame(clientXToSceneFrame(e.clientX));
                  (e.currentTarget as Element).setPointerCapture(e.pointerId);
                }}
                title="Drag to scrub · Shift+Drag to select a Cut Range"
                className="h-6 border-b border-[#1E212B] bg-[#12141B]/90 relative cursor-ew-resize shrink-0"
              >
                {(() => {
                  const dur = Math.max(1, activeScene.durationInFrames);
                  const totalSec = dur / 30;
                  const tickCount = Math.max(2, Math.min(12, Math.round(totalSec * timelineZoom)));
                  return Array.from({ length: tickCount + 1 }, (_, i) => {
                    const pct = i / tickCount;
                    const localF = Math.round(pct * dur);
                    const globalSec = (framesBeforeActive + localF) / 30;
                    return (
                      <div
                        key={i}
                        style={{ left: `${pct * 100}%` }}
                        className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                      >
                        <div className="h-1.5 w-px bg-[#2A2F3D]" />
                        <span
                          className={`text-[9px] font-mono text-slate-500 pb-0.5 tabular-nums whitespace-nowrap ${
                            i === 0
                              ? 'translate-x-1'
                              : i === tickCount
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

              {/* Layer Bars */}
              <div
                className="flex-1 divide-y divide-[#1E212B]/50 relative"
                onPointerDown={(e) => {
                  if (e.shiftKey) {
                    e.stopPropagation();
                    const startF = snapToGrid(clientXToSceneFrame(e.clientX));
                    rangeDragRef.current = {
                      mode: 'create',
                      anchorFrame: startF,
                      origStart: startF,
                      origEnd: startF + 5,
                    };
                    setCutRange({
                      start: startF,
                      end: Math.min(activeScene.durationInFrames, startF + 5),
                    });
                    return;
                  }
                  if (e.target === e.currentTarget) {
                    onScrubFrame(clientXToSceneFrame(e.clientX));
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
                    <div key={layer.id} className="h-8 relative flex items-center">
                      <div
                        style={{
                          left: `${leftPct}%`,
                          width: `${Math.max(3, widthPct)}%`,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (razorMode) {
                            onSplitLayer(layer.id, clientXToSceneFrame(e.clientX));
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
                        className={`h-6 rounded border flex items-center justify-between px-1 relative transition-colors ${
                          razorMode
                            ? 'cursor-crosshair'
                            : layer.locked
                            ? 'cursor-not-allowed opacity-75'
                            : 'cursor-grab active:cursor-grabbing'
                        } ${layer.hidden ? 'opacity-40' : ''} ${
                          isSelected
                            ? 'bg-[#6366F1]/30 border-[#6366F1] text-white'
                            : 'bg-[#191C26] border-[#2A2F3D] text-slate-300 hover:border-[#6366F1]/60'
                        }`}
                      >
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
                          className="w-1.5 h-3.5 rounded-sm bg-white/55 hover:bg-white cursor-ew-resize shrink-0"
                        />
                        <span className="text-[10px] font-medium truncate px-1.5 pointer-events-none">
                          {layer.name} · {layer.motionCurve.preset}
                        </span>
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
                          className="w-1.5 h-3.5 rounded-sm bg-white/55 hover:bg-white cursor-ew-resize shrink-0"
                        />
                      </div>
                    </div>
                  );
                })}

                {/* Cut Range Overlay */}
                {cutRange && (() => {
                  const dur = Math.max(1, activeScene.durationInFrames);
                  const leftPct = (cutRange.start / dur) * 100;
                  const widthPct = Math.max(1, ((cutRange.end - cutRange.start) / dur) * 100);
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
                            anchorFrame: clientXToSceneFrame(e.clientX),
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
                          className="absolute left-0 top-0 bottom-0 w-2 -translate-x-1/2 cursor-ew-resize bg-rose-400/80"
                        />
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
                          className="absolute right-0 top-0 bottom-0 w-2 translate-x-1/2 cursor-ew-resize bg-rose-400/80"
                        />
                      </div>

                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        className="absolute bottom-1 right-2 z-30 flex items-center gap-1.5 bg-[#12141B] border border-rose-500/60 rounded-md px-2 py-1 shadow-xl"
                      >
                        <span className="text-[10px] font-mono text-rose-300 tabular-nums">
                          {cutRange.start}f–{cutRange.end}f
                        </span>
                        <button
                          type="button"
                          disabled={!canRippleCut}
                          onClick={() => {
                            onRippleCutRange(cutRange.start, cutRange.end);
                            setCutRange(null);
                          }}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-[10px] font-semibold text-white cursor-pointer"
                        >
                          Cut (-{cutSec}s)
                        </button>
                        <button
                          type="button"
                          onClick={() => setCutRange(null)}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Scene Playhead Needle */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-[#10B981] pointer-events-none z-20"
              >
                <div className="w-2.5 h-2.5 rounded-xs bg-[#10B981] -translate-x-[4px] rotate-45 -mt-1" />
              </div>
            </div>
          </div>
        </div>

        {/* LOWER SECTION: Unlimited Multi-Track Global Audio Engine */}
        <div className="flex-1 flex flex-col overflow-hidden min-h-[112px] bg-[#0D1016]">
          {/* Audio Stack Action Strip */}
          <div className="h-8 px-3 border-b border-[#1E212B] bg-[#12141B] flex items-center justify-between gap-2 shrink-0 relative">
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] font-mono font-semibold text-emerald-400 flex items-center gap-1.5">
                <Music className="w-3 h-3" />
                MULTI-TRACK AUDIO ({audioTracks.length})
              </span>

              <button
                type="button"
                onClick={onAddAudioTrack}
                className="h-6 px-2 rounded bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] hover:border-emerald-500/50 text-[10px] font-medium text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3 text-emerald-400" />
                <span>Add Audio Track</span>
              </button>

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
                className="h-6 px-2 rounded bg-[#0B0C10] hover:bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-medium text-emerald-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title="Upload .mp3, .wav, or .ogg onto empty/new audio track"
              >
                <Upload className="w-3 h-3" />
                <span>Upload Audio</span>
              </button>

              <button
                type="button"
                disabled={isSynthesizingAudio}
                onClick={() => setShowBeatPicker((v) => !v)}
                className={`h-6 px-2 rounded border text-[10px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  showBeatPicker
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-[#0B0C10] hover:bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                }`}
              >
                <Music className="w-3 h-3" />
                <span>{isSynthesizingAudio ? 'Synthesizing...' : 'Studio Beats'}</span>
              </button>
            </div>

            {/* Selected Audio Clip Fine Controls */}
            <div className="flex items-center gap-2.5 overflow-x-auto text-[10px] min-w-0">
              {selectedAudioClip ? (
                <>
                  <span className="font-medium text-emerald-300 truncate max-w-[120px] shrink-0">
                    {selectedAudioClip.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-slate-500">Clip Vol</span>
                    <WheelSlider
                      min={0}
                      max={150}
                      step={5}
                      value={Math.round(selectedAudioClip.volume * 100)}
                      onValueChange={(v) =>
                        onUpdateAudioClip(selectedAudioClip.id, {
                          volume: v / 100,
                        })
                      }
                      glowColor="emerald"
                      aria-label="Clip Volume"
                      title="Clip Volume"
                      className="w-14 h-1.5"
                    />
                    <span className="font-mono text-slate-300 tabular-nums w-7">
                      {Math.round(selectedAudioClip.volume * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-slate-500">In</span>
                    <WheelSlider
                      min={0}
                      max={4}
                      step={0.1}
                      value={selectedAudioClip.fadeInSec}
                      onValueChange={(v) =>
                        onUpdateAudioClip(selectedAudioClip.id, {
                          fadeInSec: v,
                        })
                      }
                      glowColor="cyan"
                      aria-label="Fade In Seconds"
                      title="Audio Fade In"
                      className="w-12 h-1.5"
                    />
                    <span className="font-mono text-slate-300 tabular-nums w-6">
                      {selectedAudioClip.fadeInSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-slate-500">Out</span>
                    <WheelSlider
                      min={0}
                      max={4}
                      step={0.1}
                      value={selectedAudioClip.fadeOutSec}
                      onValueChange={(v) =>
                        onUpdateAudioClip(selectedAudioClip.id, {
                          fadeOutSec: v,
                        })
                      }
                      glowColor="cyan"
                      aria-label="Fade Out Seconds"
                      title="Audio Fade Out"
                      className="w-12 h-1.5"
                    />
                    <span className="font-mono text-slate-300 tabular-nums w-6">
                      {selectedAudioClip.fadeOutSec.toFixed(1)}s
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenSongSectionPicker(selectedAudioClip.id)}
                    title="Open Full-Song Waveform Bar to pick any section of this audio file"
                    className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 text-emerald-300 font-medium flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <AudioWaveform className="w-3 h-3" />
                    <span>Pick Song Section</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSplitAudioClip(selectedAudioClip.id, globalTimeSeconds)}
                    className="px-1.5 py-0.5 rounded bg-[#0B0C10] hover:bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Scissors className="w-2.5 h-2.5" />
                    <span>Split</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteAudioClip(selectedAudioClip.id)}
                    className="p-1 rounded bg-[#0B0C10] hover:bg-rose-500/20 border border-[#1E212B] text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                    title="Delete Clip"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              ) : (
                <span className="text-slate-500 whitespace-nowrap font-mono text-[10px]">
                  Global Master Clock: 0.0s–{totalProjectDurationSeconds.toFixed(1)}s ({scenes.length} Scenes) · Non-destructive trim &amp; song slicer
                </span>
              )}
            </div>

            {/* Instant Studio Beats Picker Popover */}
            {showBeatPicker && (
              <div className="absolute bottom-9 left-44 w-64 bg-[#12141B] border border-[#2A2F3D] rounded-lg shadow-2xl p-2 z-40 space-y-1">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-[#1E212B]">
                  <span className="text-[11px] font-semibold text-cyan-300">
                    Studio Beats (Adds to New Track)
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
                    className="w-full text-left px-2 py-1.5 rounded-md bg-[#0B0C10] hover:bg-emerald-500/15 border border-[#1E212B] hover:border-emerald-500/40 transition-colors cursor-pointer"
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

          {/* Scrollable Multi-Track Audio Lanes (Synchronized Headers + Global Lanes) */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">
            <div className="flex min-h-full">
              {/* Left Audio Track Headers Stack */}
              <div className="w-60 border-r border-[#1E212B] divide-y divide-[#1E212B] bg-[#12141B] shrink-0">
                {/* Master Audio Clock Label Row aligned with Global Audio Ruler */}
                <div className="h-5 px-2.5 bg-[#0F1117] flex items-center justify-between text-[9px] font-mono text-slate-500">
                  <span>MASTER AUDIO CLOCK</span>
                  <span className="text-emerald-400 tabular-nums">
                    {totalProjectDurationSeconds.toFixed(1)}s
                  </span>
                </div>
                {audioTracks.map((track) => {
                  const isTrackSelected = track.id === selectedAudioTrackId;
                  const isEffectivelyMuted = track.muted || (anyTrackSolo && !track.solo);

                  return (
                    <div
                      key={track.id}
                      onClick={() => onSelectAudioTrack(track.id)}
                      className={`h-11 px-2 flex flex-col justify-center gap-0.5 cursor-pointer transition-colors ${
                        isTrackSelected ? 'bg-[#191D29]' : 'hover:bg-[#161922]'
                      } ${isEffectivelyMuted ? 'opacity-60' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <input
                          type="text"
                          value={track.name}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateAudioTrack(track.id, { name: e.target.value })
                          }
                          aria-label="Audio Track Name"
                          className="bg-transparent hover:bg-[#0B0C10] focus:bg-[#0B0C10] text-[11px] font-medium text-slate-200 px-1 py-px rounded border border-transparent focus:border-[#6366F1] focus:outline-none w-24 truncate select-text"
                        />

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateAudioTrack(track.id, { muted: !track.muted });
                            }}
                            title={track.muted ? 'Unmute Track' : 'Mute Track'}
                            className={`w-5 h-5 rounded text-[9px] font-mono font-bold border cursor-pointer transition-colors ${
                              track.muted
                                ? 'bg-rose-500/25 border-rose-500 text-rose-300'
                                : 'bg-[#0B0C10] border-[#1E212B] text-slate-400 hover:text-white'
                            }`}
                          >
                            M
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateAudioTrack(track.id, { solo: !track.solo });
                            }}
                            title={track.solo ? 'Unsolo Track' : 'Solo Track'}
                            className={`w-5 h-5 rounded text-[9px] font-mono font-bold border cursor-pointer transition-colors ${
                              track.solo
                                ? 'bg-amber-500/25 border-amber-500 text-amber-300'
                                : 'bg-[#0B0C10] border-[#1E212B] text-slate-400 hover:text-white'
                            }`}
                          >
                            S
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteAudioTrack(track.id);
                            }}
                            title="Delete Audio Track"
                            className="p-0.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Track Volume Slider (0% - 150%) */}
                      <div
                        className="flex items-center gap-1.5 px-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {track.muted || track.volume === 0 ? (
                          <VolumeX className="w-2.5 h-2.5 text-rose-400 shrink-0" />
                        ) : (
                          <Volume2 className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                        )}
                        <WheelSlider
                          min={0}
                          max={150}
                          step={5}
                          value={Math.round(track.volume * 100)}
                          onValueChange={(v) =>
                            onUpdateAudioTrack(track.id, {
                              volume: v / 100,
                            })
                          }
                          glowColor="emerald"
                          aria-label={`${track.name} Volume`}
                          title={`${track.name} Volume`}
                          className="flex-1 h-1.5"
                        />
                        <span className="font-mono text-[9px] text-slate-400 tabular-nums w-7 text-right">
                          {Math.round(track.volume * 100)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right Global Multi-Scene Master Audio Lanes (0.0s to totalProjectDurationSeconds) */}
              <div
                ref={audioTrackScrollRef}
                className="flex-1 overflow-x-auto bg-[#0B0C10] min-w-0"
              >
                <div
                  ref={audioGridRef}
                  style={{ width: `${timelineZoom * 100}%`, minWidth: '100%' }}
                  onPointerMove={handleAudioPointerMove}
                  onPointerDown={(e) => {
                    if (e.target === e.currentTarget) {
                      audioScrubDragRef.current = true;
                      onScrubGlobalFrame(clientXToGlobalFrame(e.clientX));
                    }
                  }}
                  className="relative divide-y divide-[#1E212B] min-h-full"
                >
                  {/* Continuous Global Audio Master Clock Ruler (0.0s .. totalProjectDurationSeconds) */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      audioScrubDragRef.current = true;
                      onScrubGlobalFrame(clientXToGlobalFrame(e.clientX));
                      (e.currentTarget as Element).setPointerCapture(e.pointerId);
                    }}
                    title="Drag to scrub continuous Global Video Clock across all scenes"
                    className="h-5 bg-[#0F1117] relative cursor-ew-resize z-10"
                  >
                    {sceneSegments.map((seg) => {
                      const leftPct = (seg.startSec / totalProjectDurationSeconds) * 100;
                      const widthPct = (seg.durSec / totalProjectDurationSeconds) * 100;
                      const isActive = seg.idx === activeSceneIndex;
                      return (
                        <div
                          key={seg.id}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          className={`absolute top-0 bottom-0 border-r border-dashed border-[#2A2F3D] px-1.5 flex items-center justify-between pointer-events-none ${
                            isActive ? 'bg-[#6366F1]/12' : ''
                          }`}
                        >
                          <span className="text-[9px] font-mono text-slate-400 tabular-nums">
                            {seg.startSec.toFixed(1)}s
                          </span>
                          <span
                            style={{ color: isActive ? '#A5B4FC' : '#64748B' }}
                            className="text-[9px] font-mono font-semibold"
                          >
                            S{seg.idx + 1}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Global Scene Boundary Vertical Dashed Guides across all Audio Tracks */}
                  <div className="absolute left-0 right-0 top-5 bottom-0 pointer-events-none flex">
                    {sceneSegments.map((seg) => {
                      const widthPct = (seg.durSec / totalProjectDurationSeconds) * 100;
                      const isActive = seg.idx === activeSceneIndex;
                      return (
                        <div
                          key={seg.id}
                          style={{ width: `${widthPct}%` }}
                          className={`h-full border-r border-dashed border-[#252A38] ${
                            isActive ? 'bg-[#6366F1]/[0.04]' : ''
                          }`}
                        />
                      );
                    })}
                  </div>

                  {/* Audio Track Rows */}
                  {audioTracks.map((track) => {
                    const trackClips = audioClips.filter((c) => c.trackId === track.id);
                    const isEffectivelyMuted = track.muted || (anyTrackSolo && !track.solo);

                    return (
                      <div
                        key={track.id}
                        onClick={() => onSelectAudioTrack(track.id)}
                        className="h-11 relative flex items-center"
                      >
                        {trackClips.length === 0 && (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-600 pointer-events-none">
                            Empty track — upload a full song or add a Studio Beat
                          </div>
                        )}

                        {trackClips.map((clip) => {
                          const leftPct =
                            (clip.timelineStart / totalProjectDurationSeconds) * 100;
                          const widthPct =
                            (clip.clipDuration / totalProjectDurationSeconds) * 100;
                          const clipDurationSec = Math.max(0.1, clip.clipDuration);
                          const fadeInPct = Math.min(
                            45,
                            (clip.fadeInSec / clipDurationSec) * 100
                          );
                          const fadeOutPct = Math.min(
                            45,
                            (clip.fadeOutSec / clipDurationSec) * 100
                          );
                          const isClipSelected = clip.id === selectedAudioClipId;

                          return (
                            <div
                              key={clip.id}
                              style={{
                                left: `${leftPct}%`,
                                width: `${Math.max(3, widthPct)}%`,
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectAudioTrack(track.id);
                                if (razorMode) {
                                  onSplitAudioClip(clip.id, clientXToGlobalSeconds(e.clientX));
                                  return;
                                }
                                onSelectAudioClip(clip.id);
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onSelectAudioClip(clip.id);
                                onOpenSongSectionPicker(clip.id);
                              }}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                if (razorMode) return;
                                onSelectAudioTrack(track.id);
                                onSelectAudioClip(clip.id);
                                audioDragRef.current = {
                                  mode: 'move',
                                  clipId: clip.id,
                                  startClientX: e.clientX,
                                  origTimelineStart: clip.timelineStart,
                                  origSourceOffset: clip.sourceOffset,
                                  origClipDuration: clip.clipDuration,
                                  sourceTotalDuration: clip.sourceTotalDuration,
                                  sourceType: clip.sourceType,
                                  fullSourcePeaks: clip.fullSourcePeaks,
                                  origFadeIn: clip.fadeInSec,
                                  origFadeOut: clip.fadeOutSec,
                                };
                              }}
                              className={`group/clip absolute top-1 bottom-1 rounded border overflow-hidden flex items-center justify-between px-1 transition-colors ${
                                razorMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                              } ${clip.muted || isEffectivelyMuted ? 'opacity-40' : ''} ${
                                isClipSelected
                                  ? 'bg-emerald-500/20 border-cyan-400'
                                  : 'bg-emerald-950/45 border-emerald-500/45 hover:border-cyan-400/75'
                              }`}
                            >
                              {/* Sliced Non-Destructive Waveform Bars */}
                              <div className="absolute inset-0 flex items-center gap-[2px] px-2 pointer-events-none opacity-75">
                                {clip.peaks.slice(0, 96).map((pk, idx) => (
                                  <div
                                    key={idx}
                                    style={{ height: `${Math.max(14, Math.round(pk * 82))}%` }}
                                    className="flex-1 rounded-full bg-emerald-400/80"
                                  />
                                ))}
                              </div>

                              {/* Visual Fade-In Slope Overlay */}
                              {fadeInPct > 0.5 && (
                                <svg
                                  viewBox="0 0 100 100"
                                  preserveAspectRatio="none"
                                  style={{ width: `${fadeInPct}%` }}
                                  className="absolute left-0 top-0 bottom-0 h-full pointer-events-none"
                                >
                                  <polygon points="0,0 100,0 0,100" fill="rgba(11,12,16,0.65)" />
                                  <line
                                    x1="0"
                                    y1="100"
                                    x2="100"
                                    y2="0"
                                    stroke="#22D3EE"
                                    strokeWidth="2"
                                  />
                                </svg>
                              )}

                              {/* Visual Fade-Out Slope Overlay */}
                              {fadeOutPct > 0.5 && (
                                <svg
                                  viewBox="0 0 100 100"
                                  preserveAspectRatio="none"
                                  style={{ width: `${fadeOutPct}%` }}
                                  className="absolute right-0 top-0 bottom-0 h-full pointer-events-none"
                                >
                                  <polygon points="0,0 100,0 100,100" fill="rgba(11,12,16,0.65)" />
                                  <line
                                    x1="0"
                                    y1="0"
                                    x2="100"
                                    y2="100"
                                    stroke="#22D3EE"
                                    strokeWidth="2"
                                  />
                                </svg>
                              )}

                              {/* Draggable Fade-In Handle */}
                              <div
                                style={{ left: `${Math.max(1, fadeInPct)}%` }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onSelectAudioClip(clip.id);
                                  audioDragRef.current = {
                                    mode: 'fade-in',
                                    clipId: clip.id,
                                    startClientX: e.clientX,
                                    origTimelineStart: clip.timelineStart,
                                    origSourceOffset: clip.sourceOffset,
                                    origClipDuration: clip.clipDuration,
                                    sourceTotalDuration: clip.sourceTotalDuration,
                                    sourceType: clip.sourceType,
                                    fullSourcePeaks: clip.fullSourcePeaks,
                                    origFadeIn: clip.fadeInSec,
                                    origFadeOut: clip.fadeOutSec,
                                  };
                                }}
                                title={`Fade In: ${clip.fadeInSec.toFixed(1)}s (drag horizontally)`}
                                className="absolute top-0.5 -translate-x-1/2 z-20 w-2.5 h-2.5 rounded-full bg-cyan-300 border border-[#0B0C10] cursor-ew-resize hover:scale-125 transition-transform"
                              />

                              {/* Draggable Fade-Out Handle */}
                              <div
                                style={{ right: `${Math.max(1, fadeOutPct)}%` }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onSelectAudioClip(clip.id);
                                  audioDragRef.current = {
                                    mode: 'fade-out',
                                    clipId: clip.id,
                                    startClientX: e.clientX,
                                    origTimelineStart: clip.timelineStart,
                                    origSourceOffset: clip.sourceOffset,
                                    origClipDuration: clip.clipDuration,
                                    sourceTotalDuration: clip.sourceTotalDuration,
                                    sourceType: clip.sourceType,
                                    fullSourcePeaks: clip.fullSourcePeaks,
                                    origFadeIn: clip.fadeInSec,
                                    origFadeOut: clip.fadeOutSec,
                                  };
                                }}
                                title={`Fade Out: ${clip.fadeOutSec.toFixed(1)}s (drag horizontally)`}
                                className="absolute top-0.5 translate-x-1/2 z-20 w-2.5 h-2.5 rounded-full bg-cyan-300 border border-[#0B0C10] cursor-ew-resize hover:scale-125 transition-transform"
                              />

                              {/* Left Non-Destructive Trim Handle (shifts timelineStart & sourceOffset) */}
                              <div
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onSelectAudioClip(clip.id);
                                  audioDragRef.current = {
                                    mode: 'trim-start',
                                    clipId: clip.id,
                                    startClientX: e.clientX,
                                    origTimelineStart: clip.timelineStart,
                                    origSourceOffset: clip.sourceOffset,
                                    origClipDuration: clip.clipDuration,
                                    sourceTotalDuration: clip.sourceTotalDuration,
                                    sourceType: clip.sourceType,
                                    fullSourcePeaks: clip.fullSourcePeaks,
                                    origFadeIn: clip.fadeInSec,
                                    origFadeOut: clip.fadeOutSec,
                                  };
                                }}
                                title="Non-destructive Left Trim (shifts start & song offset; drag back out to restore)"
                                className="relative z-10 w-1.5 h-5 rounded-sm bg-cyan-300 hover:bg-white cursor-ew-resize shrink-0"
                              />

                              {/* Clip Label + Inline Pick Song Section Button */}
                              <div className="relative z-10 flex items-center gap-1 min-w-0 px-1">
                                <span className="text-[10px] font-medium text-white bg-[#0B0C10]/85 px-1.5 py-0.5 rounded truncate pointer-events-none">
                                  {clip.name}
                                  {clip.sourceOffset > 0.05 && (
                                    <span className="ml-1 font-mono text-[9px] text-emerald-300">
                                      @{formatAudioClock(clip.sourceOffset, false)}
                                    </span>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectAudioClip(clip.id);
                                    onOpenSongSectionPicker(clip.id);
                                  }}
                                  title="Pick Song Section / Trim Source"
                                  aria-label={`Pick Song Section for ${clip.name}`}
                                  className="p-0.5 rounded bg-[#0B0C10]/90 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/50 transition-colors cursor-pointer shrink-0"
                                >
                                  <AudioWaveform className="w-2.5 h-2.5" />
                                </button>
                              </div>

                              {/* Right Non-Destructive Trim Handle */}
                              <div
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onSelectAudioClip(clip.id);
                                  audioDragRef.current = {
                                    mode: 'trim-end',
                                    clipId: clip.id,
                                    startClientX: e.clientX,
                                    origTimelineStart: clip.timelineStart,
                                    origSourceOffset: clip.sourceOffset,
                                    origClipDuration: clip.clipDuration,
                                    sourceTotalDuration: clip.sourceTotalDuration,
                                    sourceType: clip.sourceType,
                                    fullSourcePeaks: clip.fullSourcePeaks,
                                    origFadeIn: clip.fadeInSec,
                                    origFadeOut: clip.fadeOutSec,
                                  };
                                }}
                                title="Trim Audio End (non-destructive up to full song length)"
                                className="relative z-10 w-1.5 h-5 rounded-sm bg-cyan-300 hover:bg-white cursor-ew-resize shrink-0"
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}

                  {/* Global Multi-Scene Playhead Needle across all Audio Tracks */}
                  <div
                    style={{ left: `${globalPlayheadPct}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-[#10B981] pointer-events-none z-20"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
    </div>
  );
};

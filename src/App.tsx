/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { InspectorAndGraphPanel } from './components/InspectorAndGraphPanel';
import { InteractiveCanvasViewport } from './components/InteractiveCanvasViewport';
import { MultiSceneTimeline } from './components/MultiSceneTimeline';
import { PromptDirectorPanel } from './components/PromptDirectorPanel';
import {
  EngineRouterModal,
  ExportVideoModal,
  TeamMultiplayerModal,
} from './components/StudioModals';
import { TopHeaderBar } from './components/TopHeaderBar';
import {
  INITIAL_BRAND_KIT,
  INITIAL_COLLABORATORS,
  INITIAL_DEMO_SCENES,
} from './data/demoProject';
import {
  cloneAudioBufferRef,
  decodeUploadedAudioFile,
  extractWaveformPeaks,
  scheduleClipsOnContext,
  setAudioBuffer,
  STUDIO_BEATS,
  synthesizeStudioBeat,
} from './engine/audioEngine';
import {
  applyFallbackEditToLayer,
  buildFallbackSceneFromPrompt,
  MOTION_SKILLS,
  MotionSkillItem,
} from './engine/localFallbackGenerator';
import {
  AIEngineSettings,
  AspectRatioKey,
  AudioClip,
  BrandKit,
  Collaborator,
  CropBounds,
  FreeformElement,
  LayerType,
  MotionLayer,
  MotionPreset,
  MotionScene,
  StudioBeatPreset,
} from './types/motion';

const VALID_TYPES: LayerType[] = [
  'kinetic-text',
  'bar-chart',
  'chat-bubbles',
  'counter',
  'saas-card',
  'logo-intro',
  'freeform-group',
];

const VALID_PRESETS: MotionPreset[] = [
  'spring',
  'easeOutExpo',
  'overshoot',
  'slowInFastOut',
  'linear',
];

const MAX_UNDO_STEPS = 20;

function sanitizeElements(raw: unknown): FreeformElement[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((el, idx) => ({
      id: typeof el.id === 'string' && el.id ? el.id : `el-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      kind: (typeof el.kind === 'string' ? el.kind : 'circle') as FreeformElement['kind'],
      x: Number.isFinite(Number(el.x)) ? Number(el.x) : 0,
      y: Number.isFinite(Number(el.y)) ? Number(el.y) : 0,
      width: el.width !== undefined ? Number(el.width) : undefined,
      height: el.height !== undefined ? Number(el.height) : undefined,
      radius: el.radius !== undefined ? Number(el.radius) : undefined,
      sides: el.sides !== undefined ? Number(el.sides) : undefined,
      rotation: el.rotation !== undefined ? Number(el.rotation) : undefined,
      color: typeof el.color === 'string' ? el.color : undefined,
      strokeColor: typeof el.strokeColor === 'string' ? el.strokeColor : undefined,
      strokeWidth: el.strokeWidth !== undefined ? Number(el.strokeWidth) : undefined,
      opacity: el.opacity !== undefined ? Number(el.opacity) : undefined,
      glow: el.glow !== undefined ? Number(el.glow) : undefined,
      text: typeof el.text === 'string' ? el.text : undefined,
      fontSize: el.fontSize !== undefined ? Number(el.fontSize) : undefined,
      pathData: typeof el.pathData === 'string' ? el.pathData : undefined,
      iconName: typeof el.iconName === 'string' ? el.iconName : undefined,
      particleCount: el.particleCount !== undefined ? Number(el.particleCount) : undefined,
      keyframes: Array.isArray(el.keyframes) ? el.keyframes : undefined,
    }));
}

function sanitizeLayer(raw: Partial<MotionLayer>, maxFrames = 150): MotionLayer {
  const safeType: LayerType = VALID_TYPES.includes(raw.type as LayerType)
    ? (raw.type as LayerType)
    : Array.isArray(raw.props?.elements) && raw.props!.elements.length > 0
    ? 'freeform-group'
    : 'kinetic-text';

  const safePreset: MotionPreset = VALID_PRESETS.includes(
    raw.motionCurve?.preset as MotionPreset
  )
    ? (raw.motionCurve?.preset as MotionPreset)
    : 'overshoot';

  const start = Math.max(0, Math.min(maxFrames - 15, Math.round(raw.startFrame ?? 0)));
  const end = Math.max(start + 15, Math.min(maxFrames, Math.round(raw.endFrame ?? maxFrames)));

  const targetPeak =
    raw.motionCurve?.targetPeak !== undefined
      ? Math.max(0, Math.min(2.5, Number(raw.motionCurve.targetPeak)))
      : 1.0;

  return {
    id: raw.id || `layer-${Math.random().toString(36).slice(2, 8)}`,
    name: raw.name || 'Procedural Layer',
    type: safeType,
    startFrame: start,
    endFrame: end,
    locked: Boolean(raw.locked),
    hidden: Boolean(raw.hidden),
    crop: raw.crop,
    props: {
      text: raw.props?.text || 'Programmatic Motion',
      subtext: raw.props?.subtext || 'Deterministic 30 FPS Scene Graph',
      color: raw.props?.color || '#F8FAFC',
      accentColor: raw.props?.accentColor || '#6366F1',
      fontSize: Math.max(20, Math.min(120, Number(raw.props?.fontSize) || 58)),
      x: Math.max(8, Math.min(92, Number(raw.props?.x) || 50)),
      y: Math.max(10, Math.min(90, Number(raw.props?.y) || 50)),
      scale: Math.max(0.25, Math.min(2.5, Number(raw.props?.scale) || 0.95)),
      chartValues:
        Array.isArray(raw.props?.chartValues) && raw.props!.chartValues.length > 0
          ? raw.props!.chartValues.map((n) => Number(n) || 50)
          : [42, 68, 88, 96],
      chartLabels: raw.props?.chartLabels,
      counterTarget: Number(raw.props?.counterTarget) || 140,
      counterPrefix: raw.props?.counterPrefix ?? '+',
      counterSuffix: raw.props?.counterSuffix ?? '%',
      messages: raw.props?.messages,
      variant: raw.props?.variant || 'default',
      elements: sanitizeElements(raw.props?.elements),
      keyframes: Array.isArray(raw.props?.keyframes) ? raw.props.keyframes : undefined,
    },
    motionCurve: {
      preset: safePreset,
      easeIn: Math.max(0, Math.min(0.95, Number(raw.motionCurve?.easeIn ?? 0.22))),
      easeOut: Math.max(0, Math.min(0.95, Number(raw.motionCurve?.easeOut ?? 0.68))),
      bounce: Math.max(0, Math.min(1.0, Number(raw.motionCurve?.bounce ?? 0.35))),
      speed: Math.max(0.25, Math.min(2.5, Number(raw.motionCurve?.speed ?? 1.05))),
      targetPeak,
      cp1y:
        raw.motionCurve?.cp1y !== undefined
          ? Math.max(0, Math.min(2.5, Number(raw.motionCurve.cp1y)))
          : undefined,
      cp2y:
        raw.motionCurve?.cp2y !== undefined
          ? Math.max(0, Math.min(2.5, Number(raw.motionCurve.cp2y)))
          : undefined,
    },
  };
}

function sanitizeScene(raw: Partial<MotionScene>): MotionScene {
  const dur = Math.max(60, Math.min(600, Math.round(raw.durationInFrames || 150)));
  const rawLayers = Array.isArray(raw.layers) && raw.layers.length > 0 ? raw.layers : [];
  const layers =
    rawLayers.length > 0
      ? rawLayers.map((l) => sanitizeLayer(l, dur))
      : [MOTION_SKILLS[0].createLayer(dur, 0)];

  const validGradient =
    raw.backgroundGradient &&
    Array.isArray(raw.backgroundGradient.stops) &&
    raw.backgroundGradient.stops.length >= 2
      ? {
          type: (raw.backgroundGradient.type === 'radial' ? 'radial' : 'linear') as
            | 'linear'
            | 'radial',
          angle: Number(raw.backgroundGradient.angle ?? 135),
          stops: raw.backgroundGradient.stops.map((s) => ({
            offset: Math.max(0, Math.min(1, Number(s.offset) || 0)),
            color: typeof s.color === 'string' ? s.color : '#090A0F',
          })),
        }
      : undefined;

  return {
    id: raw.id || `scene-${Math.random().toString(36).slice(2, 8)}`,
    title: raw.title || 'AI Generated Scene',
    durationInFrames: dur,
    backgroundColor: raw.backgroundColor || '#090A0F',
    backgroundGradient: validGradient,
    crop: raw.crop,
    layers,
  };
}

export default function App() {
  const [projectTitle, setProjectTitle] = useState('Q4 Product Launch Reel');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('16:9');
  const [scenes, setScenes] = useState<MotionScene[]>(INITIAL_DEMO_SCENES);
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    INITIAL_DEMO_SCENES[0].layers[1]?.id || INITIAL_DEMO_SCENES[0].layers[0]?.id || null
  );

  // Playback & Editor Tool state (30 FPS deterministic clock)
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isLooping, setIsLooping] = useState<boolean>(true);
  const [cropMode, setCropMode] = useState<boolean>(false);

  // Audio & Music Track state
  const [audioClips, setAudioClips] = useState<AudioClip[]>([]);
  const [selectedAudioClipId, setSelectedAudioClipId] = useState<string | null>(null);
  const [isSynthesizingAudio, setIsSynthesizingAudio] = useState<boolean>(false);
  const [audioResyncToken, setAudioResyncToken] = useState<number>(0);

  // 20-step Undo / Redo history stacks
  const [pastScenes, setPastScenes] = useState<MotionScene[][]>([]);
  const [futureScenes, setFutureScenes] = useState<MotionScene[][]>([]);

  const pushHistorySnapshot = useCallback((snapshot: MotionScene[]) => {
    setPastScenes((prev) => [
      ...prev.slice(-(MAX_UNDO_STEPS - 1)),
      JSON.parse(JSON.stringify(snapshot)),
    ]);
    setFutureScenes([]);
  }, []);

  // Prompt Director state
  const [promptMode, setPromptMode] = useState<'new-scene' | 'edit-layer'>('new-scene');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [lastGenerationNote, setLastGenerationNote] = useState<string | null>(null);

  // Multi-Company BYOK API Hub & Modals
  const [engineSettings, setEngineSettings] = useState<AIEngineSettings>({
    provider: 'platform-gemini',
    geminiApiKey: '',
    anthropicApiKey: '',
    anthropicModel: 'claude-sonnet-4-5',
    openaiApiKey: '',
    openaiModel: 'gpt-4o',
    customBaseUrl: 'https://openrouter.ai/api/v1',
    customModelId: 'deepseek/deepseek-chat-v3-0324',
    customApiKey: '',
  });
  const [isEngineModalOpen, setIsEngineModalOpen] = useState(false);
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // Team & Brand Kit state
  const [collaborators, setCollaborators] = useState<Collaborator[]>(INITIAL_COLLABORATORS);
  const [brandKit, setBrandKit] = useState<BrandKit>(INITIAL_BRAND_KIT);

  const activeScene = scenes[activeSceneIndex] || scenes[0];
  const selectedLayer =
    activeScene.layers.find((l) => l.id === selectedLayerId) || null;

  const framesBeforeActive = scenes
    .slice(0, activeSceneIndex)
    .reduce((sum, s) => sum + s.durationInFrames, 0);
  const totalProjectFrames = scenes.reduce((sum, s) => sum + s.durationInFrames, 0);

  // Deterministic 30 FPS requestAnimationFrame loop (uses refs so layer edits never churn the loop)
  const frameRef = useRef<number>(currentFrame);
  frameRef.current = currentFrame;
  const scenesRef = useRef<MotionScene[]>(scenes);
  scenesRef.current = scenes;
  const activeSceneIndexRef = useRef<number>(activeSceneIndex);
  activeSceneIndexRef.current = activeSceneIndex;
  const lastTickRef = useRef<number>(0);

  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    const frameInterval = 1000 / 30;
    lastTickRef.current = performance.now();

    const step = (now: number) => {
      const elapsed = now - lastTickRef.current;
      if (elapsed >= frameInterval) {
        lastTickRef.current = now - (elapsed % frameInterval);

        const currScenes = scenesRef.current;
        const currIdx = activeSceneIndexRef.current;
        const currScene = currScenes[currIdx] || currScenes[0];
        const maxFrame = Math.max(0, currScene.durationInFrames - 1);
        const prevFrame = frameRef.current;

        if (prevFrame < maxFrame) {
          const nextF = prevFrame + 1;
          frameRef.current = nextF;
          setCurrentFrame(nextF);
        } else if (currScenes.length > 1) {
          const nextSceneIdx = currIdx + 1;
          if (nextSceneIdx < currScenes.length) {
            frameRef.current = 0;
            activeSceneIndexRef.current = nextSceneIdx;
            setActiveSceneIndex(nextSceneIdx);
            setSelectedLayerId(currScenes[nextSceneIdx].layers[0]?.id || null);
            setCurrentFrame(0);
          } else if (isLooping) {
            frameRef.current = 0;
            activeSceneIndexRef.current = 0;
            setActiveSceneIndex(0);
            setSelectedLayerId(currScenes[0].layers[0]?.id || null);
            setCurrentFrame(0);
            setAudioResyncToken((t) => t + 1);
          } else {
            setIsPlaying(false);
          }
        } else if (isLooping) {
          frameRef.current = 0;
          setCurrentFrame(0);
          setAudioResyncToken((t) => t + 1);
        } else {
          setIsPlaying(false);
        }
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isLooping]);

  // Live Web Audio Playback Synchronization (synced with Play, Pause, Loop & Scrub)
  const liveAudioCtxRef = useRef<AudioContext | null>(null);
  const liveAudioSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  const stopLiveAudio = useCallback(() => {
    liveAudioSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    });
    liveAudioSourcesRef.current = [];
  }, []);

  useEffect(() => {
    stopLiveAudio();

    if (!isPlaying || audioClips.length === 0 || isExportModalOpen) {
      return;
    }

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return;

    if (!liveAudioCtxRef.current || liveAudioCtxRef.current.state === 'closed') {
      liveAudioCtxRef.current = new AudioCtxCtor();
    }
    const ctx = liveAudioCtxRef.current;

    const startGlobalFrame = framesBeforeActive + frameRef.current;
    const launch = async () => {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        liveAudioSourcesRef.current = scheduleClipsOnContext(
          ctx,
          ctx.destination,
          audioClips,
          startGlobalFrame,
          30
        );
      } catch {
        // Browser autoplay guard until user clicks Play or adds audio
      }
    };
    launch();

    return () => {
      stopLiveAudio();
    };
  }, [
    isPlaying,
    audioClips,
    audioResyncToken,
    isExportModalOpen,
    framesBeforeActive,
    stopLiveAudio,
  ]);

  useEffect(() => {
    return () => {
      stopLiveAudio();
      liveAudioCtxRef.current?.close().catch(() => {});
    };
  }, [stopLiveAudio]);

  // Audio Track Handlers
  const handleUploadMusic = async (file: File) => {
    try {
      setIsSynthesizingAudio(true);
      const buffer = await decodeUploadedAudioFile(file);
      const id = `audio-${Math.random().toString(36).slice(2, 8)}`;
      setAudioBuffer(id, buffer);
      const nativeFrames = Math.max(30, Math.round(buffer.duration * 30));
      const clipEnd = Math.min(
        Math.max(totalProjectFrames, framesBeforeActive + activeScene.durationInFrames),
        framesBeforeActive + nativeFrames
      );
      const newClip: AudioClip = {
        id,
        name: file.name.replace(/\.[^.]+$/, ''),
        sourceType: 'upload',
        startFrame: framesBeforeActive,
        endFrame: Math.max(framesBeforeActive + 30, clipEnd),
        trimOffsetFrames: 0,
        totalDurationFrames: nativeFrames,
        volume: 0.9,
        fadeInSec: 0.3,
        fadeOutSec: 0.6,
        muted: false,
        peaks: extractWaveformPeaks(buffer, 120),
      };
      setAudioClips((prev) => [...prev, newClip]);
      setSelectedAudioClipId(id);
      setAudioResyncToken((t) => t + 1);
    } catch {
      setLastGenerationNote('Could not decode audio file. Try .mp3, .wav, or .ogg.');
    } finally {
      setIsSynthesizingAudio(false);
    }
  };

  const handleAddStudioBeat = async (preset: StudioBeatPreset) => {
    try {
      setIsSynthesizingAudio(true);
      const beatMeta = STUDIO_BEATS.find((b) => b.id === preset);
      const buffer = await synthesizeStudioBeat(preset, 16);
      const id = `beat-${Math.random().toString(36).slice(2, 8)}`;
      setAudioBuffer(id, buffer);
      const totalSpan = Math.max(totalProjectFrames, 150);
      const newClip: AudioClip = {
        id,
        name: beatMeta?.label || 'Studio Beat',
        sourceType: 'beat',
        beatPreset: preset,
        startFrame: 0,
        endFrame: totalSpan,
        trimOffsetFrames: 0,
        totalDurationFrames: Math.round(buffer.duration * 30),
        volume: 0.8,
        fadeInSec: 0.4,
        fadeOutSec: 0.8,
        muted: false,
        peaks: extractWaveformPeaks(buffer, 120),
      };
      setAudioClips((prev) => [...prev, newClip]);
      setSelectedAudioClipId(id);
      setAudioResyncToken((t) => t + 1);
      setIsPlaying(true);
    } finally {
      setIsSynthesizingAudio(false);
    }
  };

  const handleUpdateAudioClip = useCallback(
    (clipId: string, patch: Partial<AudioClip>) => {
      setAudioClips((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
      );
      setAudioResyncToken((t) => t + 1);
    },
    []
  );

  const handleSplitAudioClip = useCallback(
    (clipId: string, explicitGlobalFrame?: number) => {
      const target = audioClips.find((c) => c.id === clipId);
      if (!target || target.endFrame - target.startFrame < 30) return;

      let cut =
        explicitGlobalFrame !== undefined
          ? Math.round(explicitGlobalFrame)
          : framesBeforeActive + frameRef.current;
      if (cut <= target.startFrame + 12 || cut >= target.endFrame - 12) {
        cut = Math.round((target.startFrame + target.endFrame) / 2);
      }
      const splitRatio =
        (cut - target.startFrame) / Math.max(1, target.endFrame - target.startFrame);
      const peakIdx = Math.max(
        2,
        Math.min(target.peaks.length - 2, Math.round(splitRatio * target.peaks.length))
      );

      const secondId = `audio-${Math.random().toString(36).slice(2, 8)}`;
      cloneAudioBufferRef(target.id, secondId);

      const firstHalf: AudioClip = {
        ...target,
        endFrame: cut,
        peaks: target.peaks.slice(0, peakIdx),
      };
      const secondHalf: AudioClip = {
        ...target,
        id: secondId,
        name: target.name.endsWith('(Cut)') ? target.name : `${target.name} (Cut)`,
        startFrame: cut,
        trimOffsetFrames: target.trimOffsetFrames + (cut - target.startFrame),
        peaks: target.peaks.slice(peakIdx),
      };

      setAudioClips((prev) =>
        prev.flatMap((c) => (c.id === clipId ? [firstHalf, secondHalf] : [c]))
      );
      setSelectedAudioClipId(secondId);
      setAudioResyncToken((t) => t + 1);
    },
    [audioClips, framesBeforeActive]
  );

  const handleDeleteAudioClip = useCallback((clipId: string) => {
    setAudioClips((prev) => prev.filter((c) => c.id !== clipId));
    setSelectedAudioClipId((curr) => (curr === clipId ? null : curr));
    setAudioResyncToken((t) => t + 1);
  }, []);

  const handleStepFrame = useCallback(
    (delta: number) => {
      setIsPlaying(false);
      setCurrentFrame((prev) =>
        Math.max(0, Math.min(activeScene.durationInFrames - 1, prev + delta))
      );
    },
    [activeScene.durationInFrames]
  );

  const handleUndo = useCallback(() => {
    if (pastScenes.length === 0) return;
    const previous = pastScenes[pastScenes.length - 1];
    const nextSceneIdx = Math.min(activeSceneIndex, previous.length - 1);
    setPastScenes((prev) => prev.slice(0, -1));
    setFutureScenes((f) => [
      JSON.parse(JSON.stringify(scenes)),
      ...f.slice(0, MAX_UNDO_STEPS - 1),
    ]);
    setScenes(previous);
    setActiveSceneIndex(nextSceneIdx);
    setSelectedLayerId(previous[nextSceneIdx]?.layers[0]?.id || null);
  }, [pastScenes, scenes, activeSceneIndex]);

  const handleRedo = useCallback(() => {
    if (futureScenes.length === 0) return;
    const next = futureScenes[0];
    const nextSceneIdx = Math.min(activeSceneIndex, next.length - 1);
    setFutureScenes((prev) => prev.slice(1));
    setPastScenes((p) => [
      ...p.slice(-(MAX_UNDO_STEPS - 1)),
      JSON.parse(JSON.stringify(scenes)),
    ]);
    setScenes(next);
    setActiveSceneIndex(nextSceneIdx);
    setSelectedLayerId(next[nextSceneIdx]?.layers[0]?.id || null);
  }, [futureScenes, scenes, activeSceneIndex]);

  const handleSplitLayer = useCallback(
    (layerId?: string, explicitFrame?: number) => {
      const targetId = layerId || selectedLayerId || activeScene.layers[0]?.id;
      if (!targetId) return;
      const target = activeScene.layers.find((l) => l.id === targetId);
      if (!target) return;

      const minClipSpan = 8;
      if (target.endFrame - target.startFrame < minClipSpan * 2) return;

      let cutFrame = explicitFrame !== undefined ? Math.round(explicitFrame) : frameRef.current;
      if (cutFrame <= target.startFrame + minClipSpan || cutFrame >= target.endFrame - minClipSpan) {
        cutFrame = Math.round((target.startFrame + target.endFrame) / 2);
        setCurrentFrame(cutFrame);
      }

      pushHistorySnapshot(scenes);

      const secondHalf: MotionLayer = {
        ...JSON.parse(JSON.stringify(target)),
        id: `layer-${Math.random().toString(36).slice(2, 8)}`,
        name: target.name.endsWith('(Cut)') ? target.name : `${target.name} (Cut)`,
        startFrame: cutFrame,
        endFrame: target.endFrame,
      };

      setScenes((prev) =>
        prev.map((sc, idx) => {
          if (idx !== activeSceneIndex) return sc;
          const nextLayers: MotionLayer[] = [];
          for (const l of sc.layers) {
            if (l.id === target.id) {
              nextLayers.push({ ...l, endFrame: cutFrame });
              nextLayers.push(secondHalf);
            } else {
              nextLayers.push(l);
            }
          }
          return { ...sc, layers: nextLayers };
        })
      );
      setSelectedLayerId(secondHalf.id);
    },
    [activeScene, activeSceneIndex, pushHistorySnapshot, scenes, selectedLayerId]
  );

  const handleTrimLayerIn = useCallback(
    (layerId?: string) => {
      const targetId = layerId || selectedLayerId || activeScene.layers[0]?.id;
      if (!targetId) return;
      const target = activeScene.layers.find((l) => l.id === targetId);
      if (!target) return;

      const nextStart = Math.max(0, Math.min(target.endFrame - 8, frameRef.current));
      if (nextStart === target.startFrame) return;

      pushHistorySnapshot(scenes);
      setScenes((prev) =>
        prev.map((sc, idx) =>
          idx !== activeSceneIndex
            ? sc
            : {
                ...sc,
                layers: sc.layers.map((l) =>
                  l.id === target.id ? { ...l, startFrame: nextStart } : l
                ),
              }
        )
      );
      setSelectedLayerId(target.id);
    },
    [activeScene, activeSceneIndex, pushHistorySnapshot, scenes, selectedLayerId]
  );

  const handleTrimLayerOut = useCallback(
    (layerId?: string) => {
      const targetId = layerId || selectedLayerId || activeScene.layers[0]?.id;
      if (!targetId) return;
      const target = activeScene.layers.find((l) => l.id === targetId);
      if (!target) return;

      const nextEnd = Math.max(
        target.startFrame + 8,
        Math.min(activeScene.durationInFrames, frameRef.current)
      );
      if (nextEnd === target.endFrame) return;

      pushHistorySnapshot(scenes);
      setScenes((prev) =>
        prev.map((sc, idx) =>
          idx !== activeSceneIndex
            ? sc
            : {
                ...sc,
                layers: sc.layers.map((l) =>
                  l.id === target.id ? { ...l, endFrame: nextEnd } : l
                ),
              }
        )
      );
      setSelectedLayerId(target.id);
    },
    [activeScene, activeSceneIndex, pushHistorySnapshot, scenes, selectedLayerId]
  );

  const handleDuplicateLayer = useCallback(
    (layerId?: string) => {
      const targetId = layerId || selectedLayerId || activeScene.layers[0]?.id;
      if (!targetId) return;
      const target = activeScene.layers.find((l) => l.id === targetId);
      if (!target) return;

      pushHistorySnapshot(scenes);
      const copy: MotionLayer = {
        ...JSON.parse(JSON.stringify(target)),
        id: `layer-${Math.random().toString(36).slice(2, 8)}`,
        name: `${target.name} Copy`,
      };
      copy.props.y = Math.min(88, copy.props.y + 6);

      setScenes((prev) =>
        prev.map((sc, idx) => {
          if (idx !== activeSceneIndex) return sc;
          const insertIdx = sc.layers.findIndex((l) => l.id === target.id) + 1;
          return {
            ...sc,
            layers: [
              ...sc.layers.slice(0, insertIdx),
              copy,
              ...sc.layers.slice(insertIdx),
            ],
          };
        })
      );
      setSelectedLayerId(copy.id);
    },
    [activeScene, activeSceneIndex, pushHistorySnapshot, scenes, selectedLayerId]
  );

  const handleDeleteLayer = useCallback(
    (layerId: string) => {
      pushHistorySnapshot(scenes);
      setScenes((prev) =>
        prev.map((sc, idx) =>
          idx !== activeSceneIndex
            ? sc
            : { ...sc, layers: sc.layers.filter((l) => l.id !== layerId) }
        )
      );
      if (selectedLayerId === layerId) {
        const remaining = activeScene.layers.filter((l) => l.id !== layerId);
        setSelectedLayerId(remaining[0]?.id || null);
      }
    },
    [activeScene.layers, activeSceneIndex, pushHistorySnapshot, scenes, selectedLayerId]
  );

  const handleToggleLockLayer = useCallback(
    (layerId: string) => {
      pushHistorySnapshot(scenes);
      setScenes((prev) =>
        prev.map((sc, idx) =>
          idx !== activeSceneIndex
            ? sc
            : {
                ...sc,
                layers: sc.layers.map((l) =>
                  l.id === layerId ? { ...l, locked: !l.locked } : l
                ),
              }
        )
      );
    },
    [activeSceneIndex, pushHistorySnapshot, scenes]
  );

  const handleToggleHideLayer = useCallback(
    (layerId: string) => {
      pushHistorySnapshot(scenes);
      setScenes((prev) =>
        prev.map((sc, idx) =>
          idx !== activeSceneIndex
            ? sc
            : {
                ...sc,
                layers: sc.layers.map((l) =>
                  l.id === layerId ? { ...l, hidden: !l.hidden } : l
                ),
              }
        )
      );
    },
    [activeSceneIndex, pushHistorySnapshot, scenes]
  );

  const handleUpdateLayerCrop = useCallback(
    (layerId: string, crop: CropBounds) => {
      setScenes((prev) =>
        prev.map((sc, idx) =>
          idx !== activeSceneIndex
            ? sc
            : {
                ...sc,
                layers: sc.layers.map((l) => (l.id === layerId ? { ...l, crop } : l)),
              }
        )
      );
    },
    [activeSceneIndex]
  );

  const handleUpdateSceneCrop = useCallback(
    (crop: CropBounds) => {
      setScenes((prev) =>
        prev.map((sc, idx) => (idx !== activeSceneIndex ? sc : { ...sc, crop }))
      );
    },
    [activeSceneIndex]
  );

  const handleRippleCutRange = useCallback(
    (rawStart: number, rawEnd: number) => {
      const dur = activeScene.durationInFrames;
      const cutStart = Math.max(0, Math.min(dur - 1, Math.round(Math.min(rawStart, rawEnd))));
      const cutEnd = Math.max(cutStart + 1, Math.min(dur, Math.round(Math.max(rawStart, rawEnd))));
      const cutLen = cutEnd - cutStart;
      if (cutLen < 2 || dur - cutLen < 15) return;

      pushHistorySnapshot(scenes);

      const newDuration = dur - cutLen;
      let nextSelectedId = selectedLayerId;

      setScenes((prev) =>
        prev.map((sc, idx) => {
          if (idx !== activeSceneIndex) return sc;
          const updatedLayers: MotionLayer[] = [];

          for (const l of sc.layers) {
            if (l.endFrame <= cutStart) {
              updatedLayers.push(l);
            } else if (l.startFrame >= cutEnd) {
              updatedLayers.push({
                ...l,
                startFrame: l.startFrame - cutLen,
                endFrame: l.endFrame - cutLen,
              });
            } else if (l.startFrame >= cutStart && l.endFrame <= cutEnd) {
              if (l.id === nextSelectedId) nextSelectedId = null;
            } else if (l.startFrame < cutStart && l.endFrame <= cutEnd) {
              if (cutStart - l.startFrame >= 4) {
                updatedLayers.push({ ...l, endFrame: cutStart });
              }
            } else if (l.startFrame >= cutStart && l.endFrame > cutEnd) {
              const nextEnd = l.endFrame - cutLen;
              if (nextEnd - cutStart >= 4) {
                updatedLayers.push({ ...l, startFrame: cutStart, endFrame: nextEnd });
              }
            } else {
              if (cutStart - l.startFrame >= 4) {
                updatedLayers.push({ ...l, endFrame: cutStart });
              }
              const tailEnd = l.endFrame - cutLen;
              if (tailEnd - cutStart >= 4) {
                updatedLayers.push({
                  ...JSON.parse(JSON.stringify(l)),
                  id: `layer-${Math.random().toString(36).slice(2, 8)}`,
                  name: l.name.endsWith('(Cut)') ? l.name : `${l.name} (Cut)`,
                  startFrame: cutStart,
                  endFrame: tailEnd,
                });
              }
            }
          }

          return {
            ...sc,
            durationInFrames: newDuration,
            layers: updatedLayers,
          };
        })
      );

      setCurrentFrame((f) => Math.max(0, Math.min(newDuration - 1, f >= cutStart ? cutStart : f)));
      if (!nextSelectedId) {
        setSelectedLayerId(null);
      }
    },
    [activeScene.durationInFrames, activeSceneIndex, pushHistorySnapshot, scenes, selectedLayerId]
  );

  // Studio keyboard shortcuts (Space, Arrows, S=Split, C=Crop, [/]=Trim, Del, Ctrl+D, Ctrl+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleStepFrame(e.shiftKey ? -10 : -1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleStepFrame(e.shiftKey ? 10 : 1);
      } else if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && key === 'd') {
        e.preventDefault();
        if (e.shiftKey) handleSplitLayer();
        else handleDuplicateLayer();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && key === 's') {
        e.preventDefault();
        handleSplitLayer();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && key === 'c') {
        e.preventDefault();
        setCropMode((prev) => !prev);
      } else if (e.key === '[') {
        e.preventDefault();
        handleTrimLayerIn();
      } else if (e.key === ']') {
        e.preventDefault();
        handleTrimLayerOut();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayerId) {
        e.preventDefault();
        handleDeleteLayer(selectedLayerId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleStepFrame,
    handleUndo,
    handleRedo,
    handleSplitLayer,
    handleDuplicateLayer,
    handleTrimLayerIn,
    handleTrimLayerOut,
    handleDeleteLayer,
    selectedLayerId,
  ]);

  const handleSelectScene = (index: number) => {
    const clamped = Math.max(0, Math.min(scenes.length - 1, index));
    setActiveSceneIndex(clamped);
    setCurrentFrame(0);
    setSelectedLayerId(scenes[clamped]?.layers[0]?.id || null);
    setAudioResyncToken((t) => t + 1);
  };

  const handleAddScene = () => {
    pushHistorySnapshot(scenes);
    const newIndex = scenes.length + 1;
    const defaultLayer = MOTION_SKILLS[0].createLayer(150, 0);
    defaultLayer.props.accentColor = brandKit.primaryColor;
    const newScene: MotionScene = {
      id: `scene-${Math.random().toString(36).slice(2, 8)}`,
      title: `0${newIndex} · New Scene`,
      durationInFrames: 150,
      backgroundColor: brandKit.surfaceColor || '#090A0F',
      layers: [defaultLayer],
    };
    setScenes((prev) => [...prev, newScene]);
    setActiveSceneIndex(scenes.length);
    setSelectedLayerId(defaultLayer.id);
    setCurrentFrame(0);
  };

  const handleDuplicateScene = () => {
    pushHistorySnapshot(scenes);
    const copy: MotionScene = JSON.parse(JSON.stringify(activeScene));
    copy.id = `scene-${Math.random().toString(36).slice(2, 8)}`;
    copy.title = `${activeScene.title} (Copy)`;
    copy.layers = copy.layers.map((l) => ({
      ...l,
      id: `layer-${Math.random().toString(36).slice(2, 8)}`,
    }));

    const insertAt = activeSceneIndex + 1;
    setScenes((prev) => [
      ...prev.slice(0, insertAt),
      copy,
      ...prev.slice(insertAt),
    ]);
    setActiveSceneIndex(insertAt);
    setSelectedLayerId(copy.layers[0]?.id || null);
    setCurrentFrame(0);
  };

  const handleDeleteScene = (index: number) => {
    if (scenes.length <= 1) return;
    pushHistorySnapshot(scenes);
    const nextScenes = scenes.filter((_, i) => i !== index);
    const nextIdx = Math.max(
      0,
      Math.min(nextScenes.length - 1, activeSceneIndex >= index ? activeSceneIndex - 1 : activeSceneIndex)
    );
    setScenes(nextScenes);
    setActiveSceneIndex(nextIdx);
    setSelectedLayerId(nextScenes[nextIdx]?.layers[0]?.id || null);
    setCurrentFrame(0);
  };

  const handleUpdateSceneDuration = (durationInFrames: number) => {
    pushHistorySnapshot(scenes);
    setScenes((prev) =>
      prev.map((sc, idx) => {
        if (idx !== activeSceneIndex) return sc;
        const oldDur = sc.durationInFrames;
        return {
          ...sc,
          durationInFrames,
          layers: sc.layers.map((l) => ({
            ...l,
            startFrame: Math.min(durationInFrames - 10, l.startFrame),
            endFrame:
              l.endFrame >= oldDur - 2
                ? durationInFrames
                : Math.min(durationInFrames, Math.max(l.startFrame + 10, l.endFrame)),
          })),
        };
      })
    );
    setCurrentFrame((f) => Math.min(f, durationInFrames - 1));
  };

  const handleUpdateLayer = useCallback(
    (layerId: string, updater: (layer: MotionLayer) => MotionLayer) => {
      setScenes((prev) =>
        prev.map((sc, idx) =>
          idx !== activeSceneIndex
            ? sc
            : {
                ...sc,
                layers: sc.layers.map((l) => (l.id === layerId ? updater(l) : l)),
              }
        )
      );
    },
    [activeSceneIndex]
  );

  const handleMoveLayerPosition = useCallback(
    (layerId: string, newX: number, newY: number) => {
      handleUpdateLayer(layerId, (l) => ({
        ...l,
        props: { ...l.props, x: newX, y: newY },
      }));
    },
    [handleUpdateLayer]
  );

  const handleUpdateLayerTiming = useCallback(
    (layerId: string, startFrame: number, endFrame: number) => {
      handleUpdateLayer(layerId, (l) => ({
        ...l,
        startFrame,
        endFrame,
      }));
    },
    [handleUpdateLayer]
  );

  const handleInsertSkill = (skill: MotionSkillItem) => {
    pushHistorySnapshot(scenes);
    const newLayer = skill.createLayer(
      activeScene.durationInFrames,
      activeScene.layers.length
    );
    if (activeScene.layers.length > 0) {
      const offsetStep = ((activeScene.layers.length % 3) - 1) * 14;
      newLayer.props.y = Math.max(22, Math.min(78, 50 + offsetStep));
    }

    setScenes((prev) =>
      prev.map((sc, idx) =>
        idx !== activeSceneIndex ? sc : { ...sc, layers: [...sc.layers, newLayer] }
      )
    );
    setSelectedLayerId(newLayer.id);
    setCurrentFrame(newLayer.startFrame);
    setIsPlaying(true);
  };

  const handleUpdateSceneBg = (bg: string) => {
    setScenes((prev) =>
      prev.map((sc, idx) =>
        idx !== activeSceneIndex ? sc : { ...sc, backgroundColor: bg }
      )
    );
  };

  const handleApplyBrandKitToScenes = () => {
    pushHistorySnapshot(scenes);
    setScenes((prev) =>
      prev.map((sc) => ({
        ...sc,
        backgroundColor: brandKit.surfaceColor,
        layers: sc.layers.map((l, i) => ({
          ...l,
          props: {
            ...l.props,
            color: brandKit.textColor,
            accentColor: i % 2 === 0 ? brandKit.primaryColor : brandKit.accentColor,
          },
        })),
      }))
    );
  };

  const handleSubmitPrompt = async (prompt: string) => {
    setIsGenerating(true);
    setLastGenerationNote(null);

    let customApiKey = '';
    let modelId = '';
    let customBaseUrl = '';

    if (engineSettings.provider === 'byok-gemini') {
      customApiKey = engineSettings.geminiApiKey;
    } else if (engineSettings.provider === 'anthropic') {
      customApiKey = engineSettings.anthropicApiKey;
      modelId = engineSettings.anthropicModel;
    } else if (engineSettings.provider === 'openai') {
      customApiKey = engineSettings.openaiApiKey;
      modelId = engineSettings.openaiModel;
    } else if (engineSettings.provider === 'openrouter-custom') {
      customApiKey = engineSettings.customApiKey;
      modelId = engineSettings.customModelId;
      customBaseUrl = engineSettings.customBaseUrl;
    }

    try {
      const response = await fetch('/api/motion/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          promptMode,
          selectedLayer: promptMode === 'edit-layer' ? selectedLayer : undefined,
          brandKit,
          provider: engineSettings.provider,
          customApiKey,
          modelId,
          customBaseUrl,
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `HTTP ${response.status}`);
      }

      const result = (await response.json()) as {
        provider: string;
        mode: 'new-scene' | 'edit-layer';
        data: unknown;
      };

      pushHistorySnapshot(scenes);

      if (promptMode === 'edit-layer' && selectedLayer) {
        const cleanLayer = sanitizeLayer(
          result.data as Partial<MotionLayer>,
          activeScene.durationInFrames
        );
        cleanLayer.id = selectedLayer.id;
        handleUpdateLayer(selectedLayer.id, () => cleanLayer);
        setCurrentFrame(cleanLayer.startFrame);
        setIsPlaying(true);
        setLastGenerationNote(`Updated layer via ${result.provider}`);
      } else {
        const cleanScene = sanitizeScene(result.data as Partial<MotionScene>);
        cleanScene.title = `${String(scenes.length + 1).padStart(2, '0')} · ${cleanScene.title}`;
        setScenes((prev) => [...prev, cleanScene]);
        setActiveSceneIndex(scenes.length);
        setSelectedLayerId(cleanScene.layers[0]?.id || null);
        setCurrentFrame(0);
        setIsPlaying(true);
        setLastGenerationNote(`Generated freeform Scene ${scenes.length + 1} via ${result.provider}`);
      }
    } catch {
      pushHistorySnapshot(scenes);
      if (promptMode === 'edit-layer' && selectedLayer) {
        const fallbackLayer = applyFallbackEditToLayer(selectedLayer, prompt);
        handleUpdateLayer(selectedLayer.id, () => fallbackLayer);
        setCurrentFrame(fallbackLayer.startFrame);
        setIsPlaying(true);
        setLastGenerationNote('Applied deterministic procedural layer update');
      } else {
        const fallbackScene = buildFallbackSceneFromPrompt(prompt);
        fallbackScene.title = `${String(scenes.length + 1).padStart(2, '0')} · ${fallbackScene.title}`;
        setScenes((prev) => [...prev, fallbackScene]);
        setActiveSceneIndex(scenes.length);
        setSelectedLayerId(fallbackScene.layers[0]?.id || null);
        setCurrentFrame(0);
        setIsPlaying(true);
        setLastGenerationNote(`Compiled custom vector Scene ${scenes.length + 1}`);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="h-screen w-screen bg-[#090A0F] text-[#F1F5F9] flex flex-col overflow-hidden">
      {/* Top Studio Header Bar */}
      <TopHeaderBar
        projectTitle={projectTitle}
        onProjectTitleChange={setProjectTitle}
        aspectRatio={aspectRatio}
        onAspectRatioChange={setAspectRatio}
        engineSettings={engineSettings}
        onOpenEngineModal={() => setIsEngineModalOpen(true)}
        collaboratorCount={collaborators.length}
        onOpenTeamModal={() => setIsTeamModalOpen(true)}
        onOpenExportModal={() => {
          setIsPlaying(false);
          setIsExportModalOpen(true);
        }}
      />

      {/* Middle 3-Column Studio Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Panel: Gemini Prompt Director & 8 Motion Skills */}
        <PromptDirectorPanel
          promptMode={promptMode}
          onPromptModeChange={setPromptMode}
          selectedLayer={selectedLayer}
          sceneLayers={activeScene.layers}
          selectedLayerId={selectedLayerId}
          onSelectLayer={(id) => setSelectedLayerId(id)}
          onDeleteLayer={handleDeleteLayer}
          onInsertSkill={handleInsertSkill}
          onSubmitPrompt={handleSubmitPrompt}
          isGenerating={isGenerating}
          lastGenerationNote={lastGenerationNote}
        />

        {/* Center Panel: Interactive Live Canvas with Crop Tool Overlay */}
        <InteractiveCanvasViewport
          scene={activeScene}
          currentFrame={currentFrame}
          aspectRatio={aspectRatio}
          selectedLayerId={selectedLayerId}
          onSelectLayer={setSelectedLayerId}
          onMoveLayerPosition={handleMoveLayerPosition}
          cropMode={cropMode}
          onToggleCropMode={() => setCropMode((c) => !c)}
          onUpdateLayerCrop={handleUpdateLayerCrop}
          onUpdateSceneCrop={handleUpdateSceneCrop}
        />

        {/* Right Panel: Constants Inspector & 0-250% Motion Graph Editor */}
        <InspectorAndGraphPanel
          scene={activeScene}
          selectedLayer={selectedLayer}
          currentFrame={currentFrame}
          onUpdateLayer={handleUpdateLayer}
          onUpdateSceneBg={handleUpdateSceneBg}
          onToggleLockLayer={handleToggleLockLayer}
          onToggleHideLayer={handleToggleHideLayer}
          onUpdateLayerCrop={handleUpdateLayerCrop}
        />
      </div>

      {/* Bottom Panel: Multi-Scene Timeline, Editor Toolbar & Audio Waveform Track */}
      <MultiSceneTimeline
        scenes={scenes}
        activeSceneIndex={activeSceneIndex}
        onSelectScene={handleSelectScene}
        onAddScene={handleAddScene}
        onDuplicateScene={handleDuplicateScene}
        onDeleteScene={handleDeleteScene}
        onUpdateSceneDuration={handleUpdateSceneDuration}
        currentFrame={currentFrame}
        onScrubFrame={(f) => {
          setIsPlaying(false);
          setCurrentFrame(f);
        }}
        onStepFrame={handleStepFrame}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onStop={() => {
          setIsPlaying(false);
          setCurrentFrame(0);
          setAudioResyncToken((t) => t + 1);
        }}
        isLooping={isLooping}
        onToggleLoop={() => setIsLooping((l) => !l)}
        selectedLayerId={selectedLayerId}
        onSelectLayer={(id) => setSelectedLayerId(id)}
        onUpdateLayerTiming={handleUpdateLayerTiming}
        onSplitLayer={handleSplitLayer}
        onTrimLayerIn={handleTrimLayerIn}
        onTrimLayerOut={handleTrimLayerOut}
        onDuplicateLayer={handleDuplicateLayer}
        onDeleteLayer={handleDeleteLayer}
        onToggleLockLayer={handleToggleLockLayer}
        onToggleHideLayer={handleToggleHideLayer}
        cropMode={cropMode}
        onToggleCropMode={() => setCropMode((c) => !c)}
        onRippleCutRange={handleRippleCutRange}
        canUndo={pastScenes.length > 0}
        canRedo={futureScenes.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        audioClips={audioClips}
        selectedAudioClipId={selectedAudioClipId}
        onSelectAudioClip={setSelectedAudioClipId}
        onUploadMusic={handleUploadMusic}
        onAddStudioBeat={handleAddStudioBeat}
        onUpdateAudioClip={handleUpdateAudioClip}
        onSplitAudioClip={handleSplitAudioClip}
        onDeleteAudioClip={handleDeleteAudioClip}
        isSynthesizingAudio={isSynthesizingAudio}
      />

      {/* Modals: Multi-Company BYOK API Hub, Team & Multiplayer, WebM + Audio Video Export */}
      <EngineRouterModal
        isOpen={isEngineModalOpen}
        onClose={() => setIsEngineModalOpen(false)}
        settings={engineSettings}
        onUpdateSettings={setEngineSettings}
      />

      <TeamMultiplayerModal
        isOpen={isTeamModalOpen}
        onClose={() => setIsTeamModalOpen(false)}
        collaborators={collaborators}
        onUpdateRole={(id, role) =>
          setCollaborators((prev) =>
            prev.map((c) => (c.id === id ? { ...c, role } : c))
          )
        }
        onInviteCollaborator={(name, email, role) =>
          setCollaborators((prev) => [
            ...prev,
            {
              id: `collab-${Math.random().toString(36).slice(2, 7)}`,
              name,
              email,
              role,
              avatarColor: '#6366F1',
            },
          ])
        }
        brandKit={brandKit}
        onUpdateBrandKit={setBrandKit}
        onApplyBrandKitToScenes={handleApplyBrandKitToScenes}
      />

      <ExportVideoModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        scenes={scenes}
        audioClips={audioClips}
        aspectRatio={aspectRatio}
        projectTitle={projectTitle}
      />
    </div>
  );
}

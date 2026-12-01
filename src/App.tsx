/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { InspectorAndGraphPanel } from './components/InspectorAndGraphPanel';
import { InteractiveCanvasViewport } from './components/InteractiveCanvasViewport';
import { MultiSceneTimeline } from './components/MultiSceneTimeline';
import { LeftRailTab, PromptDirectorPanel } from './components/PromptDirectorPanel';
import {
  CloudProjectsModal,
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
  buildMultiSceneFallback,
  PakistanSmePreset,
} from './data/smePresets';
import {
  cloneAudioBufferRef,
  decodeUploadedAudioFile,
  extractWaveformPeaks,
  ScheduledAudioSession,
  scheduleClipsOnContext,
  setAudioBuffer,
  STUDIO_BEATS,
  synthesizeStudioBeat,
} from './engine/audioEngine';
import {
  applyFallbackEditToLayer,
  MOTION_SKILLS,
  MotionSkillItem,
} from './engine/localFallbackGenerator';
import { runDeterministicQaHeal } from './engine/qaSelfHealer';
import {
  signInWithGoogle,
  signOutGoogle,
  subscribeToAuth,
} from './firebase';
import {
  deleteSavedProject,
  listAllProjects,
  loadProjectById,
  saveProject,
} from './services/projectStorage';
import {
  AIEngineSettings,
  AgentStepTrace,
  AspectRatioKey,
  AudioClip,
  AudioTrack,
  BrandKit,
  CloudProjectRecord,
  Collaborator,
  CropBounds,
  FreeformElement,
  LanguageMode,
  LayerType,
  MotionLayer,
  MotionPreset,
  MotionScene,
  RuntimeBackendLabel,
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
      x2: el.x2 !== undefined && Number.isFinite(Number(el.x2)) ? Number(el.x2) : undefined,
      y2: el.y2 !== undefined && Number.isFinite(Number(el.y2)) ? Number(el.y2) : undefined,
      points: Array.isArray(el.points)
        ? el.points
            .filter((p): p is { x: unknown; y: unknown } => Boolean(p && typeof p === 'object'))
            .map((p) => ({
              x: Number.isFinite(Number(p.x)) ? Number(p.x) : 0,
              y: Number.isFinite(Number(p.y)) ? Number(p.y) : 0,
            }))
        : undefined,
      width: el.width !== undefined ? Number(el.width) : undefined,
      height: el.height !== undefined ? Number(el.height) : undefined,
      radius: el.radius !== undefined ? Number(el.radius) : undefined,
      sides: el.sides !== undefined ? Number(el.sides) : undefined,
      startAngle: el.startAngle !== undefined ? Number(el.startAngle) : undefined,
      endAngle: el.endAngle !== undefined ? Number(el.endAngle) : undefined,
      rotation: el.rotation !== undefined ? Number(el.rotation) : undefined,
      color: typeof el.color === 'string' ? el.color : undefined,
      strokeColor: typeof el.strokeColor === 'string' ? el.strokeColor : undefined,
      strokeWidth: el.strokeWidth !== undefined ? Number(el.strokeWidth) : undefined,
      fillOpacity: el.fillOpacity !== undefined ? Number(el.fillOpacity) : undefined,
      dashed: typeof el.dashed === 'boolean' ? el.dashed : undefined,
      drawProgress: el.drawProgress !== undefined ? Number(el.drawProgress) : undefined,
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
      text: raw.props?.text || '',
      subtext: raw.props?.subtext || '',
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
      textDirection:
        raw.props?.textDirection === 'rtl'
          ? 'rtl'
          : raw.props?.textDirection === 'ltr'
          ? 'ltr'
          : undefined,
      fontFamily:
        raw.props?.fontFamily === 'urdu' ||
        raw.props?.fontFamily === 'mono' ||
        raw.props?.fontFamily === 'sans'
          ? raw.props.fontFamily
          : undefined,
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
    backgroundColor: raw.backgroundColor || '#0B0C10',
    backgroundGradient: validGradient,
    crop: raw.crop,
    layers,
    captions: Array.isArray(raw.captions) ? raw.captions : undefined,
    languageMode: raw.languageMode,
    qaAuditNotes: Array.isArray(raw.qaAuditNotes) ? raw.qaAuditNotes : undefined,
  };
}

const INITIAL_AGENT_TRACE: AgentStepTrace[] = [
  {
    agentId: 'director',
    name: 'Agent 1 · Creative Director',
    role: 'Storyboard, Pacing & Kinetic Script',
    status: 'idle',
    summary: 'Ready to convert English, Urdu, Roman Urdu, or voice briefs into a 2–3 scene storyboard.',
    decisions: [],
  },
  {
    agentId: 'architect',
    name: 'Agent 2 · Procedural Motion Architect',
    role: 'Vector Synthesis, Charts & 0–250% Keyframes',
    status: 'idle',
    summary: 'Ready to synthesize freeform 2D vectors, charts, and uncompressed 0–250% motion curves.',
    decisions: [],
  },
  {
    agentId: 'qa',
    name: 'Agent 3 · Self-Healing QA & Accessibility',
    role: 'WCAG AA Contrast, Overflow, Chart Math & Captions',
    status: 'idle',
    summary: 'Ready to audit contrast, clamp overflow, verify chart math, and sync bottom captions.',
    decisions: [],
  },
];

export default function App() {
  const [projectTitle, setProjectTitle] = useState('Q4 Product Launch Reel');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('16:9');
  const [scenes, setScenes] = useState<MotionScene[]>(INITIAL_DEMO_SCENES);
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    INITIAL_DEMO_SCENES[0].layers[1]?.id || INITIAL_DEMO_SCENES[0].layers[0]?.id || null
  );

  // Pro Focus Mode & Collapsible Side Drawers
  const [leftRailTab, setLeftRailTab] = useState<LeftRailTab>('director');
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const [autoOpenInspectorOnSelect, setAutoOpenInspectorOnSelect] = useState<boolean>(true);
  const preFocusPanelsRef = useRef<{ left: LeftRailTab; right: boolean }>({
    left: 'director',
    right: true,
  });

  const isFocusMode = leftRailTab === null && !isInspectorOpen;

  const handleToggleFocusMode = useCallback(() => {
    if (leftRailTab !== null || isInspectorOpen) {
      preFocusPanelsRef.current = {
        left: leftRailTab ?? 'director',
        right: isInspectorOpen,
      };
      setLeftRailTab(null);
      setIsInspectorOpen(false);
    } else {
      setLeftRailTab(preFocusPanelsRef.current.left || 'director');
      setIsInspectorOpen(preFocusPanelsRef.current.right);
    }
  }, [isInspectorOpen, leftRailTab]);

  const handleSelectLayerWithInspector = useCallback(
    (id: string | null) => {
      setSelectedLayerId(id);
      if (id && autoOpenInspectorOnSelect && !isFocusMode) {
        setIsInspectorOpen(true);
      }
    },
    [autoOpenInspectorOnSelect, isFocusMode]
  );

  // Playback & Editor Tool state (30 FPS clock)
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isLooping, setIsLooping] = useState<boolean>(true);
  const [cropMode, setCropMode] = useState<boolean>(false);

  // Unlimited Multi-Track Audio Engine state
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([
    { id: 'track-1', name: 'Audio Track 1', muted: false, solo: false, volume: 1.0 },
  ]);
  const [selectedAudioTrackId, setSelectedAudioTrackId] = useState<string>('track-1');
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

  // Prompt Director, 3-Agent Pipeline & Pakistan Local SME Mode state
  const [promptMode, setPromptMode] = useState<'new-scene' | 'edit-layer'>('new-scene');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('en');
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [lastGenerationNote, setLastGenerationNote] = useState<string | null>(null);
  const [offlineWarning, setOfflineWarning] = useState<string | null>(null);
  const [agentTrace, setAgentTrace] = useState<AgentStepTrace[]>(INITIAL_AGENT_TRACE);
  const [platformDefaultBackend, setPlatformDefaultBackend] =
    useState<RuntimeBackendLabel>('AI Studio Gemini');
  const [liveRuntimeBackend, setLiveRuntimeBackend] = useState<RuntimeBackendLabel | null>(null);

  // Firebase Auth & Cloud Project Persistence state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [cloudProjectId, setCloudProjectId] = useState<string | null>(null);
  const [savedProjects, setSavedProjects] = useState<CloudProjectRecord[]>([]);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [isLoadingCloudProjects, setIsLoadingCloudProjects] = useState(false);
  const [isSavingCloud, setIsSavingCloud] = useState(false);
  const [justSavedCloud, setJustSavedCloud] = useState(false);
  const [cloudStatusBanner, setCloudStatusBanner] = useState<string | null>(null);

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

  // Subscribe to Firebase Google Auth state
  useEffect(() => {
    const unsub = subscribeToAuth((u) => setAuthUser(u));
    return () => unsub();
  }, []);

  // Detect active platform Gemini backend (Vertex AI Cloud Run vs AI Studio Gemini)
  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { runtimeBackend?: RuntimeBackendLabel } | null) => {
        if (
          !cancelled &&
          data?.runtimeBackend &&
          (data.runtimeBackend === 'Vertex AI Cloud Run' ||
            data.runtimeBackend === 'AI Studio Gemini')
        ) {
          setPlatformDefaultBackend(data.runtimeBackend);
        }
      })
      .catch(() => {
        // Keep default preview label
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-load shared project from ?project=<id> URL parameter on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('project');
    if (!sharedId) return;

    let cancelled = false;
    loadProjectById(sharedId)
      .then((record) => {
        if (cancelled || !record || !Array.isArray(record.scenes) || record.scenes.length === 0) {
          return;
        }
        const cleaned = record.scenes.map((s) => sanitizeScene(s));
        setProjectTitle(record.title);
        setAspectRatio(record.aspectRatio);
        setLanguageMode(record.languageMode || 'en');
        setScenes(cleaned);
        setActiveSceneIndex(0);
        setSelectedLayerId(cleaned[0]?.layers[0]?.id || null);
        setCurrentFrame(0);
        if (record.brandKit) {
          setBrandKit(record.brandKit);
        }
        setCloudProjectId(record.id);
        setLastGenerationNote(
          `Loaded shared project "${record.title}" (${record.storageSource === 'firestore' ? 'Firestore Cloud' : 'Local Studio'})`
        );
      })
      .catch(() => {
        // Silently keep default studio workspace if shared ID cannot be fetched
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshSavedProjects = useCallback(async () => {
    setIsLoadingCloudProjects(true);
    try {
      const list = await listAllProjects();
      setSavedProjects(list);
    } finally {
      setIsLoadingCloudProjects(false);
    }
  }, []);

  const handleSaveToCloud = useCallback(async () => {
    setIsSavingCloud(true);
    setCloudStatusBanner(null);
    try {
      const qaStep = agentTrace.find((s) => s.agentId === 'qa');
      const result = await saveProject({
        id: cloudProjectId,
        title: projectTitle,
        aspectRatio,
        languageMode,
        scenes,
        brandKit,
        agentSummary: qaStep?.summary,
      });

      setCloudProjectId(result.record.id);
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('project', result.record.id);
      window.history.replaceState(null, '', nextUrl.toString());

      setJustSavedCloud(true);
      setTimeout(() => setJustSavedCloud(false), 2400);

      const banner =
        result.usedFallbackReason ||
        `Saved "${result.record.title}" to Firebase Firestore Cloud! Shareable link ready.`;
      setCloudStatusBanner(banner);
      setLastGenerationNote(banner);
      await refreshSavedProjects();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to save project';
      setCloudStatusBanner(msg);
      setLastGenerationNote(msg);
    } finally {
      setIsSavingCloud(false);
    }
  }, [
    agentTrace,
    aspectRatio,
    brandKit,
    cloudProjectId,
    languageMode,
    projectTitle,
    refreshSavedProjects,
    scenes,
  ]);

  const handleLoadCloudProject = useCallback((record: CloudProjectRecord) => {
    if (!record.scenes || record.scenes.length === 0) return;
    const cleaned = record.scenes.map((s) => sanitizeScene(s));
    setProjectTitle(record.title);
    setAspectRatio(record.aspectRatio);
    setLanguageMode(record.languageMode || 'en');
    setScenes(cleaned);
    setActiveSceneIndex(0);
    setSelectedLayerId(cleaned[0]?.layers[0]?.id || null);
    setCurrentFrame(0);
    setIsPlaying(true);
    if (record.brandKit) {
      setBrandKit(record.brandKit);
    }
    setCloudProjectId(record.id);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('project', record.id);
    window.history.replaceState(null, '', nextUrl.toString());
    setLastGenerationNote(`Loaded "${record.title}" from ${record.storageSource === 'firestore' ? 'Firestore Cloud' : 'Local Studio'}`);
  }, []);

  const handleDeleteCloudProject = useCallback(
    async (record: CloudProjectRecord) => {
      try {
        await deleteSavedProject(record);
        if (cloudProjectId === record.id) {
          setCloudProjectId(null);
        }
        setCloudStatusBanner(`Deleted "${record.title}".`);
        await refreshSavedProjects();
      } catch (err: unknown) {
        setCloudStatusBanner(err instanceof Error ? err.message : 'Delete failed');
      }
    },
    [cloudProjectId, refreshSavedProjects]
  );

  const handleApplySmePreset = useCallback((preset: PakistanSmePreset) => {
    setLanguageMode(preset.languageMode);
    setAspectRatio(preset.recommendedRatio);
    setPromptMode('new-scene');
    setProjectTitle(preset.label);
  }, []);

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

  // Live Web Audio Playback Synchronization on Continuous Global Video Clock
  // NEVER depends on framesBeforeActive so Scene 1 -> Scene 2 -> Scene 3 transitions have ZERO audio bumps!
  const liveAudioCtxRef = useRef<AudioContext | null>(null);
  const liveAudioSessionRef = useRef<ScheduledAudioSession | null>(null);

  const stopLiveAudio = useCallback(() => {
    if (liveAudioSessionRef.current) {
      liveAudioSessionRef.current.stopSmoothly();
      liveAudioSessionRef.current = null;
    }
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

    const currentFramesBefore = scenesRef.current
      .slice(0, activeSceneIndexRef.current)
      .reduce((sum, s) => sum + s.durationInFrames, 0);
    const startGlobalFrame = currentFramesBefore + frameRef.current;

    let cancelled = false;
    const launch = async () => {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        if (cancelled) return;
        liveAudioSessionRef.current = scheduleClipsOnContext(
          ctx,
          ctx.destination,
          audioClips,
          startGlobalFrame,
          30,
          audioTracks
        );
      } catch {
        // Browser autoplay guard until user clicks Play or adds audio
      }
    };
    void launch();

    return () => {
      cancelled = true;
      stopLiveAudio();
    };
  }, [
    isPlaying,
    audioClips,
    audioTracks,
    audioResyncToken,
    isExportModalOpen,
    stopLiveAudio,
  ]);

  useEffect(() => {
    return () => {
      stopLiveAudio();
      liveAudioCtxRef.current?.close().catch(() => {});
    };
  }, [stopLiveAudio]);

  // Multi-Track Audio Stack Handlers
  const handleAddAudioTrack = useCallback(() => {
    setAudioTracks((prev) => {
      const nextNum = prev.length + 1;
      const newTrack: AudioTrack = {
        id: `track-${Math.random().toString(36).slice(2, 7)}`,
        name: `Audio Track ${nextNum}`,
        muted: false,
        solo: false,
        volume: 1.0,
      };
      setSelectedAudioTrackId(newTrack.id);
      return [...prev, newTrack];
    });
  }, []);

  const handleUpdateAudioTrack = useCallback(
    (trackId: string, patch: Partial<AudioTrack>) => {
      setAudioTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, ...patch } : t))
      );
      setAudioResyncToken((t) => t + 1);
    },
    []
  );

  const handleDeleteAudioTrack = useCallback(
    (trackId: string) => {
      setAudioClips((prev) => prev.filter((c) => c.trackId !== trackId));
      setAudioTracks((prev) => {
        if (prev.length <= 1) {
          return [{ id: 'track-1', name: 'Audio Track 1', muted: false, solo: false, volume: 1.0 }];
        }
        const remaining = prev.filter((t) => t.id !== trackId);
        if (selectedAudioTrackId === trackId) {
          setSelectedAudioTrackId(remaining[0].id);
        }
        return remaining;
      });
      setAudioResyncToken((t) => t + 1);
    },
    [selectedAudioTrackId]
  );

  // Choose an empty track or auto-create a fresh lane so new audio NEVER stacks/overwrites existing clips
  const allocateTrackForNewClip = useCallback((): string => {
    const selectedExists = audioTracks.some((t) => t.id === selectedAudioTrackId);
    const selectedIsEmpty =
      selectedExists && !audioClips.some((c) => c.trackId === selectedAudioTrackId);
    if (selectedIsEmpty) return selectedAudioTrackId;

    const anyEmpty = audioTracks.find(
      (t) => !audioClips.some((c) => c.trackId === t.id)
    );
    if (anyEmpty) {
      setSelectedAudioTrackId(anyEmpty.id);
      return anyEmpty.id;
    }

    const newTrack: AudioTrack = {
      id: `track-${Math.random().toString(36).slice(2, 7)}`,
      name: `Audio Track ${audioTracks.length + 1}`,
      muted: false,
      solo: false,
      volume: 1.0,
    };
    setAudioTracks((prev) => [...prev, newTrack]);
    setSelectedAudioTrackId(newTrack.id);
    return newTrack.id;
  }, [audioClips, audioTracks, selectedAudioTrackId]);

  const handleUploadMusic = async (file: File) => {
    try {
      setIsSynthesizingAudio(true);
      const buffer = await decodeUploadedAudioFile(file);
      const id = `audio-${Math.random().toString(36).slice(2, 8)}`;
      setAudioBuffer(id, buffer);
      const targetTrackId = allocateTrackForNewClip();
      const nativeFrames = Math.max(30, Math.round(buffer.duration * 30));
      const clipEnd = Math.min(
        Math.max(totalProjectFrames, framesBeforeActive + activeScene.durationInFrames),
        framesBeforeActive + nativeFrames
      );
      const newClip: AudioClip = {
        id,
        trackId: targetTrackId,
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
      const targetTrackId = allocateTrackForNewClip();
      const totalSpan = Math.max(totalProjectFrames, 150);
      const newClip: AudioClip = {
        id,
        trackId: targetTrackId,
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

  // Studio keyboard shortcuts (Tab=Focus Mode, Space, Arrows, S=Split, C=Crop, [/]=Trim, Del, Ctrl+D, Ctrl+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();

      if (e.key === 'Tab') {
        e.preventDefault();
        handleToggleFocusMode();
      } else if (e.code === 'Space') {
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
    handleToggleFocusMode,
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

  const handleScrubGlobalFrame = useCallback(
    (targetGlobalFrame: number) => {
      setIsPlaying(false);
      let acc = 0;
      for (let i = 0; i < scenes.length; i++) {
        const dur = scenes[i].durationInFrames;
        if (targetGlobalFrame < acc + dur || i === scenes.length - 1) {
          setActiveSceneIndex(i);
          setCurrentFrame(Math.max(0, Math.min(dur - 1, targetGlobalFrame - acc)));
          setAudioResyncToken((t) => t + 1);
          return;
        }
        acc += dur;
      }
    },
    [scenes]
  );

  const handleAddScene = () => {
    pushHistorySnapshot(scenes);
    const newIndex = scenes.length + 1;
    const defaultLayer = MOTION_SKILLS[0].createLayer(150, 0);
    defaultLayer.props.accentColor = brandKit.primaryColor;
    const newScene: MotionScene = {
      id: `scene-${Math.random().toString(36).slice(2, 8)}`,
      title: `0${newIndex} · New Scene`,
      durationInFrames: 150,
      backgroundColor: brandKit.surfaceColor || '#0B0C10',
      layers: [defaultLayer],
    };
    setScenes((prev) => [...prev, newScene]);
    setActiveSceneIndex(scenes.length);
    setSelectedLayerId(defaultLayer.id);
    setCurrentFrame(0);
  };

  const handleDuplicateScene = (targetIndex?: number) => {
    const idx = targetIndex !== undefined ? targetIndex : activeSceneIndex;
    const sourceScene = scenes[idx] || activeScene;
    pushHistorySnapshot(scenes);
    const copy: MotionScene = JSON.parse(JSON.stringify(sourceScene));
    copy.id = `scene-${Math.random().toString(36).slice(2, 8)}`;
    copy.title = `${sourceScene.title} (Copy)`;
    copy.layers = copy.layers.map((l) => ({
      ...l,
      id: `layer-${Math.random().toString(36).slice(2, 8)}`,
    }));

    const insertAt = idx + 1;
    setScenes((prev) => [
      ...prev.slice(0, insertAt),
      copy,
      ...prev.slice(insertAt),
    ]);
    setActiveSceneIndex(insertAt);
    setSelectedLayerId(copy.layers[0]?.id || null);
    setCurrentFrame(0);
  };

  const handleReorderScene = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= scenes.length ||
      toIndex >= scenes.length
    ) {
      return;
    }
    pushHistorySnapshot(scenes);
    const activeId = scenes[activeSceneIndex]?.id;
    const reordered = [...scenes];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    setScenes(reordered);
    const nextActiveIdx = reordered.findIndex((s) => s.id === activeId);
    if (nextActiveIdx >= 0) setActiveSceneIndex(nextActiveIdx);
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
    setOfflineWarning(null);
    setAgentTrace([
      {
        agentId: 'director',
        name: 'Agent 1 · Creative Director',
        role: 'Storyboard, Pacing & Kinetic Script',
        status: 'running',
        summary: 'Connecting to 3-Agent pipeline...',
        decisions: [],
      },
      {
        agentId: 'architect',
        name: 'Agent 2 · Procedural Motion Architect',
        role: 'Vector Synthesis, Charts & 0–250% Keyframes',
        status: 'idle',
        summary: 'Waiting for storyboard contract...',
        decisions: [],
      },
      {
        agentId: 'qa',
        name: 'Agent 3 · Self-Healing QA & Accessibility',
        role: 'WCAG AA Contrast, Overflow, Chart Math & Captions',
        status: 'idle',
        summary: 'Waiting for Scene Graph JSON...',
        decisions: [],
      },
    ]);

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
      const response = await fetch('/api/motion/agents/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          promptMode,
          selectedLayer: promptMode === 'edit-layer' ? selectedLayer : undefined,
          brandKit,
          languageMode,
          aspectRatio,
          provider: engineSettings.provider,
          customApiKey,
          modelId,
          customBaseUrl,
        }),
      });

      if (!response.ok || !response.body) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedPayload: {
        provider?: string;
        runtimeBackend?: RuntimeBackendLabel;
        mode?: 'new-scene' | 'edit-layer';
        projectTitle?: string;
        scenes?: Partial<MotionScene>[];
        layer?: Partial<MotionLayer>;
        trace?: AgentStepTrace[];
      } | null = null;
      let streamError: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frameBlock of frames) {
          const lines = frameBlock.split('\n');
          let evName = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          try {
            const parsed = JSON.parse(dataStr);
            if (parsed.runtimeBackend) {
              setLiveRuntimeBackend(parsed.runtimeBackend as RuntimeBackendLabel);
            }
            if (evName === 'agent_update' && Array.isArray(parsed.trace)) {
              setAgentTrace(parsed.trace as AgentStepTrace[]);
            } else if (evName === 'complete') {
              completedPayload = parsed;
              if (Array.isArray(parsed.trace)) {
                setAgentTrace(parsed.trace as AgentStepTrace[]);
              }
            } else if (evName === 'error') {
              if (Array.isArray(parsed.trace)) {
                setAgentTrace(parsed.trace as AgentStepTrace[]);
              }
              streamError = parsed.error || 'Agent pipeline error';
            }
          } catch {
            // Ignore partial JSON chunk
          }
        }
      }

      if (streamError) {
        throw new Error(streamError);
      }

      if (!completedPayload) {
        throw new Error('3-Agent stream ended without a Scene Graph payload.');
      }

      pushHistorySnapshot(scenes);

      if (promptMode === 'edit-layer' && selectedLayer && completedPayload.layer) {
        const cleanLayer = sanitizeLayer(
          completedPayload.layer,
          activeScene.durationInFrames
        );
        cleanLayer.id = selectedLayer.id;
        handleUpdateLayer(selectedLayer.id, () => cleanLayer);
        setCurrentFrame(cleanLayer.startFrame);
        setIsPlaying(true);
        setLastGenerationNote(
          `3-Agent Pipeline updated layer via ${completedPayload.provider || 'AI Engine'}`
        );
      } else if (Array.isArray(completedPayload.scenes) && completedPayload.scenes.length > 0) {
        const startNumber = scenes.length;
        const cleanScenes = completedPayload.scenes.map((sc, i) => {
          const cleaned = sanitizeScene(sc);
          cleaned.title = `${String(startNumber + i + 1).padStart(2, '0')} · ${cleaned.title}`;
          return cleaned;
        });

        setScenes((prev) => [...prev, ...cleanScenes]);
        setActiveSceneIndex(startNumber);
        setSelectedLayerId(cleanScenes[0]?.layers[0]?.id || null);
        setCurrentFrame(0);
        setIsPlaying(true);
        if (completedPayload.projectTitle && projectTitle === 'Q4 Product Launch Reel') {
          setProjectTitle(completedPayload.projectTitle.slice(0, 80));
        }
        setLastGenerationNote(
          `3-Agent Pipeline generated ${cleanScenes.length} QA-verified scenes via ${
            completedPayload.provider || 'AI Engine'
          }`
        );
      } else {
        throw new Error('No scenes returned from 3-Agent pipeline.');
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Agent request failed';
      pushHistorySnapshot(scenes);
      setOfflineWarning(
        `Live AI APIs were unreachable (${errMsg.slice(0, 140)}). Compiled an offline procedural composition instead—check AI Engine settings or retry.`
      );

      if (promptMode === 'edit-layer' && selectedLayer) {
        const fallbackLayer = applyFallbackEditToLayer(selectedLayer, prompt);
        handleUpdateLayer(selectedLayer.id, () => fallbackLayer);
        setCurrentFrame(fallbackLayer.startFrame);
        setIsPlaying(true);
        setLastGenerationNote(`Offline fallback edit applied (${errMsg})`);
      } else {
        const rawFallback = buildMultiSceneFallback(prompt, languageMode);
        const healedFallback = runDeterministicQaHeal(rawFallback, languageMode, aspectRatio);
        const startNumber = scenes.length;
        const numbered = healedFallback.scenes.map((sc, i) => ({
          ...sc,
          title: `${String(startNumber + i + 1).padStart(2, '0')} · ${sc.title}`,
        }));

        setAgentTrace([
          {
            agentId: 'director',
            name: 'Agent 1 · Creative Director',
            role: 'Storyboard, Pacing & Kinetic Script',
            status: 'error',
            durationMs: 240,
            summary: `Network AI unavailable — switched to offline fallback (${numbered.length} scenes)`,
            decisions: [`API notice: ${errMsg.slice(0, 110)}`],
          },
          {
            agentId: 'architect',
            name: 'Agent 2 · Procedural Motion Architect',
            role: 'Vector Synthesis, Charts & 0–250% Keyframes',
            status: 'completed',
            durationMs: 180,
            summary: `Synthesized ${numbered.length} offline procedural scenes`,
            decisions: ['Built procedural vector primitives with keyframed curves'],
          },
          {
            agentId: 'qa',
            name: 'Agent 3 · Self-Healing QA & Accessibility',
            role: 'WCAG AA Contrast, Overflow, Chart Math & Captions',
            status: 'healed',
            durationMs: 90,
            summary: 'Verified WCAG AA contrast, RTL Urdu & synchronized bottom captions',
            decisions: healedFallback.auditLog.slice(0, 3),
          },
        ]);

        setScenes((prev) => [...prev, ...numbered]);
        setActiveSceneIndex(startNumber);
        setSelectedLayerId(numbered[0]?.layers[0]?.id || null);
        setCurrentFrame(0);
        setIsPlaying(true);
        setLastGenerationNote(`Offline fallback compiled ${numbered.length} scenes`);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="h-screen w-screen bg-[#0B0C10] text-[#F1F5F9] flex flex-col overflow-hidden">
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
        onSaveToCloud={() => void handleSaveToCloud()}
        isSavingCloud={isSavingCloud}
        justSavedCloud={justSavedCloud}
        onOpenCloudProjectsModal={() => setIsCloudModalOpen(true)}
        cloudProjectId={cloudProjectId}
        isFocusMode={isFocusMode}
        onToggleFocusMode={handleToggleFocusMode}
        isInspectorOpen={isInspectorOpen}
        onToggleInspector={() => setIsInspectorOpen((v) => !v)}
      />

      {/* Middle Pro Studio Workspace: 48px Icon Rail + Collapsible Drawers + Expanding Canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left 48px Vertical Icon Rail + Smooth 300px Sliding Tool Drawer */}
        <PromptDirectorPanel
          activeTab={leftRailTab}
          onSelectTab={setLeftRailTab}
          promptMode={promptMode}
          onPromptModeChange={setPromptMode}
          languageMode={languageMode}
          onLanguageModeChange={setLanguageMode}
          onApplySmePreset={handleApplySmePreset}
          selectedLayer={selectedLayer}
          sceneLayers={activeScene.layers}
          selectedLayerId={selectedLayerId}
          onSelectLayer={(id) => handleSelectLayerWithInspector(id)}
          onDeleteLayer={handleDeleteLayer}
          onInsertSkill={handleInsertSkill}
          onSubmitPrompt={handleSubmitPrompt}
          isGenerating={isGenerating}
          lastGenerationNote={lastGenerationNote}
          offlineWarning={offlineWarning}
          onDismissOfflineWarning={() => setOfflineWarning(null)}
          agentTrace={agentTrace}
          engineSettings={engineSettings}
          runtimeBackend={
            engineSettings.provider !== 'platform-gemini'
              ? 'Custom BYOK'
              : liveRuntimeBackend && liveRuntimeBackend !== 'Custom BYOK'
              ? liveRuntimeBackend
              : platformDefaultBackend
          }
          onRuntimeBackendChange={setLiveRuntimeBackend}
        />

        {/* Center Panel: Interactive Live Canvas with Dot-Grid Backdrop & Crop Tool */}
        <InteractiveCanvasViewport
          scene={activeScene}
          currentFrame={currentFrame}
          aspectRatio={aspectRatio}
          selectedLayerId={selectedLayerId}
          onSelectLayer={handleSelectLayerWithInspector}
          onMoveLayerPosition={handleMoveLayerPosition}
          cropMode={cropMode}
          onToggleCropMode={() => setCropMode((c) => !c)}
          onUpdateLayerCrop={handleUpdateLayerCrop}
          onUpdateSceneCrop={handleUpdateSceneCrop}
          showCaptions={showCaptions}
          onToggleCaptions={() => setShowCaptions((c) => !c)}
        />

        {/* Right Collapsible Inspector & 0-250% Motion Graph Panel */}
        <InspectorAndGraphPanel
          isOpen={isInspectorOpen}
          onToggleOpen={() => setIsInspectorOpen((v) => !v)}
          autoOpenOnSelect={autoOpenInspectorOnSelect}
          onToggleAutoOpenOnSelect={() => setAutoOpenInspectorOnSelect((v) => !v)}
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

      {/* Bottom Panel: Dedicated Scene Strip, Edit Toolbar & Multi-Track Global Audio Stack */}
      <MultiSceneTimeline
        scenes={scenes}
        activeSceneIndex={activeSceneIndex}
        onSelectScene={handleSelectScene}
        onAddScene={handleAddScene}
        onDuplicateScene={handleDuplicateScene}
        onDeleteScene={handleDeleteScene}
        onReorderScene={handleReorderScene}
        onUpdateSceneDuration={handleUpdateSceneDuration}
        currentFrame={currentFrame}
        onScrubFrame={(f) => {
          setIsPlaying(false);
          setCurrentFrame(f);
          setAudioResyncToken((t) => t + 1);
        }}
        onScrubGlobalFrame={handleScrubGlobalFrame}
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
        onSelectLayer={(id) => handleSelectLayerWithInspector(id)}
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
        audioTracks={audioTracks}
        selectedAudioTrackId={selectedAudioTrackId}
        onSelectAudioTrack={setSelectedAudioTrackId}
        onAddAudioTrack={handleAddAudioTrack}
        onUpdateAudioTrack={handleUpdateAudioTrack}
        onDeleteAudioTrack={handleDeleteAudioTrack}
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

      {/* Modals: Multi-Company BYOK API Hub, Team & Multiplayer, WebM + Multi-Track Audio Export */}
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
        audioTracks={audioTracks}
        aspectRatio={aspectRatio}
        projectTitle={projectTitle}
        showCaptions={showCaptions}
      />

      <CloudProjectsModal
        isOpen={isCloudModalOpen}
        onClose={() => setIsCloudModalOpen(false)}
        authUser={authUser}
        onSignInGoogle={async () => {
          await signInWithGoogle();
          await refreshSavedProjects();
        }}
        onSignOutGoogle={async () => {
          await signOutGoogle();
          await refreshSavedProjects();
        }}
        projects={savedProjects}
        isLoading={isLoadingCloudProjects}
        isSaving={isSavingCloud}
        activeProjectId={cloudProjectId}
        statusBanner={cloudStatusBanner}
        onRefresh={refreshSavedProjects}
        onSaveCurrent={handleSaveToCloud}
        onLoadProject={handleLoadCloudProject}
        onDeleteProject={handleDeleteCloudProject}
      />
    </div>
  );
}

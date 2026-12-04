/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { CheckCircle2, X } from 'lucide-react';
import { ConnectionStatusBanner } from './components/ConnectionStatusBanner';
import { FullscreenPreviewModal } from './components/FullscreenPreviewModal';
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
import { WelcomeAuthModal } from './components/WelcomeAuthModal';
import { formatHumanError } from './utils/errorFormatter';
import {
  INITIAL_BRAND_KIT,
  INITIAL_COLLABORATORS,
  INITIAL_DEMO_SCENES,
} from './data/demoProject';
import { PakistanSmePreset } from './data/smePresets';
import {
  decodeUploadedAudioFile,
  extractWaveformPeaks,
  pruneUnusedAudioBuffers,
  ScheduledAudioSession,
  scheduleClipsOnContext,
  setAudioBuffer,
  slicePeaksForWindow,
  STUDIO_BEATS,
  synthesizeStudioBeat,
} from './engine/audioEngine';
import {
  MOTION_SKILLS,
  MotionSkillItem,
} from './engine/localFallbackGenerator';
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
  'editorial-paragraph',
  'bar-chart',
  'chat-bubbles',
  'counter',
  'saas-card',
  'logo-intro',
  'freeform-group',
];

const WELCOME_DISMISSED_STORAGE_KEY = 'vibemotion_welcome_dismissed_v1';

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
      vertexLabels: Array.isArray(el.vertexLabels)
        ? el.vertexLabels.map((lbl) => String(lbl))
        : undefined,
      parallelTicks: el.parallelTicks !== undefined ? Number(el.parallelTicks) : undefined,
      tickMarks: el.tickMarks !== undefined ? Number(el.tickMarks) : undefined,
      arcCount: el.arcCount !== undefined ? Number(el.arcCount) : undefined,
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
  const rawTypeStr = raw.type as string | undefined;
  const normalizedRawType =
    rawTypeStr === 'story-card' ? 'editorial-paragraph' : (raw.type as LayerType);
  const safeType: LayerType = VALID_TYPES.includes(normalizedRawType)
    ? normalizedRawType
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
  const dur = Math.max(30, Math.min(900, Math.round(raw.durationInFrames || 150)));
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
      if (id) {
        setLastSelectionKind('layer');
        if (autoOpenInspectorOnSelect && !isFocusMode) {
          setIsInspectorOpen(true);
        }
      }
    },
    [autoOpenInspectorOnSelect, isFocusMode]
  );

  // Playback & Editor Tool state (30 FPS clock)
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isLooping, setIsLooping] = useState<boolean>(true);
  const [cropMode, setCropMode] = useState<boolean>(false);
  const [lastSelectionKind, setLastSelectionKind] = useState<'layer' | 'audio'>('layer');

  // Unlimited Multi-Track Global Audio Engine state
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([
    { id: 'track-1', name: 'Audio Track 1', muted: false, solo: false, volume: 1.0 },
  ]);
  const [selectedAudioTrackId, setSelectedAudioTrackId] = useState<string>('track-1');
  const [audioClips, setAudioClips] = useState<AudioClip[]>([]);
  const [selectedAudioClipId, setSelectedAudioClipId] = useState<string | null>(null);
  const [songPickerClipId, setSongPickerClipId] = useState<string | null>(null);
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
  const [generationSuccessMessage, setGenerationSuccessMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [agentTrace, setAgentTrace] = useState<AgentStepTrace[]>(INITIAL_AGENT_TRACE);
  const [platformDefaultBackend, setPlatformDefaultBackend] =
    useState<RuntimeBackendLabel>('AI Studio Gemini');
  const [liveRuntimeBackend, setLiveRuntimeBackend] = useState<RuntimeBackendLabel | null>(null);
  const [liveModelName, setLiveModelName] = useState<string>('gemini-3.1-flash-lite');

  // Offline / Backend Reconnecting Monitor state
  const [connectionStatus, setConnectionStatus] = useState<'online' | 'reconnecting' | 'restored'>(
    () => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'reconnecting' : 'online')
  );
  const [reconnectReason, setReconnectReason] = useState<string | null>(null);
  const [reconnectAttempts, setReconnectAttempts] = useState<number>(0);
  const [isCheckingConnection, setIsCheckingConnection] = useState<boolean>(false);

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
  const [isFullscreenPreviewOpen, setIsFullscreenPreviewOpen] = useState(false);
  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(WELCOME_DISMISSED_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });

  // Team & Brand Kit state
  const [collaborators, setCollaborators] = useState<Collaborator[]>(INITIAL_COLLABORATORS);
  const [brandKit, setBrandKit] = useState<BrandKit>(INITIAL_BRAND_KIT);

  const handleDismissWelcomeGuest = useCallback(() => {
    try {
      window.sessionStorage.setItem(WELCOME_DISMISSED_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setIsWelcomeModalOpen(false);
  }, []);

  // Subscribe to Firebase Google Auth state
  useEffect(() => {
    const unsub = subscribeToAuth((u) => {
      setAuthUser(u);
      if (u) {
        try {
          window.sessionStorage.setItem(WELCOME_DISMISSED_STORAGE_KEY, '1');
        } catch {
          // ignore
        }
        setIsWelcomeModalOpen(false);
      }
    });
    return () => unsub();
  }, []);

  // Shared backend health probe used on startup & during offline/reconnecting checks
  const checkBackendConnection = useCallback(async (isManual = false) => {
    if (isManual) setIsCheckingConnection(true);
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 4500);
      const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
      window.clearTimeout(timeout);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        runtimeBackend?: RuntimeBackendLabel;
        defaultModel?: string;
      };
      if (
        data.runtimeBackend &&
        (data.runtimeBackend === 'Vertex AI Cloud Run' ||
          data.runtimeBackend === 'AI Studio Gemini')
      ) {
        setPlatformDefaultBackend(data.runtimeBackend);
      }
      if (data.defaultModel) {
        setLiveModelName(data.defaultModel);
      }
      setConnectionStatus((prev) => {
        if (prev === 'reconnecting') {
          window.setTimeout(() => {
            setConnectionStatus((curr) => (curr === 'restored' ? 'online' : curr));
          }, 3200);
          return 'restored';
        }
        return 'online';
      });
      setReconnectReason(null);
      setReconnectAttempts(0);
      return true;
    } catch {
      setReconnectAttempts((n) => n + 1);
      if (isManual || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        setConnectionStatus('reconnecting');
      }
      return false;
    } finally {
      if (isManual) setIsCheckingConnection(false);
    }
  }, []);

  // Detect active platform Gemini backend on mount
  useEffect(() => {
    void checkBackendConnection(false);
  }, [checkBackendConnection]);

  // Listen to browser online/offline events
  useEffect(() => {
    const handleOffline = () => {
      setReconnectReason('Your internet connection dropped — checking automatically every 5s.');
      setConnectionStatus('reconnecting');
    };
    const handleOnline = () => {
      void checkBackendConnection(true);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [checkBackendConnection]);

  // Automatic 5-second background reconnection loop while disconnected
  useEffect(() => {
    if (connectionStatus !== 'reconnecting') return;
    const id = window.setInterval(() => {
      void checkBackendConnection(false);
    }, 5000);
    return () => window.clearInterval(id);
  }, [connectionStatus, checkBackendConnection]);

  // Auto-dismiss emerald success toast after 4.5s
  useEffect(() => {
    if (!successToast) return;
    const timer = window.setTimeout(() => setSuccessToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [successToast]);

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
  const totalProjectFrames = Math.max(
    1,
    scenes.reduce((sum, s) => sum + s.durationInFrames, 0)
  );
  const totalProjectDurationSeconds = totalProjectFrames / 30;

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

  // Live Web Audio Playback Synchronization strictly against continuous Global Video Clock (globalTimeSeconds).
  // Completely decoupled from activeSceneIndex so Scene 1 -> 2 -> 3 -> 4 -> 5 transitions NEVER drop or reload audio!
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

    if (!isPlaying || audioClips.length === 0 || isExportModalOpen || Boolean(songPickerClipId)) {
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
    const globalTimeSeconds = (currentFramesBefore + frameRef.current) / 30;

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
          globalTimeSeconds,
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
    songPickerClipId,
    stopLiveAudio,
  ]);

  useEffect(() => {
    return () => {
      stopLiveAudio();
      liveAudioCtxRef.current?.close().catch(() => {});
    };
  }, [stopLiveAudio]);

  // Multi-Track Audio Stack Handlers + Memory Hygiene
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
      stopLiveAudio();
      setAudioClips((prev) => {
        const remaining = prev.filter((c) => c.trackId !== trackId);
        // Explicitly release decoded AudioBuffer memory for removed track clips
        pruneUnusedAudioBuffers(new Set(remaining.map((c) => c.sourceBufferId)));
        if (selectedAudioClipId && !remaining.some((c) => c.id === selectedAudioClipId)) {
          setSelectedAudioClipId(null);
        }
        if (songPickerClipId && !remaining.some((c) => c.id === songPickerClipId)) {
          setSongPickerClipId(null);
        }
        return remaining;
      });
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
    [selectedAudioClipId, selectedAudioTrackId, songPickerClipId, stopLiveAudio]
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
      const bufferId = `buf-${id}`;
      setAudioBuffer(bufferId, buffer);
      const targetTrackId = allocateTrackForNewClip();

      const sourceTotalDuration = Math.max(0.5, +buffer.duration.toFixed(2));
      const initialClipDuration = Math.min(
        sourceTotalDuration,
        Math.max(1, +totalProjectDurationSeconds.toFixed(2))
      );
      const fullSourcePeaks = extractWaveformPeaks(buffer, 240);
      const peaks = slicePeaksForWindow(
        fullSourcePeaks,
        0,
        initialClipDuration,
        sourceTotalDuration,
        'upload',
        96
      );

      const newClip: AudioClip = {
        id,
        trackId: targetTrackId,
        sourceBufferId: bufferId,
        name: file.name.replace(/\.[^.]+$/, ''),
        sourceType: 'upload',
        timelineStart: 0,
        sourceOffset: 0,
        clipDuration: initialClipDuration,
        sourceTotalDuration,
        volume: 0.9,
        fadeInSec: 0.3,
        fadeOutSec: 0.6,
        muted: false,
        fullSourcePeaks,
        peaks,
      };
      setAudioClips((prev) => [...prev, newClip]);
      setSelectedAudioClipId(id);
      setLastSelectionKind('audio');
      // CapCut workflow: immediately open the Full-Song Section Picker drawer on upload!
      setSongPickerClipId(id);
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
      const bufferId = `buf-${id}`;
      setAudioBuffer(bufferId, buffer);
      const targetTrackId = allocateTrackForNewClip();

      const sourceTotalDuration = Math.max(1, +buffer.duration.toFixed(2));
      const clipDuration = Math.max(5, +totalProjectDurationSeconds.toFixed(2));
      const fullSourcePeaks = extractWaveformPeaks(buffer, 240);
      const peaks = slicePeaksForWindow(
        fullSourcePeaks,
        0,
        clipDuration,
        sourceTotalDuration,
        'beat',
        96
      );

      const newClip: AudioClip = {
        id,
        trackId: targetTrackId,
        sourceBufferId: bufferId,
        name: beatMeta?.label || 'Studio Beat',
        sourceType: 'beat',
        beatPreset: preset,
        timelineStart: 0,
        sourceOffset: 0,
        clipDuration,
        sourceTotalDuration,
        volume: 0.8,
        fadeInSec: 0.4,
        fadeOutSec: 0.8,
        muted: false,
        fullSourcePeaks,
        peaks,
      };
      setAudioClips((prev) => [...prev, newClip]);
      setSelectedAudioClipId(id);
      setLastSelectionKind('audio');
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
    (clipId: string, explicitGlobalSeconds?: number) => {
      const target = audioClips.find((c) => c.id === clipId);
      if (!target || target.clipDuration < 1.0) return;

      const currentGlobalSec = (framesBeforeActive + frameRef.current) / 30;
      let cutSec =
        explicitGlobalSeconds !== undefined ? explicitGlobalSeconds : currentGlobalSec;
      const clipEndSec = target.timelineStart + target.clipDuration;
      if (cutSec <= target.timelineStart + 0.4 || cutSec >= clipEndSec - 0.4) {
        cutSec = target.timelineStart + target.clipDuration / 2;
      }

      const firstDur = +(cutSec - target.timelineStart).toFixed(2);
      const secondDur = +(target.clipDuration - firstDur).toFixed(2);
      if (firstDur < 0.3 || secondDur < 0.3) return;

      // Non-destructive seamless split: second half's sourceOffset advances by exact firstDur
      const secondSourceOffset = +(target.sourceOffset + firstDur).toFixed(2);
      const secondId = `audio-${Math.random().toString(36).slice(2, 8)}`;

      const firstHalf: AudioClip = {
        ...target,
        clipDuration: firstDur,
        fadeOutSec: Math.min(target.fadeOutSec, +(firstDur * 0.4).toFixed(1)),
        peaks: slicePeaksForWindow(
          target.fullSourcePeaks,
          target.sourceOffset,
          firstDur,
          target.sourceTotalDuration,
          target.sourceType,
          96
        ),
      };

      const secondHalf: AudioClip = {
        ...target,
        id: secondId,
        name: target.name.endsWith('(Cut)') ? target.name : `${target.name} (Cut)`,
        timelineStart: +cutSec.toFixed(2),
        sourceOffset: secondSourceOffset,
        clipDuration: secondDur,
        fadeInSec: Math.min(target.fadeInSec, +(secondDur * 0.4).toFixed(1)),
        peaks: slicePeaksForWindow(
          target.fullSourcePeaks,
          secondSourceOffset,
          secondDur,
          target.sourceTotalDuration,
          target.sourceType,
          96
        ),
      };

      setAudioClips((prev) =>
        prev.flatMap((c) => (c.id === clipId ? [firstHalf, secondHalf] : [c]))
      );
      setSelectedAudioClipId(secondId);
      setLastSelectionKind('audio');
      setAudioResyncToken((t) => t + 1);
    },
    [audioClips, framesBeforeActive]
  );

  const handleDeleteAudioClip = useCallback(
    (clipId: string) => {
      stopLiveAudio();
      setAudioClips((prev) => {
        const remaining = prev.filter((c) => c.id !== clipId);
        pruneUnusedAudioBuffers(new Set(remaining.map((c) => c.sourceBufferId)));
        return remaining;
      });
      setSelectedAudioClipId((curr) => (curr === clipId ? null : curr));
      setSongPickerClipId((curr) => (curr === clipId ? null : curr));
      setAudioResyncToken((t) => t + 1);
    },
    [stopLiveAudio]
  );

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
        if (lastSelectionKind === 'audio' && selectedAudioClipId) {
          handleSplitAudioClip(selectedAudioClipId);
        } else {
          handleSplitLayer();
        }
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
        if (lastSelectionKind === 'audio' && selectedAudioClipId) {
          handleDeleteAudioClip(selectedAudioClipId);
        } else {
          handleDeleteLayer(selectedLayerId);
        }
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
    handleSplitAudioClip,
    handleDuplicateLayer,
    handleTrimLayerIn,
    handleTrimLayerOut,
    handleDeleteLayer,
    handleDeleteAudioClip,
    selectedLayerId,
    selectedAudioClipId,
    lastSelectionKind,
  ]);

  const handleSelectScene = (index: number) => {
    const clamped = Math.max(0, Math.min(scenes.length - 1, index));
    activeSceneIndexRef.current = clamped;
    frameRef.current = 0;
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
          const localF = Math.max(0, Math.min(dur - 1, targetGlobalFrame - acc));
          activeSceneIndexRef.current = i;
          frameRef.current = localF;
          setActiveSceneIndex(i);
          setCurrentFrame(localF);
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

  const handleSubmitPrompt = async (prompt: string): Promise<boolean> => {
    setIsGenerating(true);
    setLastGenerationNote(null);
    setGenerationSuccessMessage(null);
    setGenerationError(null);
    setLastFailedPrompt(null);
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

    // Strictly honor the active provider selected in API Settings:
    // Platform Gemini never checks or sends a client-side custom API key.
    const effectiveProvider = engineSettings.provider;
    let customApiKey = '';
    let modelId = '';
    let customBaseUrl = '';

    if (engineSettings.provider === 'byok-gemini') {
      customApiKey = engineSettings.geminiApiKey.trim();
    } else if (engineSettings.provider === 'anthropic') {
      customApiKey = engineSettings.anthropicApiKey.trim();
      modelId = engineSettings.anthropicModel;
    } else if (engineSettings.provider === 'openai') {
      customApiKey = engineSettings.openaiApiKey.trim();
      modelId = engineSettings.openaiModel;
    } else if (engineSettings.provider === 'openrouter-custom') {
      customApiKey = engineSettings.customApiKey.trim();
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
          provider: effectiveProvider,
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
            if (typeof parsed.activeModel === 'string' && parsed.activeModel.trim()) {
              setLiveModelName(parsed.activeModel.trim());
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
        frameRef.current = cleanLayer.startFrame;
        setCurrentFrame(cleanLayer.startFrame);
        setIsPlaying(true);
        const msg = 'Success! Updated selected layer — ready to preview & edit.';
        setGenerationSuccessMessage(msg);
        setSuccessToast(msg);
        setLastGenerationNote(
          `3-Agent Pipeline updated layer via ${completedPayload.provider || 'AI Engine'}`
        );
      } else if (Array.isArray(completedPayload.scenes) && completedPayload.scenes.length > 0) {
        // Cleanly replace all previous/default demo scenes so stale Q4/SaaS layers never mix into newly generated projects
        const cleanScenes = completedPayload.scenes.map((sc, i) => {
          const cleaned = sanitizeScene(sc);
          const strippedTitle = cleaned.title.replace(/^\d+\s*[·:\-–]\s*/, '').trim() || cleaned.title;
          cleaned.title = `${String(i + 1).padStart(2, '0')} · ${strippedTitle}`;
          return cleaned;
        });

        scenesRef.current = cleanScenes;
        activeSceneIndexRef.current = 0;
        frameRef.current = 0;

        setScenes(cleanScenes);
        setActiveSceneIndex(0);
        setSelectedLayerId(cleanScenes[0]?.layers[0]?.id || null);
        setCurrentFrame(0);
        setAudioResyncToken((t) => t + 1);
        setIsPlaying(true);
        if (completedPayload.projectTitle && completedPayload.projectTitle.trim()) {
          setProjectTitle(completedPayload.projectTitle.trim().slice(0, 80));
        }
        const countLabel = cleanScenes.length === 1 ? '1 scene' : `${cleanScenes.length} scenes`;
        const successMsg = `Success! Created ${countLabel} — ready to preview & edit.`;
        setGenerationSuccessMessage(successMsg);
        setSuccessToast(successMsg);
        setLastGenerationNote(
          `3-Agent Pipeline generated ${countLabel} via ${
            completedPayload.provider || 'AI Engine'
          }`
        );
      } else {
        throw new Error('No scenes returned from 3-Agent pipeline.');
      }
      return true;
    } catch (err: unknown) {
      // NO SILENT OFFLINE SLOP: Show exact human-friendly error + Retry button and leave timeline clean!
      const errMsg = err instanceof Error ? err.message : 'AI provider request failed';
      const formatted = formatHumanError(err);
      if (formatted.isConnectionError) {
        setReconnectReason(formatted.headline);
        setConnectionStatus('reconnecting');
      }
      setGenerationError(errMsg);
      setLastFailedPrompt(prompt);
      setAgentTrace((prev) => {
        const hasError = prev.some((s) => s.status === 'error');
        if (hasError) return prev;
        return prev.map((step, idx) =>
          idx === 0 || step.status === 'running'
            ? {
                ...step,
                status: 'error',
                summary: formatted.headline,
                decisions: [
                  formatted.technicalCode,
                  'No placeholder scenes inserted — check connection/settings or click Retry.',
                ],
              }
            : step
        );
      });
      return false;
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
        authUser={authUser}
        onOpenAuthModal={() => setIsWelcomeModalOpen(true)}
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
          generationSuccessMessage={generationSuccessMessage}
          generationError={generationError}
          onDismissGenerationError={() => setGenerationError(null)}
          onRetryLastPrompt={
            lastFailedPrompt ? () => void handleSubmitPrompt(lastFailedPrompt) : undefined
          }
          onOpenEngineModal={() => setIsEngineModalOpen(true)}
          agentTrace={agentTrace}
          engineSettings={engineSettings}
          runtimeBackend={
            engineSettings.provider !== 'platform-gemini'
              ? 'Custom BYOK'
              : liveRuntimeBackend && liveRuntimeBackend !== 'Custom BYOK'
              ? liveRuntimeBackend
              : platformDefaultBackend
          }
          activeModel={
            engineSettings.provider === 'anthropic'
              ? engineSettings.anthropicModel
              : engineSettings.provider === 'openai'
              ? engineSettings.openaiModel
              : engineSettings.provider === 'openrouter-custom'
              ? engineSettings.customModelId
              : liveModelName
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
          onOpenFullscreenPreview={() => setIsFullscreenPreviewOpen(true)}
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
          frameRef.current = f;
          setCurrentFrame(f);
          setAudioResyncToken((t) => t + 1);
        }}
        onScrubGlobalFrame={handleScrubGlobalFrame}
        onStepFrame={handleStepFrame}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onStop={() => {
          setIsPlaying(false);
          frameRef.current = 0;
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
        onSelectAudioClip={(id) => {
          setSelectedAudioClipId(id);
          if (id) setLastSelectionKind('audio');
        }}
        onUploadMusic={handleUploadMusic}
        onAddStudioBeat={handleAddStudioBeat}
        onUpdateAudioClip={handleUpdateAudioClip}
        onSplitAudioClip={handleSplitAudioClip}
        onDeleteAudioClip={handleDeleteAudioClip}
        songPickerClipId={songPickerClipId}
        onOpenSongSectionPicker={setSongPickerClipId}
        isSynthesizingAudio={isSynthesizingAudio}
      />

      {/* Modals: Multi-Company BYOK API Hub, Team & Multiplayer, WebM + Multi-Track Audio Export */}
      <EngineRouterModal
        isOpen={isEngineModalOpen}
        onClose={() => setIsEngineModalOpen(false)}
        settings={engineSettings}
        onUpdateSettings={(next) => {
          setEngineSettings(next);
          setGenerationError(null);
        }}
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

      {/* Fullscreen Cinema Preview Modal */}
      <FullscreenPreviewModal
        isOpen={isFullscreenPreviewOpen}
        onClose={() => setIsFullscreenPreviewOpen(false)}
        scenes={scenes}
        activeSceneIndex={activeSceneIndex}
        currentFrame={currentFrame}
        aspectRatio={aspectRatio}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onScrubGlobalFrame={handleScrubGlobalFrame}
        onRestart={() => {
          handleScrubGlobalFrame(0);
          setIsPlaying(true);
        }}
        showCaptions={showCaptions}
        onToggleCaptions={() => setShowCaptions((c) => !c)}
      />

      {/* Interactive Offline / Reconnecting Monitor Banner */}
      <ConnectionStatusBanner
        status={connectionStatus}
        attemptCount={reconnectAttempts}
        isChecking={isCheckingConnection}
        reason={reconnectReason}
        onReconnectNow={() => void checkBackendConnection(true)}
      />

      {/* Brief Emerald Success Toast after AI Generation */}
      {successToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 max-w-md px-4 py-3 rounded-2xl bg-[#0D1A18]/95 border border-emerald-400/40 shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-md flex items-center gap-2.5 text-xs text-emerald-100 select-none"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-medium leading-snug">{successToast}</span>
          <button
            type="button"
            onClick={() => setSuccessToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 p-1 rounded-lg text-emerald-300/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Welcome / Google Sign-In Modal with One-Click Judge Bypass */}
      <WelcomeAuthModal
        isOpen={isWelcomeModalOpen}
        authUser={authUser}
        onContinueGuest={handleDismissWelcomeGuest}
        onSignInGoogle={async () => {
          await signInWithGoogle();
          await refreshSavedProjects();
          handleDismissWelcomeGuest();
        }}
        onSignOutGoogle={async () => {
          await signOutGoogle();
          await refreshSavedProjects();
        }}
      />
    </div>
  );
}

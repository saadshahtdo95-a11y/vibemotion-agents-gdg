import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Blocks,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Cpu,
  Globe,
  Hash,
  KeyRound,
  Layers,
  Layout,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Store,
  Trash2,
  Type as TypeIcon,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { MOTION_SKILLS, MotionSkillItem } from '../engine/localFallbackGenerator';
import { PAKISTAN_SME_PRESETS, PakistanSmePreset } from '../data/smePresets';
import { formatHumanError } from '../utils/errorFormatter';
import { VibeMotionLogo } from './VibeMotionLogo';
import {
  AIEngineSettings,
  AgentStepTrace,
  LanguageMode,
  MotionLayer,
  RuntimeBackendLabel,
} from '../types/motion';

export type LeftRailTab = 'director' | 'skills' | 'sme' | 'layers' | null;

interface PromptDirectorPanelProps {
  activeTab: LeftRailTab;
  onSelectTab: (tab: LeftRailTab) => void;
  promptMode: 'new-scene' | 'edit-layer';
  onPromptModeChange: (mode: 'new-scene' | 'edit-layer') => void;
  languageMode: LanguageMode;
  onLanguageModeChange: (mode: LanguageMode) => void;
  onApplySmePreset: (preset: PakistanSmePreset) => void;
  selectedLayer: MotionLayer | null;
  sceneLayers: MotionLayer[];
  selectedLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onInsertSkill: (skill: MotionSkillItem) => void;
  onSubmitPrompt: (prompt: string) => Promise<boolean>;
  isGenerating: boolean;
  lastGenerationNote: string | null;
  generationSuccessMessage?: string | null;
  generationError: string | null;
  onDismissGenerationError: () => void;
  onRetryLastPrompt?: () => void;
  onOpenEngineModal: () => void;
  agentTrace: AgentStepTrace[];
  engineSettings: AIEngineSettings;
  runtimeBackend: RuntimeBackendLabel;
  activeModel?: string;
  onRuntimeBackendChange?: (backend: RuntimeBackendLabel) => void;
}

const SKILL_ICONS: Record<string, React.ReactNode> = {
  'kinetic-typography': <TypeIcon className="w-3.5 h-3.5 text-[#6366F1]" />,
  'animated-bar-chart': <BarChart3 className="w-3.5 h-3.5 text-[#10B981]" />,
  'chat-ui-bubbles': <MessageSquare className="w-3.5 h-3.5 text-[#6366F1]" />,
  'metric-counters': <Hash className="w-3.5 h-3.5 text-[#10B981]" />,
  'saas-product-card': <Layout className="w-3.5 h-3.5 text-[#6366F1]" />,
  'social-reel-hook': <Zap className="w-3.5 h-3.5 text-[#10B981]" />,
  'brand-logo-intro': <Shield className="w-3.5 h-3.5 text-[#6366F1]" />,
  'split-data-comparison': <SlidersHorizontal className="w-3.5 h-3.5 text-[#10B981]" />,
};

const QUICK_PROMPTS = [
  'Animated parallelogram geometry explainer showing opposite parallel sides AB ∥ DC, equal opposite angle arcs, dashed diagonals, and bilingual Urdu + English callouts',
  'Pythagorean theorem proof animation with right triangle and growing a², b², c² squares',
  'Fintech Q4 launch reel with +185% ARR bar chart in emerald',
];

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const RAIL_ITEMS: Array<{
  id: Exclude<LeftRailTab, null>;
  label: string;
  shortTitle: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'director',
    label: 'AI Director & Agent Trace',
    shortTitle: 'AI Director',
    icon: <Bot className="w-[18px] h-[18px]" />,
  },
  {
    id: 'skills',
    label: 'Motion Skills (8 Primitives)',
    shortTitle: 'Motion Skills',
    icon: <Blocks className="w-[18px] h-[18px]" />,
  },
  {
    id: 'sme',
    label: 'Local SME Presets (Urdu RTL)',
    shortTitle: 'Local SME Presets',
    icon: <Store className="w-[18px] h-[18px]" />,
  },
  {
    id: 'layers',
    label: 'Scene Layers',
    shortTitle: 'Scene Layers',
    icon: <Layers className="w-[18px] h-[18px]" />,
  },
];

export const PromptDirectorPanel: React.FC<PromptDirectorPanelProps> = ({
  activeTab,
  onSelectTab,
  promptMode,
  onPromptModeChange,
  languageMode,
  onLanguageModeChange,
  onApplySmePreset,
  selectedLayer,
  sceneLayers,
  selectedLayerId,
  onSelectLayer,
  onDeleteLayer,
  onInsertSkill,
  onSubmitPrompt,
  isGenerating,
  lastGenerationNote,
  generationSuccessMessage,
  generationError,
  onDismissGenerationError,
  onRetryLastPrompt,
  onOpenEngineModal,
  agentTrace,
  engineSettings,
  runtimeBackend,
  activeModel,
  onRuntimeBackendChange,
}) => {
  const [promptText, setPromptText] = useState('');
  const [traceOpen, setTraceOpen] = useState(true);
  const [genElapsedSec, setGenElapsedSec] = useState<number>(0);

  // Hybrid Voice Input State (Web Speech API live + Gemini Flash audio fallback)
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const [voiceModeLabel, setVoiceModeLabel] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechCapturedRef = useRef<boolean>(false);

  // Real-time elapsed timer for the interactive AI generation progress bar & slow-network hints
  useEffect(() => {
    if (!isGenerating) {
      return;
    }
    const startMs = Date.now();
    setGenElapsedSec(0);
    const id = window.setInterval(() => {
      setGenElapsedSec((Date.now() - startMs) / 1000);
    }, 250);
    return () => window.clearInterval(id);
  }, [isGenerating]);

  // Live elapsed recording timer while mic is active
  useEffect(() => {
    if (voiceState !== 'listening') {
      setRecordingSeconds(0);
      return;
    }
    setRecordingSeconds(0);
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [voiceState]);

  // Automatically expand Live Agent Activity drawer whenever agents start running
  useEffect(() => {
    if (isGenerating) {
      setTraceOpen(true);
    }
  }, [isGenerating]);

  // Clean up audio streams on unmount
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const transcribeWithGemini = async (audioBlob: Blob) => {
    setVoiceState('transcribing');
    setVoiceModeLabel('Gemini Audio Transcribing...');
    try {
      const arrayBuf = await audioBlob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const audioBase64 = btoa(binary);

      const isByokGemini = engineSettings.provider === 'byok-gemini';
      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: audioBlob.type || 'audio/webm',
          languageMode,
          provider: isByokGemini ? 'byok-gemini' : 'platform-gemini',
          customApiKey: isByokGemini ? engineSettings.geminiApiKey.trim() : '',
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Transcription failed');
      }
      const data = (await res.json()) as {
        transcript?: string;
        runtimeBackend?: RuntimeBackendLabel;
      };
      if (data.runtimeBackend && onRuntimeBackendChange) {
        onRuntimeBackendChange(data.runtimeBackend);
      }
      if (data.transcript) {
        setPromptText((prev) =>
          prev.trim() ? `${prev.trim()} ${data.transcript}` : data.transcript!
        );
        setVoiceModeLabel(`Transcribed via ${data.runtimeBackend || 'Gemini Audio'}`);
      } else {
        setVoiceModeLabel('No speech detected — try speaking closer to mic');
      }
    } catch (err: unknown) {
      const formatted = formatHumanError(err);
      setVoiceModeLabel(formatted.headline);
    } finally {
      setVoiceState('idle');
    }
  };

  const stopVoiceCapture = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;

    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      mr.stop();
    } else {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      setVoiceState('idle');
    }
  };

  const toggleVoiceCapture = async () => {
    if (voiceState === 'listening') {
      stopVoiceCapture();
      return;
    }
    if (voiceState === 'transcribing') return;

    speechCapturedRef.current = false;
    setVoiceModeLabel(null);

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    let startedRecorder = false;
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : 'audio/webm';
        const recorder = new MediaRecorder(stream, { mimeType });
        audioChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
          const recordedBlob = new Blob(audioChunksRef.current, { type: mimeType });
          audioChunksRef.current = [];
          if (!speechCapturedRef.current && recordedBlob.size > 512) {
            void transcribeWithGemini(recordedBlob);
          } else {
            setVoiceState('idle');
          }
        };
        recorder.start(250);
        mediaRecorderRef.current = recorder;
        startedRecorder = true;
      } catch {
        // Microphone unavailable; allow Web Speech attempt
      }
    }

    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.lang = languageMode === 'en' ? 'en-US' : 'ur-PK';
        recognition.continuous = true;
        recognition.interimResults = false;

        recognition.onresult = (ev) => {
          let finalChunk = '';
          for (let i = 0; i < ev.results.length; i++) {
            finalChunk += `${ev.results[i][0]?.transcript || ''} `;
          }
          const clean = finalChunk.trim();
          if (clean) {
            speechCapturedRef.current = true;
            setPromptText(clean);
            setVoiceModeLabel(
              languageMode === 'en' ? 'Live Web Speech (en-US)' : 'Live Web Speech (ur-PK)'
            );
          }
        };

        recognition.onerror = () => {
          if (startedRecorder) {
            setVoiceModeLabel('Recording for Gemini Audio fallback...');
          }
        };

        recognition.onend = () => {
          if (mediaRecorderRef.current?.state === 'recording') {
            mediaRecorderRef.current.stop();
          } else {
            setVoiceState('idle');
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
        setVoiceState('listening');
        setVoiceModeLabel(
          languageMode === 'en'
            ? 'Listening (en-US · Click Stop when done)'
            : 'Listening Urdu/English (Click Stop when done)'
        );
        return;
      } catch {
        // Fall through to pure Gemini Audio MediaRecorder
      }
    }

    if (startedRecorder) {
      setVoiceState('listening');
      setVoiceModeLabel('Recording for Gemini Audio (Click Stop)');
    } else {
      setVoiceModeLabel('Microphone unavailable in this browser');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptText.trim() || isGenerating) return;
    const succeeded = await onSubmitPrompt(promptText.trim());
    if (succeeded) {
      setPromptText('');
    }
  };

  const handleSelectSmePreset = (preset: PakistanSmePreset) => {
    onApplySmePreset(preset);
    setPromptText(preset.prompt);
    onSelectTab('director');
  };

  const hasActiveTrace = agentTrace.some((a) => a.status !== 'idle');
  const activeRailMeta = RAIL_ITEMS.find((item) => item.id === activeTab);

  // Compute animated progress percentage based on active agent stage + smooth elapsed creep
  const directorStep = agentTrace[0];
  const architectStep = agentTrace[1];
  const qaStep = agentTrace[2];
  const activeStageIndex =
    qaStep?.status === 'running'
      ? 2
      : architectStep?.status === 'running'
      ? 1
      : directorStep?.status === 'running'
      ? 0
      : qaStep?.status === 'completed' || qaStep?.status === 'healed'
      ? 3
      : 0;
  const progressPercent = isGenerating
    ? activeStageIndex === 0
      ? Math.min(34, Math.round(12 + genElapsedSec * 2.2))
      : activeStageIndex === 1
      ? Math.min(82, Math.round(42 + genElapsedSec * 1.8))
      : Math.min(96, Math.round(86 + genElapsedSec * 1.2))
    : generationSuccessMessage && !generationError
    ? 100
    : 0;

  const formattedGenError = generationError ? formatHumanError(generationError) : null;

  return (
    <div className="flex h-full shrink-0 select-none">
      {/* Ultra-slim 48px Vertical Icon Rail */}
      <nav
        aria-label="Studio Tool Rail"
        className="w-12 bg-[#11131B] border-r border-white/10 flex flex-col items-center py-3 gap-2 shrink-0 z-10"
      >
        {RAIL_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(isActive ? null : item.id)}
              title={item.label}
              aria-label={item.label}
              aria-pressed={isActive}
              className={`relative w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-br from-indigo-500/25 to-violet-500/20 text-white border border-indigo-400/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
              }`}
            >
              {isActive && (
                <span className="absolute -left-[6px] top-2 bottom-2 w-0.5 rounded-r bg-indigo-400" />
              )}
              {item.icon}
              {item.id === 'director' && isGenerating && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
              )}
              {item.id === 'layers' && sceneLayers.length > 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-md bg-[#1B1F2E] border border-white/10 text-[9px] font-mono text-slate-300 flex items-center justify-center tabular-nums">
                  {sceneLayers.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Smoothly Collapsible 304px Sliding Tool Drawer */}
      <aside
        className={`bg-[#11131B] flex flex-col shrink-0 h-full overflow-hidden transition-all duration-200 ease-out ${
          activeTab
            ? 'w-[304px] border-r border-white/10 opacity-100'
            : 'w-0 border-r-0 opacity-0 pointer-events-none'
        }`}
      >
        {activeTab && (
          <div className="w-[304px] h-full flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="h-11 px-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-indigo-400 shrink-0">{activeRailMeta?.icon}</span>
                <h2 className="text-xs font-semibold text-slate-100 truncate">
                  {activeRailMeta?.shortTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab(null)}
                title="Collapse Left Drawer (or press Tab for Focus Mode)"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Scrollable Tab Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* TAB 1: AI Director & Live Agent Trace */}
              {activeTab === 'director' && (
                <>
                  {/* Mode Segmented Control (Indigo/Violet AI family) */}
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0D14] border border-white/10 rounded-xl">
                    <button
                      type="button"
                      onClick={() => onPromptModeChange('new-scene')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap truncate cursor-pointer ${
                        promptMode === 'new-scene'
                          ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Generate Storyboard
                    </button>
                    <button
                      type="button"
                      onClick={() => onPromptModeChange('edit-layer')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap truncate cursor-pointer ${
                        promptMode === 'edit-layer'
                          ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Edit Layer
                    </button>
                  </div>

                  {/* Language Mode Selector */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
                        <Globe className="w-3 h-3 text-emerald-400" />
                        Language &amp; Script Mode
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">2–3 Scenes</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0D14] border border-white/10 rounded-xl">
                      {(
                        [
                          { id: 'en', label: 'English' },
                          { id: 'ur-rtl', label: 'اردو RTL' },
                          { id: 'bilingual', label: 'Bilingual' },
                        ] as Array<{ id: LanguageMode; label: string }>
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onLanguageModeChange(item.id)}
                          className={`py-1 px-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            languageMode === item.id
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/35'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {promptMode === 'edit-layer' && (
                    <div className="px-3 py-2 rounded-xl bg-[#0B0D14] border border-white/10 text-[11px] text-slate-300 truncate">
                      Target:{' '}
                      <strong className="text-white font-medium">
                        {selectedLayer ? selectedLayer.name : 'Select a layer first'}
                      </strong>
                    </div>
                  )}

                  {/* Prompt Form */}
                  <form onSubmit={handleFormSubmit} className="space-y-2.5">
                    <div className="relative">
                      <textarea
                        value={promptText}
                        onChange={(e) => setPromptText(e.target.value)}
                        dir={languageMode === 'ur-rtl' ? 'rtl' : 'auto'}
                        rows={3}
                        placeholder={
                          promptMode === 'edit-layer'
                            ? 'e.g., Make the curve bouncier, switch accent to emerald, update headline...'
                            : languageMode === 'ur-rtl'
                            ? 'اپنے کاروبار کی آفر اردو یا رومن اردو میں لکھیں یا مائیک سے بولیں...'
                            : 'Describe a scene, historical story, educational explainer, or promo in English, Urdu, or Roman Urdu...'
                        }
                        className={`w-full bg-[#0B0D14] border border-white/10 focus:border-indigo-400/70 focus:ring-2 focus:ring-indigo-500/20 rounded-2xl p-3 pr-10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none select-text transition-all ${
                          languageMode === 'ur-rtl' ? 'font-urdu text-right' : 'leading-relaxed'
                        }`}
                      />

                      <button
                        type="button"
                        onClick={toggleVoiceCapture}
                        disabled={voiceState === 'transcribing'}
                        title={
                          voiceState === 'listening'
                            ? 'Stop voice input'
                            : 'Voice prompt (Web Speech Live + Gemini Audio fallback)'
                        }
                        className={`absolute bottom-2.5 right-2.5 p-1.5 rounded-xl border transition-all cursor-pointer ${
                          voiceState === 'listening'
                            ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                            : voiceState === 'transcribing'
                            ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-300'
                            : 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-400/30 text-indigo-200 hover:text-white'
                        }`}
                      >
                        {voiceState === 'listening' ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : voiceState === 'transcribing' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Mic className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {(voiceModeLabel || voiceState === 'listening') && (
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-300 px-2.5 py-1.5 rounded-xl bg-[#0B0D14]/90 border border-white/10">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {voiceState === 'listening' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/50 text-rose-300 font-semibold shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                              REC {Math.floor(recordingSeconds / 60)}:
                              {String(recordingSeconds % 60).padStart(2, '0')}
                            </span>
                          ) : voiceState === 'transcribing' ? (
                            <Loader2 className="w-3 h-3 text-indigo-400 animate-spin shrink-0" />
                          ) : (
                            <MicOff className="w-3 h-3 text-emerald-400 shrink-0" />
                          )}
                          <span className="truncate">{voiceModeLabel}</span>
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        !promptText.trim() ||
                        isGenerating ||
                        (promptMode === 'edit-layer' && !selectedLayer)
                      }
                      className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-600 hover:from-indigo-400 hover:via-violet-400 hover:to-indigo-500 disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-white flex items-center justify-center gap-2 transition-all shadow-md shadow-indigo-500/20 cursor-pointer"
                    >
                      {isGenerating ? (
                        <>
                          <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                          <span>Building Your Scenes...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>
                            {promptMode === 'edit-layer'
                              ? 'Update Selected Layer'
                              : 'Launch 3-Agent Pipeline'}
                          </span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* Interactive Progress Bar + Slow-Network Hints + Success Confirmation Box */}
                  {(isGenerating || (generationSuccessMessage && !generationError)) && (
                    <div
                      className={`p-3 rounded-2xl border space-y-2.5 transition-all ${
                        isGenerating
                          ? 'bg-[#0C1020] border-indigo-400/35 shadow-[0_8px_28px_rgba(99,102,241,0.12)]'
                          : 'bg-[#0C1B18] border-emerald-400/35'
                      }`}
                    >
                      {isGenerating ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <VibeMotionLogo size="xs" pulsing />
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold text-white truncate">
                                  {activeStageIndex === 0
                                    ? '1. Creative Director'
                                    : activeStageIndex === 1
                                    ? '2. Motion Architect'
                                    : '3. QA Verifier'}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  3-Agent Studio Pipeline
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-[11px] text-indigo-300 tabular-nums shrink-0">
                              {genElapsedSec.toFixed(1)}s
                            </span>
                          </div>

                          {/* Sleek Animated Progress Bar */}
                          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              style={{ width: `${progressPercent}%` }}
                              className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-cyan-400 to-violet-400 transition-all duration-300 ease-out"
                            />
                          </div>

                          {/* Live 3-Step Readout */}
                          <div className="flex items-center justify-between gap-1 text-[9.5px] font-medium">
                            {[
                              { label: '1. Director', idx: 0 },
                              { label: '2. Architect', idx: 1 },
                              { label: '3. QA Check', idx: 2 },
                            ].map((st) => {
                              const done = activeStageIndex > st.idx;
                              const active = activeStageIndex === st.idx;
                              return (
                                <span
                                  key={st.label}
                                  className={`truncate ${
                                    done
                                      ? 'text-emerald-400'
                                      : active
                                      ? 'text-cyan-300 font-semibold'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {done ? '✓ ' : ''}
                                  {st.label}
                                </span>
                              );
                            })}
                          </div>

                          {/* Adaptive Slow-Network / High-Load Hints */}
                          {genElapsedSec >= 18 ? (
                            <p className="text-[10.5px] text-amber-200/95 bg-amber-500/10 border border-amber-400/25 rounded-xl px-2.5 py-1.5 leading-snug">
                              High server load detected — automatically trying a backup Gemini model to complete your scenes...
                            </p>
                          ) : genElapsedSec >= 8 ? (
                            <p className="text-[10.5px] text-cyan-200/90 bg-cyan-500/10 border border-cyan-400/20 rounded-xl px-2.5 py-1.5 leading-snug">
                              Taking a bit longer than usual — network may be slow or AI servers are busy. Hang tight...
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <div className="flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-[11px] font-semibold text-emerald-200 leading-snug">
                              {generationSuccessMessage}
                            </p>
                            {lastGenerationNote && (
                              <p className="text-[10px] text-emerald-300/75 leading-snug">
                                {lastGenerationNote}
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Human-Friendly Error Card (Plain English first, muted technical code underneath) */}
                  {formattedGenError && (
                    <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-400/35 text-[11px] text-rose-100 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5 text-rose-200 leading-snug">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                          <span>{formattedGenError.headline}</span>
                        </span>
                        <button
                          type="button"
                          onClick={onDismissGenerationError}
                          className="text-rose-300/70 hover:text-rose-100 cursor-pointer shrink-0"
                          aria-label="Dismiss generation error"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[10.5px] text-rose-100/85 leading-relaxed">
                        {formattedGenError.detail}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400/70 leading-snug break-words">
                        {formattedGenError.technicalCode}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        {onRetryLastPrompt && (
                          <button
                            type="button"
                            onClick={onRetryLastPrompt}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 disabled:opacity-50 text-white text-[10.5px] font-semibold transition-all cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Retry</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onOpenEngineModal}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B0D14] hover:bg-white/10 border border-white/10 text-slate-200 text-[10.5px] font-medium transition-colors cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3 text-amber-400" />
                          <span>API Settings</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Quick Starter Prompts */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-medium text-slate-500">Quick Briefs</span>
                    {QUICK_PROMPTS.map((sample, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          onLanguageModeChange('en');
                          setPromptText(sample);
                        }}
                        className="w-full text-left text-[10.5px] text-slate-400 hover:text-slate-100 bg-[#0B0D14] hover:bg-white/5 border border-white/10 rounded-xl px-2.5 py-2 truncate transition-colors cursor-pointer"
                      >
                        <Send className="w-2.5 h-2.5 inline mr-1.5 text-indigo-400" />
                        {sample}
                      </button>
                    ))}
                  </div>

                  {/* Collapsible Live Agent Activity Drawer */}
                  <div className="rounded-2xl bg-[#0B0D14] border border-white/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTraceOpen((o) => !o)}
                      className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {traceOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <Sparkles className="w-3 h-3 text-[#10B981] shrink-0" />
                        <span className="text-[11px] font-semibold text-slate-200 truncate">
                          Live Agent Activity
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                        {isGenerating ? 'ACTIVE' : hasActiveTrace ? '3/3 DONE' : 'READY'}
                      </span>
                    </button>

                    {traceOpen && (
                      <div className="border-t border-[#1E212B]">
                        {/* Active Platform Runtime & Model Badge */}
                        <div className="px-2.5 py-1.5 bg-[#0F1117] border-b border-[#1E212B] flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium text-slate-500 shrink-0">Backend</span>
                          {(() => {
                            const shortBackend =
                              runtimeBackend === 'Vertex AI Cloud Run'
                                ? 'Vertex AI'
                                : runtimeBackend;
                            const badgeText = activeModel
                              ? `${shortBackend} · ${activeModel}`
                              : runtimeBackend;
                            return (
                              <span
                                title={badgeText}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-medium border max-w-[215px] min-w-0 ${
                                  runtimeBackend === 'Vertex AI Cloud Run'
                                    ? 'bg-[#10B981]/12 text-[#34D399] border-[#10B981]/30'
                                    : runtimeBackend === 'Custom BYOK'
                                    ? 'bg-amber-500/12 text-amber-300 border-amber-500/30'
                                    : 'bg-[#6366F1]/12 text-[#A5B4FC] border-[#6366F1]/30'
                                }`}
                              >
                                {runtimeBackend === 'Vertex AI Cloud Run' ? (
                                  <Cloud className="w-2.5 h-2.5 shrink-0" />
                                ) : runtimeBackend === 'Custom BYOK' ? (
                                  <KeyRound className="w-2.5 h-2.5 shrink-0" />
                                ) : (
                                  <Cpu className="w-2.5 h-2.5 shrink-0" />
                                )}
                                <span className="truncate">{badgeText}</span>
                              </span>
                            );
                          })()}
                        </div>

                        <div className="divide-y divide-[#1E212B]/80">
                          {agentTrace.map((step) => {
                            const statusIcon =
                              step.status === 'running' ? (
                                <Loader2 className="w-3.5 h-3.5 text-[#6366F1] animate-spin shrink-0" />
                              ) : step.status === 'healed' ? (
                                <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                              ) : step.status === 'completed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                              ) : step.status === 'error' ? (
                                <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                              ) : (
                                <div className="w-2 h-2 rounded-full bg-[#2A2F3D] mx-0.5 shrink-0" />
                              );

                            return (
                              <div key={step.agentId} className="px-2.5 py-2 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {statusIcon}
                                    <span className="text-[11px] font-semibold text-slate-200 truncate">
                                      {step.name}
                                    </span>
                                  </div>
                                  {step.durationMs !== undefined && (
                                    <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                                      {(step.durationMs / 1000).toFixed(1)}s
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-400 leading-snug pl-5">
                                  {step.summary}
                                </p>
                                {step.decisions.length > 0 && (
                                  <ul className="pl-5 space-y-0.5 pt-0.5">
                                    {step.decisions.map((item, idx) => (
                                      <li
                                        key={idx}
                                        className="text-[10px] text-slate-300 leading-snug flex items-start gap-1"
                                      >
                                        <span className="text-[#10B981] shrink-0">›</span>
                                        <span>{item}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {lastGenerationNote && !generationError && !generationSuccessMessage && (
                    <div className="text-[11px] text-emerald-300 bg-[#0B0D14] border border-emerald-400/25 rounded-xl px-3 py-2 leading-snug">
                      {lastGenerationNote}
                    </div>
                  )}
                </>
              )}

              {/* TAB 2: 8 Motion Skills */}
              {activeTab === 'skills' && (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Insert pre-built vector primitives directly onto the active scene with live editable constants and 0–250% curves.
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {MOTION_SKILLS.map((skill) => (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => onInsertSkill(skill)}
                        className="group text-left px-3 py-2.5 rounded-lg bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] hover:border-[#6366F1]/60 transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-md bg-[#12141B] border border-[#1E212B] flex items-center justify-center shrink-0">
                            {SKILL_ICONS[skill.id]}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-100 leading-tight truncate">
                              {skill.label}
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight mt-0.5 truncate">
                              {skill.subtitle}
                            </div>
                          </div>
                        </div>
                        <Plus className="w-3.5 h-3.5 text-slate-500 group-hover:text-white shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: Pakistan Local SME Presets */}
              {activeTab === 'sme' && (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    One-click campaign presets tuned for Urdu Nastaliq RTL, Bilingual commerce reels, and vertical 9:16 mobile feeds.
                  </p>

                  <div className="space-y-2">
                    {PAKISTAN_SME_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectSmePreset(preset)}
                        className="w-full text-left p-3 rounded-lg bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] hover:border-[#10B981]/60 transition-colors cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {preset.label}
                          </span>
                          <span className="text-[10px] font-mono text-[#10B981] shrink-0">
                            {preset.recommendedRatio}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
                          <span>{preset.cityTag}</span>
                          <span>·</span>
                          <span>
                            {preset.languageMode === 'ur-rtl'
                              ? 'اردو RTL'
                              : preset.languageMode === 'bilingual'
                              ? 'Bilingual'
                              : 'English'}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                          {preset.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 4: Active Scene Layers */}
              {activeTab === 'layers' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Painter&apos;s Order Stack</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {sceneLayers.length} {sceneLayers.length === 1 ? 'layer' : 'layers'}
                    </span>
                  </div>

                  {sceneLayers.length === 0 ? (
                    <div className="p-4 rounded-lg bg-[#0B0C10] border border-[#1E212B] text-xs text-slate-400 text-center space-y-2">
                      <div>No layers in this scene yet.</div>
                      <button
                        type="button"
                        onClick={() => onSelectTab('skills')}
                        className="text-[#6366F1] hover:underline text-[11px] font-medium cursor-pointer"
                      >
                        Open Motion Skills →
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {sceneLayers.map((layer) => {
                        const isSelected = layer.id === selectedLayerId;
                        return (
                          <div
                            key={layer.id}
                            onClick={() => onSelectLayer(layer.id)}
                            className={`flex items-center justify-between px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[#6366F1]/15 border-[#6366F1] text-white'
                                : 'bg-[#0B0C10] border-[#1E212B] text-slate-300 hover:border-[#2E3445]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 pr-2">
                              <div className="font-medium truncate">{layer.name}</div>
                              <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                                {layer.type} · F{layer.startFrame}–{layer.endFrame}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteLayer(layer.id);
                              }}
                              aria-label={`Delete ${layer.name}`}
                              className="p-1 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};

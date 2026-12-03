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

  // Hybrid Voice Input State (Web Speech API live + Gemini Flash audio fallback)
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const [voiceModeLabel, setVoiceModeLabel] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechCapturedRef = useRef<boolean>(false);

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
      setVoiceModeLabel(
        err instanceof Error ? err.message : 'Unable to transcribe audio'
      );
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

  return (
    <div className="flex h-full shrink-0 select-none">
      {/* Ultra-slim 48px Vertical Icon Rail */}
      <nav
        aria-label="Studio Tool Rail"
        className="w-12 bg-[#12141B] border-r border-[#1E212B] flex flex-col items-center py-2.5 gap-1.5 shrink-0 z-10"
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
              className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#6366F1]/18 text-white border border-[#6366F1]/60'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#191C26] border border-transparent'
              }`}
            >
              {isActive && (
                <span className="absolute -left-[6px] top-2 bottom-2 w-0.5 rounded-r bg-[#6366F1]" />
              )}
              {item.icon}
              {item.id === 'director' && isGenerating && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#10B981]" />
              )}
              {item.id === 'layers' && sceneLayers.length > 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded bg-[#1E212B] text-[9px] font-mono text-slate-300 flex items-center justify-center tabular-nums">
                  {sceneLayers.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Smoothly Collapsible 300px Sliding Tool Drawer */}
      <aside
        className={`bg-[#12141B] flex flex-col shrink-0 h-full overflow-hidden transition-all duration-200 ease-out ${
          activeTab
            ? 'w-[300px] border-r border-[#1E212B] opacity-100'
            : 'w-0 border-r-0 opacity-0 pointer-events-none'
        }`}
      >
        {activeTab && (
          <div className="w-[300px] h-full flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="h-10 px-3.5 border-b border-[#1E212B] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[#6366F1] shrink-0">{activeRailMeta?.icon}</span>
                <h2 className="text-xs font-semibold text-slate-100 truncate">
                  {activeRailMeta?.shortTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab(null)}
                title="Collapse Left Drawer (or press Tab for Focus Mode)"
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#191C26] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Scrollable Tab Body */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
              {/* TAB 1: AI Director & Live Agent Trace */}
              {activeTab === 'director' && (
                <>
                  {/* Mode Segmented Control */}
                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0B0C10] border border-[#1E212B] rounded-md">
                    <button
                      type="button"
                      onClick={() => onPromptModeChange('new-scene')}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                        promptMode === 'new-scene'
                          ? 'bg-[#6366F1] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Generate Storyboard
                    </button>
                    <button
                      type="button"
                      onClick={() => onPromptModeChange('edit-layer')}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                        promptMode === 'edit-layer'
                          ? 'bg-[#6366F1] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Edit Layer
                    </button>
                  </div>

                  {/* Language Mode Selector */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
                        <Globe className="w-3 h-3 text-[#10B981]" />
                        Language &amp; Script Mode
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">2–3 Scenes</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0B0C10] border border-[#1E212B] rounded-md">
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
                          className={`py-1 px-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            languageMode === item.id
                              ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {promptMode === 'edit-layer' && (
                    <div className="px-2.5 py-1.5 rounded-md bg-[#0B0C10] border border-[#1E212B] text-[11px] text-slate-300 truncate">
                      Target:{' '}
                      <strong className="text-white font-medium">
                        {selectedLayer ? selectedLayer.name : 'Select a layer first'}
                      </strong>
                    </div>
                  )}

                  {/* Prompt Form */}
                  <form onSubmit={handleFormSubmit} className="space-y-2">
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
                            : 'Describe a scene, educational proof, or SME promo in English, Urdu, or Roman Urdu...'
                        }
                        className={`w-full bg-[#0B0C10] border border-[#1E212B] focus:border-[#6366F1] rounded-lg p-2.5 pr-9 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none select-text ${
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
                        className={`absolute bottom-2 right-2 p-1.5 rounded-md border transition-colors cursor-pointer ${
                          voiceState === 'listening'
                            ? 'bg-rose-500/20 border-rose-500 text-rose-400'
                            : voiceState === 'transcribing'
                            ? 'bg-[#6366F1]/20 border-[#6366F1] text-[#6366F1]'
                            : 'bg-[#12141B] hover:bg-[#191C26] border-[#1E212B] text-slate-400 hover:text-white'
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
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-300 px-1 py-1 rounded bg-[#0B0C10]/80 border border-[#1E212B]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {voiceState === 'listening' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-rose-300 font-semibold shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                              REC {Math.floor(recordingSeconds / 60)}:
                              {String(recordingSeconds % 60).padStart(2, '0')}
                            </span>
                          ) : voiceState === 'transcribing' ? (
                            <Loader2 className="w-3 h-3 text-[#6366F1] animate-spin shrink-0" />
                          ) : (
                            <MicOff className="w-3 h-3 text-[#10B981] shrink-0" />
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
                      className="w-full py-2 px-3 rounded-md bg-[#6366F1] hover:bg-[#5558E6] disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Running 3-Agent Pipeline...</span>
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

                  {/* Explicit Provider Error Banner with Retry & API Key Settings (No Silent Placeholder Slop) */}
                  {generationError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-[11px] text-rose-100 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5 text-rose-300">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          AI Generation Error
                        </span>
                        <button
                          type="button"
                          onClick={onDismissGenerationError}
                          className="text-rose-300/70 hover:text-rose-100 cursor-pointer"
                          aria-label="Dismiss generation error"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <p className="text-[10px] text-rose-100/90 leading-relaxed break-words">
                        {generationError}
                      </p>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        {onRetryLastPrompt && (
                          <button
                            type="button"
                            onClick={onRetryLastPrompt}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white text-[10px] font-semibold transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Retry</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onOpenEngineModal}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0B0C10] hover:bg-[#191C26] border border-[#2A2F3D] text-slate-200 text-[10px] font-medium transition-colors cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3 text-amber-400" />
                          <span>API Settings</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Quick Starter Prompts */}
                  <div className="space-y-1">
                    <span className="text-[10px] font-medium text-slate-500">Quick Briefs</span>
                    {QUICK_PROMPTS.map((sample, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          onLanguageModeChange('en');
                          setPromptText(sample);
                        }}
                        className="w-full text-left text-[10px] text-slate-400 hover:text-slate-100 bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] rounded-md px-2 py-1.5 truncate transition-colors cursor-pointer"
                      >
                        <Send className="w-2.5 h-2.5 inline mr-1.5 text-[#6366F1]" />
                        {sample}
                      </button>
                    ))}
                  </div>

                  {/* Collapsible Live Agent Activity Drawer */}
                  <div className="rounded-lg bg-[#0B0C10] border border-[#1E212B] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setTraceOpen((o) => !o)}
                      className="w-full px-2.5 py-2 flex items-center justify-between text-left hover:bg-[#161922] transition-colors cursor-pointer"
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

                  {lastGenerationNote && !generationError && (
                    <div className="text-[11px] text-[#10B981] bg-[#0B0C10] border border-[#1E212B] rounded-md px-2.5 py-1.5 leading-snug">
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

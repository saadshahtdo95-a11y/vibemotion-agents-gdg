import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  HardDrive,
  Key,
  Loader2,
  LogIn,
  LogOut,
  Music,
  Palette,
  Server,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  resolveActiveAudioMix,
  ScheduledAudioSession,
  scheduleClipsOnContext,
} from '../engine/audioEngine';
import { renderSceneAtFrame } from '../engine/canvasRenderer';
import {
  AIEngineSettings,
  AIProviderId,
  ASPECT_RATIOS,
  AspectRatioKey,
  AudioClip,
  AudioTrack,
  BrandKit,
  CloudProjectRecord,
  Collaborator,
  MotionScene,
} from '../types/motion';

interface EngineModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AIEngineSettings;
  onUpdateSettings: (next: AIEngineSettings) => void;
}

const PROVIDER_CARDS: Array<{
  id: AIProviderId;
  title: string;
  subtitle: string;
  badge?: string;
}> = [
  {
    id: 'platform-gemini',
    title: 'Built-in Google AI Studio Gemini',
    subtitle: 'Active Default — Zero key setup, structured JSON freeform vector engine.',
    badge: 'Active Default · No Key Needed',
  },
  {
    id: 'byok-gemini',
    title: 'Google Gemini API (Custom Key)',
    subtitle: 'Route Gemini 4 Hydrogen structured generation through your own Gemini API key.',
  },
  {
    id: 'anthropic',
    title: 'Anthropic Claude API',
    subtitle: 'Connect Claude Sonnet 4.5 for bespoke multi-element motion choreography.',
  },
  {
    id: 'openai',
    title: 'OpenAI API',
    subtitle: 'Connect GPT-4o or o3-mini via OpenAI Chat Completions JSON mode.',
  },
  {
    id: 'openrouter-custom',
    title: 'OpenRouter / DeepSeek / Custom OpenAI-Compatible Endpoint',
    subtitle: 'Any OpenAI-compatible Base URL, Model ID, and API Key (OpenRouter, DeepSeek, Groq, Together, local).',
  },
];

export const EngineRouterModal: React.FC<EngineModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#12141D] border border-white/10 rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-[#6366F1]" />
            <h2 className="text-sm font-bold text-white">AI Engine &amp; Multi-Company BYOK API Hub</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#191C28] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <p className="text-xs text-slate-400 leading-relaxed">
            Select your active AI provider for generating bespoke procedural scenes and editing layers. Keys are routed through the local studio server proxy and never exposed in exported videos.
          </p>

          {/* 5 Provider Selector Cards */}
          <div className="space-y-2">
            {PROVIDER_CARDS.map((card) => {
              const isSelected = settings.provider === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, provider: card.id })}
                  className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#6366F1]/15 border-[#6366F1]'
                      : 'bg-[#090A0F] border-[#1E2230] hover:border-[#2E344A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {card.id === 'platform-gemini' ? (
                        <Sparkles className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                      ) : card.id === 'openrouter-custom' ? (
                        <Server className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      ) : (
                        <Key className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-white">{card.title}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isSelected && (
                        <span className="text-[10px] font-mono text-[#10B981] whitespace-nowrap">
                          Active
                        </span>
                      )}
                      {card.badge && !isSelected && (
                        <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap">
                          {card.badge}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 pl-5">{card.subtitle}</p>
                </button>
              );
            })}
          </div>

          {/* Provider-Specific Configuration Form */}
          {settings.provider === 'byok-gemini' && (
            <div className="p-4 rounded-lg bg-[#090A0F] border border-[#1E2230] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[11px] font-medium text-slate-300">
                  Custom Google Gemini API Key
                </label>
                {settings.geminiApiKey.trim() && (
                  <span className="text-[10px] font-mono text-[#10B981]">
                    Key Configured
                  </span>
                )}
              </div>
              <input
                type="password"
                value={settings.geminiApiKey}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    provider: 'byok-gemini',
                    geminiApiKey: e.target.value,
                  })
                }
                placeholder="AIzaSy..."
                className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
              />
              <p className="text-[10px] text-slate-500">
                Used only when Google Gemini API (Custom Key) is selected above. Switch back to Built-in Google AI Studio Gemini anytime to use Platform Gemini without a custom key.
              </p>
            </div>
          )}

          {settings.provider === 'anthropic' && (
            <div className="p-4 rounded-lg bg-[#090A0F] border border-[#1E2230] space-y-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-300">
                  Anthropic Model
                </label>
                <select
                  value={settings.anthropicModel}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, anthropicModel: e.target.value })
                  }
                  className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                >
                  <option value="claude-sonnet-4-5">claude-sonnet-4-5</option>
                  <option value="claude-sonnet-4-20250514">claude-sonnet-4-20250514</option>
                  <option value="claude-3-7-sonnet-latest">claude-3-7-sonnet-latest</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-300">
                  Anthropic Claude API Key
                </label>
                <input
                  type="password"
                  value={settings.anthropicApiKey}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, anthropicApiKey: e.target.value })
                  }
                  placeholder="sk-ant-api03-..."
                  className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                />
              </div>
            </div>
          )}

          {settings.provider === 'openai' && (
            <div className="p-4 rounded-lg bg-[#090A0F] border border-[#1E2230] space-y-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-300">
                  OpenAI Model
                </label>
                <select
                  value={settings.openaiModel}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, openaiModel: e.target.value })
                  }
                  className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                >
                  <option value="gpt-4o">gpt-4o</option>
                  <option value="o3-mini">o3-mini</option>
                  <option value="gpt-4o-mini">gpt-4o-mini</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-300">
                  OpenAI API Key
                </label>
                <input
                  type="password"
                  value={settings.openaiApiKey}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, openaiApiKey: e.target.value })
                  }
                  placeholder="sk-proj-..."
                  className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                />
              </div>
            </div>
          )}

          {settings.provider === 'openrouter-custom' && (
            <div className="p-4 rounded-lg bg-[#090A0F] border border-[#1E2230] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">Quick Endpoint Presets</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        customBaseUrl: 'https://openrouter.ai/api/v1',
                        customModelId: 'deepseek/deepseek-chat-v3-0324',
                      })
                    }
                    className="px-2 py-0.5 rounded bg-[#12141D] hover:bg-[#191C28] border border-[#1E2230] text-[10px] font-mono text-cyan-300 cursor-pointer"
                  >
                    OpenRouter
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        customBaseUrl: 'https://api.deepseek.com/v1',
                        customModelId: 'deepseek-chat',
                      })
                    }
                    className="px-2 py-0.5 rounded bg-[#12141D] hover:bg-[#191C28] border border-[#1E2230] text-[10px] font-mono text-indigo-300 cursor-pointer"
                  >
                    DeepSeek Direct
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-300">
                  Base URL (OpenAI-Compatible)
                </label>
                <input
                  type="text"
                  value={settings.customBaseUrl}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, customBaseUrl: e.target.value })
                  }
                  placeholder="https://openrouter.ai/api/v1"
                  className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-300">
                  Model ID
                </label>
                <input
                  type="text"
                  value={settings.customModelId}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, customModelId: e.target.value })
                  }
                  placeholder="deepseek/deepseek-chat-v3-0324"
                  className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-300">
                  API Key
                </label>
                <input
                  type="password"
                  value={settings.customApiKey}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, customApiKey: e.target.value })
                  }
                  placeholder="sk-or-v1-..."
                  className="w-full bg-[#12141D] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 bg-[#090A0F]/60 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 text-xs font-semibold text-white cursor-pointer shadow-sm shadow-indigo-500/20 transition-all"
          >
            Save Provider Configuration
          </button>
        </div>
      </div>
    </div>
  );
};

interface TeamModalProps {
  isOpen: boolean;
  onClose: () => void;
  collaborators: Collaborator[];
  onUpdateRole: (id: string, role: Collaborator['role']) => void;
  onInviteCollaborator: (name: string, email: string, role: Collaborator['role']) => void;
  brandKit: BrandKit;
  onUpdateBrandKit: (next: BrandKit) => void;
  onApplyBrandKitToScenes: () => void;
}

export const TeamMultiplayerModal: React.FC<TeamModalProps> = ({
  isOpen,
  onClose,
  collaborators,
  onUpdateRole,
  onInviteCollaborator,
  brandKit,
  onUpdateBrandKit,
  onApplyBrandKitToScenes,
}) => {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Collaborator['role']>('Editor');
  const [copiedLink, setCopiedLink] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);

  if (!isOpen) return null;

  const shareUrl = window.location.href;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    const derivedName = inviteEmail
      .split('@')[0]
      .replace(/[._-]/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    onInviteCollaborator(derivedName || 'Studio Member', inviteEmail.trim(), inviteRole);
    setInviteEmail('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#12141D] border border-white/10 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-[#6366F1]" />
            <h2 className="text-sm font-bold text-white">
              Team Workspace, Roles &amp; Brand Kit
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#191C28] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Shareable Studio Link */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-200">
              Shareable Workspace URL
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 bg-[#090A0F] border border-[#1E2230] rounded-lg px-3 py-1.5 text-xs font-mono text-slate-300"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-3 py-1.5 rounded-lg bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Brand Kit Colors */}
          <div className="p-4 rounded-lg bg-[#090A0F] border border-[#1E2230] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#10B981]" />
                <span className="text-xs font-semibold text-white">Studio Brand Kit</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onApplyBrandKitToScenes();
                  setAppliedToast(true);
                  setTimeout(() => setAppliedToast(false), 2000);
                }}
                className="px-3 py-1 rounded-md bg-[#6366F1] hover:bg-[#5558E6] text-[11px] font-semibold text-white cursor-pointer"
              >
                {appliedToast ? 'Applied to All Scenes!' : 'Apply Brand Kit to Project'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              {[
                {
                  label: 'Primary',
                  val: brandKit.primaryColor,
                  set: (v: string) => onUpdateBrandKit({ ...brandKit, primaryColor: v }),
                },
                {
                  label: 'Secondary',
                  val: brandKit.accentColor,
                  set: (v: string) => onUpdateBrandKit({ ...brandKit, accentColor: v }),
                },
                {
                  label: 'Canvas Bg',
                  val: brandKit.surfaceColor,
                  set: (v: string) => onUpdateBrandKit({ ...brandKit, surfaceColor: v }),
                },
                {
                  label: 'Headline',
                  val: brandKit.textColor,
                  set: (v: string) => onUpdateBrandKit({ ...brandKit, textColor: v }),
                },
              ].map((item) => (
                <div key={item.label} className="space-y-1">
                  <span className="block text-[10px] text-slate-400">{item.label}</span>
                  <div className="flex items-center gap-1.5 bg-[#12141D] border border-[#1E2230] rounded px-2 py-1">
                    <input
                      type="color"
                      value={item.val}
                      onChange={(e) => item.set(e.target.value)}
                      className="w-4 h-4 border-0 bg-transparent cursor-pointer"
                    />
                    <span className="text-[10px] font-mono text-slate-300 truncate">
                      {item.val}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Collaborators & Roles */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-200">
              Active Collaborators ({collaborators.length})
            </div>

            <form onSubmit={handleInvite} className="flex items-center gap-2">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="colleague@studio.com"
                className="flex-1 bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as Collaborator['role'])}
                className="bg-[#090A0F] border border-[#1E2230] rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="Motion Director">Motion Director</option>
                <option value="Editor">Editor</option>
                <option value="Reviewer">Reviewer</option>
              </select>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Invite</span>
              </button>
            </form>

            <div className="divide-y divide-[#1E2230] border border-[#1E2230] rounded-lg bg-[#090A0F]">
              {collaborators.map((member) => (
                <div
                  key={member.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      style={{ backgroundColor: member.avatarColor }}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                    >
                      {member.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">
                        {member.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{member.email}</div>
                    </div>
                  </div>

                  <select
                    value={member.role}
                    onChange={(e) =>
                      onUpdateRole(member.id, e.target.value as Collaborator['role'])
                    }
                    className="bg-[#12141D] border border-[#1E2230] rounded-md px-2 py-1 text-xs text-slate-200 cursor-pointer"
                  >
                    <option value="Owner">Owner</option>
                    <option value="Motion Director">Motion Director</option>
                    <option value="Editor">Editor</option>
                    <option value="Reviewer">Reviewer</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  scenes: MotionScene[];
  audioClips: AudioClip[];
  audioTracks: AudioTrack[];
  aspectRatio: AspectRatioKey;
  projectTitle: string;
  showCaptions: boolean;
}

export const ExportVideoModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  scenes,
  audioClips,
  audioTracks,
  aspectRatio,
  projectTitle,
  showCaptions,
}) => {
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const cancelRef = useRef(false);

  if (!isOpen) return null;

  const spec = ASPECT_RATIOS[aspectRatio];
  const totalFrames = scenes.reduce((sum, s) => sum + s.durationInFrames, 0);
  const totalSeconds = (totalFrames / 30).toFixed(1);
  const activeMix = resolveActiveAudioMix(audioClips, audioTracks);

  const startWebmExport = async () => {
    const canvas = exportCanvasRef.current;
    if (!canvas || isRecording) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setErrorMessage(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    cancelRef.current = false;
    setIsRecording(true);
    setProgressPct(0);

    let audioCtx: AudioContext | null = null;
    let audioSession: ScheduledAudioSession | null = null;

    try {
      // Safeguard #2: Ensure Noto Nastaliq Urdu & studio fonts finish loading before capturing WebM frames
      if (typeof document !== 'undefined' && 'fonts' in document) {
        await Promise.all([
          document.fonts.ready,
          document.fonts.load('700 48px "Noto Nastaliq Urdu"').catch(() => {}),
          document.fonts.load('700 48px "Plus Jakarta Sans"').catch(() => {}),
        ]);
      }

      const videoStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      let hasMuxedAudio = false;

      if (activeMix.length > 0) {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new AudioCtxCtor();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        const dest = audioCtx.createMediaStreamDestination();
        audioSession = scheduleClipsOnContext(audioCtx, dest, audioClips, 0, audioTracks);
        const exportedAudioTracks = dest.stream.getAudioTracks();
        if (exportedAudioTracks.length > 0) {
          tracks.push(...exportedAudioTracks);
          hasMuxedAudio = true;
        }
      }

      const combinedStream = new MediaStream(tracks);
      const mimeCandidates = hasMuxedAudio
        ? [
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp9',
            'video/webm',
          ]
        : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

      const chosenMime =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

      const recorder = new MediaRecorder(combinedStream, {
        mimeType: chosenMime,
        videoBitsPerSecond: 8_000_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const finishPromise = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: chosenMime }));
        };
        recorder.onerror = () => {
          reject(new Error('MediaRecorder encountered an encoding error.'));
        };
      });

      recorder.start(100);

      let renderedCount = 0;
      const frameIntervalMs = 1000 / 30;

      for (const scene of scenes) {
        for (let f = 0; f < scene.durationInFrames; f++) {
          if (cancelRef.current) {
            recorder.stop();
            setIsRecording(false);
            return;
          }

          const tStart = performance.now();
          renderSceneAtFrame(ctx, scene, f, spec.width, spec.height, { showCaptions });
          renderedCount++;
          setProgressPct(Math.round((renderedCount / Math.max(1, totalFrames)) * 100));

          const elapsed = performance.now() - tStart;
          const waitMs = Math.max(4, frameIntervalMs - elapsed);
          await new Promise((r) => setTimeout(r, waitMs));
        }
      }

      recorder.stop();
      const videoBlob = await finishPromise;
      const url = URL.createObjectURL(videoBlob);
      setDownloadUrl(url);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to capture WebM stream in this browser.'
      );
    } finally {
      audioSession?.stopSmoothly();
      if (audioCtx) {
        setTimeout(() => {
          audioCtx?.close().catch(() => {});
        }, 60);
      }
      setIsRecording(false);
    }
  };

  const safeFilename =
    (projectTitle || 'vibemotion-export')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'vibemotion-export';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#12141B] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Film className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">
              Export Studio Video (.webm)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              cancelRef.current = true;
              onClose();
            }}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#191C26] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Export Summary */}
          <div className="flex items-center justify-between text-xs bg-[#0B0C10] border border-[#1E212B] rounded-lg px-3.5 py-2.5 font-mono tabular-nums">
            <span className="text-slate-300">
              {spec.width}×{spec.height} ({aspectRatio})
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">30 FPS</span>
            <span className="text-slate-500">·</span>
            <span className="text-[#10B981]">
              {scenes.length} {scenes.length === 1 ? 'Scene' : 'Scenes'} ({totalSeconds}s)
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-cyan-400 flex items-center gap-1">
              <Music className="w-3 h-3" />
              {activeMix.length > 0 ? `${activeMix.length} Audio Mix` : 'Silent'}
            </span>
          </div>

          {/* Live Render Monitor Canvas */}
          <div className="bg-[#0B0C10] border border-[#1E212B] rounded-lg p-3 flex flex-col items-center justify-center">
            <canvas
              ref={exportCanvasRef}
              width={spec.width}
              height={spec.height}
              className="max-h-56 w-auto rounded border border-[#1E212B] bg-[#0B0C10]"
            />
            <span className="text-[11px] text-slate-500 mt-2">
              {isRecording
                ? `Encoding 30 FPS ${activeMix.length > 0 ? '+ Multi-Track Opus Audio ' : ''}stream (${progressPct}%)...`
                : 'Offscreen studio encoder ready'}
            </span>
          </div>

          {/* Progress Bar */}
          {(isRecording || progressPct > 0) && (
            <div className="w-full h-2 bg-[#090A0F] rounded-full overflow-hidden border border-white/10">
              <div
                style={{ width: `${progressPct}%` }}
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-all duration-100"
              />
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            {!isRecording && (
              <button
                type="button"
                onClick={startWebmExport}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-xs font-semibold text-slate-950 flex items-center gap-2 cursor-pointer shadow-sm shadow-emerald-500/20 transition-all"
              >
                <Film className="w-3.5 h-3.5" />
                <span>{downloadUrl ? 'Re-Render .webm' : 'Start 30 FPS Render'}</span>
              </button>
            )}

            {isRecording && (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="px-4 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-medium text-rose-200 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-300" />
                <span>Cancel Render ({progressPct}%)</span>
              </button>
            )}

            {downloadUrl && !isRecording && (
              <a
                href={downloadUrl}
                download={`${safeFilename}-${aspectRatio.replace(':', 'x')}.webm`}
                className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-xs font-semibold text-slate-950 flex items-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .webm File</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface CloudProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  authUser: User | null;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  projects: CloudProjectRecord[];
  isLoading: boolean;
  isSaving: boolean;
  activeProjectId: string | null;
  statusBanner: string | null;
  onRefresh: () => Promise<void>;
  onSaveCurrent: () => Promise<void>;
  onLoadProject: (record: CloudProjectRecord) => void;
  onDeleteProject: (record: CloudProjectRecord) => Promise<void>;
}

export const CloudProjectsModal: React.FC<CloudProjectsModalProps> = ({
  isOpen,
  onClose,
  authUser,
  onSignInGoogle,
  onSignOutGoogle,
  projects,
  isLoading,
  isSaving,
  activeProjectId,
  statusBanner,
  onRefresh,
  onSaveCurrent,
  onLoadProject,
  onDeleteProject,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    if (isOpen) {
      void onRefresh();
    }
  }, [isOpen, onRefresh]);

  if (!isOpen) return null;

  const buildShareUrl = (id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('project', id);
    return url.toString();
  };

  const handleCopyShareLink = (id: string) => {
    navigator.clipboard?.writeText(buildShareUrl(id));
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#12141D] border border-white/10 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-4 h-4 text-[#10B981]" />
            <h2 className="text-sm font-bold text-white">
              Saved Cloud Projects &amp; Shareable Links
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-[#191C28] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Firebase Auth & Sync Bar */}
          <div className="p-3.5 rounded-lg bg-[#090A0F] border border-[#1E2230] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white flex items-center gap-2">
                {authUser ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                    <span>Firebase Cloud Synced · {authUser.displayName || 'Google Creator'}</span>
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span>Guest Session (Local Fallback Active · Public Cloud Reads Enabled)</span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {authUser
                  ? 'Projects save directly to Firebase Firestore with public ?project=<id> judge share links.'
                  : 'Sign in with Google to save projects to Firestore Cloud, or save locally right now.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {authUser ? (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={async () => {
                    setAuthBusy(true);
                    try {
                      await onSignOutGoogle();
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#12141D] hover:bg-[#191C28] border border-[#1E2230] text-xs font-medium text-slate-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={async () => {
                    setAuthBusy(true);
                    try {
                      await onSignInGoogle();
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in with Google</span>
                </button>
              )}

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void onSaveCurrent()}
                className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#0EA572] text-xs font-semibold text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                <span>Save Current</span>
              </button>
            </div>
          </div>

          {statusBanner && (
            <div className="px-3 py-2 rounded-lg bg-[#10B981]/10 border border-[#10B981]/40 text-xs text-[#10B981]">
              {statusBanner}
            </div>
          )}

          {/* Active Shareable Project URL */}
          {activeProjectId && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">
                Active Shareable Project URL (Public Read for Judges)
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={buildShareUrl(activeProjectId)}
                  className="flex-1 bg-[#090A0F] border border-[#1E2230] rounded-lg px-3 py-1.5 text-xs font-mono text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => handleCopyShareLink(activeProjectId)}
                  className="px-3 py-1.5 rounded-lg bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {copiedId === activeProjectId ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Saved Projects List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Saved Projects ({projects.length})
              </span>
              <button
                type="button"
                onClick={() => void onRefresh()}
                className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
              >
                Refresh
              </button>
            </div>

            {isLoading ? (
              <div className="p-6 rounded-lg bg-[#090A0F] border border-[#1E2230] flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-[#6366F1]" />
                <span>Loading saved cloud &amp; local projects...</span>
              </div>
            ) : projects.length === 0 ? (
              <div className="p-6 rounded-lg bg-[#090A0F] border border-[#1E2230] text-center space-y-2">
                <FolderOpen className="w-6 h-6 text-slate-500 mx-auto" />
                <div className="text-xs text-slate-300 font-medium">No saved projects yet</div>
                <p className="text-[11px] text-slate-500">
                  Click "Save Current" above to persist your multi-scene composition and generate a shareable ?project link.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#1E2230] border border-[#1E2230] rounded-lg bg-[#090A0F]">
                {projects.map((proj) => {
                  const isCurrent = proj.id === activeProjectId;
                  const canDelete =
                    proj.storageSource === 'local' ||
                    (authUser !== null && proj.ownerId === authUser.uid);
                  const secs = (proj.totalFrames / 30).toFixed(1);

                  return (
                    <div
                      key={proj.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#12141D]/70 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white truncate">
                            {proj.title}
                          </span>
                          {isCurrent && (
                            <span className="text-[10px] font-mono text-[#10B981] shrink-0">
                              OPEN
                            </span>
                          )}
                        </div>
                        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            {proj.storageSource === 'firestore' ? (
                              <Cloud className="w-3 h-3 text-[#10B981]" />
                            ) : (
                              <HardDrive className="w-3 h-3 text-amber-400" />
                            )}
                            {proj.storageSource === 'firestore' ? 'Firestore Cloud' : 'Local Studio'}
                          </span>
                          <span>·</span>
                          <span>
                            {proj.sceneCount} {proj.sceneCount === 1 ? 'scene' : 'scenes'} ({secs}s)
                          </span>
                          <span>·</span>
                          <span>{proj.aspectRatio}</span>
                          <span>·</span>
                          <span>{proj.languageMode}</span>
                          <span>·</span>
                          <span className="truncate">{proj.ownerName}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadProject(proj);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-[11px] font-semibold text-emerald-200 flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Load</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyShareLink(proj.id)}
                          title="Copy Shareable Project URL"
                          className="p-1.5 rounded-lg bg-[#12141D] hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white cursor-pointer transition-colors"
                        >
                          {copiedId === proj.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteProject(proj)}
                            title="Delete Saved Project"
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 hover:text-rose-200 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

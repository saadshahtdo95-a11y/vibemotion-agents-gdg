import React from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  CloudUpload,
  Cpu,
  Download,
  Loader2,
  LogIn,
  Maximize2,
  Minimize2,
  Monitor,
  PanelRight,
  Users,
} from 'lucide-react';
import {
  AIEngineSettings,
  ASPECT_RATIOS,
  AspectRatioKey,
} from '../types/motion';
import { VibeMotionLogo } from './VibeMotionLogo';

interface TopHeaderBarProps {
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  aspectRatio: AspectRatioKey;
  onAspectRatioChange: (ratio: AspectRatioKey) => void;
  engineSettings: AIEngineSettings;
  onOpenEngineModal: () => void;
  collaboratorCount: number;
  onOpenTeamModal: () => void;
  onOpenExportModal: () => void;
  onSaveToCloud: () => void;
  isSavingCloud: boolean;
  justSavedCloud: boolean;
  onOpenCloudProjectsModal: () => void;
  cloudProjectId: string | null;
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
  isInspectorOpen: boolean;
  onToggleInspector: () => void;
  authUser: User | null;
  onOpenAuthModal: () => void;
}

function getProviderBadgeLabel(settings: AIEngineSettings): { text: string; isDefault: boolean } {
  switch (settings.provider) {
    case 'platform-gemini':
      return { text: 'Platform Gemini', isDefault: true };
    case 'byok-gemini':
      return { text: 'Gemini BYOK', isDefault: false };
    case 'anthropic':
      return { text: `Claude (${settings.anthropicModel || 'sonnet-4-5'})`, isDefault: false };
    case 'openai':
      return { text: `OpenAI (${settings.openaiModel || 'gpt-4o'})`, isDefault: false };
    case 'openrouter-custom': {
      const shortModel = (settings.customModelId || 'Custom').split('/').pop() || 'Custom';
      return { text: `BYOK · ${shortModel.slice(0, 14)}`, isDefault: false };
    }
  }
}

export const TopHeaderBar: React.FC<TopHeaderBarProps> = ({
  projectTitle,
  onProjectTitleChange,
  aspectRatio,
  onAspectRatioChange,
  engineSettings,
  onOpenEngineModal,
  collaboratorCount,
  onOpenTeamModal,
  onOpenExportModal,
  onSaveToCloud,
  isSavingCloud,
  justSavedCloud,
  onOpenCloudProjectsModal,
  cloudProjectId,
  isFocusMode,
  onToggleFocusMode,
  isInspectorOpen,
  onToggleInspector,
  authUser,
  onOpenAuthModal,
}) => {
  const providerBadge = getProviderBadgeLabel(engineSettings);

  return (
    <header className="h-12 bg-[#11131B]/95 border-b border-white/10 px-4 flex items-center justify-between gap-3 shrink-0 select-none backdrop-blur-sm">
      {/* Left Zone: Custom VibeMotion Logo + Gradient Wordmark + Editable Project Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <VibeMotionLogo size="sm" />
          <span className="text-[14px] font-bold tracking-tight bg-gradient-to-r from-indigo-400 via-cyan-300 to-violet-400 bg-clip-text text-transparent whitespace-nowrap">
            VibeMotion
          </span>
        </div>

        <span className="text-white/20 text-xs hidden sm:inline" aria-hidden="true">
          /
        </span>

        <input
          type="text"
          value={projectTitle}
          onChange={(e) => onProjectTitleChange(e.target.value)}
          aria-label="Project Title"
          className="bg-transparent hover:bg-white/5 focus:bg-white/8 text-xs font-medium text-slate-200 px-2.5 py-1 rounded-xl border border-transparent focus:border-indigo-400/60 focus:outline-none transition-colors w-32 sm:w-44 lg:w-52 truncate"
          placeholder="Untitled Motion Project"
        />
      </div>

      {/* Center Zone: Aspect Ratio + Canvas/Workspace Editing Controls (Cyan/Sky family) */}
      <div className="hidden md:flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <Monitor className="w-3.5 h-3.5 text-cyan-400/75 shrink-0" />
          <select
            value={aspectRatio}
            onChange={(e) => onAspectRatioChange(e.target.value as AspectRatioKey)}
            aria-label="Canvas Aspect Ratio"
            className="bg-[#0B0D14] text-[11px] font-medium text-slate-200 border border-white/10 hover:border-cyan-400/40 focus:border-cyan-400 rounded-xl px-2.5 py-1 focus:outline-none transition-colors cursor-pointer"
          >
            {(Object.keys(ASPECT_RATIOS) as AspectRatioKey[]).map((key) => (
              <option key={key} value={key} className="bg-[#11131B] text-slate-100">
                {ASPECT_RATIOS[key].label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onToggleFocusMode}
          aria-pressed={isFocusMode}
          title="Collapse both side panels for 100% canvas & timeline focus (Shortcut: Tab)"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
            isFocusMode
              ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-100 shadow-sm shadow-cyan-500/15'
              : 'bg-[#0B0D14] hover:bg-cyan-500/10 border-white/10 hover:border-cyan-400/40 text-slate-200 hover:text-cyan-100'
          }`}
        >
          {isFocusMode ? (
            <Minimize2 className="w-3 h-3 text-cyan-300" />
          ) : (
            <Maximize2 className="w-3 h-3 text-cyan-400" />
          )}
          <span>{isFocusMode ? 'Exit Focus' : 'Focus Edit'}</span>
          <kbd
            className={`px-1 py-px rounded-md text-[9px] font-mono ${
              isFocusMode
                ? 'bg-cyan-400/20 text-cyan-100'
                : 'bg-white/5 text-slate-400 border border-white/10'
            }`}
          >
            Tab
          </kbd>
        </button>

        <button
          type="button"
          onClick={onToggleInspector}
          aria-pressed={isInspectorOpen}
          title={isInspectorOpen ? 'Hide Inspector & Motion Graph' : 'Show Inspector & Motion Graph'}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
            isInspectorOpen
              ? 'bg-cyan-500/12 border-cyan-400/35 text-cyan-100'
              : 'bg-[#0B0D14] hover:bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden xl:inline">Inspector</span>
        </button>
      </div>

      {/* Right Zone: Cloud & Export (Emerald/Teal), AI Engine (Indigo/Violet), Team & Account */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onSaveToCloud}
          disabled={isSavingCloud}
          title="Save project to Firebase Firestore Cloud (or local fallback) and generate shareable link"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/18 border border-emerald-400/25 hover:border-emerald-400/50 text-[11px] font-medium text-emerald-200 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          {isSavingCloud ? (
            <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
          ) : justSavedCloud ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <CloudUpload className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span className="hidden xl:inline">
            {justSavedCloud ? 'Saved' : 'Save Cloud'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenCloudProjectsModal}
          title="Browse Saved Cloud Projects & Shareable Links"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-teal-500/10 hover:bg-teal-500/18 border border-teal-400/25 hover:border-teal-400/50 text-[11px] font-medium text-teal-200 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Cloud className={`w-3.5 h-3.5 ${cloudProjectId ? 'text-emerald-400' : 'text-teal-300'}`} />
          <span className="hidden 2xl:inline">Cloud Projects</span>
          <span className="2xl:hidden">Projects</span>
        </button>

        <button
          type="button"
          onClick={onOpenEngineModal}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-400/25 hover:border-indigo-400/50 text-[11px] font-medium text-slate-200 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          title="Configure Built-in Gemini, Custom Gemini, Anthropic Claude, OpenAI, or OpenRouter / DeepSeek"
        >
          <Cpu className="w-3.5 h-3.5 text-indigo-400" />
          <span
            className={`font-mono text-[10px] ${
              providerBadge.isDefault ? 'text-indigo-200' : 'text-amber-300'
            }`}
          >
            {providerBadge.text}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenTeamModal}
          className="flex items-center gap-1 px-2 py-1 rounded-xl bg-[#0B0D14] hover:bg-white/8 border border-white/10 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Team Workspace & Brand Kit"
        >
          <Users className="w-3.5 h-3.5 text-slate-400" />
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {collaboratorCount}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenAuthModal}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#0B0D14] hover:bg-white/8 border border-white/10 hover:border-indigo-400/40 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title={authUser ? `Signed in as ${authUser.email || authUser.displayName}` : 'Sign in with Google'}
        >
          {authUser ? (
            <>
              <span className="w-4 h-4 rounded-full bg-emerald-500/25 border border-emerald-400/60 text-emerald-300 text-[9px] font-bold flex items-center justify-center shrink-0">
                {(authUser.displayName || authUser.email || 'U').slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden xl:inline max-w-[76px] truncate">
                {(authUser.displayName || 'Account').split(' ')[0]}
              </span>
            </>
          ) : (
            <>
              <LogIn className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden xl:inline">Sign In</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenExportModal}
          className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-[11px] font-semibold text-slate-950 transition-all shadow-sm shadow-emerald-500/20 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};

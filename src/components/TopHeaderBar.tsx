import React from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  CloudUpload,
  Cpu,
  Download,
  Film,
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
    <header className="h-12 bg-[#12141B] border-b border-[#1E212B] px-3.5 flex items-center justify-between gap-2.5 shrink-0 select-none">
      {/* Left Zone: Brand Logo + Editable Project Title */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-md bg-[#6366F1] flex items-center justify-center text-white">
            <Film className="w-3.5 h-3.5" />
          </div>
          <span className="text-[13px] font-semibold tracking-tight text-white whitespace-nowrap">
            VibeMotion
          </span>
        </div>

        <span className="text-[#2A2F3D] text-xs hidden sm:inline" aria-hidden="true">
          /
        </span>

        <input
          type="text"
          value={projectTitle}
          onChange={(e) => onProjectTitleChange(e.target.value)}
          aria-label="Project Title"
          className="bg-transparent hover:bg-[#191C26] focus:bg-[#191C26] text-xs font-medium text-slate-200 px-2 py-1 rounded-md border border-transparent focus:border-[#6366F1] focus:outline-none transition-colors w-32 sm:w-40 lg:w-48 truncate"
          placeholder="Untitled Motion Project"
        />
      </div>

      {/* Center Zone: Aspect Ratio + Focus Mode (Tab) */}
      <div className="hidden md:flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <Monitor className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <select
            value={aspectRatio}
            onChange={(e) => onAspectRatioChange(e.target.value as AspectRatioKey)}
            aria-label="Canvas Aspect Ratio"
            className="bg-[#0B0C10] text-[11px] font-medium text-slate-200 border border-[#1E212B] hover:border-[#2E3445] focus:border-[#6366F1] rounded-md px-2 py-1 focus:outline-none transition-colors cursor-pointer"
          >
            {(Object.keys(ASPECT_RATIOS) as AspectRatioKey[]).map((key) => (
              <option key={key} value={key} className="bg-[#12141B] text-slate-100">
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
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isFocusMode
              ? 'bg-[#6366F1] border-[#6366F1] text-white'
              : 'bg-[#0B0C10] hover:bg-[#191C26] border-[#1E212B] text-slate-300 hover:text-white'
          }`}
        >
          {isFocusMode ? (
            <Minimize2 className="w-3 h-3" />
          ) : (
            <Maximize2 className="w-3 h-3 text-slate-400" />
          )}
          <span>{isFocusMode ? 'Exit Focus' : 'Focus Edit'}</span>
          <kbd
            className={`px-1 py-px rounded text-[9px] font-mono ${
              isFocusMode
                ? 'bg-white/20 text-white'
                : 'bg-[#191C26] text-slate-400 border border-[#2A2F3D]'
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
          className={`flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isInspectorOpen
              ? 'bg-[#191C26] border-[#2E3445] text-slate-100'
              : 'bg-[#0B0C10] hover:bg-[#191C26] border-[#1E212B] text-slate-400 hover:text-slate-200'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Inspector</span>
        </button>
      </div>

      {/* Right Zone: Cloud Persistence, BYOK Hub, Team, Export Video CTA */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onSaveToCloud}
          disabled={isSavingCloud}
          title="Save project to Firebase Firestore Cloud (or local fallback) and generate shareable link"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] hover:border-[#10B981]/50 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          {isSavingCloud ? (
            <Loader2 className="w-3.5 h-3.5 text-[#10B981] animate-spin" />
          ) : justSavedCloud ? (
            <Check className="w-3.5 h-3.5 text-[#10B981]" />
          ) : (
            <CloudUpload className="w-3.5 h-3.5 text-[#10B981]" />
          )}
          <span className="hidden xl:inline">
            {justSavedCloud ? 'Saved' : 'Save Cloud'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenCloudProjectsModal}
          title="Browse Saved Cloud Projects & Shareable Links"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Cloud className={`w-3.5 h-3.5 ${cloudProjectId ? 'text-[#10B981]' : 'text-slate-400'}`} />
          <span className="hidden 2xl:inline">Cloud Projects</span>
          <span className="2xl:hidden">Projects</span>
        </button>

        <button
          type="button"
          onClick={onOpenEngineModal}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Configure Built-in Gemini, Custom Gemini, Anthropic Claude, OpenAI, or OpenRouter / DeepSeek"
        >
          <Cpu className="w-3.5 h-3.5 text-[#6366F1]" />
          <span
            className={`font-mono text-[10px] ${
              providerBadge.isDefault ? 'text-[#10B981]' : 'text-amber-400'
            }`}
          >
            {providerBadge.text}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenTeamModal}
          className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#0B0C10] hover:bg-[#191C26] border border-[#1E212B] hover:border-[#6366F1]/50 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title={authUser ? `Signed in as ${authUser.email || authUser.displayName}` : 'Sign in with Google'}
        >
          {authUser ? (
            <>
              <span className="w-4 h-4 rounded-full bg-[#10B981]/25 border border-[#10B981]/60 text-[#10B981] text-[9px] font-bold flex items-center justify-center shrink-0">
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
          className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#6366F1] hover:bg-[#5558E6] text-[11px] font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};

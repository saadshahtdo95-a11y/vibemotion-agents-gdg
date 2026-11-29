import React from 'react';
import {
  Cpu,
  Download,
  Film,
  Monitor,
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
      return { text: `BYOK · ${shortModel.slice(0, 18)}`, isDefault: false };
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
}) => {
  const providerBadge = getProviderBadgeLabel(engineSettings);

  return (
    <header className="h-14 bg-[#12141D] border-b border-[#1E2230] px-4 flex items-center justify-between gap-4 shrink-0 select-none">
      {/* Left Zone: Brand Logo + Editable Project Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#6366F1] flex items-center justify-center text-white shadow-sm">
            <Film className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap">
            VibeMotion Studio
          </span>
        </div>

        <span className="text-[#2E344A] text-sm" aria-hidden="true">
          /
        </span>

        <input
          type="text"
          value={projectTitle}
          onChange={(e) => onProjectTitleChange(e.target.value)}
          aria-label="Project Title"
          className="bg-transparent hover:bg-[#191C28] focus:bg-[#191C28] text-sm font-medium text-slate-200 px-2.5 py-1 rounded-md border border-transparent focus:border-[#6366F1] focus:outline-none transition-colors w-44 lg:w-56 truncate"
          placeholder="Untitled Motion Project"
        />
      </div>

      {/* Center Zone: Aspect Ratio Selector */}
      <div className="hidden md:flex items-center gap-2">
        <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <select
          value={aspectRatio}
          onChange={(e) => onAspectRatioChange(e.target.value as AspectRatioKey)}
          aria-label="Canvas Aspect Ratio"
          className="bg-[#090A0F] text-xs font-medium text-slate-200 border border-[#1E2230] hover:border-[#2E344A] focus:border-[#6366F1] rounded-lg px-3 py-1.5 focus:outline-none transition-colors cursor-pointer"
        >
          {(Object.keys(ASPECT_RATIOS) as AspectRatioKey[]).map((key) => (
            <option key={key} value={key} className="bg-[#12141D] text-slate-100">
              {ASPECT_RATIOS[key].label}
            </option>
          ))}
        </select>
      </div>

      {/* Right Zone: Multi-Provider AI Hub, Team & Multiplayer, Export Video CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenEngineModal}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Configure Built-in Gemini, Custom Gemini, Anthropic Claude, OpenAI, or OpenRouter / DeepSeek"
        >
          <Cpu className="w-3.5 h-3.5 text-[#6366F1]" />
          <span>AI Engine &amp; BYOK</span>
          <span className="text-[#2E344A]" aria-hidden="true">
            ·
          </span>
          <span
            className={`font-mono text-[11px] ${
              providerBadge.isDefault ? 'text-[#10B981]' : 'text-amber-400'
            }`}
          >
            {providerBadge.text}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenTeamModal}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Users className="w-3.5 h-3.5 text-slate-400" />
          <span className="hidden xl:inline">Team &amp; Multiplayer</span>
          <span className="xl:hidden">Team</span>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            ({collaboratorCount})
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenExportModal}
          className="flex items-center gap-2 px-4 py-1.5 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Video (.webm)</span>
        </button>
      </div>
    </header>
  );
};

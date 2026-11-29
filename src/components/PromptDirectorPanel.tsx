import React, { useState } from 'react';
import {
  BarChart3,
  Hash,
  Layers,
  Layout,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Shield,
  SlidersHorizontal,
  Trash2,
  Type as TypeIcon,
  Wand2,
  Zap,
} from 'lucide-react';
import { MOTION_SKILLS, MotionSkillItem } from '../engine/localFallbackGenerator';
import { MotionLayer } from '../types/motion';

interface PromptDirectorPanelProps {
  promptMode: 'new-scene' | 'edit-layer';
  onPromptModeChange: (mode: 'new-scene' | 'edit-layer') => void;
  selectedLayer: MotionLayer | null;
  sceneLayers: MotionLayer[];
  selectedLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onInsertSkill: (skill: MotionSkillItem) => void;
  onSubmitPrompt: (prompt: string) => Promise<void>;
  isGenerating: boolean;
  lastGenerationNote: string | null;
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
  'Fintech Q4 launch headline with +185% ARR bar chart in emerald',
  'Bouncy customer chat thread approving our 1080p social reel',
  'Before vs After AI workflow comparison from 22% to 96%',
];

export const PromptDirectorPanel: React.FC<PromptDirectorPanelProps> = ({
  promptMode,
  onPromptModeChange,
  selectedLayer,
  sceneLayers,
  selectedLayerId,
  onSelectLayer,
  onDeleteLayer,
  onInsertSkill,
  onSubmitPrompt,
  isGenerating,
  lastGenerationNote,
}) => {
  const [promptText, setPromptText] = useState('');

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptText.trim() || isGenerating) return;
    await onSubmitPrompt(promptText.trim());
    setPromptText('');
  };

  return (
    <aside className="w-80 bg-[#12141D] border-r border-[#1E2230] flex flex-col shrink-0 h-full overflow-hidden select-none">
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Section 1: Prompt Director */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
              Gemini Prompt Director
            </h2>
            <span className="text-[11px] font-mono text-slate-400">JSON Scene Graph</span>
          </div>

          {/* Mode Segmented Control */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#090A0F] border border-[#1E2230] rounded-lg mb-3">
            <button
              type="button"
              onClick={() => onPromptModeChange('new-scene')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                promptMode === 'new-scene'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Generate New Scene
            </button>
            <button
              type="button"
              onClick={() => onPromptModeChange('edit-layer')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                promptMode === 'edit-layer'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Edit Selected Layer
            </button>
          </div>

          {promptMode === 'edit-layer' && (
            <div className="mb-2.5 px-2.5 py-1.5 rounded-md bg-[#090A0F] border border-[#1E2230] text-[11px] text-slate-300 flex items-center justify-between">
              <span className="truncate">
                Target:{' '}
                <strong className="text-white font-medium">
                  {selectedLayer ? selectedLayer.name : 'None (select a layer)'}
                </strong>
              </span>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-2.5">
            <textarea
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              rows={3}
              placeholder={
                promptMode === 'edit-layer'
                  ? 'e.g., Make the curve bouncier, change accent to emerald #10B981, update headline to "Ship 5x Faster"...'
                  : 'Describe a 2D motion scene: e.g., "SaaS launch intro with staggered headline and quarterly revenue bar chart"...'
              }
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-lg p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed select-text"
            />

            <button
              type="submit"
              disabled={!promptText.trim() || isGenerating || (promptMode === 'edit-layer' && !selectedLayer)}
              className="w-full py-2 px-3 rounded-lg bg-[#6366F1] hover:bg-[#5558E6] disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Compiling Scene JSON...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>
                    {promptMode === 'edit-layer' ? 'Update Selected Layer' : 'Generate Motion Scene'}
                  </span>
                </>
              )}
            </button>
          </form>

          {/* Quick Starter Prompts */}
          <div className="mt-2.5 space-y-1">
            <div className="text-[11px] text-slate-500">Try an example brief:</div>
            <div className="flex flex-col gap-1">
              {QUICK_PROMPTS.map((sample, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPromptText(sample)}
                  className="text-left text-[11px] text-slate-400 hover:text-slate-200 bg-[#090A0F]/60 hover:bg-[#090A0F] border border-[#1E2230]/70 rounded px-2 py-1 truncate transition-colors cursor-pointer"
                >
                  <Send className="w-2.5 h-2.5 inline mr-1.5 text-[#6366F1]" />
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {lastGenerationNote && (
            <div className="mt-2.5 text-[11px] text-[#10B981] bg-[#090A0F] border border-[#1E2230] rounded-md px-2.5 py-1.5 leading-snug">
              {lastGenerationNote}
            </div>
          )}
        </div>

        <div className="border-t border-[#1E2230]" />

        {/* Section 2: 8 Quick-Insert Motion Skills */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-semibold text-slate-200">
              Quick-Insert Motion Skills
            </h3>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">8 Primitives</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {MOTION_SKILLS.map((skill) => (
              <button
                key={skill.id}
                type="button"
                onClick={() => onInsertSkill(skill)}
                className="group text-left p-2.5 rounded-lg bg-[#090A0F] hover:bg-[#191C28] border border-[#1E2230] hover:border-[#6366F1]/60 transition-colors flex flex-col justify-between gap-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between w-full">
                  {SKILL_ICONS[skill.id]}
                  <Plus className="w-3 h-3 text-slate-500 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-200 leading-tight truncate">
                    {skill.label}
                  </div>
                  <div className="text-[10px] text-slate-500 leading-tight mt-0.5 line-clamp-1">
                    {skill.subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-[#1E2230]" />

        {/* Section 3: Active Scene Layer Stack */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>Active Scene Layers</span>
            </h3>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              {sceneLayers.length}
            </span>
          </div>

          {sceneLayers.length === 0 ? (
            <div className="p-3 rounded-lg bg-[#090A0F] border border-[#1E2230] text-xs text-slate-400 text-center">
              No layers in this scene yet. Insert a Motion Skill above to start.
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
                        : 'bg-[#090A0F] border-[#1E2230] text-slate-300 hover:border-[#2E344A]'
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
      </div>
    </aside>
  );
};

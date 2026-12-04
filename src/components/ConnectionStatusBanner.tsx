import React from 'react';
import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { VibeMotionLogo } from './VibeMotionLogo';

interface ConnectionStatusBannerProps {
  status: 'online' | 'reconnecting' | 'restored';
  attemptCount: number;
  isChecking: boolean;
  reason?: string | null;
  onReconnectNow: () => void;
}

export const ConnectionStatusBanner: React.FC<ConnectionStatusBannerProps> = ({
  status,
  attemptCount,
  isChecking,
  reason,
  onReconnectNow,
}) => {
  if (status === 'online') return null;

  if (status === 'restored') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-[#0F1716]/95 border border-emerald-400/35 shadow-[0_14px_40px_rgba(0,0,0,0.55)] backdrop-blur-md flex items-center gap-2.5 text-xs text-emerald-200 select-none"
      >
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        <span className="font-medium">Back online — VibeMotion servers reconnected.</span>
      </div>
    );
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-14 left-1/2 -translate-x-1/2 z-50 w-[min(94vw,520px)] rounded-2xl bg-[#121521]/95 border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.72)] backdrop-blur-md px-4 py-3 select-none"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <VibeMotionLogo size="md" pulsing />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Reconnecting</span>
              <span className="inline-flex items-center gap-0.5 ml-0.5" aria-hidden="true">
                <span className="w-1 h-1 rounded-full bg-cyan-400 animate-bounce [animation-delay:0ms]" />
                <span className="w-1 h-1 rounded-full bg-indigo-400 animate-bounce [animation-delay:150ms]" />
                <span className="w-1 h-1 rounded-full bg-violet-400 animate-bounce [animation-delay:300ms]" />
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
              {reason || 'Connection interrupted — automatically checking VibeMotion servers every 5s.'}
            </p>
            <p className="text-[10px] text-slate-400/70 font-mono mt-0.5 tabular-nums">
              Auto-check #{Math.max(1, attemptCount)} · Offline/Backend Health Monitor
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onReconnectNow}
          disabled={isChecking}
          className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 disabled:opacity-60 text-[11px] font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-sm"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
          <span>{isChecking ? 'Checking...' : 'Reconnect Now'}</span>
        </button>
      </div>
    </div>
  );
};

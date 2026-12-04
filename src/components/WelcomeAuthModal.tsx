import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, CheckCircle2, Loader2, LogOut, Sparkles, X } from 'lucide-react';
import { formatHumanError } from '../utils/errorFormatter';
import { VibeMotionLogo } from './VibeMotionLogo';

interface WelcomeAuthModalProps {
  isOpen: boolean;
  authUser: User | null;
  onContinueGuest: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
}

export const WelcomeAuthModal: React.FC<WelcomeAuthModalProps> = ({
  isOpen,
  authUser,
  onContinueGuest,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onContinueGuest();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onContinueGuest]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      await onSignInGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.';
      setErrorMsg(msg);
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setErrorMsg(null);
    setIsBusy(true);
    try {
      await onSignOutGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to sign out.';
      setErrorMsg(msg);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to VibeMotion Studio"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none"
      onClick={onContinueGuest}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#11131B]/95 border border-white/12 shadow-[0_28px_80px_rgba(0,0,0,0.75)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-violet-500" />

        <div className="p-6 space-y-5 relative">
          <button
            type="button"
            onClick={onContinueGuest}
            aria-label="Close Welcome Modal"
            className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Brand Header */}
          <div className="flex items-center gap-3.5">
            <VibeMotionLogo size="lg" />
            <div>
              <h2 className="text-base font-bold tracking-tight bg-gradient-to-r from-indigo-400 via-cyan-300 to-violet-400 bg-clip-text text-transparent">
                VibeMotion Studio
              </h2>
              <p className="text-xs text-slate-400">
                3-Agent Procedural Motion Graphics · Urdu RTL &amp; Multi-Track Audio
              </p>
            </div>
          </div>

          {authUser ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#0B0C10] border border-[#1E212B] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#10B981]/20 border border-[#10B981]/40 text-[#10B981] flex items-center justify-center font-semibold text-sm shrink-0">
                    {(authUser.displayName || authUser.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                      <span>{authUser.displayName || 'Google Account'}</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{authUser.email}</div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleGoogleSignOut}
                  className="px-2.5 py-1.5 rounded-lg bg-[#191C26] hover:bg-rose-500/20 border border-[#252A38] hover:border-rose-500/40 text-[11px] font-medium text-slate-300 hover:text-rose-300 flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onContinueGuest}
                className="w-full py-2.5 px-4 rounded-xl bg-[#6366F1] hover:bg-[#5558E6] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Return to Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                Sign in with Google to sync your reels to Firebase Cloud Storage, or jump straight into the full studio as a guest.
              </p>

              {/* Primary Google Sign-In CTA */}
              <button
                type="button"
                disabled={isBusy}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-[#0B0C10] text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-md"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#6366F1]" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                )}
                <span>{isBusy ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>

              {/* Prominent One-Click Judge / Guest Bypass */}
              <button
                type="button"
                onClick={onContinueGuest}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1A1D28] hover:bg-[#232838] border border-[#2F364A] hover:border-[#6366F1]/60 text-xs font-semibold text-slate-100 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Continue without Login (Judge / Guest Preview)</span>
              </button>

              {errorMsg && (() => {
                const fErr = formatHumanError(errorMsg);
                return (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/30 space-y-1">
                    <div className="text-[11px] font-semibold text-rose-200">{fErr.headline}</div>
                    <div className="text-[10px] font-mono text-slate-400/70">{fErr.technicalCode}</div>
                  </div>
                );
              })()}

              <p className="text-[10px] text-center text-slate-500 pt-1">
                All 3-Agent AI generation, Urdu RTL, multi-track audio &amp; .webm export work immediately in Guest mode.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

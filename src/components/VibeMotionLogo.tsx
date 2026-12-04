import React, { useState } from 'react';

interface VibeMotionLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  pulsing?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<VibeMotionLogoProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-lg',
  sm: 'w-7 h-7 rounded-lg',
  md: 'w-9 h-9 rounded-xl',
  lg: 'w-11 h-11 rounded-2xl',
};

export const VibeMotionLogo: React.FC<VibeMotionLogoProps> = ({
  size = 'sm',
  pulsing = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-[#0F1221] border border-white/15 shadow-sm flex items-center justify-center ${
        SIZE_CLASSES[size]
      } ${pulsing ? 'animate-pulse ring-2 ring-indigo-400/40' : ''} ${className}`}
    >
      {!imgFailed ? (
        <img
          src="/logo.png"
          alt="VibeMotion logo"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <svg
          viewBox="0 0 40 40"
          className="w-full h-full p-1"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="vm-emblem-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="52%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#A855F7" />
            </linearGradient>
          </defs>
          <path
            d="M5 11 L13 29 L20 13 L25 25 L31 11 L35 29"
            fill="none"
            stroke="url(#vm-emblem-grad)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="31" cy="11" r="2.2" fill="#22D3EE" />
          <circle cx="35" cy="29" r="2.2" fill="#A855F7" />
        </svg>
      )}
    </div>
  );
};

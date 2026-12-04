import React, { useEffect, useRef } from 'react';

export interface WheelSliderProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'> {
  min: number;
  max: number;
  step?: number;
  value: number;
  onValueChange: (nextValue: number) => void;
  /** Color family for subtle focus/hover glow ring */
  glowColor?: 'indigo' | 'cyan' | 'emerald';
}

function getStepPrecision(step: number): number {
  const s = String(step);
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : s.length - dot - 1;
}

const GLOW_CLASSES: Record<NonNullable<WheelSliderProps['glowColor']>, string> = {
  indigo:
    'accent-indigo-500 hover:ring-2 hover:ring-indigo-400/35 focus-visible:ring-2 focus-visible:ring-indigo-400/60',
  cyan: 'accent-cyan-400 hover:ring-2 hover:ring-cyan-400/35 focus-visible:ring-2 focus-visible:ring-cyan-400/60',
  emerald:
    'accent-emerald-400 hover:ring-2 hover:ring-emerald-400/35 focus-visible:ring-2 focus-visible:ring-emerald-400/60',
};

/**
 * Mouse-wheel enabled range slider.
 * Uses a native non-passive wheel listener so rolling the scroll wheel while
 * hovering or focusing the slider smoothly increments/decrements by `step`
 * without accidentally scrolling the sidebar or page.
 */
export const WheelSlider: React.FC<WheelSliderProps> = ({
  min,
  max,
  step = 1,
  value,
  onValueChange,
  glowColor = 'indigo',
  className = '',
  title,
  disabled,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const latestRef = useRef({ min, max, step, value, onValueChange, disabled });
  latestRef.current = { min, max, step, value, onValueChange, disabled };

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const cfg = latestRef.current;
      if (cfg.disabled) return;
      if (Math.abs(e.deltaY) < 0.5 && Math.abs(e.deltaX) < 0.5) return;

      e.preventDefault();
      e.stopPropagation();

      // Scroll up (deltaY < 0) increases value; scroll down (deltaY > 0) decreases value
      const primaryDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
      const direction = primaryDelta < 0 ? 1 : -1;
      const multiplier = e.shiftKey ? 5 : 1;
      const precision = getStepPrecision(cfg.step);
      const rawNext = cfg.value + direction * cfg.step * multiplier;
      const clamped = Math.max(cfg.min, Math.min(cfg.max, rawNext));
      const rounded = Number(clamped.toFixed(precision));

      if (rounded !== cfg.value) {
        cfg.onValueChange(rounded);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, []);

  const computedTitle = title
    ? `${title} (Scroll mouse wheel to adjust)`
    : 'Scroll mouse wheel to adjust';

  return (
    <input
      ref={inputRef}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      title={computedTitle}
      onChange={(e) => {
        const parsed = parseFloat(e.target.value);
        if (Number.isFinite(parsed)) {
          onValueChange(parsed);
        }
      }}
      className={`cursor-pointer rounded-full outline-none transition-shadow duration-150 ${GLOW_CLASSES[glowColor]} ${className}`}
      {...rest}
    />
  );
};

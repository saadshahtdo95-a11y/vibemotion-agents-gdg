import { KeyframePoint, MotionCurve, MotionPreset } from '../types/motion';

export interface PresetDefinition {
  id: MotionPreset;
  label: string;
  description: string;
  curve: MotionCurve;
}

export const MOTION_PRESETS: PresetDefinition[] = [
  {
    id: 'easeOutExpo',
    label: 'Smooth Ease',
    description: 'Crisp deceleration settle',
    curve: {
      preset: 'easeOutExpo',
      easeIn: 0.16,
      easeOut: 0.84,
      bounce: 0.0,
      speed: 1.0,
      targetPeak: 1.0,
      cp1y: 0.85,
      cp2y: 1.0,
    },
  },
  {
    id: 'overshoot',
    label: 'Snappy Overshoot',
    description: 'Fast arrival with elastic pullback',
    curve: {
      preset: 'overshoot',
      easeIn: 0.22,
      easeOut: 0.68,
      bounce: 0.38,
      speed: 1.15,
      targetPeak: 1.0,
      cp1y: 0.92,
      cp2y: 1.32,
    },
  },
  {
    id: 'spring',
    label: 'Bouncy Spring',
    description: 'Harmonic underdamped spring physics',
    curve: {
      preset: 'spring',
      easeIn: 0.18,
      easeOut: 0.72,
      bounce: 0.65,
      speed: 1.1,
      targetPeak: 1.0,
      cp1y: 0.88,
      cp2y: 1.48,
    },
  },
  {
    id: 'slowInFastOut',
    label: 'Slow In / Fast Out',
    description: 'Gradual tension buildup with sharp snap',
    curve: {
      preset: 'slowInFastOut',
      easeIn: 0.72,
      easeOut: 0.18,
      bounce: 0.08,
      speed: 1.0,
      targetPeak: 1.0,
      cp1y: 0.08,
      cp2y: 0.96,
    },
  },
  {
    id: 'linear',
    label: 'Linear',
    description: 'Constant mechanical velocity',
    curve: {
      preset: 'linear',
      easeIn: 0.0,
      easeOut: 0.0,
      bounce: 0.0,
      speed: 1.0,
      targetPeak: 1.0,
      cp1y: 0.33,
      cp2y: 0.67,
    },
  },
];

function sampleCubicX(a1: number, a2: number, t: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * a1 + 3 * inv * t * t * a2 + t * t * t;
}

function sampleCubicY(y1: number, y2: number, endY: number, t: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * y1 + 3 * inv * t * t * y2 + t * t * t * endY;
}

function sampleCubicDerivative(a1: number, a2: number, t: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * a1 + 6 * inv * t * (a2 - a1) + 3 * t * t * (1 - a2);
}

/**
 * Solves uncompressed cubic-bezier from (0,0) through (x1,y1) and (x2,y2) to (1, endY).
 * Output is NEVER clamped to 1.0 — supports full 0% to 250% (0.0 to 2.5+) scaling & overshoot!
 */
export function solveCubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number,
  endY = 1.0
): number {
  if (x <= 0) return 0;
  if (x >= 1) return endY;

  const cx1 = Math.max(0, Math.min(1, x1));
  const cx2 = Math.max(0, Math.min(1, x2));

  // Newton-Raphson iterations to find parametric t for horizontal coordinate x
  let t = x;
  for (let i = 0; i < 6; i++) {
    const currentX = sampleCubicX(cx1, cx2, t) - x;
    if (Math.abs(currentX) < 1e-5) break;
    const slope = sampleCubicDerivative(cx1, cx2, t);
    if (Math.abs(slope) < 1e-5) break;
    t -= currentX / slope;
  }

  t = Math.max(0, Math.min(1, t));

  // Fallback binary subdivision if Newton wandered
  if (Math.abs(sampleCubicX(cx1, cx2, t) - x) > 1e-3) {
    let low = 0;
    let high = 1;
    t = x;
    for (let i = 0; i < 10; i++) {
      const val = sampleCubicX(cx1, cx2, t);
      if (Math.abs(val - x) < 1e-4) break;
      if (x > val) low = t;
      else high = t;
      t = (low + high) * 0.5;
    }
  }

  return sampleCubicY(y1, y2, endY, t);
}

/**
 * Derives 2D Bezier control points (x1, y1, x2, y2, endY) supporting full 0%–250% range.
 */
export function getControlPoints(curve: MotionCurve): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  endY: number;
} {
  const endY = Math.max(0, Math.min(2.5, curve.targetPeak ?? 1.0));

  if (
    curve.preset === 'linear' &&
    curve.easeIn === 0 &&
    curve.easeOut === 0 &&
    curve.bounce === 0 &&
    curve.cp1y === undefined &&
    curve.cp2y === undefined
  ) {
    return { x1: 0.33, y1: 0.33 * endY, x2: 0.67, y2: 0.67 * endY, endY };
  }

  const x1 = Math.max(0.02, Math.min(0.98, curve.easeIn));
  const x2 = Math.max(0.02, Math.min(0.98, 1 - curve.easeOut));

  const defaultY1 =
    curve.preset === 'slowInFastOut'
      ? 0.08 * endY
      : 0.75 * endY * (1 - curve.easeIn * 0.5);
  const defaultY2 = Math.min(2.5, endY + curve.bounce * 0.62);

  const y1 = curve.cp1y !== undefined ? Math.max(0, Math.min(2.5, curve.cp1y)) : defaultY1;
  const y2 = curve.cp2y !== undefined ? Math.max(0, Math.min(2.5, curve.cp2y)) : defaultY2;

  return { x1, y1, x2, y2, endY };
}

/**
 * Evaluates UNCOMPRESSED motion curve value (0.0 to 2.5+) at normalized progress rawProgress in [0, 1].
 * Never clamps output to 1.0!
 */
export function evaluateMotionCurve(curve: MotionCurve, rawProgress: number): number {
  const endY = Math.max(0, Math.min(2.5, curve.targetPeak ?? 1.0));
  if (rawProgress <= 0) return 0;
  if (rawProgress >= 1) return endY;

  const speed = Math.max(0.25, Math.min(2.5, curve.speed || 1));
  const scaledT = rawProgress * speed;
  if (scaledT >= 1) return endY;

  if (
    curve.preset === 'linear' &&
    curve.easeIn === 0 &&
    curve.easeOut === 0 &&
    curve.bounce === 0 &&
    curve.cp1y === undefined &&
    curve.cp2y === undefined
  ) {
    return scaledT * endY;
  }

  const { x1, y1, x2, y2 } = getControlPoints(curve);
  const bezierVal = solveCubicBezier(x1, y1, x2, y2, scaledT, endY);

  if (curve.bounce > 0.02) {
    const frequency = curve.preset === 'spring' ? 2.6 : 1.5;
    const damping = curve.preset === 'spring' ? 4.4 : 5.8;
    const springWave =
      Math.exp(-damping * scaledT) *
      Math.sin(scaledT * Math.PI * frequency) *
      (curve.bounce * 0.42 * Math.max(0.5, endY));
    const endFade = 1 - Math.pow(scaledT, 4);
    return Math.max(0, bezierVal + springWave * endFade);
  }

  return Math.max(0, bezierVal);
}

/**
 * Computes layer entrance progress, uncompressed curve value (0%–250%), and normalized progress at frame.
 */
export function getLayerFrameState(
  frame: number,
  startFrame: number,
  endFrame: number,
  curve: MotionCurve
): {
  visible: boolean;
  progress: number; // Raw [0, 1] across entrance window
  eased: number; // UNCOMPRESSED motion-curve value (0.0 -> 2.5+)
  normalizedEased: number; // Ratio relative to targetPeak for internal progress animations
  localFrame: number;
  timelineRatio: number;
  exitOpacity: number;
} {
  if (frame < startFrame || frame > endFrame) {
    return {
      visible: false,
      progress: 0,
      eased: 0,
      normalizedEased: 0,
      localFrame: 0,
      timelineRatio: 0,
      exitOpacity: 0,
    };
  }

  const totalSpan = Math.max(1, endFrame - startFrame);
  const elapsed = frame - startFrame;
  const timelineRatio = Math.min(1, Math.max(0, elapsed / totalSpan));

  const entranceFrames = Math.min(45, Math.max(15, totalSpan * 0.6));
  const rawEntrance = Math.min(1, Math.max(0, elapsed / entranceFrames));
  const eased = evaluateMotionCurve(curve, rawEntrance);

  const targetPeak = Math.max(0.05, curve.targetPeak ?? 1.0);
  const normalizedEased = eased / targetPeak;

  const remaining = endFrame - frame;
  const exitOpacity = remaining < 6 ? Math.max(0.15, remaining / 6) : 1;

  return {
    visible: true,
    progress: rawEntrance,
    eased,
    normalizedEased,
    localFrame: elapsed,
    timelineRatio,
    exitOpacity,
  };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = (hex || '#6366F1').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [99, 102, 241];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export interface EvaluatedKeyframeState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  color: string;
  blur: number;
  drawProgress: number;
}

/**
 * Smoothly interpolates multi-step keyframe arrays [{ frame, x, y, scale, rotation, opacity, color, blur, drawProgress }]
 * at `localFrame` using the provided MotionCurve easing between adjacent keyframes.
 */
export function interpolateKeyframes(
  keyframes: KeyframePoint[] | undefined,
  localFrame: number,
  defaults: EvaluatedKeyframeState,
  curve?: MotionCurve
): EvaluatedKeyframeState {
  if (!keyframes || keyframes.length === 0) return defaults;

  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  if (localFrame <= sorted[0].frame) {
    const k = sorted[0];
    return {
      x: k.x ?? defaults.x,
      y: k.y ?? defaults.y,
      scale: k.scale ?? defaults.scale,
      rotation: k.rotation ?? defaults.rotation,
      opacity: k.opacity ?? defaults.opacity,
      color: k.color ?? defaults.color,
      blur: k.blur ?? defaults.blur,
      drawProgress: Math.max(0, Math.min(1, k.drawProgress ?? defaults.drawProgress)),
    };
  }

  const last = sorted[sorted.length - 1];
  if (localFrame >= last.frame) {
    return {
      x: last.x ?? defaults.x,
      y: last.y ?? defaults.y,
      scale: last.scale ?? defaults.scale,
      rotation: last.rotation ?? defaults.rotation,
      opacity: last.opacity ?? defaults.opacity,
      color: last.color ?? defaults.color,
      blur: last.blur ?? defaults.blur,
      drawProgress: Math.max(0, Math.min(1, last.drawProgress ?? defaults.drawProgress)),
    };
  }

  let prev = sorted[0];
  let next = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (localFrame >= sorted[i].frame && localFrame <= sorted[i + 1].frame) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(1, next.frame - prev.frame);
  const rawT = Math.max(0, Math.min(1, (localFrame - prev.frame) / span));
  // Use normalized curve shape (targetPeak = 1) between keyframe waypoints
  const easedT = curve
    ? evaluateMotionCurve({ ...curve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined }, rawT)
    : rawT * rawT * (3 - 2 * rawT);

  const lerp = (a: number, b: number) => a + (b - a) * easedT;

  const prevColor = prev.color ?? defaults.color;
  const nextColor = next.color ?? prevColor;

  return {
    x: lerp(prev.x ?? defaults.x, next.x ?? prev.x ?? defaults.x),
    y: lerp(prev.y ?? defaults.y, next.y ?? prev.y ?? defaults.y),
    scale: Math.max(0.01, lerp(prev.scale ?? defaults.scale, next.scale ?? prev.scale ?? defaults.scale)),
    rotation: lerp(prev.rotation ?? defaults.rotation, next.rotation ?? prev.rotation ?? defaults.rotation),
    opacity: Math.max(0, Math.min(1, lerp(prev.opacity ?? defaults.opacity, next.opacity ?? prev.opacity ?? defaults.opacity))),
    color: prevColor === nextColor ? prevColor : lerpHexColor(prevColor, nextColor, easedT),
    blur: Math.max(0, lerp(prev.blur ?? defaults.blur, next.blur ?? prev.blur ?? defaults.blur)),
    drawProgress: Math.max(
      0,
      Math.min(
        1,
        lerp(
          prev.drawProgress ?? defaults.drawProgress,
          next.drawProgress ?? prev.drawProgress ?? defaults.drawProgress
        )
      )
    ),
  };
}

/**
 * Samples N points along the uncompressed curve (0% to 250%) for the SVG Motion Graph Editor.
 */
export function sampleMotionGraphPoints(
  curve: MotionCurve,
  samples = 64
): Array<{ t: number; value: number; velocity: number }> {
  const pts: Array<{ t: number; value: number; velocity: number }> = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const value = evaluateMotionCurve(curve, t);
    const prevT = Math.max(0, t - 1 / samples);
    const prevVal = evaluateMotionCurve(curve, prevT);
    const velocity = i === 0 ? 0 : (value - prevVal) * samples;
    pts.push({ t, value, velocity });
  }
  return pts;
}

export function formatTimecode(frame: number, fps = 30): string {
  const safeFrame = Math.max(0, Math.floor(frame));
  const totalSeconds = Math.floor(safeFrame / fps);
  const ff = safeFrame % fps;
  const mm = Math.floor(totalSeconds / 60);
  const ss = totalSeconds % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

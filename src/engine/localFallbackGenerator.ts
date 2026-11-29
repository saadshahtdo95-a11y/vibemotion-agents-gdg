import { FreeformElement, MotionLayer, MotionScene } from '../types/motion';

export interface MotionSkillItem {
  id: string;
  label: string;
  subtitle: string;
  createLayer: (durationInFrames: number, indexOffset?: number) => MotionLayer;
}

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export const MOTION_SKILLS: MotionSkillItem[] = [
  {
    id: 'kinetic-typography',
    label: 'Kinetic Typography',
    subtitle: 'Staggered word highlight & slide-up',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'Kinetic Headline',
      type: 'kinetic-text',
      startFrame: Math.min(dur - 30, offset * 6),
      endFrame: dur,
      props: {
        text: 'Ship Motion Graphics 10x Faster',
        subtext: 'Deterministic 30 FPS scene graph powered by code',
        color: '#F8FAFC',
        accentColor: '#6366F1',
        fontSize: 68,
        x: 50,
        y: 48,
        scale: 1.0,
        chartValues: [45, 72, 94],
        counterTarget: 100,
        variant: 'default',
      },
      motionCurve: {
        preset: 'overshoot',
        easeIn: 0.22,
        easeOut: 0.68,
        bounce: 0.36,
        speed: 1.15,
        targetPeak: 1.0,
        cp1y: 0.92,
        cp2y: 1.24,
      },
    }),
  },
  {
    id: 'animated-bar-chart',
    label: 'Animated Bar Chart',
    subtitle: 'Growing data bars with % labels',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'Quarterly Growth Chart',
      type: 'bar-chart',
      startFrame: Math.min(dur - 30, offset * 8),
      endFrame: dur,
      props: {
        text: 'ARR Expansion by Quarter',
        subtext: 'Verified YoY net retention across enterprise cohorts',
        color: '#F8FAFC',
        accentColor: '#6366F1',
        fontSize: 48,
        x: 50,
        y: 52,
        scale: 0.95,
        chartValues: [38, 56, 79, 96],
        chartLabels: ['Q1', 'Q2', 'Q3', 'Q4'],
        counterTarget: 96,
        variant: 'default',
      },
      motionCurve: {
        preset: 'spring',
        easeIn: 0.18,
        easeOut: 0.72,
        bounce: 0.45,
        speed: 1.05,
        targetPeak: 1.0,
        cp1y: 0.88,
        cp2y: 1.32,
      },
    }),
  },
  {
    id: 'chat-ui-bubbles',
    label: 'Chat UI Bubbles',
    subtitle: 'Bouncing alternating conversation',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'Customer Chat Flow',
      type: 'chat-bubbles',
      startFrame: Math.min(dur - 30, offset * 6),
      endFrame: dur,
      props: {
        text: 'Can we localize this launch video in 5 mins?',
        subtext: 'Scene JSON updated — rendering 30 FPS master now.',
        color: '#F8FAFC',
        accentColor: '#6366F1',
        fontSize: 36,
        x: 50,
        y: 52,
        scale: 0.95,
        chartValues: [50, 80],
        counterTarget: 100,
        messages: [
          'Can we localize this launch video in 5 mins?',
          'Scene JSON updated — rendering 30 FPS master now.',
          'Approved! Ready for social export.',
        ],
      },
      motionCurve: {
        preset: 'spring',
        easeIn: 0.2,
        easeOut: 0.75,
        bounce: 0.58,
        speed: 1.1,
        targetPeak: 1.0,
        cp1y: 0.88,
        cp2y: 1.4,
      },
    }),
  },
  {
    id: 'metric-counters',
    label: 'Metric Counters',
    subtitle: 'KPI card counting up from 0',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'KPI Conversion Counter',
      type: 'counter',
      startFrame: Math.min(dur - 30, offset * 8),
      endFrame: dur,
      props: {
        text: 'Qualified Pipeline Velocity',
        subtext: 'Q4 Verified Enterprise Benchmark',
        color: '#FFFFFF',
        accentColor: '#10B981',
        fontSize: 74,
        x: 50,
        y: 50,
        scale: 1.0,
        chartValues: [25, 60, 85, 100],
        counterTarget: 240,
        counterPrefix: '+',
        counterSuffix: '%',
      },
      motionCurve: {
        preset: 'easeOutExpo',
        easeIn: 0.16,
        easeOut: 0.84,
        bounce: 0.0,
        speed: 1.0,
        targetPeak: 1.0,
        cp1y: 0.85,
        cp2y: 1.0,
      },
    }),
  },
  {
    id: 'saas-product-card',
    label: 'SaaS Product Card',
    subtitle: 'Glassmorphism UI & floating cursor',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'SaaS Feature Spotlight',
      type: 'saas-card',
      startFrame: Math.min(dur - 30, offset * 6),
      endFrame: dur,
      props: {
        text: 'One-Click Motion Compiler',
        subtext: 'Automated Bezier curves & deterministic WebM export',
        color: '#F8FAFC',
        accentColor: '#6366F1',
        fontSize: 44,
        x: 50,
        y: 52,
        scale: 0.96,
        chartValues: [84, 66],
        counterTarget: 99,
      },
      motionCurve: {
        preset: 'overshoot',
        easeIn: 0.24,
        easeOut: 0.68,
        bounce: 0.34,
        speed: 1.05,
        targetPeak: 1.0,
        cp1y: 0.9,
        cp2y: 1.24,
      },
    }),
  },
  {
    id: 'social-reel-hook',
    label: 'Social Reel Hook',
    subtitle: 'Bold accent frame + sonar rings',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'Social Reel Hook',
      type: 'kinetic-text',
      startFrame: Math.min(dur - 30, offset * 5),
      endFrame: dur,
      props: {
        text: 'Stop Keyframing by Hand',
        subtext: 'NEW MOTION WORKFLOW · 30 FPS',
        color: '#FFFFFF',
        accentColor: '#10B981',
        fontSize: 64,
        x: 50,
        y: 50,
        scale: 1.0,
        chartValues: [100],
        counterTarget: 3,
        variant: 'reel-hook',
      },
      motionCurve: {
        preset: 'spring',
        easeIn: 0.18,
        easeOut: 0.72,
        bounce: 0.62,
        speed: 1.2,
        targetPeak: 1.0,
        cp1y: 0.88,
        cp2y: 1.44,
      },
    }),
  },
  {
    id: 'brand-logo-intro',
    label: 'Brand Logo Intro',
    subtitle: 'Spring-physics emblem + tagline',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'Brand Emblem Intro',
      type: 'logo-intro',
      startFrame: Math.min(dur - 30, offset * 5),
      endFrame: dur,
      props: {
        text: 'VibeMotion Studio',
        subtext: 'PROGRAMMATIC 2D DESIGN ENGINE',
        color: '#FFFFFF',
        accentColor: '#6366F1',
        fontSize: 58,
        x: 50,
        y: 50,
        scale: 1.0,
        chartValues: [100],
        counterTarget: 100,
      },
      motionCurve: {
        preset: 'spring',
        easeIn: 0.18,
        easeOut: 0.72,
        bounce: 0.56,
        speed: 1.05,
        targetPeak: 1.0,
        cp1y: 0.88,
        cp2y: 1.38,
      },
    }),
  },
  {
    id: 'split-data-comparison',
    label: 'Split Data Comparison',
    subtitle: 'Before vs. After progress bars',
    createLayer: (dur, offset = 0) => ({
      id: makeId('layer'),
      name: 'Before vs After Benchmark',
      type: 'bar-chart',
      startFrame: Math.min(dur - 30, offset * 6),
      endFrame: dur,
      props: {
        text: 'Render Turnaround Speed',
        subtext: 'Comparing manual timeline edits vs programmatic scenes',
        color: '#F8FAFC',
        accentColor: '#10B981',
        fontSize: 48,
        x: 50,
        y: 52,
        scale: 0.95,
        chartValues: [24, 94],
        chartLabels: ['Before', 'After'],
        counterTarget: 94,
        variant: 'split-comparison',
      },
      motionCurve: {
        preset: 'easeOutExpo',
        easeIn: 0.16,
        easeOut: 0.84,
        bounce: 0.12,
        speed: 1.05,
        targetPeak: 1.0,
        cp1y: 0.85,
        cp2y: 1.08,
      },
    }),
  },
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const BESPOKE_PALETTES = [
  { bg1: '#070A14', bg2: '#131632', primary: '#6366F1', secondary: '#38BDF8', highlight: '#F8FAFC' },
  { bg1: '#05100D', bg2: '#0F2922', primary: '#10B981', secondary: '#34D399', highlight: '#ECFDF5' },
  { bg1: '#140812', bg2: '#2B1028', primary: '#F43F5E', secondary: '#F59E0B', highlight: '#FFF1F2' },
  { bg1: '#0D0B14', bg2: '#1F1638', primary: '#A855F7', secondary: '#22D3EE', highlight: '#FAF5FF' },
  { bg1: '#120C06', bg2: '#2B1C0E', primary: '#F59E0B', secondary: '#FB7185', highlight: '#FFFBEB' },
];

function pickIconFromPrompt(prompt: string): string {
  const l = prompt.toLowerCase();
  if (l.includes('rocket') || l.includes('launch') || l.includes('space')) return 'rocket';
  if (l.includes('music') || l.includes('audio') || l.includes('beat')) return 'music';
  if (l.includes('ai') || l.includes('tech') || l.includes('chip') || l.includes('cpu')) return 'cpu';
  if (l.includes('secure') || l.includes('shield') || l.includes('trust')) return 'shield';
  if (l.includes('global') || l.includes('world') || l.includes('earth')) return 'globe';
  if (l.includes('fire') || l.includes('hot') || l.includes('flame')) return 'flame';
  if (l.includes('growth') || l.includes('chart') || l.includes('revenue')) return 'trending-up';
  if (l.includes('code') || l.includes('dev') || l.includes('api')) return 'code';
  if (l.includes('fast') || l.includes('energy') || l.includes('electric')) return 'zap';
  return 'sparkles';
}

function extractNumbersFromPrompt(prompt: string): number[] {
  const matches = prompt.match(/\d+(\.\d+)?/g);
  if (!matches) return [];
  return matches
    .map((m) => Math.round(parseFloat(m)))
    .filter((n) => !Number.isNaN(n) && n > 0 && n <= 100000);
}

/**
 * Generates a unique, bespoke "freeform-group" atomic vector composition seeded from the user's prompt
 * (custom background gradients, rings, starbursts, polygons, icons, SVG paths, particles, & multi-step keyframes).
 */
export function buildFallbackSceneFromPrompt(prompt: string): MotionScene {
  const seed = hashString(prompt);
  const palette = BESPOKE_PALETTES[seed % BESPOKE_PALETTES.length];
  const lower = prompt.toLowerCase();
  const iconName = pickIconFromPrompt(prompt);

  const quoted = prompt.match(/"([^"]+)"/)?.[1];
  const cleanHeadline =
    quoted ||
    prompt
      .replace(/^(create|generate|make|build|design|animate)\s+(a|an|the)?\s*/i, '')
      .split(/[.,;]/)[0]
      .trim()
      .slice(0, 44) ||
    'Bespoke Vector Motion';

  const durationInFrames = 150;
  const sides = 5 + (seed % 4); // 5..8 sided polygon
  const spikeCount = 8 + (seed % 7);

  const heroElements: FreeformElement[] = [
    {
      id: makeId('el'),
      kind: 'grid',
      x: 0,
      y: 0,
      width: 820,
      height: 460,
      strokeColor: palette.primary,
      opacity: 0.45,
      keyframes: [
        { frame: 0, scale: 0.75, opacity: 0 },
        { frame: 35, scale: 1.0, opacity: 0.5 },
        { frame: 150, scale: 1.08, opacity: 0.35 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'particles',
      x: 0,
      y: 0,
      radius: 330,
      particleCount: 24,
      color: palette.secondary,
      opacity: 0.85,
    },
    {
      id: makeId('el'),
      kind: 'ring',
      x: -240,
      y: -80,
      radius: 135,
      strokeColor: palette.primary,
      strokeWidth: 4,
      glow: 22,
      keyframes: [
        { frame: 0, x: -340, y: -120, scale: 0.4, rotation: 0, opacity: 0 },
        { frame: 45, x: -240, y: -80, scale: 1.05, rotation: 90, opacity: 0.9 },
        { frame: 150, x: -210, y: -60, scale: 1.15, rotation: 220, opacity: 0.75 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'starburst',
      x: 270,
      y: -115,
      radius: 68,
      sides: spikeCount,
      color: palette.secondary,
      glow: 26,
      keyframes: [
        { frame: 0, scale: 0.1, rotation: -60, opacity: 0 },
        { frame: 38, scale: 1.15, rotation: 45, opacity: 0.95 },
        { frame: 150, scale: 0.95, rotation: 240, opacity: 0.85 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'polygon',
      x: 0,
      y: -125,
      radius: 78,
      sides,
      color: palette.primary,
      strokeColor: palette.secondary,
      strokeWidth: 3,
      glow: 18,
      keyframes: [
        { frame: 0, y: -180, scale: 0.2, rotation: -90, opacity: 0 },
        { frame: 40, y: -125, scale: 1.0, rotation: 0, opacity: 1 },
        { frame: 150, y: -125, scale: 1.06, rotation: 60, opacity: 1 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'icon',
      x: 0,
      y: -125,
      radius: 44,
      color: palette.highlight,
      strokeWidth: 2.8,
      iconName,
      keyframes: [
        { frame: 0, scale: 0.2, opacity: 0 },
        { frame: 36, scale: 1.1, opacity: 1 },
        { frame: 65, scale: 1.0, opacity: 1 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'svg-path',
      x: 0,
      y: 120,
      radius: 220,
      color: 'none',
      strokeColor: palette.secondary,
      strokeWidth: 4,
      glow: 14,
      pathData: 'M 5 75 Q 30 20 55 55 T 95 25',
      keyframes: [
        { frame: 10, scale: 0.5, opacity: 0 },
        { frame: 50, scale: 1.0, opacity: 0.9 },
        { frame: 150, scale: 1.08, opacity: 0.7 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'rounded-card',
      x: 0,
      y: 25,
      width: 680,
      height: 112,
      radius: 22,
      color: '#121524',
      strokeColor: palette.primary,
      strokeWidth: 2,
      keyframes: [
        { frame: 6, y: 75, scale: 0.85, opacity: 0 },
        { frame: 42, y: 25, scale: 1.0, opacity: 0.96 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'text',
      x: 0,
      y: 25,
      fontSize: 44,
      color: palette.highlight,
      text: cleanHeadline,
      keyframes: [
        { frame: 10, y: 55, scale: 0.85, opacity: 0 },
        { frame: 44, y: 25, scale: 1.0, opacity: 1 },
      ],
    },
    {
      id: makeId('el'),
      kind: 'line',
      x: 0,
      y: 112,
      width: 240,
      strokeColor: palette.primary,
      strokeWidth: 4,
      keyframes: [
        { frame: 16, scale: 0.1, opacity: 0 },
        { frame: 52, scale: 1.0, opacity: 1 },
      ],
    },
  ];

  const mainLayer: MotionLayer = {
    id: makeId('layer'),
    name: `Vector Stage: ${cleanHeadline.slice(0, 18)}`,
    type: 'freeform-group',
    startFrame: 0,
    endFrame: durationInFrames,
    props: {
      text: cleanHeadline,
      subtext: 'Custom Keyframed Freeform Vector Composition',
      color: palette.highlight,
      accentColor: palette.primary,
      fontSize: 44,
      x: 50,
      y: 50,
      scale: 1.0,
      chartValues: [40, 75, 95],
      counterTarget: 100,
      elements: heroElements,
    },
    motionCurve: {
      preset: lower.includes('linear') ? 'linear' : 'overshoot',
      easeIn: 0.2,
      easeOut: 0.7,
      bounce: 0.34,
      speed: 1.1,
      targetPeak: 1.0,
    },
  };

  return {
    id: makeId('scene'),
    title: cleanHeadline.slice(0, 26),
    durationInFrames,
    backgroundColor: palette.bg1,
    backgroundGradient: {
      type: seed % 2 === 0 ? 'radial' : 'linear',
      angle: 120 + (seed % 90),
      stops: [
        { offset: 0, color: palette.bg2 },
        { offset: 1, color: palette.bg1 },
      ],
    },
    layers: [mainLayer],
  };
}

export function applyFallbackEditToLayer(
  existingLayer: MotionLayer,
  prompt: string
): MotionLayer {
  const lower = prompt.toLowerCase();
  const updated: MotionLayer = JSON.parse(JSON.stringify(existingLayer));

  const hexMatch = prompt.match(/#[0-9a-fA-F]{6}/);
  if (hexMatch) updated.props.accentColor = hexMatch[0];
  else if (lower.includes('emerald') || lower.includes('green')) updated.props.accentColor = '#10B981';
  else if (lower.includes('amber') || lower.includes('gold')) updated.props.accentColor = '#F59E0B';
  else if (lower.includes('rose') || lower.includes('red')) updated.props.accentColor = '#F43F5E';
  else if (lower.includes('cyan') || lower.includes('sky')) updated.props.accentColor = '#0EA5E9';

  const quoted = prompt.match(/"([^"]+)"/)?.[1];
  if (quoted) updated.props.text = quoted;

  const nums = extractNumbersFromPrompt(prompt);
  if (nums.length >= 3 && updated.type === 'bar-chart') {
    updated.props.chartValues = nums.slice(0, 5);
  } else if (nums.length >= 1 && updated.type === 'counter') {
    updated.props.counterTarget = nums[0];
  }

  if (lower.includes('150%')) updated.motionCurve.targetPeak = 1.5;
  else if (lower.includes('200%')) updated.motionCurve.targetPeak = 2.0;

  if (lower.includes('bouncy') || lower.includes('spring')) {
    updated.motionCurve.preset = 'spring';
    updated.motionCurve.bounce = 0.65;
  } else if (lower.includes('linear')) {
    updated.motionCurve.preset = 'linear';
    updated.motionCurve.bounce = 0;
  } else if (lower.includes('snappy') || lower.includes('overshoot')) {
    updated.motionCurve.preset = 'overshoot';
    updated.motionCurve.bounce = 0.4;
  }

  if (lower.includes('faster') || lower.includes('quick')) {
    updated.motionCurve.speed = Math.min(2.2, (updated.motionCurve.speed || 1) * 1.35);
  } else if (lower.includes('slower') || lower.includes('slow')) {
    updated.motionCurve.speed = Math.max(0.4, (updated.motionCurve.speed || 1) * 0.7);
  }

  return updated;
}

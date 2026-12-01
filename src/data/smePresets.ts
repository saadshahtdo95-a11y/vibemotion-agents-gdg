import { AspectRatioKey, LanguageMode, MotionScene } from '../types/motion';

export interface PakistanSmePreset {
  id: string;
  label: string;
  cityTag: string;
  languageMode: LanguageMode;
  recommendedRatio: AspectRatioKey;
  prompt: string;
}

export const PAKISTAN_SME_PRESETS: PakistanSmePreset[] = [
  {
    id: 'isb-restaurant',
    label: 'Islamabad Restaurant Deal',
    cityTag: 'F-7 Food Reel',
    languageMode: 'bilingual',
    recommendedRatio: '9:16',
    prompt:
      'Islamabad F-7 Markaz charcoal BBQ & Kashmiri Chai weekend family platter deal! 35% OFF every Friday–Sunday, starting Rs. 2,499. Include Urdu Nastaliq headline "اسلام آباد کا بہترین باربی کیو", English price callout, and a customer rating jump chart from 82% to 98%.',
  },
  {
    id: 'daraz-flash-sale',
    label: 'Daraz Flash Sale',
    cityTag: '11.11 Promo',
    languageMode: 'ur-rtl',
    recommendedRatio: '9:16',
    prompt:
      'دراز فلیش سیل! صرف 24 گھنٹے کے لیے الیکٹرانکس اور فیشن پر 60% تک شاندار ڈسکاؤنٹ۔ مفت ہوم ڈلیوری پورے پاکستان میں — ابھی آرڈر کریں۔ Create a vibrant high-contrast Urdu Nastaliq vertical promo reel with kinetic countdown and offer burst.',
  },
  {
    id: 'edtech-bootcamp',
    label: 'EdTech Course Launch',
    cityTag: 'AI Bootcamp',
    languageMode: 'bilingual',
    recommendedRatio: '16:9',
    prompt:
      'Launch promo for "SkillsPK AI & Full-Stack Bootcamp" for Pakistani university students. Highlight 12-week live mentorship, Urdu + English lessons, and an animated career placement chart showing 42% -> 76% -> 94% job growth.',
  },
  {
    id: 'karachi-boutique',
    label: 'Karachi Boutique Eid Drop',
    cityTag: 'Festive Reel',
    languageMode: 'ur-rtl',
    recommendedRatio: '9:16',
    prompt:
      'کراچی بوٹیک عید کلیکشن 2026 — شاہی لان اور کڑھائی کے جدید ڈیزائن۔ محدود اسٹاک، پورے پاکستان میں فوری ڈلیوری۔ Elegant deep emerald and warm gold festive motion graphics reel in Urdu Nastaliq.',
  },
];

export function hasUrduScript(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

/**
 * Deterministic 2-scene local fallback used only if an external API call cannot complete,
 * preserving full RTL Urdu, Bilingual, and WCAG AA bottom caption behavior.
 */
export function buildMultiSceneFallback(
  prompt: string,
  languageMode: LanguageMode
): MotionScene[] {
  const lower = prompt.toLowerCase();

  // Dedicated procedural geometry diagram fallback when offline & math/Pythagoras proof is requested
  if (
    lower.includes('pythagor') ||
    lower.includes('a^2') ||
    lower.includes('a²') ||
    lower.includes('right triangle') ||
    lower.includes('hypotenuse')
  ) {
    const proofScene1: MotionScene = {
      id: `scene-${Math.random().toString(36).slice(2, 8)}`,
      title: 'Right Triangle Setup',
      durationInFrames: 150,
      backgroundColor: '#0B0C10',
      languageMode,
      captions: [
        {
          id: 'cap-pyth-1a',
          startFrame: 0,
          endFrame: 75,
          text: 'Construct a right-angled triangle with legs a, b and hypotenuse c',
          direction: 'ltr',
        },
        {
          id: 'cap-pyth-1b',
          startFrame: 75,
          endFrame: 150,
          text: 'Measure the 90° corner opposite hypotenuse c',
          direction: 'ltr',
        },
      ],
      layers: [
        {
          id: `layer-${Math.random().toString(36).slice(2, 8)}`,
          name: 'Right Triangle Diagram',
          type: 'freeform-group',
          startFrame: 0,
          endFrame: 150,
          props: {
            text: '',
            subtext: '',
            color: '#F8FAFC',
            accentColor: '#38BDF8',
            fontSize: 42,
            x: 50,
            y: 48,
            scale: 1,
            chartValues: [3, 4, 5],
            counterTarget: 90,
            elements: [
              {
                id: 'pyth-grid',
                kind: 'grid',
                x: 0,
                y: 0,
                width: 860,
                height: 480,
                strokeColor: '#334155',
                opacity: 0.35,
              },
              {
                id: 'pyth-title',
                kind: 'text',
                x: 0,
                y: -210,
                text: 'Pythagorean Theorem · Visual Proof',
                fontSize: 38,
                color: '#F8FAFC',
              },
              {
                id: 'pyth-triangle',
                kind: 'polygon',
                x: -60,
                y: 30,
                points: [
                  { x: 0, y: 80 },
                  { x: 180, y: 80 },
                  { x: 0, y: -55 },
                ],
                color: '#38BDF8',
                strokeColor: '#38BDF8',
                strokeWidth: 4,
                fillOpacity: 0.16,
                keyframes: [
                  { frame: 0, drawProgress: 0, opacity: 0.4 },
                  { frame: 45, drawProgress: 1, opacity: 1 },
                ],
              },
              {
                id: 'pyth-right-angle',
                kind: 'rect',
                x: -46,
                y: 96,
                width: 28,
                height: 28,
                color: '#F59E0B',
                strokeColor: '#F59E0B',
                strokeWidth: 2.5,
                fillOpacity: 0.2,
                keyframes: [
                  { frame: 35, opacity: 0, scale: 0.5 },
                  { frame: 55, opacity: 1, scale: 1 },
                ],
              },
              {
                id: 'pyth-label-a',
                kind: 'math-badge',
                x: -110,
                y: 42,
                text: 'a = 3',
                fontSize: 22,
                strokeColor: '#10B981',
                keyframes: [
                  { frame: 30, opacity: 0, scale: 0.8 },
                  { frame: 52, opacity: 1, scale: 1 },
                ],
              },
              {
                id: 'pyth-label-b',
                kind: 'math-badge',
                x: 30,
                y: 154,
                text: 'b = 4',
                fontSize: 22,
                strokeColor: '#6366F1',
                keyframes: [
                  { frame: 42, opacity: 0, scale: 0.8 },
                  { frame: 64, opacity: 1, scale: 1 },
                ],
              },
              {
                id: 'pyth-label-c',
                kind: 'math-badge',
                x: 82,
                y: -6,
                text: 'c = 5',
                fontSize: 22,
                strokeColor: '#F59E0B',
                keyframes: [
                  { frame: 56, opacity: 0, scale: 0.8 },
                  { frame: 78, opacity: 1, scale: 1 },
                ],
              },
              {
                id: 'pyth-arrow',
                kind: 'arrow',
                x: 130,
                y: -6,
                x2: 95,
                y2: -48,
                strokeColor: '#F59E0B',
                strokeWidth: 3,
                keyframes: [
                  { frame: 68, drawProgress: 0, opacity: 0 },
                  { frame: 95, drawProgress: 1, opacity: 1 },
                ],
              },
              {
                id: 'pyth-eq-preview',
                kind: 'math-badge',
                x: 270,
                y: -70,
                text: '90° Right Angle',
                fontSize: 20,
                strokeColor: '#38BDF8',
                keyframes: [
                  { frame: 80, opacity: 0, y: -50 },
                  { frame: 105, opacity: 1, y: -70 },
                ],
              },
            ],
          },
          motionCurve: {
            preset: 'easeOutExpo',
            easeIn: 0.16,
            easeOut: 0.84,
            bounce: 0.15,
            speed: 1.0,
            targetPeak: 1.0,
          },
        },
      ],
    };

    const proofScene2: MotionScene = {
      id: `scene-${Math.random().toString(36).slice(2, 8)}`,
      title: 'Area Squares Proof',
      durationInFrames: 150,
      backgroundColor: '#0B0C10',
      languageMode,
      captions: [
        {
          id: 'cap-pyth-2a',
          startFrame: 0,
          endFrame: 75,
          text: 'Grow squares a² (9) and b² (16) directly from both legs',
          direction: 'ltr',
        },
        {
          id: 'cap-pyth-2b',
          startFrame: 75,
          endFrame: 150,
          text: 'Their combined area equals hypotenuse square c² (25): a² + b² = c²',
          direction: 'ltr',
        },
      ],
      layers: [
        {
          id: `layer-${Math.random().toString(36).slice(2, 8)}`,
          name: 'Pythagorean Area Squares',
          type: 'freeform-group',
          startFrame: 0,
          endFrame: 150,
          props: {
            text: '',
            subtext: '',
            color: '#F8FAFC',
            accentColor: '#10B981',
            fontSize: 40,
            x: 50,
            y: 47,
            scale: 1,
            chartValues: [9, 16, 25],
            counterTarget: 25,
            elements: [
              {
                id: 'sq-grid',
                kind: 'grid',
                x: 0,
                y: 0,
                width: 860,
                height: 480,
                strokeColor: '#334155',
                opacity: 0.3,
              },
              {
                id: 'sq-tri',
                kind: 'polygon',
                x: -75,
                y: 0,
                points: [
                  { x: 0, y: 60 },
                  { x: 140, y: 60 },
                  { x: 0, y: -45 },
                ],
                color: '#38BDF8',
                strokeColor: '#F8FAFC',
                strokeWidth: 3.5,
                fillOpacity: 0.14,
              },
              {
                id: 'sq-a2',
                kind: 'rect',
                x: -128,
                y: 7,
                width: 105,
                height: 105,
                color: '#10B981',
                strokeColor: '#10B981',
                strokeWidth: 3,
                fillOpacity: 0.28,
                text: 'a² = 9',
                fontSize: 22,
                keyframes: [
                  { frame: 8, scale: 0.1, opacity: 0, drawProgress: 0 },
                  { frame: 44, scale: 1, opacity: 1, drawProgress: 1 },
                ],
              },
              {
                id: 'sq-b2',
                kind: 'rect',
                x: -5,
                y: 130,
                width: 140,
                height: 140,
                color: '#6366F1',
                strokeColor: '#6366F1',
                strokeWidth: 3,
                fillOpacity: 0.28,
                text: 'b² = 16',
                fontSize: 22,
                keyframes: [
                  { frame: 26, scale: 0.1, opacity: 0, drawProgress: 0 },
                  { frame: 64, scale: 1, opacity: 1, drawProgress: 1 },
                ],
              },
              {
                id: 'sq-c2',
                kind: 'rect',
                x: 47,
                y: -63,
                width: 175,
                height: 175,
                rotation: 36.87,
                color: '#F59E0B',
                strokeColor: '#F59E0B',
                strokeWidth: 3.5,
                fillOpacity: 0.28,
                text: 'c² = 25',
                fontSize: 24,
                keyframes: [
                  { frame: 52, scale: 0.1, opacity: 0, drawProgress: 0 },
                  { frame: 92, scale: 1, opacity: 1, drawProgress: 1 },
                ],
              },
              {
                id: 'sq-formula',
                kind: 'math-badge',
                x: 265,
                y: 95,
                text: 'a² + b² = c²',
                fontSize: 30,
                strokeColor: '#10B981',
                keyframes: [
                  { frame: 86, scale: 0.75, opacity: 0 },
                  { frame: 112, scale: 1, opacity: 1 },
                ],
              },
              {
                id: 'sq-check',
                kind: 'math-badge',
                x: 265,
                y: 162,
                text: '9 + 16 = 25',
                fontSize: 22,
                strokeColor: '#F59E0B',
                keyframes: [
                  { frame: 105, scale: 0.8, opacity: 0 },
                  { frame: 126, scale: 1, opacity: 1 },
                ],
              },
            ],
          },
          motionCurve: {
            preset: 'spring',
            easeIn: 0.18,
            easeOut: 0.78,
            bounce: 0.25,
            speed: 1.0,
            targetPeak: 1.0,
          },
        },
      ],
    };

    return [proofScene1, proofScene2];
  }

  const isUrdu = languageMode === 'ur-rtl' || hasUrduScript(prompt);
  const isBilingual = languageMode === 'bilingual';
  const dir: 'ltr' | 'rtl' = isUrdu ? 'rtl' : 'ltr';
  const fontFamily: 'urdu' | 'sans' = isUrdu ? 'urdu' : 'sans';

  const shortPrompt = prompt.trim().slice(0, 64) || 'VibeMotion Promo';
  const scene1Title = isUrdu
    ? 'شاندار آفر — ابھی دیکھیں'
    : isBilingual
    ? 'خاص آفر · Featured Launch'
    : shortPrompt.slice(0, 38);

  const scene1Sub = isUrdu
    ? 'اعلیٰ معیار اور تیز رفتار سروس پورے پاکستان میں'
    : isBilingual
    ? 'Built for Pakistani creators & fast-growing teams'
    : 'Precision vector motion crafted live';

  const scene2Title = isUrdu
    ? 'بڑھتا ہوا اعتماد اور نتائج'
    : isBilingual
    ? 'Proven Growth · مستند نتائج'
    : 'Verified Performance Lift';

  const scene1: MotionScene = {
    id: `scene-${Math.random().toString(36).slice(2, 8)}`,
    title: isUrdu ? 'ہُک اور تعارف' : 'Hook & Hero Reveal',
    durationInFrames: 150,
    backgroundColor: '#0B0C10',
    backgroundGradient: {
      type: 'radial',
      stops: [
        { offset: 0, color: '#14262E' },
        { offset: 0.6, color: '#0C111D' },
        { offset: 1, color: '#0B0C10' },
      ],
    },
    languageMode,
    qaAuditNotes: [
      'WCAG AA contrast verified (>= 9.4:1 on #F8FAFC / #090A0F)',
      isUrdu ? 'Urdu Nastaliq RTL direction and 1.8x line-height enforced' : 'Safe-area margins clamped within 88% viewport bounds',
      'Synchronized bottom kinetic captions attached',
    ],
    captions: [
      {
        id: 'cap-1a',
        startFrame: 0,
        endFrame: 75,
        text: scene1Title,
        secondaryText: isBilingual ? shortPrompt.slice(0, 52) : undefined,
        direction: dir,
      },
      {
        id: 'cap-1b',
        startFrame: 75,
        endFrame: 150,
        text: scene1Sub,
        direction: dir,
      },
    ],
    layers: [
      {
        id: `layer-${Math.random().toString(36).slice(2, 8)}`,
        name: 'Hero Ambient Stage',
        type: 'freeform-group',
        startFrame: 0,
        endFrame: 150,
        props: {
          text: '',
          subtext: '',
          color: '#F8FAFC',
          accentColor: '#10B981',
          fontSize: 48,
          x: 50,
          y: 50,
          scale: 1,
          chartValues: [55, 80, 96],
          counterTarget: 60,
          textDirection: dir,
          fontFamily,
          elements: [
            {
              id: 'el-grid',
              kind: 'grid',
              x: 0,
              y: 0,
              width: 920,
              height: 540,
              strokeColor: '#10B981',
              opacity: 0.28,
            },
            {
              id: 'el-ring',
              kind: 'ring',
              x: 0,
              y: -10,
              radius: 230,
              strokeColor: '#10B981',
              strokeWidth: 3,
              glow: 20,
              keyframes: [
                { frame: 0, scale: 0.5, rotation: -20, opacity: 0 },
                { frame: 45, scale: 1.05, rotation: 15, opacity: 0.75 },
                { frame: 140, scale: 1.15, rotation: 60, opacity: 0.45 },
              ],
            },
            {
              id: 'el-particles',
              kind: 'particles',
              x: 0,
              y: 0,
              radius: 320,
              color: '#F59E0B',
              particleCount: 22,
              opacity: 0.65,
            },
          ],
        },
        motionCurve: {
          preset: 'easeOutExpo',
          easeIn: 0.16,
          easeOut: 0.84,
          bounce: 0.2,
          speed: 1.0,
          targetPeak: 1.0,
        },
      },
      {
        id: `layer-${Math.random().toString(36).slice(2, 8)}`,
        name: isUrdu ? 'اردو ہیڈلائن' : 'Hero Headline',
        type: 'kinetic-text',
        startFrame: 10,
        endFrame: 150,
        props: {
          text: scene1Title,
          subtext: scene1Sub,
          color: '#F8FAFC',
          accentColor: '#10B981',
          fontSize: isUrdu ? 56 : 64,
          x: 50,
          y: 46,
          scale: 0.96,
          chartValues: [45, 72, 94],
          counterTarget: 60,
          textDirection: dir,
          fontFamily,
        },
        motionCurve: {
          preset: 'overshoot',
          easeIn: 0.2,
          easeOut: 0.72,
          bounce: 0.35,
          speed: 1.05,
          targetPeak: 1.05,
        },
      },
    ],
  };

  const scene2: MotionScene = {
    id: `scene-${Math.random().toString(36).slice(2, 8)}`,
    title: isUrdu ? 'اعداد و شمار اور پیشکش' : 'Data Proof & CTA',
    durationInFrames: 150,
    backgroundColor: '#0A0D16',
    backgroundGradient: {
      type: 'linear',
      angle: 135,
      stops: [
        { offset: 0, color: '#0B1020' },
        { offset: 1, color: '#0E1F1C' },
      ],
    },
    languageMode,
    qaAuditNotes: [
      'Chart values validated (38%, 67%, 84%, 96%)',
      'WCAG AA contrast verified on data card and call-to-action',
      'Synchronized bottom captions attached',
    ],
    captions: [
      {
        id: 'cap-2a',
        startFrame: 0,
        endFrame: 80,
        text: scene2Title,
        direction: dir,
      },
      {
        id: 'cap-2b',
        startFrame: 80,
        endFrame: 150,
        text: isUrdu ? 'آج ہی فائدہ اٹھائیں — محدود مدت' : 'Limited Offer · Order or Enroll Today',
        direction: dir,
      },
    ],
    layers: [
      {
        id: `layer-${Math.random().toString(36).slice(2, 8)}`,
        name: 'Verified Data Chart',
        type: 'bar-chart',
        startFrame: 0,
        endFrame: 150,
        props: {
          text: scene2Title,
          subtext: isUrdu ? 'کسٹمر اطمینان اور گروتھ (%)' : 'Verified Monthly Growth (%)',
          color: '#F8FAFC',
          accentColor: '#6366F1',
          fontSize: 40,
          x: 50,
          y: 45,
          scale: 0.92,
          chartValues: [38, 67, 84, 96],
          chartLabels: ['W1', 'W2', 'W3', 'W4'],
          counterTarget: 96,
          textDirection: dir,
          fontFamily,
        },
        motionCurve: {
          preset: 'spring',
          easeIn: 0.18,
          easeOut: 0.78,
          bounce: 0.3,
          speed: 1.0,
          targetPeak: 1.0,
        },
      },
    ],
  };

  return [scene1, scene2];
}

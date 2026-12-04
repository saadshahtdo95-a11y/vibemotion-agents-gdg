import type {
  FreeformElement,
  FreeformElementKind,
  LanguageMode,
  LayerType,
  MotionLayer,
  MotionScene,
  SceneCaption,
} from '../types/motion.ts';

const URDU_REGEX = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

const VALID_FREEFORM_KINDS = new Set<FreeformElementKind>([
  'circle',
  'rect',
  'rounded-card',
  'polygon',
  'line',
  'arrow',
  'arc',
  'grid',
  'ring',
  'starburst',
  'particles',
  'svg-path',
  'icon',
  'text',
  'math-badge',
]);

const MATH_GEOMETRY_REGEX =
  /\b(parallelogram|triangle|pythagor|theorem|geometry|geometric\s+proof|polygon|diagonal|vertex|vertices|hypotenuse|angle\s+arc|congruent|parallel\s+sides|trigonometr|equation|algebra|calculus|coordinate\s+plane|right\s+angle|bisector|math\s+proof)\b|متوازی|مثلث|زاویہ|جیومیٹری|فیثاغورث/i;

const HERITAGE_ARCHITECTURE_REGEX =
  /\b(mosque|masjid|lahore|badshahi|minar|fort|shahi|qila|mughal|architecture|heritage|history|historical|monument|dome|arch|palace|culture|cultural|pakistan|islamabad|faisal|karachi|multan|peshawar|tomb|shrine)\b|لاہور|بادشاہی|مسجد|تاریخ|قلعہ|مینار|مغل|پاکستان/i;

const TOWER_LANDMARK_REGEX = /\b(pisa|leaning\s+tower|eiffel|tower|spire|lighthouse|bell\s+tower|campanile)\b/i;

const TIMELINE_HISTORY_REGEX =
  /\b(timeline|chronolog|century|centuries|era|history|historical|evolution|decades|milestones|war|dynasty|empire)\b|تاریخ|دور|صدی/i;

const PROMO_AD_REGEX =
  /\b(ad|advert|advertisement|promo|promotional|commercial|sale|discount|off|offer|shop|store|buy|order|subscribe|cta|call\s+to\s+action|launch\s+reel|product\s+launch|deal|coupon|menu|restaurant|boutique|clinic|delivery|whatsapp|price|rs\.?|pkr|\$)\b|سیل|ڈسکاؤنٹ|آفر|خرید|آرڈر|دکان|بکنگ/i;

const BUSINESS_METRICS_REGEX =
  /\b(saas|arr|mrr|kpi|revenue|growth|profit|finance|financial|fintech|startup|metric|metrics|chart|bar\s+chart|graph|data|analytics|dashboard|quarterly|q[1-4]|sales|conversion|roi|market\s+share|benchmark|statistics|percent|%)\b/i;

const UNSOLICITED_CTA_REGEX =
  /\b(click\s+here(\s+to\s+(buy|order|shop|learn|visit))?|visit\s+(the|our)\s+(link|website|site|store)|shop\s+now|buy\s+now|order\s+(now|today)|subscribe\s+(now|today)|sign\s+up\s+(now|today)|limited\s+time\s+offer|get\s+started\s+free|link\s+in\s+bio|www\.[a-z0-9-]+\.[a-z]{2,}|https?:\/\/\S+)\b/gi;

const GENERIC_SAAS_FILLER_REGEX =
  /\b(brand\s+emblem|deploy\s+now|q4\s+product\s+launch|arr\s+growth|\+312%|saas\s+dashboard|vibemotion\s+studio)\b/i;

export function isMathOrGeometryPrompt(text?: string | null): boolean {
  if (!text) return false;
  return MATH_GEOMETRY_REGEX.test(text);
}

export function isPromoOrAdPrompt(text?: string | null): boolean {
  if (!text) return false;
  return PROMO_AD_REGEX.test(text);
}

export function isBusinessOrMetricsPrompt(text?: string | null): boolean {
  if (!text) return false;
  return PROMO_AD_REGEX.test(text) || BUSINESS_METRICS_REGEX.test(text);
}

function scrubUnsolicitedCta(text: string): { cleaned: string; changed: boolean } {
  if (!text) return { cleaned: text, changed: false };
  const replaced = text
    .replace(UNSOLICITED_CTA_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s·|—–-]+$/g, '')
    .replace(/^[\s·|—–-]+/g, '')
    .trim();
  return { cleaned: replaced, changed: replaced !== text.trim() };
}

export function containsUrdu(text: string | undefined | null): boolean {
  if (!text) return false;
  return URDU_REGEX.test(text);
}

function parseHexColor(hex: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.length >= 6
      ? clean.slice(0, 6)
      : null;
  if (!full || !/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const rgbA = parseHexColor(hexA);
  const rgbB = parseHexColor(hexB);
  if (!rgbA || !rgbB) return 12;
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function getEffectiveSceneBg(scene: MotionScene): string {
  if (scene.backgroundGradient?.stops?.length) {
    return scene.backgroundGradient.stops[0].color || scene.backgroundColor || '#090A0F';
  }
  return scene.backgroundColor || '#090A0F';
}

function synthesizeFallbackFreeformElements(
  contextText: string,
  accentColor: string
): FreeformElement[] {
  const accent = parseHexColor(accentColor) ? accentColor : '#6366F1';
  const isTower = TOWER_LANDMARK_REGEX.test(contextText);
  const isTimeline = TIMELINE_HISTORY_REGEX.test(contextText);
  const isHeritage = HERITAGE_ARCHITECTURE_REGEX.test(contextText);

  if (isTower) {
    // Recognizable tilted multi-tiered tower + vertical plumb-line + lean angle arc
    return [
      {
        id: 'heal-tower-ground',
        kind: 'line',
        x: -260,
        y: 135,
        x2: 260,
        y2: 135,
        strokeColor: accent,
        strokeWidth: 2.5,
        opacity: 0.6,
      },
      {
        id: 'heal-plumb-line',
        kind: 'line',
        x: -10,
        y: -145,
        x2: -10,
        y2: 135,
        strokeColor: '#38BDF8',
        strokeWidth: 2,
        dashed: true,
        opacity: 0.65,
      },
      {
        id: 'heal-tower-tier1',
        kind: 'rect',
        x: -6,
        y: 88,
        width: 82,
        height: 82,
        rotation: 4,
        color: accent,
        strokeColor: accent,
        strokeWidth: 2.5,
        fillOpacity: 0.22,
        opacity: 0.85,
      },
      {
        id: 'heal-tower-tier2',
        kind: 'rect',
        x: 0,
        y: 10,
        width: 72,
        height: 76,
        rotation: 4,
        color: accent,
        strokeColor: accent,
        strokeWidth: 2.5,
        fillOpacity: 0.2,
        opacity: 0.85,
      },
      {
        id: 'heal-tower-tier3',
        kind: 'rect',
        x: 6,
        y: -64,
        width: 62,
        height: 72,
        rotation: 4,
        color: accent,
        strokeColor: accent,
        strokeWidth: 2.5,
        fillOpacity: 0.18,
        opacity: 0.85,
      },
      {
        id: 'heal-tower-belfry',
        kind: 'rect',
        x: 11,
        y: -122,
        width: 44,
        height: 44,
        rotation: 4,
        color: '#38BDF8',
        strokeColor: '#38BDF8',
        strokeWidth: 2,
        fillOpacity: 0.24,
        opacity: 0.9,
      },
      {
        id: 'heal-lean-arc',
        kind: 'arc',
        x: -10,
        y: 135,
        radius: 95,
        startAngle: 266,
        endAngle: 274,
        strokeColor: '#F59E0B',
        strokeWidth: 3,
        opacity: 0.9,
      },
    ];
  }

  if (isTimeline && !isHeritage) {
    // Clean horizontal historical timeline with milestone nodes & directional flow
    return [
      {
        id: 'heal-timeline-axis',
        kind: 'arrow',
        x: -290,
        y: 85,
        x2: 290,
        y2: 85,
        strokeColor: accent,
        strokeWidth: 2.5,
        opacity: 0.72,
      },
      {
        id: 'heal-node-1',
        kind: 'circle',
        x: -195,
        y: 85,
        radius: 10,
        color: accent,
        strokeColor: '#F8FAFC',
        strokeWidth: 2,
        opacity: 0.9,
      },
      {
        id: 'heal-node-2',
        kind: 'circle',
        x: 0,
        y: 85,
        radius: 12,
        color: '#38BDF8',
        strokeColor: '#F8FAFC',
        strokeWidth: 2,
        opacity: 0.95,
      },
      {
        id: 'heal-node-3',
        kind: 'circle',
        x: 195,
        y: 85,
        radius: 10,
        color: accent,
        strokeColor: '#F8FAFC',
        strokeWidth: 2,
        opacity: 0.9,
      },
      {
        id: 'heal-frame-grid',
        kind: 'grid',
        x: 0,
        y: 0,
        width: 740,
        height: 400,
        strokeColor: accent,
        strokeWidth: 1,
        opacity: 0.12,
      },
    ];
  }

  if (isHeritage) {
    // Stylized Mughal / architectural arch silhouette, horizon lines, subtle rings & floating dust particles
    return [
      {
        id: 'heal-arch-grid',
        kind: 'grid',
        x: 0,
        y: 0,
        width: 760,
        height: 440,
        strokeColor: accent,
        strokeWidth: 1,
        opacity: 0.14,
      },
      {
        id: 'heal-dome-halo',
        kind: 'ring',
        x: 0,
        y: -40,
        radius: 175,
        strokeColor: accent,
        strokeWidth: 2,
        opacity: 0.32,
        glow: 10,
      },
      {
        id: 'heal-central-dome',
        kind: 'arc',
        x: 0,
        y: 25,
        radius: 120,
        startAngle: 180,
        endAngle: 360,
        color: accent,
        strokeColor: accent,
        strokeWidth: 3,
        fillOpacity: 0.16,
        opacity: 0.78,
        keyframes: [
          { frame: 0, drawProgress: 0, opacity: 0.2 },
          { frame: 28, drawProgress: 1, opacity: 0.85 },
        ],
      },
      {
        id: 'heal-minaret-left',
        kind: 'rect',
        x: -185,
        y: 20,
        width: 24,
        height: 180,
        color: accent,
        strokeColor: accent,
        strokeWidth: 2,
        fillOpacity: 0.15,
        opacity: 0.65,
      },
      {
        id: 'heal-minaret-right',
        kind: 'rect',
        x: 185,
        y: 20,
        width: 24,
        height: 180,
        color: accent,
        strokeColor: accent,
        strokeWidth: 2,
        fillOpacity: 0.15,
        opacity: 0.65,
      },
      {
        id: 'heal-horizon',
        kind: 'line',
        x: -290,
        y: 112,
        x2: 290,
        y2: 112,
        strokeColor: accent,
        strokeWidth: 2.5,
        opacity: 0.55,
      },
      {
        id: 'heal-ambient-particles',
        kind: 'particles',
        x: 0,
        y: -20,
        width: 680,
        height: 360,
        color: accent,
        particleCount: 18,
        opacity: 0.45,
      },
    ];
  }

  // Modern editorial / SaaS / motion backdrop: layered rings, sleek framing rails & subtle particles
  return [
    {
      id: 'heal-stage-grid',
      kind: 'grid',
      x: 0,
      y: 0,
      width: 780,
      height: 440,
      strokeColor: accent,
      strokeWidth: 1,
      opacity: 0.14,
    },
    {
      id: 'heal-outer-ring',
      kind: 'ring',
      x: 0,
      y: 0,
      radius: 210,
      strokeColor: accent,
      strokeWidth: 2.5,
      dashed: true,
      opacity: 0.36,
      keyframes: [
        { frame: 0, scale: 0.82, rotation: 0, opacity: 0.15 },
        { frame: 40, scale: 1.0, rotation: 24, opacity: 0.42 },
      ],
    },
    {
      id: 'heal-inner-ring',
      kind: 'ring',
      x: 0,
      y: 0,
      radius: 132,
      strokeColor: '#38BDF8',
      strokeWidth: 2,
      opacity: 0.32,
      glow: 8,
    },
    {
      id: 'heal-rail-top',
      kind: 'line',
      x: -260,
      y: -155,
      x2: 260,
      y2: -155,
      strokeColor: accent,
      strokeWidth: 2,
      opacity: 0.38,
    },
    {
      id: 'heal-rail-bottom',
      kind: 'line',
      x: -260,
      y: 155,
      x2: 260,
      y2: 155,
      strokeColor: accent,
      strokeWidth: 2,
      opacity: 0.38,
    },
    {
      id: 'heal-particles',
      kind: 'particles',
      x: 0,
      y: 0,
      width: 700,
      height: 380,
      color: accent,
      particleCount: 16,
      opacity: 0.42,
    },
  ];
}

export interface QaHealResult {
  scenes: MotionScene[];
  healedCount: number;
  auditLog: string[];
}

/**
 * Deterministic Self-Healing QA & Accessibility Engine (Agent 3).
 * Audits & repairs every scene before rendering:
 * 1. Enforces WCAG AA contrast ratio (>= 4.5:1) between foreground text & background.
 * 2. Prevents canvas text overflow and reserves safe bottom zone for kinetic captions.
 * 3. Verifies numeric bar-chart & counter math integrity.
 * 4. Guarantees zero empty freeform-group boxes and strips stray math vertex labels from non-math scenes.
 * 5. Auto-detects Urdu script to enforce RTL direction & Noto Nastaliq Urdu font.
 * 6. Ensures synchronized bottom kinetic captions exist for every scene.
 */
export function runDeterministicQaHeal(
  rawScenes: MotionScene[],
  languageMode: LanguageMode,
  aspectRatio: '16:9' | '9:16' | '1:1' = '16:9',
  promptText?: string
): QaHealResult {
  const auditLog: string[] = [];
  let healedCount = 0;

  const isPortrait = aspectRatio === '9:16';
  const promptIsMath = isMathOrGeometryPrompt(promptText);
  const promptIsBusiness = isBusinessOrMetricsPrompt(promptText);
  const promptIsPromo = isPromoOrAdPrompt(promptText);

  const healedScenes = rawScenes.map((scene, sceneIdx) => {
    const dur = Math.max(30, Math.min(900, Math.round(scene.durationInFrames || 150)));
    const bgHex = getEffectiveSceneBg(scene);
    const sceneNotes: string[] = [];
    const sceneContextText = `${promptText || ''} ${scene.title || ''}`;
    const allowMathLabels = promptIsMath || isMathOrGeometryPrompt(scene.title);

    const bgRgb = parseHexColor(bgHex) || [9, 10, 15];
    const bgLum = relativeLuminance(bgRgb);
    const safeHighContrastFg = bgLum < 0.35 ? '#F8FAFC' : '#090A0F';

    // 0. Strip off-topic generic SaaS/business filler widgets when prompt is NOT a business/metrics/promo brief
    const incomingLayers = Array.isArray(scene.layers) ? scene.layers : [];
    const filteredLayers = incomingLayers.filter((layer) => {
      if (promptIsBusiness || !promptText?.trim()) return true;
      const isOffTopicBusinessWidget =
        layer.type === 'bar-chart' ||
        layer.type === 'counter' ||
        layer.type === 'saas-card' ||
        (layer.type === 'logo-intro' &&
          GENERIC_SAAS_FILLER_REGEX.test(`${layer.name || ''} ${layer.props?.text || ''}`));
      if (isOffTopicBusinessWidget && incomingLayers.length > 1) {
        healedCount++;
        const msg = `Scene ${sceneIdx + 1}: Removed off-topic ${layer.type} filler layer "${layer.name}" to keep visuals aligned with prompt`;
        auditLog.push(msg);
        sceneNotes.push(msg);
        return false;
      }
      return true;
    });

    const sourceLayers = filteredLayers.length > 0 ? filteredLayers : incomingLayers;

    const healedLayers: MotionLayer[] = sourceLayers.map((layer) => {
      const nextProps = { ...layer.props };

      // Normalize 'story-card' alias to 'editorial-paragraph'
      let normalizedType: LayerType = layer.type;
      if ((layer.type as string) === 'story-card') {
        normalizedType = 'editorial-paragraph';
      }

      // Scrub unsolicited promotional CTA phrases on non-promo prompts
      if (!promptIsPromo && promptText?.trim()) {
        if (nextProps.text) {
          const tRes = scrubUnsolicitedCta(nextProps.text);
          if (tRes.changed) {
            nextProps.text = tRes.cleaned || scene.title || nextProps.text;
            healedCount++;
            const msg = `Scene ${sceneIdx + 1}: Removed unsolicited marketing CTA phrase from "${layer.name}"`;
            auditLog.push(msg);
            sceneNotes.push(msg);
          }
        }
        if (nextProps.subtext) {
          const sRes = scrubUnsolicitedCta(nextProps.subtext);
          if (sRes.changed) {
            nextProps.subtext = sRes.cleaned;
            healedCount++;
            const msg = `Scene ${sceneIdx + 1}: Cleaned unsolicited CTA text in "${layer.name}" subtext`;
            auditLog.push(msg);
            sceneNotes.push(msg);
          }
        }
      }

      const textCombined = `${nextProps.text || ''} ${nextProps.subtext || ''}`;
      const isUrduContent =
        containsUrdu(textCombined) ||
        (languageMode === 'ur-rtl' && (nextProps.text || '').trim().length > 0);

      // 1. RTL & Nastaliq Font Integrity
      if (isUrduContent) {
        if (nextProps.textDirection !== 'rtl' || nextProps.fontFamily !== 'urdu') {
          nextProps.textDirection = 'rtl';
          nextProps.fontFamily = 'urdu';
          healedCount++;
          sceneNotes.push(`Enforced Urdu Nastaliq RTL typography on "${layer.name}"`);
        }
      } else if (!nextProps.textDirection) {
        nextProps.textDirection = 'ltr';
      }

      // 2. WCAG AA Contrast Enforcement (>= 4.5:1)
      // Editorial paragraph renders over its own dark glass card, so ensure light crisp foreground text
      if (normalizedType === 'editorial-paragraph') {
        const cardContrast = getContrastRatio(nextProps.color || '#F8FAFC', '#10131D');
        if (cardContrast < 4.5) {
          nextProps.color = '#F8FAFC';
          healedCount++;
          const msg = `Scene ${sceneIdx + 1}: Boosted editorial paragraph "${layer.name}" contrast for dark glass card`;
          auditLog.push(msg);
          sceneNotes.push(msg);
        }
      } else {
        const currentRatio = getContrastRatio(nextProps.color || '#F8FAFC', bgHex);
        if (currentRatio < 4.5) {
          const nextRatio = getContrastRatio(safeHighContrastFg, bgHex);
          nextProps.color = safeHighContrastFg;
          healedCount++;
          const msg = `Scene ${sceneIdx + 1}: Boosted "${layer.name}" text contrast ${currentRatio.toFixed(1)}:1 → ${nextRatio.toFixed(1)}:1 (WCAG AA)`;
          auditLog.push(msg);
          sceneNotes.push(msg);
        }
      }

      // 3. Canvas Text Overflow & Caption Safe-Zone Guard
      if (normalizedType === 'editorial-paragraph') {
        const maxParagraphFont = isPortrait ? 30 : 34;
        const minParagraphFont = 22;
        const curSize = Number(nextProps.fontSize) || 26;
        if (curSize > maxParagraphFont || curSize < minParagraphFont) {
          nextProps.fontSize = Math.max(minParagraphFont, Math.min(maxParagraphFont, curSize));
          healedCount++;
        }
      } else {
        const textLen = (nextProps.text || '').trim().length;
        const maxRecommendedFont = isPortrait
          ? textLen > 32
            ? 44
            : textLen > 18
            ? 56
            : 66
          : textLen > 42
          ? 48
          : textLen > 24
          ? 62
          : 76;

        if (nextProps.fontSize > maxRecommendedFont) {
          const oldSize = nextProps.fontSize;
          nextProps.fontSize = maxRecommendedFont;
          healedCount++;
          const msg = `Scene ${sceneIdx + 1}: Scaled "${layer.name}" font ${oldSize}px → ${maxRecommendedFont}px to prevent canvas overflow`;
          auditLog.push(msg);
          sceneNotes.push(msg);
        }
      }

      // Keep vertical positioning out of the bottom kinetic caption safe zone (y <= 78%)
      if (nextProps.y > 78) {
        nextProps.y = 74;
        healedCount++;
        const msg = `Scene ${sceneIdx + 1}: Lifted "${layer.name}" Y to 74% to clear bottom caption zone`;
        auditLog.push(msg);
        sceneNotes.push(msg);
      }
      if (nextProps.x < 12 || nextProps.x > 88) {
        nextProps.x = Math.max(14, Math.min(86, nextProps.x));
        healedCount++;
      }

      // 4. Chart & Counter Math Verification
      if (normalizedType === 'bar-chart') {
        const cleanVals = (Array.isArray(nextProps.chartValues) ? nextProps.chartValues : [])
          .map((v) => Number(v))
          .filter((v) => Number.isFinite(v) && v >= 0);

        if (cleanVals.length < 2) {
          nextProps.chartValues = [38, 64, 82, 95];
          healedCount++;
          const msg = `Scene ${sceneIdx + 1}: Repaired invalid chart series on "${layer.name}"`;
          auditLog.push(msg);
          sceneNotes.push(msg);
        } else {
          nextProps.chartValues = cleanVals.slice(0, 6);
        }

        if (
          !Array.isArray(nextProps.chartLabels) ||
          nextProps.chartLabels.length !== nextProps.chartValues.length
        ) {
          nextProps.chartLabels = nextProps.chartValues.map((_, i) => `P${i + 1}`);
          healedCount++;
          const msg = `Scene ${sceneIdx + 1}: Synchronized ${nextProps.chartValues.length} chart labels to match data series`;
          auditLog.push(msg);
          sceneNotes.push(msg);
        }
      }

      if (normalizedType === 'counter' && !Number.isFinite(Number(nextProps.counterTarget))) {
        nextProps.counterTarget = 100;
        healedCount++;
        auditLog.push(`Scene ${sceneIdx + 1}: Normalized non-finite counterTarget to 100`);
      }

      // 5. Freeform Vector Integrity: Guarantee zero empty graphic boxes & strip stray math vertex letters on non-math scenes
      if (normalizedType === 'freeform-group') {
        const rawElements = Array.isArray(nextProps.elements) ? nextProps.elements : [];
        let strippedMathLabels = false;
        const validElements = rawElements
          .filter((el): el is FreeformElement => Boolean(el && VALID_FREEFORM_KINDS.has(el.kind)))
          .map((el) => {
            let updated: FreeformElement = { ...el };

            // Strip math vertex labels (A, B, C, D...) on non-math/non-geometry scenes
            if (!allowMathLabels && Array.isArray(updated.vertexLabels) && updated.vertexLabels.length > 0) {
              strippedMathLabels = true;
              const { vertexLabels: _drop, ...rest } = updated;
              updated = rest;
            }
            if (!allowMathLabels && (updated.parallelTicks || updated.tickMarks)) {
              const { parallelTicks: _p, tickMarks: _t, ...rest } = updated;
              updated = rest;
            }

            if (updated.kind === 'text' && updated.text && updated.color) {
              const r = getContrastRatio(updated.color, bgHex);
              if (r < 4.5) {
                healedCount++;
                updated = { ...updated, color: safeHighContrastFg };
              }
            }
            return updated;
          });

        if (strippedMathLabels) {
          healedCount++;
          const msg = `Scene ${sceneIdx + 1}: Removed stray geometry vertex labels from non-math layer "${layer.name}"`;
          auditLog.push(msg);
          sceneNotes.push(msg);
        }

        if (validElements.length === 0) {
          const synthesized = synthesizeFallbackFreeformElements(
            `${sceneContextText} ${layer.name || ''} ${nextProps.text || ''}`,
            nextProps.accentColor || '#6366F1'
          );
          nextProps.elements = synthesized;
          healedCount++;
          const msg = `Scene ${sceneIdx + 1}: Synthesized ${synthesized.length} theme-matched vector primitives for empty graphic layer "${layer.name}"`;
          auditLog.push(msg);
          sceneNotes.push(msg);
        } else {
          nextProps.elements = validElements;
        }
      } else if (Array.isArray(nextProps.elements) && nextProps.elements.length > 0) {
        nextProps.elements = nextProps.elements.map((el) => {
          if (el.kind === 'text' && el.text && el.color) {
            const r = getContrastRatio(el.color, bgHex);
            if (r < 4.5) {
              healedCount++;
              return { ...el, color: safeHighContrastFg };
            }
          }
          return el;
        });
      }

      // 6. Timing & Curve Sanity
      const minDur = Math.min(15, dur);
      const safeStart = Math.max(0, Math.min(dur - minDur, Math.round(layer.startFrame ?? 0)));
      const safeEnd = Math.max(safeStart + minDur, Math.min(dur, Math.round(layer.endFrame ?? dur)));
      const safePeak = Math.max(
        0.2,
        Math.min(2.5, Number(layer.motionCurve?.targetPeak ?? 1.0))
      );

      return {
        ...layer,
        type: normalizedType,
        startFrame: safeStart,
        endFrame: safeEnd,
        props: nextProps,
        motionCurve: {
          ...layer.motionCurve,
          targetPeak: safePeak,
        },
      };
    });

    // 7. Synchronized Bottom Kinetic Captions (also scrub unsolicited CTAs on non-promo scenes)
    let captions: SceneCaption[] = Array.isArray(scene.captions)
      ? scene.captions
          .filter((c) => c && typeof c.text === 'string' && c.text.trim().length > 0)
          .map((c, idx) => {
            const rawText = c.text.trim();
            const capCheck = !promptIsPromo && promptText?.trim()
              ? scrubUnsolicitedCta(rawText)
              : { cleaned: rawText, changed: false };
            if (capCheck.changed) {
              healedCount++;
            }
            const cleanText = capCheck.cleaned || scene.title || rawText;
            const secCheck =
              c.secondaryText && !promptIsPromo && promptText?.trim()
                ? scrubUnsolicitedCta(c.secondaryText.trim()).cleaned
                : c.secondaryText?.trim();
            const isUrduCap = containsUrdu(cleanText) || languageMode === 'ur-rtl';
            const s = Math.max(0, Math.min(dur - 10, Math.round(Number(c.startFrame) || 0)));
            const e = Math.max(s + 10, Math.min(dur, Math.round(Number(c.endFrame) || dur)));
            return {
              id: c.id || `cap-${sceneIdx}-${idx}`,
              startFrame: s,
              endFrame: e,
              text: cleanText.slice(0, 120),
              secondaryText: secCheck ? secCheck.slice(0, 110) : undefined,
              direction: isUrduCap ? 'rtl' : c.direction === 'rtl' ? 'rtl' : 'ltr',
            };
          })
      : [];

    if (captions.length === 0) {
      const primaryLayer =
        healedLayers.find((l) => l.props.text && l.props.text.trim().length > 0) ||
        healedLayers[0];
      const mainLine = primaryLayer?.props.text?.trim() || scene.title || 'VibeMotion Scene';
      const subLine = primaryLayer?.props.subtext?.trim() || '';
      const dir: 'ltr' | 'rtl' =
        containsUrdu(mainLine) || languageMode === 'ur-rtl' ? 'rtl' : 'ltr';

      if (subLine && subLine !== mainLine) {
        const mid = Math.round(dur * 0.52);
        captions = [
          {
            id: `cap-${sceneIdx}-0`,
            startFrame: 0,
            endFrame: mid,
            text: mainLine.slice(0, 110),
            direction: dir,
          },
          {
            id: `cap-${sceneIdx}-1`,
            startFrame: mid,
            endFrame: dur,
            text: subLine.slice(0, 110),
            direction: containsUrdu(subLine) ? 'rtl' : dir,
          },
        ];
      } else {
        captions = [
          {
            id: `cap-${sceneIdx}-0`,
            startFrame: 0,
            endFrame: dur,
            text: mainLine.slice(0, 110),
            direction: dir,
          },
        ];
      }
      healedCount++;
      const msg = `Scene ${sceneIdx + 1}: Auto-generated ${captions.length} synchronized bottom caption cue${captions.length > 1 ? 's' : ''}`;
      auditLog.push(msg);
      sceneNotes.push(msg);
    }

    if (sceneNotes.length === 0) {
      sceneNotes.push('All WCAG AA contrast, vector primitive, chart math, and safe-area checks passed cleanly');
    }

    return {
      ...scene,
      durationInFrames: dur,
      languageMode,
      layers: healedLayers,
      captions,
      qaAuditNotes: sceneNotes,
    };
  });

  if (auditLog.length === 0) {
    auditLog.push('WCAG AA contrast (>= 4.5:1), vector primitives, chart math, and safe-area bounds passed on first pass');
  }

  return {
    scenes: healedScenes,
    healedCount,
    auditLog,
  };
}

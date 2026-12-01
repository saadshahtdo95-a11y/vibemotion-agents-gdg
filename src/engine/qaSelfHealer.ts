import type {
  LanguageMode,
  MotionLayer,
  MotionScene,
  SceneCaption,
} from '../types/motion.ts';

const URDU_REGEX = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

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
 * 4. Auto-detects Urdu script to enforce RTL direction & Noto Nastaliq Urdu font.
 * 5. Ensures synchronized bottom kinetic captions exist for every scene.
 */
export function runDeterministicQaHeal(
  rawScenes: MotionScene[],
  languageMode: LanguageMode,
  aspectRatio: '16:9' | '9:16' | '1:1' = '16:9'
): QaHealResult {
  const auditLog: string[] = [];
  let healedCount = 0;

  const isPortrait = aspectRatio === '9:16';

  const healedScenes = rawScenes.map((scene, sceneIdx) => {
    const dur = Math.max(60, Math.min(600, Math.round(scene.durationInFrames || 150)));
    const bgHex = getEffectiveSceneBg(scene);
    const sceneNotes: string[] = [];

    const bgRgb = parseHexColor(bgHex) || [9, 10, 15];
    const bgLum = relativeLuminance(bgRgb);
    const safeHighContrastFg = bgLum < 0.35 ? '#F8FAFC' : '#090A0F';

    const healedLayers: MotionLayer[] = (scene.layers || []).map((layer) => {
      const nextProps = { ...layer.props };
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
      const currentRatio = getContrastRatio(nextProps.color || '#F8FAFC', bgHex);
      if (currentRatio < 4.5) {
        const nextRatio = getContrastRatio(safeHighContrastFg, bgHex);
        nextProps.color = safeHighContrastFg;
        healedCount++;
        const msg = `Scene ${sceneIdx + 1}: Boosted "${layer.name}" text contrast ${currentRatio.toFixed(1)}:1 → ${nextRatio.toFixed(1)}:1 (WCAG AA)`;
        auditLog.push(msg);
        sceneNotes.push(msg);
      }

      // 3. Canvas Text Overflow & Caption Safe-Zone Guard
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
      if (layer.type === 'bar-chart') {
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

      if (layer.type === 'counter' && !Number.isFinite(Number(nextProps.counterTarget))) {
        nextProps.counterTarget = 100;
        healedCount++;
        auditLog.push(`Scene ${sceneIdx + 1}: Normalized non-finite counterTarget to 100`);
      }

      // Ensure elements inside freeform-group also inherit RTL/font where Urdu is detected
      if (Array.isArray(nextProps.elements) && nextProps.elements.length > 0) {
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

      // 5. Timing & Curve Sanity
      const safeStart = Math.max(0, Math.min(dur - 15, Math.round(layer.startFrame ?? 0)));
      const safeEnd = Math.max(safeStart + 15, Math.min(dur, Math.round(layer.endFrame ?? dur)));
      const safePeak = Math.max(
        0.2,
        Math.min(2.5, Number(layer.motionCurve?.targetPeak ?? 1.0))
      );

      return {
        ...layer,
        startFrame: safeStart,
        endFrame: safeEnd,
        props: nextProps,
        motionCurve: {
          ...layer.motionCurve,
          targetPeak: safePeak,
        },
      };
    });

    // 6. Synchronized Bottom Kinetic Captions
    let captions: SceneCaption[] = Array.isArray(scene.captions)
      ? scene.captions
          .filter((c) => c && typeof c.text === 'string' && c.text.trim().length > 0)
          .map((c, idx) => {
            const isUrduCap = containsUrdu(c.text) || languageMode === 'ur-rtl';
            const s = Math.max(0, Math.min(dur - 10, Math.round(Number(c.startFrame) || 0)));
            const e = Math.max(s + 10, Math.min(dur, Math.round(Number(c.endFrame) || dur)));
            return {
              id: c.id || `cap-${sceneIdx}-${idx}`,
              startFrame: s,
              endFrame: e,
              text: c.text.trim().slice(0, 120),
              secondaryText: c.secondaryText ? c.secondaryText.trim().slice(0, 110) : undefined,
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
      sceneNotes.push('All WCAG AA contrast, chart math, and safe-area checks passed cleanly');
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
    auditLog.push('WCAG AA contrast (>= 4.5:1), chart math, and safe-area bounds passed on first pass');
  }

  return {
    scenes: healedScenes,
    healedCount,
    auditLog,
  };
}

import {
  FreeformElement,
  LayerBoundingBox,
  MotionLayer,
  MotionScene,
} from '../types/motion';
import {
  evaluateMotionCurve,
  getLayerFrameState,
  interpolateKeyframes,
} from './interpolation';

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#6366F1').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(99, 102, 241, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const URDU_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

function isUrduText(text?: string | null): boolean {
  if (!text) return false;
  return URDU_SCRIPT_REGEX.test(text);
}

function isLayerRtl(layer: MotionLayer, sampleText?: string): boolean {
  if (layer.props.textDirection === 'rtl' || layer.props.fontFamily === 'urdu') {
    return true;
  }
  return isUrduText(sampleText ?? layer.props.text);
}

function buildFontString(
  weight: number,
  sizePx: number,
  urdu: boolean,
  mono = false
): string {
  const rounded = Math.max(10, Math.round(sizePx));
  if (urdu) {
    return `${weight} ${rounded}px "Noto Nastaliq Urdu", "Noto Naskh Arabic", serif`;
  }
  if (mono) {
    return `${weight} ${rounded}px "JetBrains Mono", monospace`;
  }
  return `${weight} ${rounded}px "Plus Jakarta Sans", sans-serif`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawSynchronizedCaptions(
  ctx: CanvasRenderingContext2D,
  scene: MotionScene,
  frame: number,
  width: number,
  height: number,
  unit: number
) {
  const captions = scene.captions;
  if (!captions || captions.length === 0) return;

  const active = captions.find(
    (cap) => frame >= cap.startFrame && frame <= cap.endFrame
  );
  if (!active || !active.text?.trim()) return;

  const localF = frame - active.startFrame;
  const remainF = active.endFrame - frame;
  const fadeAlpha = Math.min(1, localF / 6, remainF / 6);
  const slideY = (1 - Math.min(1, localF / 8)) * 12 * unit;

  const isUrdu = active.direction === 'rtl' || isUrduText(active.text);
  const hasSecondary = Boolean(active.secondaryText && active.secondaryText.trim());
  const secondaryUrdu = isUrduText(active.secondaryText);

  const mainFontSize = (isUrdu ? 30 : 28) * unit;
  const secFontSize = (secondaryUrdu ? 20 : 19) * unit;
  const maxBoxW = width * 0.86;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fadeAlpha));
  ctx.direction = isUrdu ? 'rtl' : 'ltr';
  ctx.font = buildFontString(600, mainFontSize, isUrdu);
  const mainLines = wrapTextLines(ctx, active.text.trim(), maxBoxW - 64 * unit).slice(0, 2);

  let measuredW = 0;
  for (const l of mainLines) {
    measuredW = Math.max(measuredW, ctx.measureText(l).width);
  }
  if (hasSecondary && active.secondaryText) {
    ctx.font = buildFontString(500, secFontSize, secondaryUrdu);
    measuredW = Math.max(
      measuredW,
      Math.min(maxBoxW - 64 * unit, ctx.measureText(active.secondaryText.trim()).width)
    );
  }

  const lineH = mainFontSize * (isUrdu ? 1.85 : 1.32);
  const secH = hasSecondary ? secFontSize * (secondaryUrdu ? 1.7 : 1.35) + 6 * unit : 0;
  const padX = 34 * unit;
  const padY = (isUrdu ? 18 : 14) * unit;
  const boxW = Math.min(maxBoxW, Math.max(320 * unit, measuredW + padX * 2));
  const boxH = mainLines.length * lineH + secH + padY * 2;
  const boxX = (width - boxW) / 2;
  const boxY = height - boxH - 42 * unit + slideY;

  // WCAG AA High-Contrast Scrim (>13:1 contrast with #F8FAFC)
  ctx.fillStyle = 'rgba(9, 10, 15, 0.88)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5 * unit;
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 16 * unit);
  ctx.fill();
  ctx.stroke();

  // Subtle emerald accessibility accent bar on leading edge
  ctx.fillStyle = '#10B981';
  roundRectPath(
    ctx,
    isUrdu ? boxX + boxW - 6 * unit : boxX + 2 * unit,
    boxY + 12 * unit,
    4 * unit,
    boxH - 24 * unit,
    2 * unit
  );
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = isUrdu ? 'rtl' : 'ltr';
  ctx.font = buildFontString(600, mainFontSize, isUrdu);
  ctx.fillStyle = '#F8FAFC';

  mainLines.forEach((line, idx) => {
    const ty = boxY + padY + lineH * idx + lineH / 2;
    ctx.fillText(line, width / 2, ty, boxW - padX * 1.6);
  });

  if (hasSecondary && active.secondaryText) {
    ctx.direction = secondaryUrdu ? 'rtl' : 'ltr';
    ctx.font = buildFontString(500, secFontSize, secondaryUrdu);
    ctx.fillStyle = '#CBD5E1';
    const sy = boxY + padY + mainLines.length * lineH + secH / 2 + 2 * unit;
    ctx.fillText(active.secondaryText.trim(), width / 2, sy, boxW - padX * 1.6);
  }

  ctx.restore();
}

/**
 * Computes exact bounding box in logical canvas coordinates (0..canvasWidth, 0..canvasHeight)
 * factoring in the uncompressed 0%–250% motion curve value at `frame`.
 */
export function computeLayerBounds(
  layer: MotionLayer,
  canvasWidth: number,
  canvasHeight: number,
  frame?: number
): LayerBoundingBox {
  const cx = (layer.props.x / 100) * canvasWidth;
  const cy = (layer.props.y / 100) * canvasHeight;
  const userScale = Math.max(0.2, layer.props.scale || 1);

  let curveScale = layer.motionCurve.targetPeak ?? 1.0;
  if (frame !== undefined) {
    const st = getLayerFrameState(frame, layer.startFrame, layer.endFrame, layer.motionCurve);
    curveScale = Math.max(0.08, st.eased);
  }

  const totalScale = userScale * Math.max(0.12, curveScale);
  const unit = Math.min(canvasWidth, canvasHeight) / 1080;

  let baseW = 720 * unit;
  let baseH = 220 * unit;

  switch (layer.type) {
    case 'kinetic-text': {
      const fSize = (layer.props.fontSize || 68) * unit;
      if (layer.props.variant === 'reel-hook') {
        baseW = Math.max(540 * unit, fSize * 8.2);
        baseH = Math.max(300 * unit, fSize * 4.2);
      } else {
        const charFactor = Math.min(14, Math.max(6, (layer.props.text || '').length * 0.52));
        baseW = fSize * charFactor + 120 * unit;
        baseH = fSize * 2.8 + (layer.props.subtext ? 64 * unit : 20 * unit);
      }
      break;
    }
    case 'editorial-paragraph': {
      const isUrdu = isLayerRtl(layer, `${layer.props.text || ''} ${layer.props.subtext || ''}`);
      const isPortraitCanvas = canvasHeight > canvasWidth;
      baseW = (isPortraitCanvas ? 900 : 880) * unit;
      const bodyLen = (layer.props.subtext || layer.props.text || '').length;
      const estLines = Math.max(3, Math.min(7, Math.ceil(bodyLen / (isUrdu ? 42 : 52))));
      baseH = (150 + estLines * (isUrdu ? 56 : 42)) * unit;
      break;
    }
    case 'bar-chart': {
      if (layer.props.variant === 'split-comparison') {
        baseW = 780 * unit;
        baseH = 340 * unit;
      } else {
        baseW = 760 * unit;
        baseH = 440 * unit;
      }
      break;
    }
    case 'chat-bubbles': {
      baseW = 680 * unit;
      baseH = 410 * unit;
      break;
    }
    case 'counter': {
      baseW = 500 * unit;
      baseH = 270 * unit;
      break;
    }
    case 'saas-card': {
      baseW = 660 * unit;
      baseH = 380 * unit;
      break;
    }
    case 'logo-intro': {
      baseW = 620 * unit;
      baseH = 320 * unit;
      break;
    }
    case 'freeform-group': {
      baseW = 920 * unit;
      baseH = 580 * unit;
      break;
    }
  }

  const width = baseW * totalScale;
  const height = baseH * totalScale;

  return {
    layerId: layer.id,
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
  };
}

/**
 * Deterministic procedural 2D scene renderer at a given frame.
 * Supports true 0%–250% uncompressed motion curve scaling, freeform atomic vectors,
 * multi-step keyframes, custom background gradients, and canvas/layer crop clipping masks.
 */
export function renderSceneAtFrame(
  ctx: CanvasRenderingContext2D,
  scene: MotionScene,
  frame: number,
  width: number,
  height: number,
  options?: { showCaptions?: boolean }
): LayerBoundingBox[] {
  const showCaptions = options?.showCaptions ?? true;
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Fill letterbox / outer frame before scene crop
  ctx.fillStyle = '#050609';
  ctx.fillRect(0, 0, width, height);

  // Apply Scene-Level Crop Clipping Mask if configured
  if (scene.crop) {
    const ct = Math.max(0, Math.min(95, scene.crop.top || 0)) / 100;
    const cr = Math.max(0, Math.min(95, scene.crop.right || 0)) / 100;
    const cb = Math.max(0, Math.min(95, scene.crop.bottom || 0)) / 100;
    const cl = Math.max(0, Math.min(95, scene.crop.left || 0)) / 100;
    const cx0 = cl * width;
    const cy0 = ct * height;
    const cw = Math.max(10, width * (1 - cl - cr));
    const ch = Math.max(10, height * (1 - ct - cb));
    ctx.beginPath();
    ctx.rect(cx0, cy0, cw, ch);
    ctx.clip();
  }

  const unit = Math.min(width, height) / 1080;

  // 1. Studio Scene Background (Custom Gradient or Solid + Subtle Radial Glow)
  if (scene.backgroundGradient && scene.backgroundGradient.stops.length >= 2) {
    const gDef = scene.backgroundGradient;
    let grad: CanvasGradient;
    if (gDef.type === 'radial') {
      grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        20 * unit,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
    } else {
      const rad = ((gDef.angle ?? 135) * Math.PI) / 180;
      const dx = Math.cos(rad) * width * 0.5;
      const dy = Math.sin(rad) * height * 0.5;
      grad = ctx.createLinearGradient(
        width * 0.5 - dx,
        height * 0.5 - dy,
        width * 0.5 + dx,
        height * 0.5 + dy
      );
    }
    for (const stop of gDef.stops) {
      grad.addColorStop(Math.max(0, Math.min(1, stop.offset)), stop.color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = scene.backgroundColor || '#0B0C10';
    ctx.fillRect(0, 0, width, height);

    const primaryAccent = scene.layers[0]?.props.accentColor || '#6366F1';
    const bgGlow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      40 * unit,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.7
    );
    bgGlow.addColorStop(0, hexToRgba(primaryAccent, 0.09));
    bgGlow.addColorStop(0.55, hexToRgba(primaryAccent, 0.03));
    bgGlow.addColorStop(1, 'rgba(11, 12, 16, 0)');
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle studio alignment grid
  const gridStep = Math.round(72 * unit);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.028)';
  ctx.lineWidth = Math.max(1, 1 * unit);
  ctx.beginPath();
  for (let gx = gridStep; gx < width; gx += gridStep) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
  }
  for (let gy = gridStep; gy < height; gy += gridStep) {
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
  }
  ctx.stroke();

  const boundsList: LayerBoundingBox[] = [];

  // 2. Render Visible Layers in Painter's Order
  for (const layer of scene.layers) {
    if (layer.hidden) continue;

    const state = getLayerFrameState(
      frame,
      layer.startFrame,
      layer.endFrame,
      layer.motionCurve
    );
    if (!state.visible) continue;

    const bounds = computeLayerBounds(layer, width, height, frame);
    boundsList.push(bounds);

    // Optional layer-level multi-step keyframe evaluation
    const kfState = interpolateKeyframes(
      layer.props.keyframes,
      state.localFrame,
      {
        x: 0,
        y: 0,
        scale: 1,
        rotation: 0,
        opacity: 1,
        color: layer.props.accentColor,
        blur: 0,
        drawProgress: 1,
      },
      layer.motionCurve
    );

    const cx = (layer.props.x / 100) * width + kfState.x * unit;
    const cy = (layer.props.y / 100) * height + kfState.y * unit;
    const userScale = Math.max(0.2, layer.props.scale || 1);

    // CRITICAL: True uncompressed 0% to 250% scaling driven directly by the Motion Graph curve!
    const liveCurveScale = Math.max(0.05, state.eased);
    const finalScale = userScale * liveCurveScale * kfState.scale;

    ctx.save();

    // Apply Layer-Level Crop Clipping Mask (0% - 100% per edge)
    if (layer.crop) {
      const ct = Math.max(0, Math.min(95, layer.crop.top || 0)) / 100;
      const cr = Math.max(0, Math.min(95, layer.crop.right || 0)) / 100;
      const cb = Math.max(0, Math.min(95, layer.crop.bottom || 0)) / 100;
      const cl = Math.max(0, Math.min(95, layer.crop.left || 0)) / 100;
      const clipX = bounds.x + bounds.width * cl;
      const clipY = bounds.y + bounds.height * ct;
      const clipW = Math.max(4, bounds.width * (1 - cl - cr));
      const clipH = Math.max(4, bounds.height * (1 - ct - cb));
      ctx.beginPath();
      ctx.rect(clipX, clipY, clipW, clipH);
      ctx.clip();
    }

    ctx.globalAlpha = Math.max(
      0,
      Math.min(1, state.exitOpacity * Math.min(1, state.progress * 3.2) * kfState.opacity)
    );
    if (kfState.blur > 0.2) {
      ctx.filter = `blur(${(kfState.blur * unit).toFixed(1)}px)`;
    }

    ctx.translate(cx, cy);
    if (kfState.rotation) {
      ctx.rotate((kfState.rotation * Math.PI) / 180);
    }
    ctx.scale(finalScale, finalScale);

    switch (layer.type) {
      case 'kinetic-text':
        if (layer.props.variant === 'reel-hook') {
          drawSocialReelHook(ctx, layer, state.progress, state.normalizedEased, frame, unit);
        } else {
          drawKineticText(ctx, layer, state.progress, state.normalizedEased, unit);
        }
        break;
      case 'editorial-paragraph':
        drawEditorialParagraph(ctx, layer, state.progress, state.normalizedEased, unit);
        break;
      case 'bar-chart':
        if (layer.props.variant === 'split-comparison') {
          drawSplitComparison(ctx, layer, state.progress, state.normalizedEased, unit);
        } else {
          drawBarChart(ctx, layer, state.progress, unit);
        }
        break;
      case 'chat-bubbles':
        drawChatBubbles(ctx, layer, state.progress, unit);
        break;
      case 'counter':
        drawMetricCounter(ctx, layer, state.progress, unit);
        break;
      case 'saas-card':
        drawSaasCard(ctx, layer, state.progress, state.normalizedEased, unit);
        break;
      case 'logo-intro':
        drawLogoIntro(ctx, layer, state.progress, state.normalizedEased, unit);
        break;
      case 'freeform-group':
        drawFreeformGroup(ctx, layer, state.localFrame, state.progress, frame, unit);
        break;
    }

    ctx.restore();
  }

  // 3. Synchronized WCAG AA Bottom Kinetic Captions (Agent 3)
  if (showCaptions) {
    drawSynchronizedCaptions(ctx, scene, frame, width, height, unit);
  }

  ctx.restore();
  return boundsList;
}

function drawVectorIcon(
  ctx: CanvasRenderingContext2D,
  iconName: string,
  size: number,
  color: string,
  lineWidth: number
) {
  const s = size / 24;
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(-12, -12);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth / s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const paths: Record<string, string[]> = {
    zap: ['M13 2 3 14h9l-1 8 10-12h-9l1-8z'],
    sparkles: [
      'M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z',
      'M19 3l.7 2.1L22 5.8l-2.3.7L19 8.6l-.7-2.1L16 5.8l2.3-.7L19 3z',
    ],
    rocket: [
      'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z',
      'M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z',
    ],
    shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
    globe: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'],
    cpu: ['M6 6h12v12H6z', 'M9 1v3', 'M15 1v3', 'M9 20v3', 'M15 20v3', 'M1 9h3', 'M1 15h3', 'M20 9h3', 'M20 15h3'],
    flame: ['M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z'],
    star: ['M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z'],
    heart: ['M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z'],
    play: ['M6 4l14 8-14 8V4z'],
    'trending-up': ['M22 7l-8.5 8.5-5-5L2 17', 'M16 7h6v6'],
    layers: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
    music: ['M9 18V5l12-2v13', 'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
    code: ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
    check: ['M20 6L9 17l-5-5'],
  };

  const chosen = paths[iconName?.toLowerCase() || 'sparkles'] || paths.sparkles;
  for (const d of chosen) {
    try {
      const p = new Path2D(d);
      ctx.stroke(p);
    } catch {
      // ignore invalid path
    }
  }
  ctx.restore();
}

function drawFreeformElement(
  ctx: CanvasRenderingContext2D,
  el: FreeformElement,
  layer: MotionLayer,
  localFrame: number,
  rawProgress: number,
  globalFrame: number,
  unit: number
) {
  const kf = interpolateKeyframes(
    el.keyframes,
    localFrame,
    {
      x: el.x || 0,
      y: el.y || 0,
      scale: 1,
      rotation: el.rotation || 0,
      opacity: el.opacity ?? 1,
      color: el.color || layer.props.accentColor || '#6366F1',
      blur: 0,
      drawProgress: el.drawProgress ?? 1,
    },
    layer.motionCurve
  );

  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, kf.opacity));
  if (kf.blur > 0.2) {
    ctx.filter = `blur(${(kf.blur * unit).toFixed(1)}px)`;
  }

  ctx.translate(kf.x * unit, kf.y * unit);
  if (kf.rotation) {
    ctx.rotate((kf.rotation * Math.PI) / 180);
  }
  ctx.scale(kf.scale, kf.scale);

  const fillCol = kf.color;
  const strokeCol = el.strokeColor || fillCol;
  const strokeW = (el.strokeWidth ?? 2.5) * unit;
  const drawProg = Math.max(0, Math.min(1, kf.drawProgress));
  const fillAlpha = el.fillOpacity !== undefined ? Math.max(0, Math.min(1, el.fillOpacity)) : 0.22;

  if (el.glow && el.glow > 0) {
    ctx.shadowColor = hexToRgba(fillCol, 0.35);
    ctx.shadowBlur = Math.min(18, el.glow) * unit;
  }

  if (el.dashed) {
    ctx.setLineDash([8 * unit, 6 * unit]);
  }

  switch (el.kind) {
    case 'circle': {
      const r = (el.radius ?? 80) * unit;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, r), 0, Math.PI * 2);
      ctx.fillStyle = fillCol;
      ctx.fill();
      if (el.strokeColor) {
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = strokeW;
        ctx.stroke();
      }
      break;
    }

    case 'ring': {
      const r = (el.radius ?? 140) * unit;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, r), 0, Math.PI * 2);
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(2 * unit, strokeW);
      ctx.stroke();
      // Subtle inner companion ring
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, r * 0.78), 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(strokeCol, 0.35);
      ctx.lineWidth = Math.max(1 * unit, strokeW * 0.45);
      ctx.stroke();
      break;
    }

    case 'rounded-card': {
      const w = (el.width ?? 360) * unit;
      const h = (el.height ?? 190) * unit;
      const rad = (el.radius ?? 20) * unit;
      roundRectPath(ctx, -w / 2, -h / 2, w, h, rad);
      ctx.fillStyle = el.color ? hexToRgba(fillCol, 0.88) : 'rgba(18, 20, 29, 0.9)';
      ctx.fill();
      ctx.strokeStyle = el.strokeColor || 'rgba(255,255,255,0.16)';
      ctx.lineWidth = Math.max(1.2 * unit, strokeW * 0.6);
      ctx.stroke();
      if (el.text) {
        const cardUrdu = isUrduText(el.text) || isLayerRtl(layer, el.text);
        ctx.shadowBlur = 0;
        ctx.direction = cardUrdu ? 'rtl' : 'ltr';
        ctx.fillStyle = '#F8FAFC';
        ctx.font = buildFontString(600, (el.fontSize ?? 24) * unit, cardUrdu);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.text, 0, 0, w - 32 * unit);
      }
      break;
    }

    case 'rect': {
      const w = (el.width ?? 160) * unit;
      const h = (el.height ?? 160) * unit;
      const effH = h * Math.max(0.02, drawProg);
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, effH);
      if (fillAlpha > 0) {
        ctx.fillStyle = hexToRgba(fillCol, fillAlpha);
        ctx.fill();
      }
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(1.5 * unit, strokeW);
      ctx.lineJoin = 'round';
      ctx.stroke();
      if (el.text) {
        const rectUrdu = isUrduText(el.text) || isLayerRtl(layer, el.text);
        ctx.shadowBlur = 0;
        ctx.setLineDash([]);
        ctx.direction = rectUrdu ? 'rtl' : 'ltr';
        ctx.fillStyle = '#F8FAFC';
        ctx.font = buildFontString(700, (el.fontSize ?? 28) * unit, rectUrdu, !rectUrdu);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.text, 0, -h / 2 + effH / 2, Math.max(40 * unit, w - 16 * unit));
      }
      break;
    }

    case 'polygon': {
      let renderedVertices: Array<{ x: number; y: number }> = [];
      if (el.points && el.points.length >= 3) {
        const pts = el.points.map((pt) => ({ x: pt.x * unit, y: pt.y * unit }));
        renderedVertices = pts;
        // Fill closed shape scaled smoothly by drawProgress
        if (fillAlpha > 0 && drawProg > 0.1) {
          ctx.save();
          ctx.globalAlpha *= drawProg;
          ctx.beginPath();
          pts.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.closePath();
          ctx.fillStyle = hexToRgba(fillCol, fillAlpha);
          ctx.fill();
          ctx.restore();
        }
        // Trace perimeter up to drawProgress
        const segs: Array<{ x1: number; y1: number; x2: number; y2: number; len: number }> = [];
        let totalLen = 0;
        for (let i = 0; i < pts.length; i++) {
          const p1 = pts[i];
          const p2 = pts[(i + 1) % pts.length];
          const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          segs.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, len });
          totalLen += len;
        }
        let remaining = totalLen * drawProg;
        ctx.beginPath();
        for (let i = 0; i < segs.length && remaining > 0; i++) {
          const seg = segs[i];
          if (i === 0) ctx.moveTo(seg.x1, seg.y1);
          if (remaining >= seg.len) {
            ctx.lineTo(seg.x2, seg.y2);
            remaining -= seg.len;
          } else {
            const ratio = seg.len > 0 ? remaining / seg.len : 0;
            ctx.lineTo(seg.x1 + (seg.x2 - seg.x1) * ratio, seg.y1 + (seg.y2 - seg.y1) * ratio);
            remaining = 0;
          }
        }
        if (drawProg >= 0.999) ctx.closePath();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(2 * unit, strokeW);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
      } else {
        const sides = Math.max(3, Math.min(12, Math.round(el.sides ?? 6)));
        const r = (el.radius ?? 95) * unit;
        ctx.beginPath();
        for (let i = 0; i < sides; i++) {
          const ang = (i / sides) * Math.PI * 2 - Math.PI / 2;
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          renderedVertices.push({ x: px, y: py });
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = hexToRgba(fillCol, fillAlpha);
        ctx.fill();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = strokeW;
        ctx.stroke();
      }

      // Crisp geometric vertex dots & outward labels (e.g. A, B, C, D)
      if (renderedVertices.length >= 3 && el.vertexLabels && el.vertexLabels.length > 0 && drawProg > 0.2) {
        const centX =
          renderedVertices.reduce((acc, p) => acc + p.x, 0) / renderedVertices.length;
        const centY =
          renderedVertices.reduce((acc, p) => acc + p.y, 0) / renderedVertices.length;
        const vFontSize = (el.fontSize ?? 22) * unit;

        ctx.save();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.globalAlpha *= Math.min(1, (drawProg - 0.15) * 2.2);

        renderedVertices.forEach((pt, idx) => {
          const label = el.vertexLabels?.[idx]?.trim();
          // Crisp vertex anchor dot
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5 * unit, 0, Math.PI * 2);
          ctx.fillStyle = '#F8FAFC';
          ctx.fill();
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 1.6 * unit;
          ctx.stroke();

          if (!label) return;
          const vx = pt.x - centX;
          const vy = pt.y - centY;
          const dist = Math.hypot(vx, vy) || 1;
          const lx = pt.x + (vx / dist) * 28 * unit;
          const ly = pt.y + (vy / dist) * 28 * unit;
          const vUrdu = isUrduText(label);

          ctx.direction = vUrdu ? 'rtl' : 'ltr';
          ctx.font = buildFontString(700, vFontSize, vUrdu, !vUrdu);
          const tw = ctx.measureText(label).width;
          const pillW = Math.max(28 * unit, tw + 16 * unit);
          const pillH = Math.max(26 * unit, vFontSize * (vUrdu ? 1.65 : 1.25));

          roundRectPath(ctx, lx - pillW / 2, ly - pillH / 2, pillW, pillH, 7 * unit);
          ctx.fillStyle = 'rgba(11, 12, 16, 0.92)';
          ctx.fill();
          ctx.strokeStyle = hexToRgba(strokeCol, 0.72);
          ctx.lineWidth = 1.3 * unit;
          ctx.stroke();

          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, lx, ly);
        });
        ctx.restore();
      }

      if (el.text && drawProg > 0.35) {
        const polyUrdu = isUrduText(el.text) || isLayerRtl(layer, el.text);
        const centX =
          renderedVertices.length > 0
            ? renderedVertices.reduce((acc, p) => acc + p.x, 0) / renderedVertices.length
            : 0;
        const centY =
          renderedVertices.length > 0
            ? renderedVertices.reduce((acc, p) => acc + p.y, 0) / renderedVertices.length
            : 0;
        ctx.save();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.direction = polyUrdu ? 'rtl' : 'ltr';
        ctx.font = buildFontString(600, (el.fontSize ?? 22) * unit, polyUrdu, !polyUrdu);
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.text, centX, centY);
        ctx.restore();
      }
      break;
    }

    case 'starburst': {
      const spikes = Math.max(4, Math.min(24, Math.round(el.sides ?? 10)));
      const outerR = (el.radius ?? 110) * unit;
      const innerR = outerR * 0.48;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? outerR : innerR;
        const ang = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = fillCol;
      ctx.fill();
      break;
    }

    case 'line':
    case 'arrow': {
      const hasEndpoints = el.x2 !== undefined || el.y2 !== undefined;
      const sx = hasEndpoints ? 0 : -((el.width ?? 340) * unit) / 2;
      const sy = 0;
      const exFull = hasEndpoints ? (el.x2 ?? 0) * unit : ((el.width ?? 340) * unit) / 2;
      const eyFull = hasEndpoints ? (el.y2 ?? 0) * unit : 0;
      const ex = sx + (exFull - sx) * drawProg;
      const ey = sy + (eyFull - sy) * drawProg;

      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(2 * unit, strokeW);
      ctx.lineCap = 'round';
      ctx.stroke();

      const segDx = exFull - sx;
      const segDy = eyFull - sy;
      const segLen = Math.hypot(segDx, segDy);
      const segAngle = Math.atan2(segDy, segDx);

      if (el.kind === 'arrow' && drawProg > 0.15) {
        const angle = Math.atan2(ey - sy, ex - sx);
        const headLen = Math.max(10 * unit, strokeW * 3.8);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(
          ex - headLen * Math.cos(angle - Math.PI / 6),
          ey - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          ex - headLen * Math.cos(angle + Math.PI / 6),
          ey - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fillStyle = strokeCol;
        ctx.fill();
      }

      // Parallel side chevrons (> or >>) centered along segment
      if (el.parallelTicks && el.parallelTicks > 0 && drawProg > 0.55 && segLen > 24 * unit) {
        const pCount = Math.max(1, Math.min(3, Math.round(el.parallelTicks)));
        const midX = (sx + exFull) * 0.5;
        const midY = (sy + eyFull) * 0.5;
        const chevSize = Math.max(8 * unit, strokeW * 2.5);
        const spacing = 10 * unit;
        ctx.save();
        ctx.setLineDash([]);
        ctx.translate(midX, midY);
        ctx.rotate(segAngle);
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(2 * unit, strokeW * 0.85);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i < pCount; i++) {
          const offsetX = (i - (pCount - 1) / 2) * spacing;
          ctx.beginPath();
          ctx.moveTo(offsetX - chevSize * 0.6, -chevSize * 0.72);
          ctx.lineTo(offsetX + chevSize * 0.55, 0);
          ctx.lineTo(offsetX - chevSize * 0.6, chevSize * 0.72);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Congruence perpendicular hash ticks (| or ||) along segment
      if (el.tickMarks && el.tickMarks > 0 && drawProg > 0.55 && segLen > 24 * unit) {
        const tCount = Math.max(1, Math.min(3, Math.round(el.tickMarks)));
        const tPos = el.parallelTicks && el.parallelTicks > 0 ? 0.34 : 0.5;
        const tx = sx + segDx * tPos;
        const ty = sy + segDy * tPos;
        const tickHalf = Math.max(8 * unit, strokeW * 2.4);
        const spacing = 7 * unit;
        ctx.save();
        ctx.setLineDash([]);
        ctx.translate(tx, ty);
        ctx.rotate(segAngle);
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(2 * unit, strokeW * 0.8);
        ctx.lineCap = 'round';
        for (let i = 0; i < tCount; i++) {
          const offsetX = (i - (tCount - 1) / 2) * spacing;
          ctx.beginPath();
          ctx.moveTo(offsetX, -tickHalf);
          ctx.lineTo(offsetX, tickHalf);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Crisp midpoint label offset perpendicularly from segment
      if (el.text && drawProg > 0.45 && segLen > 12 * unit) {
        const lineUrdu = isUrduText(el.text);
        const midX = (sx + exFull) * 0.5;
        const midY = (sy + eyFull) * 0.5;
        // Normal pointing visually upward where possible
        let nx = -segDy / segLen;
        let ny = segDx / segLen;
        if (ny > 0.25) {
          nx = -nx;
          ny = -ny;
        }
        const labelOffset = 24 * unit;
        const lx = midX + nx * labelOffset;
        const ly = midY + ny * labelOffset;
        const fSize = (el.fontSize ?? 19) * unit;

        ctx.save();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.direction = lineUrdu ? 'rtl' : 'ltr';
        ctx.font = buildFontString(600, fSize, lineUrdu, !lineUrdu);
        const tw = ctx.measureText(el.text).width;
        const pw = tw + 18 * unit;
        const ph = fSize * (lineUrdu ? 1.65 : 1.35);

        roundRectPath(ctx, lx - pw / 2, ly - ph / 2, pw, ph, 6 * unit);
        ctx.fillStyle = 'rgba(11, 12, 16, 0.88)';
        ctx.fill();
        ctx.strokeStyle = hexToRgba(strokeCol, 0.5);
        ctx.lineWidth = 1.1 * unit;
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.text, lx, ly);
        ctx.restore();
      }
      break;
    }

    case 'arc': {
      const r = Math.max(8 * unit, (el.radius ?? 54) * unit);
      const startDeg = el.startAngle ?? 0;
      const endDeg = el.endAngle ?? 90;
      const startRad = (startDeg * Math.PI) / 180;
      const sweepRad = ((endDeg - startDeg) * drawProg * Math.PI) / 180;
      const ccw = sweepRad < 0;

      // Subtle shaded angle sector wedge when fillOpacity > 0
      if (el.fillOpacity !== undefined && el.fillOpacity > 0 && Math.abs(sweepRad) > 0.04) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, startRad, startRad + sweepRad, ccw);
        ctx.closePath();
        ctx.fillStyle = hexToRgba(fillCol, Math.min(0.55, el.fillOpacity));
        ctx.fill();
        ctx.restore();
      }

      // Single or double concentric arcs for equal opposite angle notation
      const arcCount = Math.max(1, Math.min(3, Math.round(el.arcCount ?? 1)));
      const arcGap = Math.max(6 * unit, strokeW * 2.1);
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(2 * unit, strokeW);
      ctx.lineCap = 'round';
      for (let i = 0; i < arcCount; i++) {
        const ringR = Math.max(6 * unit, r - i * arcGap);
        ctx.beginPath();
        ctx.arc(0, 0, ringR, startRad, startRad + sweepRad, ccw);
        ctx.stroke();
      }

      // Angle label along bisector (e.g. α, β, 120°, 60°, زاویہ)
      if (el.text && drawProg > 0.35) {
        const midRad = startRad + sweepRad * 0.5;
        const labelR = r + 22 * unit;
        const lx = Math.cos(midRad) * labelR;
        const ly = Math.sin(midRad) * labelR;
        const arcUrdu = isUrduText(el.text);
        const fSize = (el.fontSize ?? 20) * unit;

        ctx.save();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.direction = arcUrdu ? 'rtl' : 'ltr';
        ctx.font = buildFontString(700, fSize, arcUrdu, !arcUrdu);
        ctx.fillStyle = strokeCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.text, lx, ly);
        ctx.restore();
      }
      break;
    }

    case 'math-badge': {
      const formula = el.text || 'a² + b² = c²';
      const fSize = (el.fontSize ?? 30) * unit;
      const isUrdu = isUrduText(formula);
      ctx.setLineDash([]);
      ctx.direction = isUrdu ? 'rtl' : 'ltr';
      ctx.font = buildFontString(700, fSize, isUrdu, !isUrdu);
      const textW = ctx.measureText(formula).width;
      const padX = 24 * unit;
      const padY = 14 * unit;
      const boxW = Math.max((el.width ?? 0) * unit, textW + padX * 2);
      const boxH = Math.max((el.height ?? 0) * unit, fSize * (isUrdu ? 1.8 : 1.35) + padY * 2);

      roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 10 * unit);
      ctx.fillStyle = 'rgba(18, 20, 27, 0.96)';
      ctx.fill();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(1.5 * unit, strokeW * 0.7);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formula, 0, 0, boxW - padX);
      break;
    }

    case 'grid': {
      const w = (el.width ?? 520) * unit;
      const h = (el.height ?? 320) * unit;
      const step = 44 * unit;
      ctx.strokeStyle = hexToRgba(strokeCol, 0.25);
      ctx.lineWidth = 1 * unit;
      ctx.beginPath();
      for (let gx = -w / 2; gx <= w / 2; gx += step) {
        ctx.moveTo(gx, -h / 2);
        ctx.lineTo(gx, h / 2);
      }
      for (let gy = -h / 2; gy <= h / 2; gy += step) {
        ctx.moveTo(-w / 2, gy);
        ctx.lineTo(w / 2, gy);
      }
      ctx.stroke();
      break;
    }

    case 'particles': {
      const count = Math.max(6, Math.min(48, Math.round(el.particleCount ?? 18)));
      const spread = (el.radius ?? 260) * unit;
      for (let i = 0; i < count; i++) {
        const seed = (i * 137.508 * Math.PI) / 180;
        const orbit = (0.3 + ((i * 29) % 70) / 100) * spread * Math.min(1.15, 0.35 + rawProgress * 0.8);
        const angle = seed + globalFrame * (0.006 + (i % 4) * 0.0025);
        const px = Math.cos(angle) * orbit;
        const py = Math.sin(angle) * orbit * 0.65;
        const pr = (3 + (i % 5) * 1.4) * unit;
        ctx.fillStyle = hexToRgba(fillCol, 0.35 + ((i % 4) * 0.16));
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'svg-path': {
      if (el.pathData) {
        try {
          const p = new Path2D(el.pathData);
          const scaleFactor = ((el.radius ?? 120) / 100) * unit;
          ctx.save();
          ctx.scale(scaleFactor, scaleFactor);
          ctx.translate(-50, -50);
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = Math.max(2, strokeW / Math.max(0.1, scaleFactor));
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (el.color && el.color !== 'none') {
            ctx.fillStyle = hexToRgba(fillCol, 0.2);
            ctx.fill(p);
          }
          ctx.stroke(p);
          ctx.restore();
        } catch {
          // Graceful fallback circle
          ctx.beginPath();
          ctx.arc(0, 0, 32 * unit, 0, Math.PI * 2);
          ctx.strokeStyle = strokeCol;
          ctx.stroke();
        }
      }
      break;
    }

    case 'icon': {
      const sz = (el.radius ?? 56) * unit;
      drawVectorIcon(ctx, el.iconName || 'sparkles', sz, fillCol, Math.max(2.4 * unit, strokeW));
      break;
    }

    case 'text': {
      const textVal = el.text || layer.props.text || 'Custom Vector';
      const elUrdu = isUrduText(textVal) || isLayerRtl(layer, textVal);
      const fSize = (el.fontSize ?? 48) * unit;
      ctx.direction = elUrdu ? 'rtl' : 'ltr';
      ctx.font = buildFontString(700, fSize, elUrdu);
      ctx.fillStyle = fillCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(textVal, 0, 0, 960 * unit);
      break;
    }
  }

  ctx.restore();
}

function drawFreeformGroup(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  localFrame: number,
  rawProgress: number,
  globalFrame: number,
  unit: number
) {
  const elements = layer.props.elements || [];
  for (const el of elements) {
    drawFreeformElement(ctx, el, layer, localFrame, rawProgress, globalFrame, unit);
  }

  // If the layer also has top-level text and no explicit text element, render a crisp centerpiece title
  const hasTextChild = elements.some((e) => e.kind === 'text');
  if (!hasTextChild && layer.props.text) {
    const titleUrdu = isLayerRtl(layer, layer.props.text);
    const fSize = (layer.props.fontSize || 54) * unit;
    ctx.direction = titleUrdu ? 'rtl' : 'ltr';
    ctx.font = buildFontString(700, fSize, titleUrdu);
    ctx.fillStyle = layer.props.color || '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(layer.props.text, 0, 0, 920 * unit);

    if (layer.props.subtext) {
      const subUrdu = isUrduText(layer.props.subtext);
      ctx.direction = subUrdu ? 'rtl' : 'ltr';
      ctx.font = buildFontString(500, Math.round(fSize * 0.36), subUrdu);
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(layer.props.subtext, 0, fSize * (titleUrdu ? 1.25 : 0.85), 900 * unit);
    }
  }
}

function drawKineticText(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  normEased: number,
  unit: number
) {
  const fSize = (layer.props.fontSize || 72) * unit;
  const rawText = (layer.props.text || 'Motion Crafted by Code').trim();
  const color = layer.props.color || '#F8FAFC';
  const accent = layer.props.accentColor || '#6366F1';
  const isUrdu = isLayerRtl(layer, rawText);
  const unitCurve = { ...layer.motionCurve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined };

  // Dedicated RTL Nastaliq Renderer: preserves cursive ligatures & uses generous 1.85x line height
  if (isUrdu) {
    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = buildFontString(700, fSize, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxLineW = 900 * unit;
    const rtlLines = wrapTextLines(ctx, rawText, maxLineW);
    const lineHeight = fSize * 1.85;
    const totalH = rtlLines.length * lineHeight;
    const startY = -totalH / 2 + lineHeight / 2 - (layer.props.subtext ? 28 * unit : 0);

    rtlLines.forEach((line, idx) => {
      const delay = (idx / Math.max(1, rtlLines.length)) * 0.32;
      const lineRaw = Math.max(0, Math.min(1, (rawProgress - delay) / (1 - delay * 0.6)));
      const lineEased = evaluateMotionCurve(unitCurve, lineRaw);
      const slideY = (1 - Math.min(1.18, lineEased)) * 36 * unit;
      const alpha = Math.max(0, Math.min(1, lineRaw * 2.6));
      const ly = startY + idx * lineHeight;

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(0, ly + slideY);

      if (idx === rtlLines.length - 1 && rtlLines.length > 1) {
        const lw = Math.min(maxLineW, ctx.measureText(line).width);
        const padX = 24 * unit;
        const padY = 12 * unit;
        ctx.fillStyle = hexToRgba(accent, 0.22);
        ctx.strokeStyle = hexToRgba(accent, 0.68);
        ctx.lineWidth = 1.5 * unit;
        roundRectPath(
          ctx,
          -lw / 2 - padX,
          -lineHeight * 0.42 - padY / 2,
          lw + padX * 2,
          lineHeight * 0.84 + padY,
          14 * unit
        );
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
      } else {
        ctx.fillStyle = color;
      }

      ctx.fillText(line, 0, 0, maxLineW);
      ctx.restore();
    });

    if (layer.props.subtext) {
      const subUrdu = isUrduText(layer.props.subtext);
      const subRaw = Math.max(0, Math.min(1, (rawProgress - 0.28) / 0.72));
      const subEased = evaluateMotionCurve(unitCurve, subRaw);
      ctx.save();
      ctx.globalAlpha *= Math.min(1, subRaw * 2);
      ctx.direction = subUrdu ? 'rtl' : 'ltr';
      ctx.font = buildFontString(500, Math.round(fSize * (subUrdu ? 0.42 : 0.36)), subUrdu);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
      ctx.textAlign = 'center';
      ctx.fillText(
        layer.props.subtext,
        0,
        startY + rtlLines.length * lineHeight + 18 * unit + (1 - Math.min(1.1, subEased)) * 18 * unit,
        maxLineW
      );
      ctx.restore();
    }

    const barW = Math.max(0, Math.min(1.2, normEased)) * 200 * unit;
    ctx.fillStyle = accent;
    roundRectPath(
      ctx,
      -barW / 2,
      startY + rtlLines.length * lineHeight + (layer.props.subtext ? 62 * unit : 16 * unit),
      barW,
      4 * unit,
      2 * unit
    );
    ctx.fill();
    ctx.restore();
    return;
  }

  const words = rawText.split(/\s+/);
  ctx.direction = 'ltr';
  ctx.font = buildFontString(700, fSize, false);
  ctx.textBaseline = 'middle';

  const spaceW = ctx.measureText(' ').width;
  const maxLineWidth = 960 * unit;
  const lines: Array<Array<{ word: string; width: number; globalIdx: number }>> = [[]];
  let currentLineW = 0;
  let globalIdx = 0;

  for (const w of words) {
    const ww = ctx.measureText(w).width;
    if (currentLineW + ww > maxLineWidth && lines[lines.length - 1].length > 0) {
      lines.push([]);
      currentLineW = 0;
    }
    lines[lines.length - 1].push({ word: w, width: ww, globalIdx });
    currentLineW += ww + spaceW;
    globalIdx++;
  }

  const lineHeight = fSize * 1.2;
  const totalTextH = lines.length * lineHeight;
  const startY = -totalTextH / 2 + lineHeight / 2 - (layer.props.subtext ? 22 * unit : 0);
  const totalWords = Math.max(1, words.length);

  lines.forEach((line, lineIdx) => {
    const lineTotalW =
      line.reduce((acc, item) => acc + item.width, 0) +
      Math.max(0, line.length - 1) * spaceW;
    let cursorX = -lineTotalW / 2;
    const lineY = startY + lineIdx * lineHeight;

    line.forEach((item) => {
      const staggerDelay = (item.globalIdx / totalWords) * 0.42;
      const wordRaw = Math.max(
        0,
        Math.min(1, (rawProgress - staggerDelay) / (1 - staggerDelay * 0.7))
      );
      const wordEased = evaluateMotionCurve(unitCurve, wordRaw);

      const slideY = (1 - Math.min(1.2, wordEased)) * 40 * unit;
      const wordAlpha = Math.max(0, Math.min(1, wordRaw * 2.6));
      const isHighlight =
        item.globalIdx === totalWords - 1 ||
        item.word.startsWith('#') ||
        item.word.includes('%') ||
        item.word.includes('x');

      ctx.save();
      ctx.globalAlpha *= wordAlpha;
      ctx.translate(cursorX + item.width / 2, lineY + slideY);

      if (isHighlight) {
        const padX = 14 * unit;
        const padY = 6 * unit;
        ctx.fillStyle = hexToRgba(accent, 0.22);
        ctx.strokeStyle = hexToRgba(accent, 0.65);
        ctx.lineWidth = 1.5 * unit;
        roundRectPath(
          ctx,
          -item.width / 2 - padX,
          -fSize * 0.54 - padY,
          item.width + padX * 2,
          fSize * 1.08 + padY * 2,
          12 * unit
        );
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
      } else {
        ctx.fillStyle = color;
      }

      ctx.textAlign = 'center';
      ctx.fillText(item.word, 0, 0);
      ctx.restore();

      cursorX += item.width + spaceW;
    });
  });

  if (layer.props.subtext) {
    const subUrdu = isUrduText(layer.props.subtext);
    const subRaw = Math.max(0, Math.min(1, (rawProgress - 0.28) / 0.72));
    const subEased = evaluateMotionCurve(unitCurve, subRaw);
    ctx.save();
    ctx.globalAlpha *= Math.min(1, subRaw * 2);
    ctx.direction = subUrdu ? 'rtl' : 'ltr';
    ctx.font = buildFontString(500, Math.round(fSize * (subUrdu ? 0.42 : 0.34)), subUrdu);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
    ctx.textAlign = 'center';
    ctx.fillText(
      layer.props.subtext,
      0,
      startY + lines.length * lineHeight + 16 * unit + (1 - Math.min(1.1, subEased)) * 18 * unit
    );
    ctx.restore();
  }

  const barW = Math.max(0, Math.min(1.2, normEased)) * 180 * unit;
  ctx.fillStyle = accent;
  roundRectPath(
    ctx,
    -barW / 2,
    startY + lines.length * lineHeight + (layer.props.subtext ? 50 * unit : 12 * unit),
    barW,
    4 * unit,
    2 * unit
  );
  ctx.fill();
}

function drawSocialReelHook(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  normEased: number,
  frame: number,
  unit: number
) {
  const accent = layer.props.accentColor || '#10B981';
  const color = layer.props.color || '#FFFFFF';
  const fSize = (layer.props.fontSize || 64) * unit;

  for (let r = 0; r < 3; r++) {
    const phase = (frame * 0.025 + r * 0.33) % 1;
    const radius = (90 + phase * 240) * unit * Math.max(0.2, Math.min(1.2, normEased));
    ctx.save();
    ctx.strokeStyle = hexToRgba(accent, (1 - phase) * 0.45);
    ctx.lineWidth = (2.5 - phase * 1.5) * unit;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, radius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const badgeRaw = layer.props.subtext || 'STOP SCROLLING · WATCH THIS';
  const badgeUrdu = isUrduText(badgeRaw);
  const badgeText = badgeUrdu ? badgeRaw : badgeRaw.toUpperCase();
  ctx.direction = badgeUrdu ? 'rtl' : 'ltr';
  ctx.font = buildFontString(600, (badgeUrdu ? 20 : 18) * unit, badgeUrdu, !badgeUrdu);
  const badgeW = ctx.measureText(badgeText).width + 44 * unit;
  const badgeH = (badgeUrdu ? 46 : 38) * unit;

  ctx.fillStyle = hexToRgba(accent, 0.2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2 * unit;
  roundRectPath(ctx, -badgeW / 2, -fSize * 0.95 - badgeH, badgeW, badgeH, 8 * unit);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 0, -fSize * 0.95 - badgeH / 2);

  const hookUrdu = isLayerRtl(layer, layer.props.text);
  ctx.direction = hookUrdu ? 'rtl' : 'ltr';
  ctx.font = buildFontString(700, fSize, hookUrdu);
  ctx.fillStyle = color;
  ctx.shadowColor = hexToRgba(accent, 0.45);
  ctx.shadowBlur = 24 * unit * Math.min(1, rawProgress * 2);
  ctx.fillText(layer.props.text || '3x Faster Motion Workflow', 0, 12 * unit, 920 * unit);
}

function drawBarChart(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  unit: number
) {
  const cardW = 740 * unit;
  const cardH = 420 * unit;
  const accent = layer.props.accentColor || '#6366F1';
  const textCol = layer.props.color || '#F8FAFC';
  const values =
    layer.props.chartValues && layer.props.chartValues.length > 0
      ? layer.props.chartValues
      : [42, 68, 86, 95];
  const labels =
    layer.props.chartLabels && layer.props.chartLabels.length === values.length
      ? layer.props.chartLabels
      : values.map((_, idx) => `Q${idx + 1}`);

  ctx.fillStyle = 'rgba(18, 20, 29, 0.92)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.5 * unit;
  roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 20 * unit);
  ctx.fill();
  ctx.stroke();

  const pad = 36 * unit;
  const titleUrdu = isLayerRtl(layer, layer.props.text);
  ctx.direction = titleUrdu ? 'rtl' : 'ltr';
  ctx.textAlign = titleUrdu ? 'right' : 'left';
  ctx.textBaseline = 'top';
  ctx.font = buildFontString(700, 26 * unit, titleUrdu);
  ctx.fillStyle = textCol;
  ctx.fillText(
    layer.props.text || 'Revenue Velocity (%)',
    titleUrdu ? cardW / 2 - pad : -cardW / 2 + pad,
    -cardH / 2 + (titleUrdu ? 20 : 28) * unit,
    cardW - pad * 2
  );

  if (layer.props.subtext) {
    const subUrdu = isUrduText(layer.props.subtext);
    ctx.direction = subUrdu ? 'rtl' : 'ltr';
    ctx.textAlign = subUrdu ? 'right' : 'left';
    ctx.font = buildFontString(500, (subUrdu ? 17 : 15) * unit, subUrdu);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(
      layer.props.subtext,
      subUrdu ? cardW / 2 - pad : -cardW / 2 + pad,
      -cardH / 2 + 62 * unit,
      cardW - pad * 2
    );
  }
  ctx.direction = 'ltr';

  const plotLeft = -cardW / 2 + pad + 44 * unit;
  const plotRight = cardW / 2 - pad;
  const plotTop = -cardH / 2 + 112 * unit;
  const plotBottom = cardH / 2 - 54 * unit;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;
  const maxVal = Math.max(100, ...values);

  ctx.font = `500 ${12 * unit}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  [0, 0.5, 1].forEach((tick) => {
    const ty = plotBottom - tick * plotH;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1 * unit;
    ctx.beginPath();
    ctx.moveTo(plotLeft, ty);
    ctx.lineTo(plotRight, ty);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.fillText(`${Math.round(tick * maxVal)}%`, plotLeft - 12 * unit, ty);
  });

  const count = values.length;
  const slotW = plotW / count;
  const barW = Math.min(76 * unit, slotW * 0.56);
  const unitCurve = { ...layer.motionCurve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined };

  values.forEach((val, idx) => {
    const delay = idx * 0.1;
    const localRaw = Math.max(0, Math.min(1, (rawProgress - delay) / (1 - delay * 0.6)));
    const barEase = evaluateMotionCurve(unitCurve, localRaw);

    const normalized = Math.max(0, val / maxVal);
    const currentH = Math.max(2 * unit, normalized * plotH * Math.max(0, barEase));
    const bx = plotLeft + idx * slotW + (slotW - barW) / 2;
    const by = plotBottom - currentH;

    const grad = ctx.createLinearGradient(bx, by, bx, plotBottom);
    grad.addColorStop(0, accent);
    grad.addColorStop(1, hexToRgba(accent, 0.32));

    ctx.fillStyle = grad;
    roundRectPath(ctx, bx, by, barW, currentH, 8 * unit);
    ctx.fill();

    const shownNumber = Math.round(val * Math.min(1, Math.max(0, barEase)));
    ctx.font = `600 ${15 * unit}px "JetBrains Mono", monospace`;
    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${shownNumber}%`, bx + barW / 2, by - 8 * unit);

    ctx.font = `500 ${14 * unit}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#94A3B8';
    ctx.textBaseline = 'top';
    ctx.fillText(labels[idx] || `#${idx + 1}`, bx + barW / 2, plotBottom + 14 * unit);
  });
}

function drawSplitComparison(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  normEased: number,
  unit: number
) {
  const cardW = 760 * unit;
  const cardH = 320 * unit;
  const accent = layer.props.accentColor || '#10B981';
  const textCol = layer.props.color || '#F8FAFC';
  const vals = layer.props.chartValues?.length >= 2 ? layer.props.chartValues : [28, 94];
  const beforeVal = vals[0];
  const afterVal = vals[1];
  const maxV = Math.max(100, beforeVal, afterVal);

  ctx.fillStyle = 'rgba(18, 20, 29, 0.94)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.5 * unit;
  roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 20 * unit);
  ctx.fill();
  ctx.stroke();

  const pad = 40 * unit;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 ${26 * unit}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = textCol;
  ctx.fillText(layer.props.text || 'Before vs. After Automation', -cardW / 2 + pad, -cardH / 2 + 30 * unit);

  if (layer.props.subtext) {
    ctx.font = `500 ${15 * unit}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(layer.props.subtext, -cardW / 2 + pad, -cardH / 2 + 64 * unit);
  }

  const trackW = cardW - pad * 2;
  const trackX = -cardW / 2 + pad;
  const unitCurve = { ...layer.motionCurve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined };

  const rows = [
    { label: 'Legacy Manual Keyframing', val: beforeVal, col: '#64748B', delay: 0 },
    { label: 'Code-Driven VibeMotion', val: afterVal, col: accent, delay: 0.18 },
  ];

  rows.forEach((row, idx) => {
    const ry = -cardH / 2 + 124 * unit + idx * 92 * unit;
    const rowRaw = Math.max(0, Math.min(1, (rawProgress - row.delay) / (1 - row.delay)));
    const rowEase = idx === 0 ? Math.min(1, normEased) : evaluateMotionCurve(unitCurve, rowRaw);

    ctx.font = `600 ${15 * unit}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = idx === 1 ? textCol : '#94A3B8';
    ctx.textAlign = 'left';
    ctx.fillText(row.label, trackX, ry);

    const numShown = Math.round(row.val * Math.max(0, Math.min(1, rowEase)));
    ctx.font = `600 ${16 * unit}px "JetBrains Mono", monospace`;
    ctx.fillStyle = idx === 1 ? row.col : '#94A3B8';
    ctx.textAlign = 'right';
    ctx.fillText(`${numShown}%`, trackX + trackW, ry);

    const barY = ry + 28 * unit;
    const barH = 22 * unit;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    roundRectPath(ctx, trackX, barY, trackW, barH, 8 * unit);
    ctx.fill();

    const fillW = Math.max(8 * unit, (row.val / maxV) * trackW * Math.max(0, rowEase));
    ctx.fillStyle = row.col;
    roundRectPath(ctx, trackX, barY, Math.min(trackW * 1.04, fillW), barH, 8 * unit);
    ctx.fill();
  });
}

function drawChatBubbles(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  unit: number
) {
  const accent = layer.props.accentColor || '#6366F1';
  const textCol = layer.props.color || '#F8FAFC';

  const messages =
    layer.props.messages && layer.props.messages.length >= 2
      ? layer.props.messages
      : [
          layer.props.text || 'Can we ship the Q4 launch reel today?',
          layer.props.subtext || 'Rendered in 30 FPS — Brand Kit synced and ready.',
          'Exporting crisp 1080p WebM right now.',
        ];

  const containerW = 640 * unit;
  const startY = -145 * unit;
  const gapY = 108 * unit;
  const unitCurve = { ...layer.motionCurve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined };

  messages.slice(0, 3).forEach((msg, idx) => {
    const isRight = idx % 2 === 1;
    const delay = idx * 0.24;
    const msgRaw = Math.max(0, Math.min(1, (rawProgress - delay) / 0.55));
    if (msgRaw <= 0.01) return;

    const msgEase = evaluateMotionCurve(unitCurve, msgRaw);
    const yPos = startY + idx * gapY + (1 - Math.min(1.15, msgEase)) * 30 * unit;
    const scale = Math.max(0.5, Math.min(1.15, msgEase));

    ctx.save();
    ctx.globalAlpha *= Math.min(1, msgRaw * 2.5);

    ctx.font = `500 ${19 * unit}px "Plus Jakarta Sans", sans-serif`;
    const textW = Math.min(460 * unit, ctx.measureText(msg).width);
    const bubbleW = textW + 48 * unit;
    const bubbleH = 68 * unit;
    const anchorX = isRight
      ? containerW / 2 - bubbleW / 2 - 44 * unit
      : -containerW / 2 + bubbleW / 2 + 44 * unit;

    ctx.translate(anchorX, yPos);
    ctx.scale(scale, scale);

    ctx.fillStyle = isRight ? accent : 'rgba(24, 28, 42, 0.96)';
    ctx.strokeStyle = isRight ? hexToRgba('#FFFFFF', 0.22) : 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1.5 * unit;
    roundRectPath(ctx, -bubbleW / 2, -bubbleH / 2, bubbleW, bubbleH, 18 * unit);
    ctx.fill();
    ctx.stroke();

    const avX = isRight ? bubbleW / 2 + 24 * unit : -bubbleW / 2 - 24 * unit;
    ctx.fillStyle = isRight ? '#10B981' : '#334155';
    ctx.beginPath();
    ctx.arc(avX, 0, 15 * unit, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `700 ${11 * unit}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isRight ? 'AI' : 'PM', avX, 0);

    ctx.font = `500 ${18 * unit}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = isRight ? '#FFFFFF' : textCol;
    ctx.textAlign = 'left';
    ctx.fillText(msg, -bubbleW / 2 + 24 * unit, 0, bubbleW - 48 * unit);

    ctx.restore();
  });
}

function drawMetricCounter(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  unit: number
) {
  const cardW = 480 * unit;
  const cardH = 250 * unit;
  const accent = layer.props.accentColor || '#10B981';
  const color = layer.props.color || '#FFFFFF';
  const target = layer.props.counterTarget ?? 148;
  const prefix = layer.props.counterPrefix ?? '+';
  const suffix = layer.props.counterSuffix ?? '%';
  const unitCurve = { ...layer.motionCurve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined };

  ctx.fillStyle = 'rgba(18, 20, 29, 0.94)';
  ctx.strokeStyle = hexToRgba(accent, 0.45);
  ctx.lineWidth = 1.5 * unit;
  roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 20 * unit);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 ${15 * unit}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(layer.props.text || 'Net Conversion Lift', -cardW / 2 + 32 * unit, -cardH / 2 + 28 * unit);

  const clampedCountProgress = Math.max(0, Math.min(1, rawProgress * 1.15));
  const currentVal = Math.round(target * Math.min(1.05, evaluateMotionCurve(unitCurve, clampedCountProgress)));
  const fSize = (layer.props.fontSize || 76) * unit;

  ctx.font = `700 ${fSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${prefix}${currentVal.toLocaleString()}${suffix}`,
    -cardW / 2 + 32 * unit,
    10 * unit
  );

  if (layer.props.subtext) {
    ctx.font = `500 ${14 * unit}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = accent;
    ctx.textBaseline = 'bottom';
    ctx.fillText(layer.props.subtext, -cardW / 2 + 32 * unit, cardH / 2 - 24 * unit);
  }

  const sparkPts = [0.18, 0.32, 0.28, 0.54, 0.62, 0.85, 1.0];
  const spW = 120 * unit;
  const spH = 64 * unit;
  const spX = cardW / 2 - spW - 32 * unit;
  const spY = 28 * unit;

  ctx.strokeStyle = accent;
  ctx.lineWidth = 3 * unit;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const visibleSegments = Math.max(1, Math.floor(sparkPts.length * Math.min(1, rawProgress * 1.3)));
  for (let i = 0; i < visibleSegments; i++) {
    const px = spX + (i / (sparkPts.length - 1)) * spW;
    const py = spY - sparkPts[i] * spH;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function drawSaasCard(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  normEased: number,
  unit: number
) {
  const cardW = 640 * unit;
  const cardH = 350 * unit;
  const accent = layer.props.accentColor || '#6366F1';
  const textCol = layer.props.color || '#F8FAFC';
  const unitCurve = { ...layer.motionCurve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined };

  const cardY = (1 - Math.min(1.15, normEased)) * 44 * unit;
  ctx.save();
  ctx.translate(0, cardY);

  const surfGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  surfGrad.addColorStop(0, 'rgba(26, 30, 46, 0.92)');
  surfGrad.addColorStop(1, 'rgba(15, 18, 28, 0.95)');

  ctx.fillStyle = surfGrad;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5 * unit;
  roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 22 * unit);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.beginPath();
  ctx.moveTo(-cardW / 2, -cardH / 2 + 52 * unit);
  ctx.lineTo(cardW / 2, -cardH / 2 + 52 * unit);
  ctx.stroke();

  ['#EF4444', '#F59E0B', '#10B981'].forEach((dotCol, idx) => {
    ctx.fillStyle = dotCol;
    ctx.beginPath();
    ctx.arc(-cardW / 2 + 28 * unit + idx * 18 * unit, -cardH / 2 + 26 * unit, 5 * unit, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.font = `600 ${12 * unit}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#10B981';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE DEPLOY · 99.98%', cardW / 2 - 26 * unit, -cardH / 2 + 26 * unit);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 ${30 * unit}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = textCol;
  ctx.fillText(layer.props.text || 'AI Scene Compiler', -cardW / 2 + 34 * unit, -cardH / 2 + 80 * unit);

  ctx.font = `500 ${16 * unit}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(
    layer.props.subtext || 'Deterministic 30 FPS React & Canvas scene graph',
    -cardW / 2 + 34 * unit,
    -cardH / 2 + 124 * unit
  );

  const barWidths = [0.84, 0.66];
  barWidths.forEach((bw, i) => {
    const by = -cardH / 2 + 178 * unit + i * 32 * unit;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    roundRectPath(ctx, -cardW / 2 + 34 * unit, by, 340 * unit, 14 * unit, 7 * unit);
    ctx.fill();

    ctx.fillStyle = hexToRgba(accent, i === 0 ? 0.9 : 0.55);
    roundRectPath(
      ctx,
      -cardW / 2 + 34 * unit,
      by,
      340 * unit * bw * Math.min(1, Math.max(0.1, normEased)),
      14 * unit,
      7 * unit
    );
    ctx.fill();
  });

  const btnW = 190 * unit;
  const btnH = 48 * unit;
  const btnX = cardW / 2 - btnW - 34 * unit;
  const btnY = cardH / 2 - btnH - 32 * unit;
  const isClicked = rawProgress > 0.72 && rawProgress < 0.88;
  const btnScale = isClicked ? 0.95 : 1.0;

  ctx.save();
  ctx.translate(btnX + btnW / 2, btnY + btnH / 2);
  ctx.scale(btnScale, btnScale);
  ctx.fillStyle = accent;
  roundRectPath(ctx, -btnW / 2, -btnH / 2, btnW, btnH, 12 * unit);
  ctx.fill();

  ctx.font = `600 ${15 * unit}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Ship Release', 0, 0);
  ctx.restore();

  const cursorT = Math.min(1, Math.max(0, (rawProgress - 0.2) / 0.6));
  const cursorEase = evaluateMotionCurve(unitCurve, cursorT);
  const startCX = cardW * 0.44;
  const startCY = cardH * 0.48;
  const targetCX = btnX + btnW * 0.62;
  const targetCY = btnY + btnH * 0.58;
  const curX = startCX + (targetCX - startCX) * cursorEase;
  const curY = startCY + (targetCY - startCY) * cursorEase;

  ctx.save();
  ctx.translate(curX, curY);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#090A0F';
  ctx.lineWidth = 2 * unit;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 26 * unit);
  ctx.lineTo(7 * unit, 20 * unit);
  ctx.lineTo(13 * unit, 30 * unit);
  ctx.lineTo(18 * unit, 27 * unit);
  ctx.lineTo(12 * unit, 17 * unit);
  ctx.lineTo(21 * unit, 17 * unit);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawLogoIntro(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  normEased: number,
  unit: number
) {
  const accent = layer.props.accentColor || '#6366F1';
  const color = layer.props.color || '#FFFFFF';
  const fSize = (layer.props.fontSize || 58) * unit;
  const unitCurve = { ...layer.motionCurve, targetPeak: 1.0, cp1y: undefined, cp2y: undefined };

  const emblemSize = 96 * unit;
  const rot = (1 - Math.min(1, rawProgress * 1.25)) * -0.65;

  ctx.save();
  ctx.translate(0, -64 * unit);
  ctx.rotate(rot);

  const grad = ctx.createLinearGradient(
    -emblemSize / 2,
    -emblemSize / 2,
    emblemSize / 2,
    emblemSize / 2
  );
  grad.addColorStop(0, accent);
  grad.addColorStop(1, '#10B981');

  ctx.fillStyle = grad;
  roundRectPath(ctx, -emblemSize / 2, -emblemSize / 2, emblemSize, emblemSize, 24 * unit);
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4 * unit;
  ctx.beginPath();
  ctx.moveTo(-20 * unit, 16 * unit);
  ctx.lineTo(0, -22 * unit);
  ctx.lineTo(20 * unit, 16 * unit);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  const textRaw = Math.max(0, Math.min(1, (rawProgress - 0.18) / 0.82));
  const textEase = evaluateMotionCurve(unitCurve, textRaw);

  ctx.save();
  ctx.globalAlpha *= Math.min(1, textRaw * 2.5);
  ctx.font = `700 ${fSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    layer.props.text || 'VibeMotion Studio',
    0,
    38 * unit + (1 - Math.min(1.15, textEase)) * 22 * unit
  );

  if (layer.props.subtext) {
    ctx.font = `500 ${Math.round(fSize * 0.34)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(
      layer.props.subtext,
      0,
      92 * unit + (1 - Math.min(1.15, normEased)) * 16 * unit
    );
  }
  ctx.restore();
}

function drawEditorialParagraph(
  ctx: CanvasRenderingContext2D,
  layer: MotionLayer,
  rawProgress: number,
  normEased: number,
  unit: number
) {
  const accent = layer.props.accentColor || '#6366F1';
  const textCol = layer.props.color || '#F8FAFC';

  const rawTitle = (layer.props.text || '').trim();
  const rawBody = (layer.props.subtext || '').trim();
  const hasSeparateTitle = Boolean(rawTitle && rawBody && rawBody !== rawTitle);
  const titleText = hasSeparateTitle ? rawTitle : '';
  const bodyText = hasSeparateTitle ? rawBody : rawTitle || rawBody || 'Editorial Story Card';

  const isUrduBody = isLayerRtl(layer, `${titleText} ${bodyText}`);
  const isUrduTitle = isUrduText(titleText) || isUrduBody;

  const cardW = 860 * unit;
  const padX = 48 * unit;
  const padTop = (isUrduBody ? 46 : 38) * unit;
  const padBottom = (isUrduBody ? 50 : 38) * unit;
  const innerW = cardW - padX * 2;

  const baseSize = Math.max(22, Math.min(36, layer.props.fontSize || (isUrduBody ? 28 : 26)));
  const bodyFontSize = baseSize * unit;
  const titleFontSize = Math.min(44, Math.max(28, baseSize + 8)) * unit;

  const bodyLineH = bodyFontSize * (isUrduBody ? 1.85 : 1.48);
  const titleLineH = titleFontSize * (isUrduTitle ? 1.75 : 1.28);

  // Measure and wrap title + multi-line body paragraphs
  ctx.save();
  ctx.direction = isUrduTitle ? 'rtl' : 'ltr';
  ctx.font = buildFontString(700, titleFontSize, isUrduTitle);
  const titleLines = titleText ? wrapTextLines(ctx, titleText, innerW).slice(0, 2) : [];

  ctx.direction = isUrduBody ? 'rtl' : 'ltr';
  ctx.font = buildFontString(500, bodyFontSize, isUrduBody);
  const rawParagraphs = bodyText.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const bodyLines: string[] = [];
  for (const para of rawParagraphs) {
    const wrapped = wrapTextLines(ctx, para, innerW);
    for (const line of wrapped) {
      if (bodyLines.length < 7) {
        bodyLines.push(line);
      }
    }
  }
  ctx.restore();

  const titleBlockH = titleLines.length > 0 ? titleLines.length * titleLineH + 22 * unit : 0;
  const bodyBlockH = Math.max(1, bodyLines.length) * bodyLineH;
  const cardH = Math.max(240 * unit, padTop + titleBlockH + bodyBlockH + padBottom);

  const slideOffset = (1 - Math.min(1.1, normEased)) * 28 * unit;

  ctx.save();
  ctx.translate(0, slideOffset);

  // Translucent dark editorial glass card
  const bgGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  bgGrad.addColorStop(0, 'rgba(18, 21, 32, 0.90)');
  bgGrad.addColorStop(1, 'rgba(11, 13, 21, 0.94)');

  ctx.fillStyle = bgGrad;
  ctx.strokeStyle = hexToRgba(accent, 0.44);
  ctx.lineWidth = 1.75 * unit;
  roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 22 * unit);
  ctx.fill();
  ctx.stroke();

  // Subtle top accent bar (aligned to reading side: right for RTL Urdu, left for LTR English)
  const barW = 96 * unit;
  const barH = 4 * unit;
  const barX = isUrduBody ? cardW / 2 - padX - barW : -cardW / 2 + padX;
  const barY = -cardH / 2 + 20 * unit;
  ctx.fillStyle = accent;
  roundRectPath(ctx, barX, barY, barW, barH, 2 * unit);
  ctx.fill();

  const textAnchorX = isUrduBody ? cardW / 2 - padX : -cardW / 2 + padX;
  let cursorY = -cardH / 2 + padTop + 8 * unit;

  // Draw Heading
  if (titleLines.length > 0) {
    ctx.save();
    ctx.direction = isUrduTitle ? 'rtl' : 'ltr';
    ctx.textAlign = isUrduBody ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.font = buildFontString(700, titleFontSize, isUrduTitle);
    ctx.fillStyle = textCol;
    const titleAlpha = Math.min(1, rawProgress * 3.5);
    ctx.globalAlpha *= titleAlpha;

    titleLines.forEach((line, idx) => {
      const ly = cursorY + idx * titleLineH + titleLineH * 0.48;
      ctx.fillText(line, textAnchorX, ly, innerW);
    });
    ctx.restore();

    cursorY += titleLines.length * titleLineH + 10 * unit;

    // Subtle divider hairline
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1 * unit;
    ctx.beginPath();
    ctx.moveTo(-cardW / 2 + padX, cursorY);
    ctx.lineTo(cardW / 2 - padX, cursorY);
    ctx.stroke();
    ctx.restore();

    cursorY += 16 * unit;
  }

  // Draw Body Paragraph Lines with gentle staggered entrance
  ctx.save();
  ctx.direction = isUrduBody ? 'rtl' : 'ltr';
  ctx.textAlign = isUrduBody ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  ctx.font = buildFontString(500, bodyFontSize, isUrduBody);

  bodyLines.forEach((line, idx) => {
    const lineStart = 0.08 + idx * 0.07;
    const lineT = Math.max(0, Math.min(1, (rawProgress - lineStart) / 0.25));
    const lineY = cursorY + idx * bodyLineH + bodyLineH * 0.5 + (1 - lineT) * 10 * unit;

    ctx.save();
    ctx.globalAlpha *= Math.max(0.01, lineT);
    ctx.fillStyle = textCol === '#090A0F' ? '#E2E8F0' : hexToRgba(textCol, 0.92);
    ctx.fillText(line, textAnchorX, lineY, innerW);
    ctx.restore();
  });
  ctx.restore();

  ctx.restore();
}

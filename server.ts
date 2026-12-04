import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { jsonrepair } from 'jsonrepair';
import { runDeterministicQaHeal } from './src/engine/qaSelfHealer.ts';
import type {
  AgentStepTrace,
  LanguageMode,
  MotionLayer,
  MotionScene,
  RuntimeBackendLabel,
  SceneCaption,
} from './src/types/motion.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const LOCAL_PROJECTS_FILE =
  process.env.NODE_ENV === 'production'
    ? '/tmp/.vibemotion-projects.json'
    : path.join(__dirname, '.vibemotion-projects.json');

type ProviderId =
  | 'platform-gemini'
  | 'byok-gemini'
  | 'anthropic'
  | 'openai'
  | 'openrouter-custom';

interface ProviderRequestConfig {
  provider: ProviderId;
  customApiKey: string;
  modelId: string;
  customBaseUrl: string;
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
] as const;

const MODEL_ATTEMPT_TIMEOUT_MS = 45_000;

function getThinkingLevelForModel(model: string): ThinkingLevel {
  // gemini-4-hydrogen and gemini-3.8-flash require LOW (keeps gemini-4-hydrogen fast; never pass MINIMAL to 3.8-flash)
  if (model === 'gemini-4-hydrogen' || model === 'gemini-3.8-flash') {
    return ThinkingLevel.LOW;
  }
  // gemini-3.1-flash-lite, gemini-3.5-flash-lite & gemini-3.6-flash use MINIMAL (with auto-fallback without thinkingConfig if unsupported)
  return ThinkingLevel.MINIMAL;
}

function normalizeProviderId(raw?: unknown): ProviderId {
  if (
    raw === 'byok-gemini' ||
    raw === 'anthropic' ||
    raw === 'openai' ||
    raw === 'openrouter-custom'
  ) {
    return raw;
  }
  return 'platform-gemini';
}

function summarizeOneLineError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown error');
  const trimmed = raw.trim();
  let extracted = trimmed;
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { message?: string; status?: string; code?: number };
        message?: string;
      };
      if (parsed?.error?.message) {
        const codePart = parsed.error.code ? `${parsed.error.code} ` : '';
        const statusPart = parsed.error.status ? `${parsed.error.status}: ` : '';
        extracted = `${codePart}${statusPart}${parsed.error.message}`;
      } else if (parsed?.message) {
        extracted = parsed.message;
      }
    } catch {
      // Keep original text
    }
  }
  return extracted.replace(/\s+/g, ' ').slice(0, 180);
}

function isTimeoutOrAbortError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted') ||
    msg.includes('abort') ||
    msg.includes('etimedout') ||
    msg.includes('deadline_exceeded')
  );
}

function isThinkingConfigUnsupportedError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('thinking') ||
    msg.includes('thinkingconfig') ||
    msg.includes('thinking_config') ||
    msg.includes('thinkingbudget') ||
    msg.includes('thinking_budget') ||
    msg.includes('invalid_argument') ||
    msg.includes('invalid argument') ||
    msg.includes('400')
  );
}

function isOverloaded503Error(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded')
  );
}

function isJsonParseError(err: unknown): boolean {
  if (err instanceof SyntaxError) return true;
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('json') ||
    msg.includes('unexpected end of') ||
    msg.includes('unexpected token') ||
    msg.includes('unterminated string') ||
    msg.includes('expected \',\' or \']\'') ||
    msg.includes('expected \',\' or \'}\'') ||
    msg.includes('empty response received')
  );
}

function isResponseMimeTypeUnsupportedError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('responsemimetype') ||
    msg.includes('response_mime_type') ||
    msg.includes('responseschema') ||
    msg.includes('response_schema') ||
    msg.includes('json mode is not enabled') ||
    msg.includes('controlled generation')
  );
}

function isCascadableModelError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    isTimeoutOrAbortError(err) ||
    isOverloaded503Error(err) ||
    isJsonParseError(err) ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('404') ||
    msg.includes('not found') ||
    msg.includes('not_found')
  );
}

async function runWithAttemptTimeout<T>(
  modelName: string,
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const timeoutErr = new Error(
        `Model ${modelName} timed out after ${Math.round(timeoutMs / 1000)}s`
      );
      controller.abort(timeoutErr);
      reject(timeoutErr);
    }, timeoutMs);
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractShortModelError(err: unknown, timeoutMs: number): string {
  if (isTimeoutOrAbortError(err)) {
    return `timeout (${Math.round(timeoutMs / 1000)}s)`;
  }
  if (isJsonParseError(err)) {
    return 'malformed/truncated JSON';
  }
  const summary = summarizeOneLineError(err);
  const lower = summary.toLowerCase();
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return '429';
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded') || lower.includes('high demand')) {
    return '503 overloaded';
  }
  if (lower.includes('404') || lower.includes('not found') || lower.includes('not_found')) {
    return '404 not found';
  }
  if (lower.includes('403') || lower.includes('permission_denied')) {
    return '403 permission denied';
  }
  if (lower.includes('400') || lower.includes('invalid_argument')) {
    return '400 invalid argument';
  }
  return summary.slice(0, 64);
}

async function executeGeminiModelCascade<T>(args: {
  ai: GoogleGenAI;
  models: readonly string[];
  timeoutMs?: number;
  execute: (ai: GoogleGenAI, model: string, signal: AbortSignal) => Promise<T>;
  onFailover?: (nextModel: string, note: string, backendOverride?: RuntimeBackendLabel) => void;
}): Promise<{ result: T; modelUsed: string; failoverNotes: string[] }> {
  const { ai, models, timeoutMs = MODEL_ATTEMPT_TIMEOUT_MS, execute, onFailover } = args;
  const attemptSummaries: string[] = [];
  let lastError: unknown;

  for (let pass = 1; pass <= 2; pass++) {
    for (let i = 0; i < models.length; i++) {
      const currentModel = models[i];
      const attemptStart = Date.now();
      try {
        const result = await runWithAttemptTimeout(currentModel, timeoutMs, (signal) =>
          execute(ai, currentModel, signal)
        );
        const elapsedSec = Math.max(0.1, (Date.now() - attemptStart) / 1000)
          .toFixed(1)
          .replace(/\.0$/, '');
        const passLabel = pass > 1 ? ` (Pass ${pass})` : '';
        const failoverNotes =
          attemptSummaries.length > 0
            ? [
                `${attemptSummaries.join(' → ')} → ${currentModel}${passLabel}: succeeded in ${elapsedSec}s`,
              ]
            : [];
        return { result, modelUsed: currentModel, failoverNotes };
      } catch (err: unknown) {
        lastError = err;
        const shortErr = extractShortModelError(err, timeoutMs);
        const label = pass > 1 ? `P${pass} ${currentModel}` : currentModel;
        attemptSummaries.push(`${label}: ${shortErr}`);

        // Do not cascade or retry on non-cascadable errors (e.g. 401/403 auth errors)
        if (!isCascadableModelError(err)) {
          if (attemptSummaries.length > 1) {
            throw new Error(
              `Model cascade exhausted (${attemptSummaries.join(' → ')}): ${summarizeOneLineError(err)}`
            );
          }
          throw err;
        }

        // Fast zero-delay pool-hopping to the next model in the current pass
        if (i + 1 < models.length) {
          const nextModel = models[i + 1];
          const liveNote = `${attemptSummaries.join(' → ')} → trying ${nextModel}`;
          onFailover?.(nextModel, liveNote);
          continue;
        }
      }
    }

    // Only if ALL models failed on Pass 1, wait 2.5s and run one quick Pass 2
    if (pass === 1) {
      const firstModel = models[0];
      onFailover?.(
        firstModel,
        `${attemptSummaries.join(' → ')} → all ${models.length} pools busy on Pass 1, waiting 2.5s for Pass 2`
      );
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  }

  throw new Error(
    `Model cascade exhausted (${attemptSummaries.join(' → ')}): ${summarizeOneLineError(lastError)}`
  );
}

const GEMINI_HTTP_OPTIONS = {
  headers: {
    'User-Agent': 'aistudio-build',
  },
};

let vertexAiUnavailable = false;
let vertexAiLastFallbackReason: string | null = null;

function getVertexConfig() {
  const vertexRequested = process.env.USE_VERTEX_AI === 'true';
  const preferVertexAi = vertexRequested && !vertexAiUnavailable;
  const project = (process.env.GOOGLE_CLOUD_PROJECT || 'vibemotion-studio').trim();
  const location = (process.env.GOOGLE_CLOUD_LOCATION || 'us-central1').trim();
  return { vertexRequested, preferVertexAi, project, location };
}

function getDefaultPlatformBackendLabel(): RuntimeBackendLabel {
  return getVertexConfig().preferVertexAi ? 'Vertex AI Cloud Run' : 'AI Studio Gemini';
}

function formatProviderError(providerLabel: string, err: unknown): string {
  const extracted = summarizeOneLineError(err);
  const lower = extracted.toLowerCase();
  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return `${providerLabel} quota exceeded (429): ${extracted}`;
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('permission_denied')
  ) {
    return `${providerLabel} authentication/permission error: ${extracted}`;
  }
  return `${providerLabel} error: ${extracted}`;
}

async function runGeminiWithVertexFallback<T>(args: {
  provider: ProviderId;
  customApiKey?: string;
  models?: readonly string[];
  timeoutMs?: number;
  execute: (ai: GoogleGenAI, model: string, signal: AbortSignal) => Promise<T>;
  onFailover?: (nextModel: string, note: string, backendOverride?: RuntimeBackendLabel) => void;
}): Promise<{
  result: T;
  runtimeBackend: RuntimeBackendLabel;
  modelUsed: string;
  failoverNotes: string[];
}> {
  const {
    provider,
    customApiKey = '',
    models = GEMINI_FALLBACK_MODELS,
    timeoutMs = MODEL_ATTEMPT_TIMEOUT_MS,
    execute,
    onFailover,
  } = args;
  const safeProvider = normalizeProviderId(provider);

  // ONLY require a user-entered API key when Custom Gemini BYOK is explicitly selected
  if (safeProvider === 'byok-gemini') {
    const trimmedCustomKey = customApiKey.trim();
    if (!trimmedCustomKey) {
      throw new Error(
        'No custom Google Gemini API key provided. Enter your key in AI Engine & BYOK settings.'
      );
    }
    const ai = new GoogleGenAI({
      apiKey: trimmedCustomKey,
      httpOptions: GEMINI_HTTP_OPTIONS,
    });
    try {
      const cascaded = await executeGeminiModelCascade({
        ai,
        models,
        timeoutMs,
        execute,
        onFailover,
      });
      return { ...cascaded, runtimeBackend: 'Custom BYOK' };
    } catch (err: unknown) {
      throw new Error(formatProviderError('Gemini BYOK API', err));
    }
  }

  // Default Platform Gemini mode: NEVER check or require a client-side custom API key.
  // Use Vertex AI only when USE_VERTEX_AI === "true" on Cloud Run, otherwise process.env.GEMINI_API_KEY directly.
  const { vertexRequested, preferVertexAi, project, location } = getVertexConfig();
  const studioApiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (preferVertexAi) {
    try {
      const vertexAi = new GoogleGenAI({
        vertexai: true,
        project,
        location,
        httpOptions: GEMINI_HTTP_OPTIONS,
      });
      const cascaded = await executeGeminiModelCascade({
        ai: vertexAi,
        models,
        timeoutMs,
        execute,
        onFailover,
      });
      return { ...cascaded, runtimeBackend: 'Vertex AI Cloud Run' };
    } catch (vertexErr: unknown) {
      const shortVertexReason = summarizeOneLineError(vertexErr);
      const vertexNote = `Vertex AI (${project}/${location}) fallback → AI Studio Gemini: ${shortVertexReason}`;
      if (studioApiKey) {
        vertexAiUnavailable = true;
        vertexAiLastFallbackReason = vertexNote;
        onFailover?.(models[0], vertexNote, 'AI Studio Gemini');
        try {
          const studioAi = new GoogleGenAI({
            apiKey: studioApiKey,
            httpOptions: GEMINI_HTTP_OPTIONS,
          });
          const cascaded = await executeGeminiModelCascade({
            ai: studioAi,
            models,
            timeoutMs,
            execute,
            onFailover,
          });
          return {
            ...cascaded,
            failoverNotes: [vertexNote, ...cascaded.failoverNotes],
            runtimeBackend: 'AI Studio Gemini',
          };
        } catch (studioErr: unknown) {
          throw new Error(formatProviderError('AI Studio Gemini', studioErr));
        }
      }
      throw new Error(formatProviderError(`Vertex AI (${project}/${location})`, vertexErr));
    }
  }

  if (!studioApiKey) {
    throw new Error(
      'Platform Gemini secret (GEMINI_API_KEY) is not configured on the server.'
    );
  }

  try {
    const studioAi = new GoogleGenAI({
      apiKey: studioApiKey,
      httpOptions: GEMINI_HTTP_OPTIONS,
    });
    const cascaded = await executeGeminiModelCascade({
      ai: studioAi,
      models,
      timeoutMs,
      execute,
      onFailover,
    });
    const priorVertexNotes =
      vertexRequested && vertexAiLastFallbackReason ? [vertexAiLastFallbackReason] : [];
    return {
      ...cascaded,
      failoverNotes: [...priorVertexNotes, ...cascaded.failoverNotes],
      runtimeBackend: 'AI Studio Gemini',
    };
  } catch (err: unknown) {
    throw new Error(formatProviderError('AI Studio Gemini', err));
  }
}

const KEYFRAME_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    frame: { type: Type.INTEGER, description: 'Local frame offset from layer startFrame (0..150)' },
    x: { type: Type.NUMBER, description: 'Logical X offset in 1080p px (-550..550)' },
    y: { type: Type.NUMBER, description: 'Logical Y offset in 1080p px (-340..340)' },
    scale: { type: Type.NUMBER, description: 'Scale multiplier (0.05..2.5)' },
    rotation: { type: Type.NUMBER, description: 'Rotation degrees (-360..360)' },
    opacity: { type: Type.NUMBER, description: 'Opacity 0.0 to 1.0' },
    color: { type: Type.STRING, description: 'Optional hex color transition e.g. #38BDF8' },
    blur: { type: Type.NUMBER, description: 'Optional Gaussian blur radius px (0..16)' },
    drawProgress: { type: Type.NUMBER, description: 'Stroke/reveal progress 0.0 to 1.0 for animated lines, arrows, polygons, rects, and arcs' },
  },
  required: ['frame'],
};

const FREEFORM_ELEMENT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    kind: {
      type: Type.STRING,
      description:
        'One of: circle, rect, rounded-card, polygon, line, arrow, arc, grid, ring, starburst, particles, svg-path, icon, text, math-badge',
    },
    x: { type: Type.NUMBER, description: 'X offset in logical px relative to layer center (-520..520)' },
    y: { type: Type.NUMBER, description: 'Y offset in logical px relative to layer center (-300..300)' },
    x2: { type: Type.NUMBER, description: 'Relative end X offset for line/arrow primitives' },
    y2: { type: Type.NUMBER, description: 'Relative end Y offset for line/arrow primitives' },
    points: {
      type: Type.ARRAY,
      description: 'Exact polygon vertices relative to element (x,y), e.g. parallelogram or right triangle vertices',
      items: {
        type: Type.OBJECT,
        properties: {
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
        },
        required: ['x', 'y'],
      },
    },
    vertexLabels: {
      type: Type.ARRAY,
      description: 'Optional crisp vertex labels rendered outward from each polygon vertex, e.g. ["A", "B", "C", "D"]',
      items: { type: Type.STRING },
    },
    parallelTicks: {
      type: Type.INTEGER,
      description: '1 or 2 chevron arrows centered on a line/arrow to mark opposite parallel sides (e.g. AB ∥ DC)',
    },
    tickMarks: {
      type: Type.INTEGER,
      description: '1 or 2 perpendicular congruence hash marks centered on a line to mark equal side lengths',
    },
    arcCount: {
      type: Type.INTEGER,
      description: '1 or 2 concentric angle arcs on an arc primitive to mark equal opposite interior angles',
    },
    width: { type: Type.NUMBER },
    height: { type: Type.NUMBER },
    radius: { type: Type.NUMBER },
    sides: { type: Type.INTEGER },
    startAngle: { type: Type.NUMBER, description: 'Arc start angle in degrees' },
    endAngle: { type: Type.NUMBER, description: 'Arc end angle in degrees' },
    rotation: { type: Type.NUMBER },
    color: { type: Type.STRING },
    strokeColor: { type: Type.STRING },
    strokeWidth: { type: Type.NUMBER },
    fillOpacity: { type: Type.NUMBER, description: 'Fill opacity 0..1 for rect/polygon/arc sector wedge' },
    dashed: { type: Type.BOOLEAN },
    drawProgress: { type: Type.NUMBER, description: 'Initial draw progress 0..1' },
    opacity: { type: Type.NUMBER },
    glow: { type: Type.NUMBER },
    text: { type: Type.STRING },
    fontSize: { type: Type.INTEGER },
    pathData: { type: Type.STRING },
    iconName: { type: Type.STRING },
    particleCount: { type: Type.INTEGER },
    keyframes: {
      type: Type.ARRAY,
      items: KEYFRAME_SCHEMA,
    },
  },
  required: ['id', 'kind', 'x', 'y'],
};

const LAYER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    name: { type: Type.STRING },
    type: {
      type: Type.STRING,
      description:
        'One of: freeform-group, kinetic-text, editorial-paragraph, bar-chart, chat-bubbles, counter, saas-card, logo-intro',
    },
    startFrame: { type: Type.INTEGER },
    endFrame: { type: Type.INTEGER },
    props: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING },
        subtext: { type: Type.STRING },
        color: { type: Type.STRING },
        accentColor: { type: Type.STRING },
        fontSize: { type: Type.INTEGER },
        x: { type: Type.NUMBER },
        y: { type: Type.NUMBER },
        scale: { type: Type.NUMBER },
        chartValues: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        chartLabels: { type: Type.ARRAY, items: { type: Type.STRING } },
        counterTarget: { type: Type.NUMBER },
        counterPrefix: { type: Type.STRING },
        counterSuffix: { type: Type.STRING },
        messages: { type: Type.ARRAY, items: { type: Type.STRING } },
        variant: { type: Type.STRING },
        textDirection: { type: Type.STRING, description: 'ltr or rtl' },
        fontFamily: { type: Type.STRING, description: 'sans, urdu, or mono' },
        elements: { type: Type.ARRAY, items: FREEFORM_ELEMENT_SCHEMA },
        keyframes: { type: Type.ARRAY, items: KEYFRAME_SCHEMA },
      },
      required: [
        'text',
        'subtext',
        'color',
        'accentColor',
        'fontSize',
        'x',
        'y',
        'scale',
        'chartValues',
        'counterTarget',
      ],
    },
    motionCurve: {
      type: Type.OBJECT,
      properties: {
        preset: { type: Type.STRING },
        easeIn: { type: Type.NUMBER },
        easeOut: { type: Type.NUMBER },
        bounce: { type: Type.NUMBER },
        speed: { type: Type.NUMBER },
        targetPeak: { type: Type.NUMBER },
      },
      required: ['preset', 'easeIn', 'easeOut', 'bounce', 'speed'],
    },
  },
  required: ['id', 'name', 'type', 'startFrame', 'endFrame', 'props', 'motionCurve'],
};

const CAPTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    startFrame: { type: Type.INTEGER },
    endFrame: { type: Type.INTEGER },
    text: { type: Type.STRING },
    secondaryText: { type: Type.STRING },
    direction: { type: Type.STRING, description: 'ltr or rtl' },
  },
  required: ['id', 'startFrame', 'endFrame', 'text', 'direction'],
};

const SCENE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    title: { type: Type.STRING },
    durationInFrames: { type: Type.INTEGER },
    backgroundColor: { type: Type.STRING },
    backgroundGradient: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING },
        angle: { type: Type.NUMBER },
        stops: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              offset: { type: Type.NUMBER },
              color: { type: Type.STRING },
            },
            required: ['offset', 'color'],
          },
        },
      },
      required: ['type', 'stops'],
    },
    layers: { type: Type.ARRAY, items: LAYER_SCHEMA },
    captions: { type: Type.ARRAY, items: CAPTION_SCHEMA },
  },
  required: ['id', 'title', 'durationInFrames', 'backgroundColor', 'layers'],
};

const MULTI_SCENE_BUNDLE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    scenes: {
      type: Type.ARRAY,
      items: SCENE_SCHEMA,
      description: 'Array of complete deterministic 30 FPS MotionScene objects matching the exact requested scene count',
    },
    architectureNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 to 4 concise technical choices made by the Procedural Motion Architect',
    },
  },
  required: ['scenes'],
};

const DIRECTOR_STORYBOARD_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    projectTitle: { type: Type.STRING },
    narrativeSummary: { type: Type.STRING },
    paletteHex: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 4 hex colors chosen for mood & contrast',
    },
    decisions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 concise creative direction decisions made by Agent 1',
    },
    storyboardScenes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          durationInFrames: { type: Type.INTEGER },
          headline: { type: Type.STRING },
          subtext: { type: Type.STRING },
          visualConcept: { type: Type.STRING },
          dataHighlight: { type: Type.STRING },
          captionLine1: { type: Type.STRING },
          captionLine2: { type: Type.STRING },
          direction: { type: Type.STRING, description: 'ltr or rtl' },
        },
        required: ['title', 'durationInFrames', 'headline', 'subtext', 'visualConcept', 'direction'],
      },
    },
  },
  required: ['projectTitle', 'narrativeSummary', 'decisions', 'storyboardScenes'],
};

const QA_CAPTIONS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    auditSummary: { type: Type.STRING },
    accessibilityDecisions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 to 4 concise QA & accessibility observations',
    },
    sceneCaptions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sceneIndex: { type: Type.INTEGER },
          captions: { type: Type.ARRAY, items: CAPTION_SCHEMA },
        },
        required: ['sceneIndex', 'captions'],
      },
    },
  },
  required: ['auditSummary', 'accessibilityDecisions', 'sceneCaptions'],
};

const SYSTEM_DIRECTOR_PROMPT = `You are VibeMotion Studio's Senior 2D Procedural Motion Graphics Director.
You invent bespoke 2D vector compositions in Structured JSON format.
Supported layer types:
- "freeform-group": bespoke 2D vector artwork using atomic primitives (polygon, rect, line, arrow, arc, math-badge, grid, ring, circle, starburst, rounded-card, particles, svg-path, icon, text) with multi-step keyframes. Keep every "freeform-group" crisp and compact: strictly 4 to 10 valid primitives per graphic layer (never 0, never >10), and round all numeric coordinates/values to at most 1 decimal place!
- "editorial-paragraph": refined translucent multi-line story/explainer card (props.text = concise card heading, props.subtext = detailed 3–5 sentence informative paragraph). Use this whenever the user asks to explain, describe, tell history, or write a paragraph!
- "kinetic-text", "bar-chart", "counter", "chat-bubbles", "saas-card", "logo-intro".
STRICT GEOMETRY LABEL RULE: NEVER include vertexLabels ("A","B","C","D","E"), parallelTicks, or tickMarks on non-math scenes (such as history, culture, landmarks, or business reels). ONLY include math vertex labels when the user explicitly requests a geometry or math proof.
Never write debug phrases like "Deterministic 30 FPS Code-Driven Motion".
Valid motionCurve.preset values ONLY: "spring", "easeOutExpo", "overshoot", "slowInFastOut", "linear".`;

interface UserSceneConstraints {
  sceneCount: number | null;
  durationSeconds: number | null;
  durationInFrames: number | null;
  isParagraphRequest: boolean;
}

function parseUserSceneConstraints(prompt: string): UserSceneConstraints {
  const lower = prompt.toLowerCase();

  let sceneCount: number | null = null;
  if (
    /\b(single|one|a\s+single|just\s+one|only\s+one|1)\s*(?:-\s*|\s+)(?:\d+(?:\.\d+)?\s*(?:-\s*|\s*)?(?:seconds?|secs?|sec|s)\s+)?scene\b/i.test(
      prompt
    ) ||
    /\b1\s*-?\s*scene\b/i.test(lower) ||
    /ایک\s+سین/.test(prompt)
  ) {
    sceneCount = 1;
  } else {
    const wordMap: Record<string, number> = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
    };
    const wordMatch = lower.match(/\b(one|two|three|four|five|six)\s*-?\s*scenes?\b/);
    const numMatch = lower.match(/\b([1-6])\s*-?\s*scenes?\b/);
    if (numMatch) {
      sceneCount = parseInt(numMatch[1], 10);
    } else if (wordMatch) {
      sceneCount = wordMap[wordMatch[1]] ?? null;
    }
  }

  let durationSeconds: number | null = null;
  const durMatch = lower.match(
    /\b(\d+(?:\.\d+)?)\s*(?:-|\s)?(?:seconds?|secs?|sec|s)\b(?:\s*(?:scene|clip|video|reel|long|duration|each))?/i
  );
  if (durMatch) {
    const parsed = parseFloat(durMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 30) {
      durationSeconds = parsed;
    }
  }

  const durationInFrames =
    durationSeconds !== null ? Math.max(30, Math.min(900, Math.round(durationSeconds * 30))) : null;

  const isParagraphRequest =
    /\b(explain|explaining|explanation|describe|describing|paragraph|history|historical|story|tell\s+me\s+about|overview|biography|summary|write\s+about|details?\s+about|landmark|heritage|documentary|culture|essay)\b|تاریخ|تفصیل|پیراگراف|کہانی|معلومات/i.test(
      prompt
    );

  return {
    sceneCount,
    durationSeconds,
    durationInFrames,
    isParagraphRequest,
  };
}

function parseModelJson(rawText: string): unknown {
  // 1. Strip accidental markdown code fences (```json ... ``` or ``` ... ```)
  const unfenced = rawText
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  // 2. Trim any leading/trailing prose outside the first '{' and last '}'
  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  const cleaned =
    firstBrace !== -1 && lastBrace > firstBrace
      ? unfenced.slice(firstBrace, lastBrace + 1)
      : unfenced;

  // 3. Parse strictly first; on SyntaxError, auto-repair via jsonrepair
  try {
    return JSON.parse(cleaned);
  } catch (err: unknown) {
    if (err instanceof SyntaxError) {
      const repaired = jsonrepair(cleaned);
      return JSON.parse(repaired);
    }
    throw err;
  }
}

interface StoryboardScenePlan {
  title: string;
  durationInFrames: number;
  headline: string;
  subtext: string;
  visualConcept: string;
  dataHighlight?: string;
  captionLine1?: string;
  captionLine2?: string;
  direction: 'ltr' | 'rtl';
}

function isHexColor(v?: string): v is string {
  return Boolean(v && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim()));
}

function containsUrduScript(text?: string): boolean {
  return Boolean(text && /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text));
}

function synthesizeFallbackScenesFromStoryboard(args: {
  plannedScenes: StoryboardScenePlan[];
  paletteHex?: string[];
  languageMode: LanguageMode;
  fallbackTitle: string;
  fallbackPrompt: string;
  defaultDurationInFrames: number;
}): MotionScene[] {
  const {
    plannedScenes,
    paletteHex,
    languageMode,
    fallbackTitle,
    fallbackPrompt,
    defaultDurationInFrames,
  } = args;

  const validPalette = (Array.isArray(paletteHex) ? paletteHex : []).filter(isHexColor);
  const primaryAccent = validPalette[0] || '#6366F1';
  const secondaryAccent = validPalette[1] || '#10B981';
  const tertiaryAccent = validPalette[2] || '#F59E0B';

  const sourcePlans: StoryboardScenePlan[] =
    plannedScenes.length > 0
      ? plannedScenes
      : [
          {
            title: fallbackTitle || 'Story Scene',
            durationInFrames: defaultDurationInFrames,
            headline: fallbackTitle || 'VibeMotion Scene',
            subtext: fallbackPrompt.slice(0, 260),
            visualConcept: 'Clean geometric accent backdrop with editorial story card',
            direction: languageMode === 'ur-rtl' || containsUrduScript(fallbackPrompt) ? 'rtl' : 'ltr',
          },
        ];

  return sourcePlans.map((plan, idx) => {
    const dur = Math.max(
      30,
      Math.min(900, Math.round(Number(plan.durationInFrames) || defaultDurationInFrames || 150))
    );
    const accent = idx % 2 === 0 ? primaryAccent : secondaryAccent;
    const altAccent = idx % 2 === 0 ? secondaryAccent : tertiaryAccent;

    const headlineText = (plan.headline || plan.title || fallbackTitle || `Scene ${idx + 1}`).trim();
    const bodyText = (plan.subtext || plan.dataHighlight || plan.visualConcept || headlineText).trim();
    const isRtl =
      plan.direction === 'rtl' ||
      languageMode === 'ur-rtl' ||
      containsUrduScript(`${headlineText} ${bodyText}`);
    const dir: 'ltr' | 'rtl' = isRtl ? 'rtl' : 'ltr';
    const fontFamily: 'urdu' | 'sans' = isRtl ? 'urdu' : 'sans';

    const paragraphStart = Math.min(12, Math.max(0, Math.floor(dur * 0.12)));

    const captions: SceneCaption[] = [];
    const cap1 = (plan.captionLine1 || headlineText).trim();
    const cap2 = (plan.captionLine2 || '').trim();
    if (cap1 && cap2 && cap2 !== cap1) {
      const mid = Math.round(dur * 0.5);
      captions.push(
        { id: `fb-cap-${idx}-0`, startFrame: 0, endFrame: mid, text: cap1.slice(0, 115), direction: dir },
        { id: `fb-cap-${idx}-1`, startFrame: mid, endFrame: dur, text: cap2.slice(0, 115), direction: dir }
      );
    } else if (cap1) {
      captions.push({
        id: `fb-cap-${idx}-0`,
        startFrame: 0,
        endFrame: dur,
        text: cap1.slice(0, 115),
        direction: dir,
      });
    }

    return {
      id: `scene-fb-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
      title: plan.title || `Scene ${idx + 1}`,
      durationInFrames: dur,
      backgroundColor: '#0B0C10',
      backgroundGradient: {
        type: 'linear',
        angle: 135,
        stops: [
          { offset: 0, color: '#0B0C10' },
          { offset: 1, color: '#141724' },
        ],
      },
      languageMode,
      captions,
      layers: [
        // 1. Clean 4-primitive geometric accent layer using Agent 1's palette
        {
          id: `fb-geo-${idx}-0`,
          name: `${plan.title || `Scene ${idx + 1}`} Accent Backdrop`,
          type: 'freeform-group',
          startFrame: 0,
          endFrame: dur,
          props: {
            text: '',
            subtext: '',
            color: '#F8FAFC',
            accentColor: accent,
            fontSize: 42,
            x: 50,
            y: 48,
            scale: 1,
            chartValues: [40, 70, 90],
            counterTarget: 100,
            elements: [
              {
                id: `fb-grid-${idx}`,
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
                id: `fb-ring-outer-${idx}`,
                kind: 'ring',
                x: 0,
                y: 0,
                radius: 215,
                strokeColor: accent,
                strokeWidth: 2,
                dashed: true,
                opacity: 0.34,
                keyframes: [
                  { frame: 0, scale: 0.85, rotation: 0, opacity: 0.15 },
                  { frame: Math.min(35, dur), scale: 1, rotation: 18, opacity: 0.36 },
                ],
              },
              {
                id: `fb-ring-inner-${idx}`,
                kind: 'ring',
                x: 0,
                y: 0,
                radius: 140,
                strokeColor: altAccent,
                strokeWidth: 1.8,
                opacity: 0.28,
                glow: 8,
              },
              {
                id: `fb-frame-line-${idx}`,
                kind: 'line',
                x: -280,
                y: -170,
                x2: 280,
                y2: -170,
                strokeColor: altAccent,
                strokeWidth: 2,
                opacity: 0.42,
              },
            ],
          },
          motionCurve: {
            preset: 'easeOutExpo',
            easeIn: 0.18,
            easeOut: 0.72,
            bounce: 0.15,
            speed: 1,
            targetPeak: 1,
          },
        },
        // 2. Animated Headline Layer
        {
          id: `fb-head-${idx}-1`,
          name: 'Headline',
          type: 'kinetic-text',
          startFrame: 0,
          endFrame: dur,
          props: {
            text: headlineText,
            subtext: '',
            color: '#F8FAFC',
            accentColor: accent,
            fontSize: isRtl ? 46 : 52,
            x: 50,
            y: 22,
            scale: 1,
            chartValues: [40, 70, 90],
            counterTarget: 100,
            textDirection: dir,
            fontFamily,
          },
          motionCurve: {
            preset: 'spring',
            easeIn: 0.2,
            easeOut: 0.75,
            bounce: 0.3,
            speed: 1.05,
            targetPeak: 1.05,
          },
        },
        // 3. Editorial Paragraph Summary Layer
        {
          id: `fb-para-${idx}-2`,
          name: 'Editorial Summary',
          type: 'editorial-paragraph',
          startFrame: paragraphStart,
          endFrame: dur,
          props: {
            text: plan.dataHighlight ? `${plan.title} · ${plan.dataHighlight}` : plan.title,
            subtext: bodyText,
            color: '#F8FAFC',
            accentColor: altAccent,
            fontSize: isRtl ? 26 : 25,
            x: 50,
            y: 55,
            scale: 1,
            chartValues: [40, 70, 90],
            counterTarget: 100,
            textDirection: dir,
            fontFamily,
          },
          motionCurve: {
            preset: 'easeOutExpo',
            easeIn: 0.2,
            easeOut: 0.78,
            bounce: 0.2,
            speed: 1,
            targetPeak: 1,
          },
        },
      ],
    };
  });
}

function getLanguageDirective(languageMode: LanguageMode): string {
  if (languageMode === 'ur-rtl') {
    return `LANGUAGE MODE: NATURAL PAKISTANI URDU NASTALIQ RTL ("ur-rtl").
- Write ALL headlines, editorial paragraphs, subtext, and kinetic captions in natural, grammatically accurate, idiomatic Pakistani Urdu (فصیح اور بامحاورہ اردو) — NEVER awkward literal word-for-word English translations!
- Use authentic Pakistani Urdu phrasing, proper gender/verb agreement (مذکر/مؤنث اور فعل کی درست مطابقت), and dignified cultural or commercial tone.
- If the user wrote Roman Urdu or English, adapt it fluidly into idiomatic Urdu Nastaliq script.
- Set textDirection: "rtl" and fontFamily: "urdu" on EVERY Urdu text layer, and direction: "rtl" on captions.
- Keep numerals/prices crisp (e.g. 60%, Rs. 2,499, 1673).`;
  }
  if (languageMode === 'bilingual') {
    return `LANGUAGE MODE: BILINGUAL PAKISTANI URDU + ENGLISH ("bilingual").
- Pair natural, grammatically accurate, idiomatic Pakistani Urdu (فصیح اور بامحاورہ اردو — never robotic literal translation) primary headlines or narrative copy (textDirection: "rtl", fontFamily: "urdu") alongside crisp English subtext, dates, metrics, or callouts.
- Include bilingual or Urdu/English caption cues so both Urdu and English viewers can follow effortlessly.`;
  }
  return `LANGUAGE MODE: ENGLISH ("en").
- Write sharp, authoritative, well-crafted modern English copy with textDirection: "ltr" and fontFamily: "sans".`;
}

function getProviderLabel(cfg: ProviderRequestConfig): string {
  switch (cfg.provider) {
    case 'byok-gemini':
      return 'Google Gemini API (BYOK)';
    case 'anthropic':
      return `Anthropic ${cfg.modelId || 'claude-sonnet-4-5'}`;
    case 'openai':
      return `OpenAI ${cfg.modelId || 'gpt-4o'}`;
    case 'openrouter-custom':
      return `Custom (${cfg.modelId || 'OpenAI-Compatible'})`;
    default:
      return 'Built-in Google AI Studio Gemini';
  }
}

async function callStructuredLLM(args: {
  cfg: ProviderRequestConfig;
  systemInstruction: string;
  userPrompt: string;
  geminiSchema: Record<string, unknown>;
  fallbackJsonHint: string;
  onFailover?: (nextModel: string, note: string, backendOverride?: RuntimeBackendLabel) => void;
}): Promise<{
  data: unknown;
  runtimeBackend: RuntimeBackendLabel;
  modelUsed: string;
  failoverNotes: string[];
}> {
  const { cfg, systemInstruction, userPrompt, geminiSchema, fallbackJsonHint, onFailover } = args;

  if (cfg.provider === 'anthropic') {
    if (!cfg.customApiKey.trim()) {
      throw new Error('No Anthropic API key provided. Enter your key in AI Engine & BYOK settings.');
    }
    const model = cfg.modelId.trim() || 'claude-sonnet-4-5';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': cfg.customApiKey.trim(),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 16384,
        system: `${systemInstruction}\n${fallbackJsonHint}\nRespond strictly with raw valid JSON and no markdown fences.`,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Anthropic API Error (${res.status}): ${errBody.slice(0, 220)}`);
    }
    const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
    const rawText = data.content?.find((c) => c.type === 'text')?.text || '{}';
    return {
      data: parseModelJson(rawText),
      runtimeBackend: 'Custom BYOK',
      modelUsed: model,
      failoverNotes: [],
    };
  }

  if (cfg.provider === 'openai' || cfg.provider === 'openrouter-custom') {
    const isCustom = cfg.provider === 'openrouter-custom';
    const baseUrl = isCustom ? cfg.customBaseUrl.trim() : 'https://api.openai.com/v1';
    const model = cfg.modelId.trim() || (isCustom ? '' : 'gpt-4o');
    if (!cfg.customApiKey.trim() || !baseUrl || !model) {
      throw new Error(
        isCustom
          ? 'Base URL, Model ID, and API Key are required for Custom OpenAI-Compatible endpoints.'
          : 'No OpenAI API key provided. Enter your key in AI Engine & BYOK settings.'
      );
    }

    const normalizedBase = baseUrl.replace(/\/+$/, '');
    const endpoint = normalizedBase.endsWith('/chat/completions')
      ? normalizedBase
      : `${normalizedBase}/chat/completions`;
    const isReasoningModel = /^o[134]/i.test(model);

    const payload: Record<string, unknown> = {
      model,
      messages: [
        {
          role: isReasoningModel ? 'developer' : 'system',
          content: `${systemInstruction}\n${fallbackJsonHint}\nRespond strictly with a single raw JSON object.`,
        },
        { role: 'user', content: userPrompt },
      ],
    };
    if (!isReasoningModel) {
      payload.response_format = { type: 'json_object' };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.customApiKey.trim()}`,
    };
    if (normalizedBase.includes('openrouter.ai')) {
      headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
      headers['X-Title'] = 'VibeMotion Studio';
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(
        `${isCustom ? 'Custom Endpoint' : 'OpenAI'} API Error (${res.status}): ${errBody.slice(0, 220)}`
      );
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = data.choices?.[0]?.message?.content || '{}';
    return {
      data: parseModelJson(rawText),
      runtimeBackend: 'Custom BYOK',
      modelUsed: model,
      failoverNotes: [],
    };
  }

  // Built-in Platform Gemini (AI Studio / Vertex AI) OR BYOK Gemini API with Multi-Model Fallback Cascade
  const {
    result: parsedData,
    runtimeBackend,
    modelUsed,
    failoverNotes,
  } = await runGeminiWithVertexFallback({
    provider: cfg.provider,
    customApiKey: cfg.customApiKey,
    models: GEMINI_FALLBACK_MODELS,
    timeoutMs: MODEL_ATTEMPT_TIMEOUT_MS,
    onFailover,
    execute: async (ai, model, signal) => {
      const baseConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: geminiSchema,
        maxOutputTokens: 16384,
        abortSignal: signal,
      };
      const thinkingLevel = getThinkingLevelForModel(model);
      let response;
      try {
        response = await ai.models.generateContent({
          model,
          contents: userPrompt,
          config: {
            ...baseConfig,
            thinkingConfig: { thinkingLevel },
          },
        });
      } catch (err: unknown) {
        if (isResponseMimeTypeUnsupportedError(err)) {
          // Fallback without responseMimeType/responseSchema only if an endpoint explicitly rejects them
          response = await ai.models.generateContent({
            model,
            contents: userPrompt,
            config: {
              systemInstruction: `${systemInstruction}\n${fallbackJsonHint}\nRespond strictly with a single valid JSON object and no markdown fences.`,
              maxOutputTokens: 16384,
              abortSignal: signal,
            },
          });
        } else if (isThinkingConfigUnsupportedError(err)) {
          // Gracefully retry immediately without thinkingConfig while keeping responseMimeType: "application/json"
          try {
            response = await ai.models.generateContent({
              model,
              contents: userPrompt,
              config: baseConfig,
            });
          } catch (innerErr: unknown) {
            if (!isResponseMimeTypeUnsupportedError(innerErr)) {
              throw innerErr;
            }
            response = await ai.models.generateContent({
              model,
              contents: userPrompt,
              config: {
                systemInstruction: `${systemInstruction}\n${fallbackJsonHint}\nRespond strictly with a single valid JSON object and no markdown fences.`,
                maxOutputTokens: 16384,
                abortSignal: signal,
              },
            });
          }
        } else {
          throw err;
        }
      }
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error(`Empty response received from ${model}.`);
      }
      // Run parseModelJson (with jsonrepair) INSIDE the cascade loop so unrepairable SyntaxErrors fail over to the next model
      return parseModelJson(rawText);
    },
  });

  return { data: parsedData, runtimeBackend, modelUsed, failoverNotes };
}

// Local JSON fallback project store for guest/offline ?project=<id> share links
function loadLocalProjectsStore(): Record<string, unknown> {
  try {
    if (!fs.existsSync(LOCAL_PROJECTS_FILE)) return {};
    const raw = fs.readFileSync(LOCAL_PROJECTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalProjectsStore(store: Record<string, unknown>) {
  try {
    fs.writeFileSync(LOCAL_PROJECTS_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only filesystem environments
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const vertex = getVertexConfig();
    res.json({
      ok: true,
      platformGeminiConfigured: Boolean(process.env.GEMINI_API_KEY) || vertex.preferVertexAi,
      multiAgentEnabled: true,
      vertexAiPreferred: vertex.preferVertexAi,
      vertexProject: vertex.project,
      vertexLocation: vertex.location,
      runtimeBackend: getDefaultPlatformBackendLabel(),
      defaultModel: GEMINI_FALLBACK_MODELS[0],
      fallbackModels: GEMINI_FALLBACK_MODELS,
    });
  });

  // Express local project fallback endpoints (complements Firebase Firestore)
  app.get('/api/projects', (_req: Request, res: Response) => {
    const store = loadLocalProjectsStore();
    const list = Object.values(store) as Array<{ updatedAtMs?: number }>;
    list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    res.json({ projects: list.slice(0, 30) });
  });

  app.get('/api/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const store = loadLocalProjectsStore();
    const project = store[id];
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ project });
  });

  app.post('/api/projects', (req: Request, res: Response) => {
    const project = req.body as { id?: string };
    if (!project || typeof project.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(project.id)) {
      res.status(400).json({ error: 'Valid project id is required.' });
      return;
    }
    const store = loadLocalProjectsStore();
    store[project.id] = project;
    // Keep file tidy (max 50 projects)
    const keys = Object.keys(store);
    if (keys.length > 50) {
      delete store[keys[0]];
    }
    saveLocalProjectsStore(store);
    res.json({ ok: true, id: project.id });
  });

  app.delete('/api/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    const store = loadLocalProjectsStore();
    if (store[id]) {
      delete store[id];
      saveLocalProjectsStore(store);
    }
    res.json({ ok: true });
  });

  // Server-side Gemini Multimodal Audio Transcription (plain-text mode: gemini-3.1-flash-lite -> gemini-4-hydrogen -> gemini-3.5-flash-lite)
  app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
    try {
      const {
        audioBase64,
        mimeType = 'audio/webm',
        languageMode = 'bilingual',
        provider = 'platform-gemini',
        customApiKey = '',
      } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        languageMode?: LanguageMode;
        provider?: ProviderId;
        customApiKey?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'audioBase64 payload is required.' });
        return;
      }

      const effectiveProvider: ProviderId =
        normalizeProviderId(provider) === 'byok-gemini' ? 'byok-gemini' : 'platform-gemini';
      const effectiveCustomKey =
        effectiveProvider === 'byok-gemini' ? customApiKey.trim() : '';

      const rawMime = (mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
      const safeMime =
        rawMime === 'audio/mp4' ||
        rawMime === 'audio/wav' ||
        rawMime === 'audio/webm' ||
        rawMime === 'audio/ogg' ||
        rawMime === 'audio/mpeg'
          ? rawMime
          : 'audio/webm';

      const promptHint =
        languageMode === 'ur-rtl'
          ? 'Transcribe this spoken audio accurately into clean, natural Pakistani Urdu script (اردو) suitable as a motion-graphics prompt. Return ONLY the exact transcribed text with zero commentary, quotes, or prefixes.'
          : languageMode === 'bilingual'
          ? 'Transcribe this spoken audio accurately. It may contain English, Urdu, or Roman Urdu mixed together. Preserve Urdu and English words cleanly as a studio prompt. Return ONLY the transcription text with zero commentary or explanations.'
          : 'Transcribe this spoken audio accurately into clean English prompt text (preserving any Urdu/Roman Urdu names naturally). Return ONLY the transcription text with zero commentary, quotes, or prefixes.';

      const audioPart = {
        inlineData: {
          mimeType: safeMime,
          data: audioBase64,
        },
      };

      const { result: transcript, runtimeBackend, modelUsed } = await runGeminiWithVertexFallback({
        provider: effectiveProvider,
        customApiKey: effectiveCustomKey,
        models: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
        timeoutMs: 30000,
        execute: async (ai, model, signal) => {
          const baseConfig = {
            maxOutputTokens: 512,
            abortSignal: signal,
          };
          let response;
          if (model === 'gemini-4-hydrogen') {
            try {
              response = await ai.models.generateContent({
                model,
                contents: [{ role: 'user', parts: [audioPart, { text: promptHint }] }],
                config: {
                  ...baseConfig,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              });
            } catch (err: unknown) {
              if (!isThinkingConfigUnsupportedError(err)) {
                throw err;
              }
              response = await ai.models.generateContent({
                model,
                contents: [{ role: 'user', parts: [audioPart, { text: promptHint }] }],
                config: baseConfig,
              });
            }
          } else {
            response = await ai.models.generateContent({
              model,
              contents: [{ role: 'user', parts: [audioPart, { text: promptHint }] }],
              config: baseConfig,
            });
          }
          return (response.text || '').trim().replace(/^["']|["']$/g, '');
        },
      });

      res.json({ transcript, runtimeBackend, activeModel: modelUsed });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Audio transcription failed';
      res.status(500).json({ error: msg });
    }
  });

  // Core 3-Agent Sequential Pipeline with Live SSE Agent Trace
  app.post('/api/motion/agents/run', async (req: Request, res: Response) => {
    const {
      prompt,
      promptMode = 'new-scene',
      selectedLayer,
      brandKit,
      languageMode = 'en',
      aspectRatio = '16:9',
      provider = 'platform-gemini',
      customApiKey = '',
      modelId = '',
      customBaseUrl = '',
    } = req.body as {
      prompt?: string;
      promptMode?: 'new-scene' | 'edit-layer';
      selectedLayer?: MotionLayer;
      brandKit?: { primaryColor?: string; accentColor?: string; surfaceColor?: string };
      languageMode?: LanguageMode;
      aspectRatio?: '16:9' | '9:16' | '1:1';
      provider?: ProviderId;
      customApiKey?: string;
      modelId?: string;
      customBaseUrl?: string;
    };

    if (!prompt || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Send SSE comment heartbeat every 4s so proxies / Cloud Run never drop idle streams
    const keepaliveTimer = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 4000);
    req.on('close', () => {
      clearInterval(keepaliveTimer);
    });

    const safeProvider = normalizeProviderId(provider);
    const cfg: ProviderRequestConfig = {
      provider: safeProvider,
      customApiKey: safeProvider === 'platform-gemini' ? '' : customApiKey.trim(),
      modelId,
      customBaseUrl,
    };
    const providerLabel = getProviderLabel(cfg);
    let activeRuntimeBackend: RuntimeBackendLabel =
      cfg.provider === 'platform-gemini' ? getDefaultPlatformBackendLabel() : 'Custom BYOK';
    let activeModel: string =
      cfg.provider === 'anthropic'
        ? cfg.modelId.trim() || 'claude-sonnet-4-5'
        : cfg.provider === 'openai'
        ? cfg.modelId.trim() || 'gpt-4o'
        : cfg.provider === 'openrouter-custom'
        ? cfg.modelId.trim() || 'custom'
        : GEMINI_FALLBACK_MODELS[0];
    const isEdit = promptMode === 'edit-layer' && Boolean(selectedLayer);
    const langDirective = getLanguageDirective(languageMode);
    const userConstraints = parseUserSceneConstraints(prompt);

    const trace: AgentStepTrace[] = [
      {
        agentId: 'director',
        name: 'Agent 1 · Creative Director',
        role: 'Storyboard, Pacing & Kinetic Script',
        status: 'idle',
        summary: 'Waiting for creative brief...',
        decisions: [],
      },
      {
        agentId: 'architect',
        name: 'Agent 2 · Procedural Motion Architect',
        role: 'Vector Synthesis, Charts & 0–250% Keyframes',
        status: 'idle',
        summary: 'Waiting for storyboard contract...',
        decisions: [],
      },
      {
        agentId: 'qa',
        name: 'Agent 3 · Self-Healing QA & Accessibility',
        role: 'Instant WCAG AA Contrast, Overflow, Chart Math & Captions',
        status: 'idle',
        summary: 'Waiting for Scene Graph JSON...',
        decisions: [],
      },
    ];

    const emitTrace = () =>
      sendEvent('agent_update', {
        trace,
        provider: providerLabel,
        runtimeBackend: activeRuntimeBackend,
        activeModel,
      });

    const createFailoverHandler =
      (agentIndex: number) =>
      (nextModel: string, note: string, backendOverride?: RuntimeBackendLabel) => {
        activeModel = nextModel;
        if (backendOverride) {
          activeRuntimeBackend = backendOverride;
        }
        trace[agentIndex] = {
          ...trace[agentIndex],
          decisions: [...trace[agentIndex].decisions, note],
        };
        emitTrace();
      };

    try {
      // ================================================================
      // AGENT 1: Creative Director Agent
      // ================================================================
      const t1 = Date.now();
      const targetSceneCountDesc = userConstraints.sceneCount
        ? `EXACTLY ${userConstraints.sceneCount} scene${userConstraints.sceneCount > 1 ? 's' : ''}`
        : '2 to 3 scenes';
      const targetDurationDesc = userConstraints.durationInFrames
        ? `EXACTLY ${userConstraints.durationSeconds}s (${userConstraints.durationInFrames} frames at 30 FPS)`
        : '5.0s (150 frames at 30 FPS) by default';

      trace[0] = {
        ...trace[0],
        status: 'running',
        summary: isEdit
          ? 'Analyzing selected layer edit intent & motion direction...'
          : `Designing ${targetSceneCountDesc} (${aspectRatio}, ${languageMode})...`,
        decisions: [],
      };
      emitTrace();

      const isPromoOrAdIntent =
        /\b(ad|advert|advertisement|promo|promotional|commercial|sale|discount|off|offer|shop|store|buy|order|subscribe|cta|call\s+to\s+action|launch\s+reel|product\s+launch|deal|coupon|menu|restaurant|boutique|clinic|delivery|whatsapp|price|rs\.?|pkr|\$)\b|سیل|ڈسکاؤنٹ|آفر|خرید|آرڈر|دکان|بکنگ/i.test(
          prompt
        );
      const isBusinessOrMetricsIntent =
        isPromoOrAdIntent ||
        /\b(saas|arr|mrr|kpi|revenue|growth|profit|finance|financial|fintech|startup|metric|metrics|chart|bar\s+chart|graph|data|analytics|dashboard|quarterly|q[1-4]|sales|conversion|roi|market\s+share|benchmark|statistics|percent|%)\b/i.test(
          prompt
        );

      const directorSystem = `You are Agent 1 (Creative Director) of VibeMotion Studio.
Convert the user's raw prompt (which may be English, Urdu, Roman Urdu, or voice-transcribed) into a tight, agency-grade storyboard plan for a 30 FPS 2D motion graphics video (${aspectRatio} aspect ratio).
${langDirective}
STRICT PROMPT-TO-VISUAL SEMANTIC ALIGNMENT:
- EVERY single scene, headline, subtext, color palette, and visualConcept MUST directly illustrate the exact subject, facts, and tone of the user's prompt.
- NEVER invent unrelated corporate/SaaS buzzwords, fake KPI stats (like "+312%" or "Q4 ARR"), "Brand Emblem", or generic filler concepts unless the user explicitly requested them.
- For visualConcept, describe concrete, recognizable subject-specific imagery (e.g. a tilted multi-tiered tower with plumb-line angle diagram for the Leaning Tower of Pisa, a structured chronological timeline with milestones/arrows for historical events, labeled geometric figures for math proofs, or clean conceptual diagrams for explainers).
STRICT NO UNSOLICITED MARKETING CTA RULE:
${
  isPromoOrAdIntent
    ? '- The user requested a promotional/commercial piece, so a relevant closing call-to-action matching their offer is appropriate on the final scene.'
    : '- STRICTLY FORBIDDEN: NEVER insert promotional calls-to-action such as "Click here to buy", "Visit the link", "Shop now", "Subscribe today", "Order now", or fake URLs on scene 2, scene 3, or closing scenes! End the final scene with a thoughtful summary, key takeaway insight, or memorable closing visual grounded in the topic.'
}
STRICT SCENE COUNT & DURATION RULES:
- Scene Count: Generate ${targetSceneCountDesc}. ${
        userConstraints.sceneCount
          ? `DO NOT add extra scenes — storyboardScenes MUST have length ${userConstraints.sceneCount}.`
          : 'Default to 2–3 cohesive scenes when the user did not specify a count.'
      }
- Scene Duration: Set durationInFrames to ${targetDurationDesc}.
${
  userConstraints.isParagraphRequest
    ? `- PARAGRAPH / EXPLAINER MANDATE: The user asked for an explanation, history, or detailed description. Write a rich, informative, well-structured 3–5 sentence paragraph inside each scene's "subtext" field (NOT a 4-word tagline!) paired with a crisp "headline".`
    : isPromoOrAdIntent
    ? '- Structure the arc naturally: Scene 1 hook, Scene 2 offer/highlights, Scene 3 (if present) relevant closing action.'
    : '- Structure the arc naturally for the subject: Scene 1 compelling introduction/hook, Scene 2 core explanation/story/visual illustration, Scene 3 (if present) thoughtful synthesis or key takeaway (NO ad CTAs!).'
}`;

      const directorPrompt = isEdit
        ? `User wants to modify an existing layer:\nCurrent Layer: ${JSON.stringify(
            selectedLayer
          )}\nInstruction: "${prompt}"\nReturn a 1-scene storyboard describing the exact upgraded headline, subtext, visual direction, and palette.`
        : `Brief: "${prompt}"\nAspect Ratio: ${aspectRatio}\nRequired Scene Count: ${
            userConstraints.sceneCount ?? '2 to 3 (default)'
          }\nRequired Duration Per Scene: ${
            userConstraints.durationInFrames
              ? `${userConstraints.durationInFrames} frames (${userConstraints.durationSeconds}s)`
              : '150 frames (5.0s default)'
          }\nOptional Brand Kit hint: Primary ${
            brandKit?.primaryColor || '#6366F1'
          }, Accent ${brandKit?.accentColor || '#10B981'}.\nPlan the storyboard with vivid headlines, detailed subtext/paragraphs where requested, subject-faithful visual concepts, and kinetic captions. Avoid generic SaaS filler or unsolicited ad CTAs.`;

      const directorResult = await callStructuredLLM({
        cfg,
        systemInstruction: directorSystem,
        userPrompt: directorPrompt,
        geminiSchema: DIRECTOR_STORYBOARD_SCHEMA,
        fallbackJsonHint:
          'Return JSON: { projectTitle, narrativeSummary, paletteHex: ["#..."], decisions: ["..."], storyboardScenes: [{ title, durationInFrames, headline, subtext, visualConcept, dataHighlight?, captionLine1?, captionLine2?, direction: "ltr"|"rtl" }] }.',
        onFailover: createFailoverHandler(0),
      });
      activeRuntimeBackend = directorResult.runtimeBackend;
      activeModel = directorResult.modelUsed;
      const storyboard = directorResult.data as {
        projectTitle?: string;
        narrativeSummary?: string;
        paletteHex?: string[];
        decisions?: string[];
        storyboardScenes?: Array<{
          title: string;
          durationInFrames: number;
          headline: string;
          subtext: string;
          visualConcept: string;
          dataHighlight?: string;
          captionLine1?: string;
          captionLine2?: string;
          direction: 'ltr' | 'rtl';
        }>;
      };

      const maxAllowedScenes = userConstraints.sceneCount ?? 3;
      const rawPlanned = Array.isArray(storyboard.storyboardScenes)
        ? storyboard.storyboardScenes.slice(0, maxAllowedScenes)
        : [];
      const plannedScenes = rawPlanned.map((sc) => ({
        ...sc,
        durationInFrames:
          userConstraints.durationInFrames ??
          Math.max(60, Math.min(600, Math.round(Number(sc.durationInFrames) || 150))),
      }));
      const effectiveTargetCount = userConstraints.sceneCount ?? Math.max(1, plannedScenes.length || 2);
      const totalPlannedSec = (
        plannedScenes.reduce((s, sc) => s + (Number(sc.durationInFrames) || 150), 0) / 30
      ).toFixed(1);

      trace[0] = {
        ...trace[0],
        status: 'completed',
        durationMs: Date.now() - t1,
        summary:
          storyboard.narrativeSummary ||
          `Planned ${plannedScenes.length || effectiveTargetCount} scene${
            (plannedScenes.length || effectiveTargetCount) > 1 ? 's' : ''
          } (${totalPlannedSec}s at 30 FPS)`,
        decisions: [
          ...directorResult.failoverNotes,
          ...(Array.isArray(storyboard.decisions) ? storyboard.decisions.slice(0, 3) : []),
          `Storyboard: ${plannedScenes.length || effectiveTargetCount} scene${
            (plannedScenes.length || effectiveTargetCount) > 1 ? 's' : ''
          } · ${totalPlannedSec}s · ${aspectRatio}`,
        ].slice(0, 5),
      };
      emitTrace();

      // ================================================================
      // AGENT 2: Procedural Motion Architect Agent
      // ================================================================
      const t2 = Date.now();
      trace[1] = {
        ...trace[1],
        status: 'running',
        summary: isEdit
          ? 'Synthesizing updated vector layer & motion curve...'
          : `Synthesizing ${effectiveTargetCount} bespoke 2D vector scene${
              effectiveTargetCount > 1 ? 's' : ''
            } & 0–250% keyframes...`,
        decisions: [],
      };
      emitTrace();

      const architectSystem = `You are Agent 2 (Procedural Motion Architect) of VibeMotion Studio.
${SYSTEM_DIRECTOR_PROMPT}
${langDirective}
CRITICAL PROMPT-TO-VISUAL ALIGNMENT & DESIGN RULES:
1. Build bespoke, topic-authentic 2D vector compositions with clean matte backgrounds (#0B0C10, #12141B, or subtle dark gradients tuned to the subject's mood).
2. EVERY layer (headline, editorial-paragraph, freeform-group vector illustration, chart, and palette) MUST directly illustrate the exact subject, facts, and tone of the user's prompt.
3. STRICTLY NO GENERIC SAAS FILLER OR UNSOLICITED AD CTAs:
   ${
     isBusinessOrMetricsIntent
       ? '- Business/data widgets ("bar-chart", "counter", "saas-card") are allowed ONLY when directly backed by facts/numbers in the prompt and storyboard.'
       : '- STRICTLY FORBIDDEN for this topic: DO NOT use "bar-chart", "counter" (like "+312%"), "saas-card", deploy buttons, "Brand Emblem", or random unrelated floating circles/rectangles! Use ONLY "freeform-group" (recognizable subject visuals), "kinetic-text", and "editorial-paragraph".'
   }
   ${
     isPromoOrAdIntent
       ? '- Promotional copy may only reflect the user’s actual offer.'
       : '- NEVER emit promotional calls-to-action ("Click here to buy", "Visit the link", "Shop now", "Subscribe today", or fake URLs) in any layer or closing scene. End with a thoughtful takeaway or closing visual.'
   }
4. Combine 2 to 3 staggered layers per scene: a purposeful, recognizable "freeform-group" illustration (strictly 4 to 10 concise atomic elements with coordinates/numbers rounded to 1 decimal place — NEVER empty, NEVER random meaningless blobs!) PLUS crisp foreground layers ("editorial-paragraph" and/or "kinetic-text"${
        isBusinessOrMetricsIntent ? ', or "bar-chart"/"counter"/"saas-card" when relevant' : ''
      }).
   - Examples of purposeful "freeform-group" artwork: a tilted stacked architectural tower + vertical plumb-line & lean angle arc for the Leaning Tower of Pisa; horizontal milestone rail + dated node circles + directional arrows for a historical timeline; stylized domes/arches for Mughal architecture; labeled polygons + angle arcs for geometry proofs.
5. MULTI-LINE PARAGRAPH / EXPLAINER RULE:
   - Whenever the user asks to explain, describe, tell history, or write a paragraph (e.g., history of Lahore's Badshahi Mosque, Leaning Tower of Pisa, biographies, cultural stories, educational explainers), YOU MUST include an "editorial-paragraph" layer where props.text is the crisp card heading and props.subtext is a rich, informative 3–5 sentence paragraph (40–90 words) — NEVER replace it with a tiny 4-word headline!
   - Pair the "editorial-paragraph" layer (y: 54, fontSize: 26) with a recognizable thematic "freeform-group" visual stage (NO math vertex letters unless math!).
6. FOR EXPLICIT MATH OR GEOMETRY PROOFS ONLY (e.g. parallelograms, Pythagorean theorem proof, triangles, circles, physics vectors):
   - Construct mathematically accurate vector diagrams inside "freeform-group" using "polygon" with exact vertex "points", "vertexLabels", "line"/"arrow" with parallelTicks/tickMarks, "arc" angle markers, and "math-badge" formulas.
   - FOR ALL NON-MATH SCENES (history, landmarks, culture, business, promos, SaaS): STRICTLY FORBIDDEN to use vertexLabels ("A","B","C","D","E"), parallelTicks, or tickMarks!
7. Keep foreground content vertically within y: 20..72 so it never collides with bottom kinetic captions.
8. For Urdu text, ALWAYS set props.textDirection = "rtl" and props.fontFamily = "urdu" and write natural, idiomatic Pakistani Urdu (فصیح اور بامحاورہ اردو).
9. Use expressive motionCurve presets ("spring", "overshoot", "easeOutExpo") with targetPeak between 1.0 and 1.18 for crisp kinetic motion.
10. STRICTLY OBEY THE EXACT SCENE COUNT (${effectiveTargetCount}) AND EXACT durationInFrames (${
        userConstraints.durationInFrames ?? 'from storyboard'
      })!`;

      if (isEdit && selectedLayer) {
        const architectPrompt = `Update this selected MotionLayer based on Agent 1's creative direction:\nSelected Layer:\n${JSON.stringify(
          selectedLayer
        )}\nDirector Plan:\n${JSON.stringify(storyboard)}\nUser Instruction: "${prompt}"`;

        const editResult = await callStructuredLLM({
          cfg,
          systemInstruction: architectSystem,
          userPrompt: architectPrompt,
          geminiSchema: LAYER_SCHEMA,
          fallbackJsonHint: 'Return JSON for a single MotionLayer object.',
          onFailover: createFailoverHandler(1),
        });
        activeRuntimeBackend = editResult.runtimeBackend;
        activeModel = editResult.modelUsed;
        const editedLayer = editResult.data as MotionLayer;

        trace[1] = {
          ...trace[1],
          status: 'completed',
          durationMs: Date.now() - t2,
          summary: `Re-architected "${editedLayer.name || selectedLayer.name}" (${editedLayer.type})`,
          decisions: [
            ...editResult.failoverNotes,
            `Motion curve: ${editedLayer.motionCurve?.preset || 'spring'} (peak ${Math.round(
              (editedLayer.motionCurve?.targetPeak ?? 1) * 100
            )}%)`,
            editedLayer.props?.elements?.length
              ? `Synthesized ${editedLayer.props.elements.length} atomic vector elements`
              : `Updated ${editedLayer.type} layer constants & timing`,
          ].slice(0, 5),
        };
        emitTrace();

        // AGENT 3 QA on single edited layer
        const t3 = Date.now();
        trace[2] = {
          ...trace[2],
          status: 'running',
          summary: 'Auditing layer contrast, bounds & typography...',
          decisions: [],
        };
        emitTrace();

        const tempScene: MotionScene = {
          id: 'edit-audit',
          title: 'Edit Audit',
          durationInFrames: Math.max(90, editedLayer.endFrame || 150),
          backgroundColor: brandKit?.surfaceColor || '#090A0F',
          layers: [editedLayer],
        };
        const healed = runDeterministicQaHeal([tempScene], languageMode, aspectRatio, prompt);
        const finalLayer = healed.scenes[0].layers[0];
        finalLayer.id = selectedLayer.id;

        trace[2] = {
          ...trace[2],
          status: healed.healedCount > 0 ? 'healed' : 'completed',
          durationMs: Date.now() - t3,
          summary:
            healed.healedCount > 0
              ? `Self-healed ${healed.healedCount} accessibility/layout check${healed.healedCount > 1 ? 's' : ''}`
              : 'All WCAG AA & layout checks passed',
          decisions: healed.auditLog.slice(0, 4),
        };
        emitTrace();

        sendEvent('complete', {
          provider: providerLabel,
          runtimeBackend: activeRuntimeBackend,
          activeModel,
          mode: 'edit-layer',
          layer: finalLayer,
          trace,
        });
        res.end();
        return;
      }

      const architectPrompt = `Synthesize a complete MotionScene array with EXACTLY ${effectiveTargetCount} scene${
        effectiveTargetCount > 1 ? 's' : ''
      }${
        userConstraints.durationInFrames
          ? ` (each EXACTLY ${userConstraints.durationInFrames} frames / ${userConstraints.durationSeconds}s)`
          : ''
      } implementing Agent 1's storyboard below:\n${JSON.stringify({
        ...storyboard,
        storyboardScenes: plannedScenes,
      })}\nAspect Ratio: ${aspectRatio}\nOriginal User Prompt: "${prompt}"`;

      let rawScenes: MotionScene[] = [];
      let archNotes: string[] = [];
      let archFailoverNotes: string[] = [];
      let usedStoryboardSafetyNet = false;
      let safetyNetReason = '';

      try {
        const archResult = await callStructuredLLM({
          cfg,
          systemInstruction: architectSystem,
          userPrompt: architectPrompt,
          geminiSchema: MULTI_SCENE_BUNDLE_SCHEMA,
          fallbackJsonHint: `Return JSON: { scenes: [EXACTLY ${effectiveTargetCount} complete MotionScene object(s) with layers and backgroundGradient], architectureNotes: ["..."] }.`,
          onFailover: createFailoverHandler(1),
        });
        activeRuntimeBackend = archResult.runtimeBackend;
        activeModel = archResult.modelUsed;
        archFailoverNotes = archResult.failoverNotes;
        const archBundle = archResult.data as {
          scenes?: MotionScene[];
          architectureNotes?: string[];
        };
        rawScenes = Array.isArray(archBundle?.scenes) ? archBundle.scenes : [];
        archNotes = Array.isArray(archBundle?.architectureNotes)
          ? archBundle.architectureNotes
          : [];
      } catch (agent2Err: unknown) {
        usedStoryboardSafetyNet = true;
        safetyNetReason = summarizeOneLineError(agent2Err);
      }

      // Zero-Crash Storyboard Safety Net: if all 3 Agent 2 models failed or returned no scenes,
      // deterministically synthesize clean valid scenes directly from Agent 1's storyboard
      if (rawScenes.length === 0) {
        usedStoryboardSafetyNet = true;
        rawScenes = synthesizeFallbackScenesFromStoryboard({
          plannedScenes,
          paletteHex: storyboard.paletteHex,
          languageMode,
          fallbackTitle: storyboard.projectTitle || 'VibeMotion Scene',
          fallbackPrompt: prompt,
          defaultDurationInFrames: userConstraints.durationInFrames ?? 150,
        });
      }

      // Strictly enforce user-requested scene count and exact durationInFrames
      if (userConstraints.sceneCount !== null && rawScenes.length > userConstraints.sceneCount) {
        rawScenes = rawScenes.slice(0, userConstraints.sceneCount);
      }
      if (userConstraints.durationInFrames !== null) {
        const exactDur = userConstraints.durationInFrames;
        rawScenes = rawScenes.map((sc) => ({
          ...sc,
          durationInFrames: exactDur,
          layers: (sc.layers || []).map((layer) => {
            const origDur = Math.max(1, sc.durationInFrames || exactDur);
            const scaledStart = Math.max(
              0,
              Math.min(exactDur - 15, Math.round(((layer.startFrame || 0) / origDur) * exactDur))
            );
            const scaledEnd = Math.max(
              scaledStart + Math.min(15, exactDur),
              Math.min(exactDur, Math.round(((layer.endFrame || origDur) / origDur) * exactDur))
            );
            return {
              ...layer,
              startFrame: scaledStart,
              endFrame: scaledEnd,
            };
          }),
        }));
      }

      const totalLayers = rawScenes.reduce((sum, s) => sum + (s.layers?.length || 0), 0);
      const totalElements = rawScenes.reduce(
        (sum, s) =>
          sum +
          (s.layers || []).reduce((ls, l) => ls + (l.props?.elements?.length || 0), 0),
        0
      );

      trace[1] = {
        ...trace[1],
        status: usedStoryboardSafetyNet ? 'healed' : 'completed',
        durationMs: Date.now() - t2,
        summary: usedStoryboardSafetyNet
          ? `Synthesized fallback scenes from Agent 1 storyboard (${rawScenes.length} scene${
              rawScenes.length !== 1 ? 's' : ''
            }, ${totalLayers} layers)`
          : `Synthesized ${rawScenes.length} scene${
              rawScenes.length !== 1 ? 's' : ''
            }, ${totalLayers} layers & ${totalElements} vector primitives`,
        decisions: usedStoryboardSafetyNet
          ? [
              'Synthesized fallback scenes from Agent 1 storyboard',
              ...(safetyNetReason ? [`Agent 2 model failover detail: ${safetyNetReason}`] : []),
              `Generated ${rawScenes.length} scene${
                rawScenes.length !== 1 ? 's' : ''
              } with headline, editorial paragraph & 4-primitive accent layer`,
            ].slice(0, 5)
          : [
              ...archFailoverNotes,
              ...archNotes.slice(0, 2),
              `Compiled ${totalLayers} procedural layers across ${rawScenes.length} scene${
                rawScenes.length !== 1 ? 's' : ''
              }`,
            ].slice(0, 5),
      };
      emitTrace();

      // ================================================================
      // AGENT 3: Instant Deterministic Self-Healing QA & Accessibility (<50ms)
      // ================================================================
      const t3 = Date.now();
      trace[2] = {
        ...trace[2],
        status: 'running',
        summary:
          'Running instant deterministic WCAG AA contrast, vector primitive, chart math & overflow verification...',
        decisions: [],
      };
      emitTrace();

      // Hydrate synchronized kinetic captions directly from Agent 1's storyboard cues (zero 3rd LLM latency)
      const scenesWithStoryboardCaptions: MotionScene[] = rawScenes.map((sc, idx) => {
        const dur = Math.max(
          30,
          Math.min(
            900,
            Math.round(
              userConstraints.durationInFrames ??
                sc.durationInFrames ??
                plannedScenes[idx]?.durationInFrames ??
                150
            )
          )
        );
        if (Array.isArray(sc.captions) && sc.captions.length > 0) {
          return { ...sc, durationInFrames: dur };
        }
        const plan = plannedScenes[idx];
        const line1 = (plan?.captionLine1 || plan?.headline || '').trim();
        const line2 = (plan?.captionLine2 || plan?.subtext || '').trim();
        const dir: 'ltr' | 'rtl' =
          plan?.direction === 'rtl' || languageMode === 'ur-rtl' ? 'rtl' : 'ltr';
        const derivedCaptions: SceneCaption[] = [];
        if (line1 && line2 && line2 !== line1) {
          const mid = Math.round(dur * 0.5);
          derivedCaptions.push(
            { id: `cap-${idx}-0`, startFrame: 0, endFrame: mid, text: line1, direction: dir },
            { id: `cap-${idx}-1`, startFrame: mid, endFrame: dur, text: line2, direction: dir }
          );
        } else if (line1) {
          derivedCaptions.push({
            id: `cap-${idx}-0`,
            startFrame: 0,
            endFrame: dur,
            text: line1,
            direction: dir,
          });
        }
        return derivedCaptions.length > 0
          ? { ...sc, durationInFrames: dur, captions: derivedCaptions }
          : { ...sc, durationInFrames: dur };
      });

      // Deterministic programmatic QA self-healing (WCAG luminance math, empty-graphic synthesis, non-math label cleanup, overflow clamp, chart integrity, RTL enforcement)
      const healed = runDeterministicQaHeal(
        scenesWithStoryboardCaptions,
        languageMode,
        aspectRatio,
        prompt
      );
      const qaDurationMs = Math.max(1, Date.now() - t3);
      const totalCaptions = healed.scenes.reduce((acc, s) => acc + (s.captions?.length || 0), 0);

      trace[2] = {
        ...trace[2],
        status: healed.healedCount > 0 ? 'healed' : 'completed',
        durationMs: qaDurationMs,
        summary:
          healed.healedCount > 0
            ? `Self-healed ${healed.healedCount} QA items in ${qaDurationMs}ms · Verified WCAG AA & ${totalCaptions} captions`
            : `Passed WCAG AA, vector & overflow audit in ${qaDurationMs}ms · ${totalCaptions} captions synced`,
        decisions: healed.auditLog.slice(0, 5),
      };
      emitTrace();

      sendEvent('complete', {
        provider: providerLabel,
        runtimeBackend: activeRuntimeBackend,
        activeModel,
        mode: 'new-scene',
        projectTitle: storyboard.projectTitle,
        scenes: healed.scenes,
        trace,
      });
      res.end();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Multi-agent pipeline error';
      const activeIdx = trace.findIndex((t) => t.status === 'running');
      if (activeIdx >= 0) {
        trace[activeIdx] = {
          ...trace[activeIdx],
          status: 'error',
          summary: msg,
        };
      }
      sendEvent('error', { error: msg, trace });
      res.end();
    } finally {
      clearInterval(keepaliveTimer);
    }
  });

  // Preserve original single-shot endpoint for backward compatibility
  app.post('/api/motion/generate', async (req: Request, res: Response) => {
    try {
      const {
        prompt,
        promptMode = 'new-scene',
        selectedLayer,
        brandKit,
        provider = 'platform-gemini',
        customApiKey = '',
        modelId = '',
        customBaseUrl = '',
      } = req.body as {
        prompt?: string;
        promptMode?: 'new-scene' | 'edit-layer';
        selectedLayer?: unknown;
        brandKit?: { primaryColor?: string; accentColor?: string; surfaceColor?: string };
        provider?: ProviderId;
        customApiKey?: string;
        modelId?: string;
        customBaseUrl?: string;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const isEdit = promptMode === 'edit-layer' && Boolean(selectedLayer);
      const brandContext = brandKit
        ? `\nOptional Brand Kit hint: Primary ${brandKit.primaryColor}, Accent ${brandKit.accentColor}, Surface ${brandKit.surfaceColor}.`
        : '';

      const fullPrompt = isEdit
        ? `Modify the following selected 2D motion layer according to the user's instruction.\nCurrent Layer JSON:\n${JSON.stringify(
            selectedLayer
          )}\n\nUser Instruction: ${prompt}${brandContext}`
        : `Invent a bespoke 2D procedural motion graphics scene (150 frames at 30 FPS) tailored to:\n"${prompt}"${brandContext}`;

      const safeProvider = normalizeProviderId(provider);
      const cfg: ProviderRequestConfig = {
        provider: safeProvider,
        customApiKey: safeProvider === 'platform-gemini' ? '' : customApiKey.trim(),
        modelId,
        customBaseUrl,
      };

      const {
        data: result,
        runtimeBackend,
        modelUsed,
        failoverNotes,
      } = await callStructuredLLM({
        cfg,
        systemInstruction: SYSTEM_DIRECTOR_PROMPT,
        userPrompt: fullPrompt,
        geminiSchema: isEdit ? LAYER_SCHEMA : SCENE_SCHEMA,
        fallbackJsonHint: isEdit
          ? 'Return ONLY raw valid JSON for a single MotionLayer.'
          : 'Return ONLY raw valid JSON for a MotionScene.',
      });

      res.json({
        provider: getProviderLabel(cfg),
        runtimeBackend,
        activeModel: modelUsed,
        failoverNotes,
        mode: promptMode,
        data: result,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unexpected motion generation error';
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : true,
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VibeMotion Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

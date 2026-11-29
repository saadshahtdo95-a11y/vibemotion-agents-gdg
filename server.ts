import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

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
        'One of: circle, rounded-card, polygon, line, grid, ring, starburst, particles, svg-path, icon, text',
    },
    x: { type: Type.NUMBER, description: 'X offset in logical px relative to layer center (-520..520)' },
    y: { type: Type.NUMBER, description: 'Y offset in logical px relative to layer center (-300..300)' },
    width: { type: Type.NUMBER, description: 'Width in px for rounded-card, line, grid, particles' },
    height: { type: Type.NUMBER, description: 'Height in px for rounded-card, grid, particles' },
    radius: { type: Type.NUMBER, description: 'Radius in px for circle, ring, polygon, starburst, icon' },
    sides: { type: Type.INTEGER, description: 'Number of sides/points (3..12) for polygon or starburst' },
    rotation: { type: Type.NUMBER, description: 'Initial rotation in degrees' },
    color: { type: Type.STRING, description: 'Fill or primary hex color' },
    strokeColor: { type: Type.STRING, description: 'Optional stroke hex color' },
    strokeWidth: { type: Type.NUMBER, description: 'Stroke thickness in px' },
    opacity: { type: Type.NUMBER, description: 'Opacity 0.0 to 1.0' },
    glow: { type: Type.NUMBER, description: 'Optional glow blur px (0..36)' },
    text: { type: Type.STRING, description: 'Text content when kind is text' },
    fontSize: { type: Type.INTEGER, description: 'Font size px when kind is text (16..96)' },
    pathData: {
      type: Type.STRING,
      description: 'Valid SVG path d attribute centered near (0,0) when kind is svg-path',
    },
    iconName: {
      type: Type.STRING,
      description:
        'When kind is icon, one of: rocket, spark, bolt, shield, globe, play, heart, star, cpu, waves, compass, crown, music, flame',
    },
    particleCount: { type: Type.INTEGER, description: 'Particle count (10..48) when kind is particles' },
    keyframes: {
      type: Type.ARRAY,
      items: KEYFRAME_SCHEMA,
      description: '2 to 4 multi-step keyframes choreographing position, scale, rotation, opacity, color, blur',
    },
  },
  required: ['id', 'kind', 'x', 'y'],
};

const LAYER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING, description: 'Unique layer identifier' },
    name: { type: Type.STRING, description: 'Human-readable layer name' },
    type: {
      type: Type.STRING,
      description:
        'Prefer "freeform-group" for custom bespoke compositions! Also supports: kinetic-text, bar-chart, chat-bubbles, counter, saas-card, logo-intro',
    },
    startFrame: {
      type: Type.INTEGER,
      description: 'Start frame (0 to 60)',
    },
    endFrame: {
      type: Type.INTEGER,
      description: 'End frame (90 to 240, typically durationInFrames)',
    },
    props: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING, description: 'Primary headline or title' },
        subtext: { type: Type.STRING, description: 'Supporting subtitle or caption' },
        color: { type: Type.STRING, description: 'Primary text hex color e.g. #F8FAFC' },
        accentColor: {
          type: Type.STRING,
          description: 'Vibrant studio accent hex color tailored to prompt mood',
        },
        fontSize: { type: Type.INTEGER, description: 'Font size between 32 and 84' },
        x: {
          type: Type.NUMBER,
          description: 'Horizontal position 15 to 85 (50 is center)',
        },
        y: {
          type: Type.NUMBER,
          description: 'Vertical position 18 to 82 (50 is center)',
        },
        scale: {
          type: Type.NUMBER,
          description: 'Layer scale multiplier between 0.65 and 1.25',
        },
        chartValues: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
          description: 'Numeric values when type is bar-chart (otherwise [40, 75, 95])',
        },
        chartLabels: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional labels matching chartValues',
        },
        counterTarget: {
          type: Type.NUMBER,
          description: 'Target integer for counter animations (default 100)',
        },
        counterPrefix: { type: Type.STRING, description: 'Optional prefix like + or $' },
        counterSuffix: { type: Type.STRING, description: 'Optional suffix like % or x' },
        messages: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Up to 3 short chat messages when type is chat-bubbles',
        },
        variant: {
          type: Type.STRING,
          description: 'One of: default, reel-hook, split-comparison',
        },
        elements: {
          type: Type.ARRAY,
          items: FREEFORM_ELEMENT_SCHEMA,
          description:
            'Array of 4 to 10 bespoke atomic vector elements when type is "freeform-group"',
        },
        keyframes: {
          type: Type.ARRAY,
          items: KEYFRAME_SCHEMA,
          description: 'Optional layer-level multi-step keyframes',
        },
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
        preset: {
          type: Type.STRING,
          description: 'One of: spring, easeOutExpo, overshoot, slowInFastOut, linear',
        },
        easeIn: { type: Type.NUMBER, description: '0.0 to 0.95' },
        easeOut: { type: Type.NUMBER, description: '0.0 to 0.95' },
        bounce: { type: Type.NUMBER, description: '0.0 to 0.85' },
        speed: { type: Type.NUMBER, description: '0.5 to 2.0' },
        targetPeak: {
          type: Type.NUMBER,
          description: 'Uncompressed peak scale/value multiplier 0.5 to 1.8 (1.0 = 100%)',
        },
      },
      required: ['preset', 'easeIn', 'easeOut', 'bounce', 'speed'],
    },
  },
  required: ['id', 'name', 'type', 'startFrame', 'endFrame', 'props', 'motionCurve'],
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
        type: { type: Type.STRING, description: 'linear or radial' },
        angle: { type: Type.NUMBER, description: 'Angle in degrees for linear gradients (0..360)' },
        stops: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              offset: { type: Type.NUMBER, description: '0.0 to 1.0' },
              color: { type: Type.STRING, description: 'Hex color stop' },
            },
            required: ['offset', 'color'],
          },
        },
      },
      required: ['type', 'stops'],
    },
    layers: {
      type: Type.ARRAY,
      items: LAYER_SCHEMA,
    },
  },
  required: ['id', 'title', 'durationInFrames', 'backgroundColor', 'layers'],
};

const SYSTEM_DIRECTOR_PROMPT = `You are VibeMotion Studio's Senior 2D Procedural Motion Graphics Director (inspired by After Effects, Jitter, Cavalry, and Remotion).
You invent bespoke, deterministic 30 FPS vector compositions in Structured JSON format.

CRITICAL CREATIVE MANDATE:
1. NEVER force custom user prompts into generic template layouts! For every new scene prompt, invent a UNIQUE visual world, custom color palette, custom linear or radial backgroundGradient, bespoke choreography, and multi-step keyframes tailored specifically to the user's words.
2. Make "freeform-group" your PRIMARY layer type for custom scenes! Combine 2 to 3 staggered layers (e.g. a rich "freeform-group" visual stage with 5 to 9 atomic vector elements + an expressive "freeform-group" or "kinetic-text" typography layer, or combine a bespoke "freeform-group" backdrop with a data layer only if the user explicitly asks for a chart/counter/chat).
3. Inside "freeform-group" layers, compose rich atomic vector elements using:
   - "grid" (subtle geometric backdrop grid), "ring" (glowing orbital/radar rings), "circle" (accent spheres/glows),
   - "polygon" (triangles, hexagons, octagons with rotation keyframes), "starburst" (multi-point stars/flares),
   - "rounded-card" (floating glassmorphic/framed badges or panels), "line" (sweeping motion accents),
   - "particles" (ambient drifting starfield/sparks),
   - "svg-path" (custom vector silhouettes, waves, chevrons, arcs, ribbons using pathData centered near 0,0),
   - "icon" (crisp vector icons: rocket, spark, bolt, shield, globe, play, heart, star, cpu, waves, compass, crown, music, flame),
   - "text" (positioned kinetic callouts, labels, numbers).
4. Give elements multi-step "keyframes" arrays [{ frame, x, y, scale, rotation, opacity, color, blur }] across frames 0..140 so elements glide, orbit, morph color, rotate, pulse, and settle with cinema-grade motion choreography!
5. Avoid overlapping text on top of dense shapes unless cleanly framed inside a "rounded-card". Place headlines clearly (e.g. top y: 22 or left x: 30) and hero vector choreography in clear breathing space (center x: 50, y: 55 or right x: 68).
6. Valid motionCurve.preset values ONLY: "spring", "easeOutExpo", "overshoot", "slowInFastOut", "linear". Set targetPeak to 1.0 (or 1.15–1.4 for dramatic punch-in scenes).
7. Keep durationInFrames at 150 (5s at 30 FPS) unless the user specifies another length.`;

function stripJsonFences(rawText: string): unknown {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;
  return JSON.parse(jsonSlice);
}

function getSchemaHint(isEditLayer: boolean): string {
  return isEditLayer
    ? `Return ONLY raw valid JSON for a single MotionLayer: { id, name, type ("freeform-group"|"kinetic-text"|"bar-chart"|"chat-bubbles"|"counter"|"saas-card"|"logo-intro"), startFrame, endFrame, props: { text, subtext, color, accentColor, fontSize, x, y, scale, chartValues, chartLabels, counterTarget, counterPrefix, counterSuffix, messages, variant, elements?: [{ id, kind ("circle"|"rounded-card"|"polygon"|"line"|"grid"|"ring"|"starburst"|"particles"|"svg-path"|"icon"|"text"), x, y, width?, height?, radius?, sides?, rotation?, color?, strokeColor?, strokeWidth?, opacity?, glow?, text?, fontSize?, pathData?, iconName?, particleCount?, keyframes?: [{ frame, x?, y?, scale?, rotation?, opacity?, color?, blur? }] }], keyframes?: [...] }, motionCurve: { preset, easeIn, easeOut, bounce, speed, targetPeak } }.`
    : `Return ONLY raw valid JSON for a MotionScene: { id, title, durationInFrames (150), backgroundColor, backgroundGradient: { type ("linear"|"radial"), angle, stops: [{ offset, color }] }, layers: [2 to 3 MotionLayer objects with bespoke "freeform-group" atomic elements and multi-step keyframes] }.`;
}

async function callAnthropicProvider(
  apiKey: string,
  model: string,
  userPrompt: string,
  isEditLayer: boolean
): Promise<unknown> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: model || 'claude-sonnet-4-5',
      max_tokens: 4096,
      system: `${SYSTEM_DIRECTOR_PROMPT}\n${getSchemaHint(isEditLayer)}\nRespond strictly with raw JSON and no markdown fences.`,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Anthropic API Error (${res.status}): ${errBody.slice(0, 220)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const rawText = data.content?.find((c) => c.type === 'text')?.text || '{}';
  return stripJsonFences(rawText);
}

async function callOpenAICompatibleProvider(
  baseUrl: string,
  apiKey: string,
  model: string,
  userPrompt: string,
  isEditLayer: boolean,
  providerLabel: string
): Promise<unknown> {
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
        content: `${SYSTEM_DIRECTOR_PROMPT}\n${getSchemaHint(isEditLayer)}\nRespond strictly with a single raw JSON object.`,
      },
      { role: 'user', content: userPrompt },
    ],
  };

  if (!isReasoningModel) {
    payload.response_format = { type: 'json_object' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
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
    throw new Error(`${providerLabel} API Error (${res.status}): ${errBody.slice(0, 220)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawText = data.choices?.[0]?.message?.content || '{}';
  return stripJsonFences(rawText);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      platformGeminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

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
        provider?:
          | 'platform-gemini'
          | 'byok-gemini'
          | 'anthropic'
          | 'openai'
          | 'openrouter-custom';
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
        ? `\nOptional Brand Kit hint (you may override with a custom palette if the user's prompt evokes a specific color mood): Primary ${brandKit.primaryColor}, Accent ${brandKit.accentColor}, Surface ${brandKit.surfaceColor}.`
        : '';

      const fullPrompt = isEdit
        ? `Modify the following selected 2D motion layer according to the user's instruction. Keep or enhance rich vector choreography & keyframes.\nCurrent Layer JSON:\n${JSON.stringify(
            selectedLayer
          )}\n\nUser Instruction: ${prompt}${brandContext}`
        : `Invent a completely bespoke, unique 2D procedural motion graphics scene (150 frames at 30 FPS) tailored specifically to this brief:\n"${prompt}"\nUse a custom backgroundGradient and "freeform-group" atomic vector elements with multi-step keyframes so the visual style is unmistakably crafted for these exact words.${brandContext}`;

      // 1. Anthropic Claude API
      if (provider === 'anthropic') {
        if (!customApiKey.trim()) {
          res.status(400).json({
            error: 'No Anthropic API key provided. Enter your key in AI Engine & BYOK settings.',
          });
          return;
        }
        const chosenModel = modelId.trim() || 'claude-sonnet-4-5';
        const result = await callAnthropicProvider(
          customApiKey.trim(),
          chosenModel,
          fullPrompt,
          isEdit
        );
        res.json({
          provider: `Anthropic ${chosenModel}`,
          mode: promptMode,
          data: result,
        });
        return;
      }

      // 2. OpenAI API
      if (provider === 'openai') {
        if (!customApiKey.trim()) {
          res.status(400).json({
            error: 'No OpenAI API key provided. Enter your key in AI Engine & BYOK settings.',
          });
          return;
        }
        const chosenModel = modelId.trim() || 'gpt-4o';
        const result = await callOpenAICompatibleProvider(
          'https://api.openai.com/v1',
          customApiKey.trim(),
          chosenModel,
          fullPrompt,
          isEdit,
          'OpenAI'
        );
        res.json({
          provider: `OpenAI ${chosenModel}`,
          mode: promptMode,
          data: result,
        });
        return;
      }

      // 3. OpenRouter / DeepSeek / Custom OpenAI-Compatible Endpoint
      if (provider === 'openrouter-custom') {
        if (!customBaseUrl.trim() || !modelId.trim() || !customApiKey.trim()) {
          res.status(400).json({
            error: 'Base URL, Model ID, and API Key are required for Custom OpenAI-Compatible endpoints.',
          });
          return;
        }
        const result = await callOpenAICompatibleProvider(
          customBaseUrl.trim(),
          customApiKey.trim(),
          modelId.trim(),
          fullPrompt,
          isEdit,
          'Custom Endpoint'
        );
        res.json({
          provider: `Custom (${modelId.trim()})`,
          mode: promptMode,
          data: result,
        });
        return;
      }

      // 4 & 5. Built-in Google AI Studio Gemini OR BYOK Gemini API
      const activeGeminiKey =
        provider === 'byok-gemini'
          ? customApiKey.trim()
          : (process.env.GEMINI_API_KEY || '').trim();

      if (!activeGeminiKey) {
        res.status(400).json({
          error:
            provider === 'byok-gemini'
              ? 'No custom Google Gemini API key provided in BYOK settings.'
              : 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: activeGeminiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: fullPrompt,
        config: {
          systemInstruction: SYSTEM_DIRECTOR_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: isEdit ? LAYER_SCHEMA : SCENE_SCHEMA,
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson);

      res.json({
        provider:
          provider === 'byok-gemini'
            ? 'Google Gemini API (BYOK)'
            : 'Built-in Google AI Studio Gemini',
        mode: promptMode,
        data: parsed,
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

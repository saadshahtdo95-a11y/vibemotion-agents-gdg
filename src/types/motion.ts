export type AspectRatioKey = '16:9' | '9:16' | '1:1';

export interface AspectRatioSpec {
  key: AspectRatioKey;
  label: string;
  width: number;
  height: number;
}

export const ASPECT_RATIOS: Record<AspectRatioKey, AspectRatioSpec> = {
  '16:9': {
    key: '16:9',
    label: '16:9 Landscape (1920x1080)',
    width: 1920,
    height: 1080,
  },
  '9:16': {
    key: '9:16',
    label: '9:16 Vertical Reel (1080x1920)',
    width: 1080,
    height: 1920,
  },
  '1:1': {
    key: '1:1',
    label: '1:1 Square (1080x1080)',
    width: 1080,
    height: 1080,
  },
};

export type LayerType =
  | 'kinetic-text'
  | 'editorial-paragraph'
  | 'bar-chart'
  | 'chat-bubbles'
  | 'counter'
  | 'saas-card'
  | 'logo-intro'
  | 'freeform-group';

export type LayerVariant = 'default' | 'reel-hook' | 'split-comparison';

export type MotionPreset =
  | 'spring'
  | 'easeOutExpo'
  | 'overshoot'
  | 'slowInFastOut'
  | 'linear';

export interface MotionCurve {
  preset: MotionPreset;
  easeIn: number; // 0.0 - 1.0 (P1.x)
  easeOut: number; // 0.0 - 1.0 (1 - P2.x)
  bounce: number; // 0.0 - 1.0 (overshoot / spring amplitude)
  speed: number; // 0.25 - 2.5 (speed multiplier)
  targetPeak?: number; // 0.0 - 2.5 (0% to 250% uncompressed target peak scale/value)
  cp1y?: number; // 0.0 - 2.5 (draggable Bezier P1.y handle)
  cp2y?: number; // 0.0 - 2.5 (draggable Bezier P2.y handle)
}

export interface CropBounds {
  top: number; // 0 - 100 %
  right: number; // 0 - 100 %
  bottom: number; // 0 - 100 %
  left: number; // 0 - 100 %
}

export interface KeyframePoint {
  frame: number; // Local frame relative to layer startFrame
  x?: number; // Offset in 1080p logical px
  y?: number; // Offset in 1080p logical px
  scale?: number; // Scale multiplier (0.0 - 3.0)
  rotation?: number; // Degrees
  opacity?: number; // 0.0 - 1.0
  color?: string; // Hex color
  blur?: number; // Blur radius px
  drawProgress?: number; // 0.0 - 1.0 stroke-draw animation progress
}

export type FreeformElementKind =
  | 'circle'
  | 'rounded-card'
  | 'rect'
  | 'polygon'
  | 'line'
  | 'arrow'
  | 'arc'
  | 'grid'
  | 'ring'
  | 'starburst'
  | 'particles'
  | 'svg-path'
  | 'icon'
  | 'math-badge'
  | 'text';

export interface FreeformElement {
  id: string;
  kind: FreeformElementKind;
  x: number; // Offset in 1080p logical px relative to layer center
  y: number;
  x2?: number; // End X for line / arrow (logical px relative to layer center)
  y2?: number; // End Y for line / arrow (logical px relative to layer center)
  width?: number;
  height?: number;
  radius?: number;
  sides?: number;
  points?: Array<{ x: number; y: number }>; // Exact vertex coordinates for polygon
  vertexLabels?: string[]; // Optional vertex letters e.g. ["A", "B", "C", "D"]
  parallelTicks?: number; // 1 or 2 chevron arrows on line to indicate parallel sides
  tickMarks?: number; // 1 or 2 congruence hash ticks on line to indicate equal sides
  arcCount?: number; // 1 or 2 concentric arcs to denote matching opposite angles
  startAngle?: number; // Degrees for arc
  endAngle?: number; // Degrees for arc
  drawProgress?: number; // 0.0 - 1.0 stroke draw progress
  fillOpacity?: number; // 0.0 - 1.0 geometric shape fill alpha
  dashed?: boolean;
  rotation?: number;
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  opacity?: number;
  glow?: number;
  text?: string;
  fontSize?: number;
  pathData?: string;
  iconName?: string;
  particleCount?: number;
  keyframes?: KeyframePoint[];
}

export interface SceneBackgroundGradient {
  type: 'linear' | 'radial';
  angle?: number;
  stops: Array<{ offset: number; color: string }>;
}

export type LanguageMode = 'en' | 'ur-rtl' | 'bilingual';

export type AgentId = 'director' | 'architect' | 'qa';

export type AgentStepStatus = 'idle' | 'running' | 'completed' | 'healed' | 'error';

export interface AgentStepTrace {
  agentId: AgentId;
  name: string;
  role: string;
  status: AgentStepStatus;
  durationMs?: number;
  summary: string;
  decisions: string[];
}

export interface SceneCaption {
  id: string;
  startFrame: number;
  endFrame: number;
  text: string;
  secondaryText?: string;
  direction: 'ltr' | 'rtl';
}

export interface LayerProps {
  text: string;
  subtext: string;
  color: string;
  accentColor: string;
  fontSize: number;
  x: number; // Normalized 0 - 100 percentage of canvas width (50 = center)
  y: number; // Normalized 0 - 100 percentage of canvas height (50 = center)
  scale: number; // 0.25 - 3.0
  chartValues: number[];
  chartLabels?: string[];
  counterTarget: number;
  counterPrefix?: string;
  counterSuffix?: string;
  messages?: string[];
  variant?: LayerVariant;
  elements?: FreeformElement[];
  keyframes?: KeyframePoint[];
  textDirection?: 'ltr' | 'rtl';
  fontFamily?: 'sans' | 'urdu' | 'mono';
}

export interface MotionLayer {
  id: string;
  name: string;
  type: LayerType;
  startFrame: number;
  endFrame: number;
  props: LayerProps;
  motionCurve: MotionCurve;
  crop?: CropBounds;
  locked?: boolean;
  hidden?: boolean;
}

export interface MotionScene {
  id: string;
  title: string;
  durationInFrames: number;
  backgroundColor: string;
  backgroundGradient?: SceneBackgroundGradient;
  crop?: CropBounds;
  layers: MotionLayer[];
  captions?: SceneCaption[];
  languageMode?: LanguageMode;
  qaAuditNotes?: string[];
}

export type StudioBeatPreset =
  | 'upbeat-tech'
  | 'ambient-synth'
  | 'cinematic-pulse'
  | 'pop-click';

export interface AudioTrack {
  id: string;
  name: string;
  muted: boolean;
  solo: boolean;
  volume: number; // 0.0 to 1.5 (0% to 150%)
}

export interface AudioClip {
  id: string;
  trackId: string;
  sourceBufferId: string; // Shared key into Web Audio AudioBuffer registry (zero RAM duplication on splits)
  name: string;
  sourceType: 'upload' | 'beat';
  beatPreset?: StudioBeatPreset;
  timelineStart: number; // Seconds on the continuous global video timeline where the clip plays
  sourceOffset: number; // Seconds into the original uploaded song where playback starts (e.g. 72.5s chorus)
  clipDuration: number; // How many seconds of the song play inside the video
  sourceTotalDuration: number; // Full native duration of the uploaded MP3/WAV or beat in seconds
  volume: number; // 0.0 to 1.5 (0% to 150%)
  fadeInSec: number; // 0.0 to 4.0
  fadeOutSec: number; // 0.0 to 4.0
  muted?: boolean;
  fullSourcePeaks: number[]; // Full-song normalized 0..1 waveform bars (for Pick Song Section drawer & non-destructive slicing)
  peaks: number[]; // Sliced normalized 0..1 waveform bars matching [sourceOffset, sourceOffset + clipDuration]
}

export type AIProviderId =
  | 'platform-gemini'
  | 'byok-gemini'
  | 'anthropic'
  | 'openai'
  | 'openrouter-custom';

export type RuntimeBackendLabel =
  | 'Vertex AI Cloud Run'
  | 'AI Studio Gemini'
  | 'Custom BYOK';

export interface AIEngineSettings {
  provider: AIProviderId;
  geminiApiKey: string;
  anthropicApiKey: string;
  anthropicModel: string;
  openaiApiKey: string;
  openaiModel: string;
  customBaseUrl: string;
  customModelId: string;
  customApiKey: string;
}

export interface Collaborator {
  id: string;
  name: string;
  email: string;
  role: 'Owner' | 'Motion Director' | 'Editor' | 'Reviewer';
  avatarColor: string;
  activeSceneId?: string;
}

export interface BrandKit {
  name: string;
  primaryColor: string;
  accentColor: string;
  surfaceColor: string;
  textColor: string;
}

export interface LayerBoundingBox {
  layerId: string;
  x: number; // in logical canvas pixels (0..width)
  y: number; // in logical canvas pixels (0..height)
  width: number;
  height: number;
}

export interface CloudProjectRecord {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  aspectRatio: AspectRatioKey;
  languageMode: LanguageMode;
  sceneCount: number;
  totalFrames: number;
  scenes: MotionScene[];
  brandKit: BrandKit;
  agentSummary?: string;
  storageSource: 'firestore' | 'local';
  createdAtMs: number;
  updatedAtMs: number;
}

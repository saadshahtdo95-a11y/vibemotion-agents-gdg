# Multi-Agent Architecture Specification (`AGENTS.md`)

**VibeMotion Studio** replaces brittle single-shot prompt-to-UI generation with a deterministic, transparent **3-Agent Pipeline** orchestrated server-side via Server-Sent Events (`POST /api/motion/agents/run`) plus a dedicated **Multilingual Voice Transcription Agent** (`POST /api/audio/transcribe`).

---

## Pipeline Overview

Every prompt submission streams real-time `agent_update` events to the client's collapsible **Live Agent Activity** drawer before returning a finalized `complete` payload:

| Stage | Agent Name | Primary Responsibility | Output Contract |
| :--- | :--- | :--- | :--- |
| **1** | **Creative Director Agent** | Narrative framing, Roman Urdu → Urdu Nastaliq translation, multi-scene pacing (2–3 scenes), palette selection | `DirectorStoryboardJSON` |
| **2** | **Procedural Motion Architect Agent** | Synthesizing bespoke 2D vector scenes, atomic primitives, numeric charts, and uncompressed 0%–250% motion curves | `MotionScene[]` (or edited `MotionLayer`) |
| **3** | **Self-Healing QA & Accessibility Agent** | Editorial caption authoring + deterministic WCAG AA contrast repair, overflow clamping, chart math validation, and RTL enforcement | Verified `MotionScene[]` + `SceneCaption[]` + Audit Log |
| **Voice** | **Multilingual Speech Fallback** | Converts spoken English, Urdu, and Roman Urdu recordings into clean studio briefs via `gemini-3.5-transcribe` | `{ transcript: string }` |

---

## Agent 1 — Creative Director Agent

### Role & Mandate
Transforms raw, unstructured user briefs—whether terse English SaaS notes, Roman Urdu shop offers (e.g., *"Islamabad F-7 mein 35% off BBQ platter"*), native Urdu script, or voice transcriptions—into an agency-structured **2 to 3 scene storyboard** tuned for the active aspect ratio (`16:9`, `9:16`, or `1:1`) and `languageMode` (`en`, `ur-rtl`, `bilingual`).

### Inputs
- `prompt`: Raw user text or voice transcript
- `languageMode`: `'en' | 'ur-rtl' | 'bilingual'`
- `aspectRatio`: `'16:9' | '9:16' | '1:1'`
- `brandKit`: Active studio color tokens (optional hint; overridable for thematic prompts)
- `promptMode`: `'new-scene'` (multi-scene storyboard) or `'edit-layer'` (targeted modification)

### Structured Output (`DIRECTOR_STORYBOARD_SCHEMA`)
- `projectTitle`: Concise title for the motion reel
- `narrativeSummary`: High-level creative direction logged in the Live Agent Trace
- `paletteHex`: 3–4 coordinated hex colors chosen for mood & legibility
- `decisions`: 3 explicit creative decisions surfaced to the user
- `storyboardScenes[]`: 2–3 scene entries with `title`, `durationInFrames` (`120–180`), `headline`, `subtext`, `visualConcept`, `dataHighlight`, `captionLine1`, `captionLine2`, and `direction` (`'ltr' | 'rtl'`)

---

## Agent 2 — Procedural Motion Architect Agent

### Role & Mandate
Acts as a procedural motion graphics engineer (inspired by After Effects, Jitter, and Remotion). Consumes Agent 1's storyboard contract and synthesizes deterministic 30 FPS 2D vector compositions—never forcing custom briefs into repetitive static templates.

### Supported Procedural Primitives
- **`freeform-group`**: Arbitrary combinations of atomic elements (`grid`, `ring`, `circle`, `polygon`, `starburst`, `rounded-card`, `line`, `particles`, `svg-path`, `icon`, `text`) with per-element multi-step `keyframes: [{ frame, x, y, scale, rotation, opacity, color, blur }]`.
- **Data & UI Primitives**: `kinetic-text`, `bar-chart`, `counter`, `chat-bubbles`, `saas-card`, `logo-intro`.
- **Uncompressed Motion Curves**: `spring`, `easeOutExpo`, `overshoot`, `slowInFastOut`, `linear` with `targetPeak` supporting `0%–250%` live transform scaling.
- **Custom Stage Gradients**: Linear or radial `backgroundGradient` definitions tailored to each scene's narrative arc.

### Typography Rules Enforced by Agent 2
- When `languageMode` is `'ur-rtl'` or `'bilingual'`, Urdu headline layers are explicitly tagged with `props.textDirection = 'rtl'` and `props.fontFamily = 'urdu'`.
- Vertical layout targets `y: 20..72` to leave clear breathing room for Agent 3's synchronized bottom captions.

---

## Agent 3 — Self-Healing QA & Accessibility Agent

### Role & Mandate
Audits and repairs the synthesized Scene Graph JSON **before a single frame is rendered** on the client Canvas. Combines an LLM accessibility & caption pass with a deterministic programmatic healer (`src/engine/qaSelfHealer.ts`) so mathematical invariants are guaranteed 100% of the time.

### Self-Healing Checks & Guarantees

1. **WCAG AA Contrast Verification (`>= 4.5:1`)**
   - Computes exact W3C relative luminance between each layer's foreground text color and the scene's effective background color / primary gradient stop.
   - If contrast falls below `4.5:1`, automatically heals foreground text to `#F8FAFC` (on dark surfaces) or `#090A0F` (on light surfaces) and logs the exact before/after contrast ratio in the Live Agent Activity drawer.

2. **Canvas Text Overflow & Caption Safe-Zone Clamping**
   - Calculates portrait (`9:16`) vs. landscape (`16:9` / `1:1`) character budgets and scales oversized `fontSize` values down to prevent edge clipping.
   - Lifts layers positioned below `y = 78%` up to `y = 74%` so primary visual content never collides with bottom kinetic captions.

3. **Data Chart & Counter Math Integrity**
   - Strips non-finite or negative chart values, guarantees at least 2 valid series points, and synchronizes `chartLabels.length` with `chartValues.length`.
   - Verifies `counterTarget` is a finite numeric constant.

4. **Automatic Urdu Unicode RTL Enforcement**
   - Scans every layer and caption using Unicode range `/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/`.
   - Automatically upgrades any Urdu text layer to `textDirection: "rtl"` and `fontFamily: "urdu"` so the Canvas renderer uses `ctx.direction = "rtl"` and `"Noto Nastaliq Urdu"` with `1.85x` line-height clearance.

5. **Synchronized Bottom Kinetic Captions**
   - Ensures every scene includes frame-accurate `captions: SceneCaption[]` (`startFrame..endFrame`, `text`, optional `secondaryText`, `direction`) rendered over a high-contrast `rgba(9, 10, 15, 0.88)` WCAG AA scrim.

---

## Hybrid Voice Input & Transcription Fallback

Voice dictation in `PromptDirectorPanel.tsx` combines two complementary engines:
1. **Primary (Zero-Latency)**: Browser `SpeechRecognition` (`en-US` in English mode; `ur-PK` in Urdu RTL & Bilingual modes).
2. **Automatic Fallback (`gemini-3.5-transcribe`)**: Parallel `MediaRecorder` capture automatically posts recorded `audio/webm` base64 payloads to `POST /api/audio/transcribe` whenever Web Speech is unsupported, errors, or captures no speech—ensuring reliable hands-free prompting for English, Urdu, and Roman Urdu speakers across browsers.

---

## Rendering & Persistence Safeguards

- **Font-Ready Canvas Synchronization**: `InteractiveCanvasViewport.tsx` listens for `document.fonts.ready` and `loadingdone` (explicitly loading `Noto Nastaliq Urdu`) to force an automatic frame redraw as soon as Nastaliq ligatures are available. `ExportVideoModal` awaits `document.fonts.ready` prior to starting `MediaRecorder` capture.
- **Zero-Friction Judge Sharing (`firestore.rules`)**: Firestore allows public reads on `/projects/{projectId}` (which contain zero PII) so judges opening `?project=<id>` links load scenes immediately without signing in, while writes and deletes enforce verified Firebase Auth ownership (`request.auth.uid == ownerId`) with strict schema validation and seamless Express/browser local fallback when signed out.

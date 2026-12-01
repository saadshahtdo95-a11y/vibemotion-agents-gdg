# VibeMotion Studio — Multi-Agent 2D Code-Driven Motion Graphics Studio

> **GDG DevFest #AgentsOfChange Buildathon Submission**  
> A production-grade, dark-mode 2D procedural motion graphics studio powered by a **3-Agent Gemini Pipeline**, native **Urdu Nastaliq RTL** vector typography for Pakistan's local SMEs, an uncompressed **0%–250% After Effects-style Motion Graph**, **Web Audio waveform mixing**, and **Firebase Firestore** cloud persistence with shareable `?project=<id>` links.

---

## 1. The Problem & Why Code-Driven 2D Motion Wins

Millions of small businesses, restaurants, e-commerce sellers, and educators across Pakistan and emerging markets need crisp promotional reels, product demos, and data explainers—yet face two broken options:

1. **Manual Motion Software (After Effects / Premiere)**: Steep learning curve, hours of manual keyframing, and high agency costs.
2. **Generative Pixel-Video AI**: Hallucinates garbled text, completely breaks **Right-to-Left (RTL) Urdu Nastaliq ligatures**, invents inaccurate chart numbers, produces unreadable contrast, and locks creators into uneditable MP4 blobs.

### Our Solution: Deterministic Code-Driven 30 FPS Scene Graphs
Instead of predicting unstable pixels, **VibeMotion Studio** compiles natural-language prompts (English, Urdu, Roman Urdu, or voice dictation) into a **deterministic 30 FPS 2D Vector Scene Graph JSON** rendered live on HTML5 Canvas:

- **Zero Text Hallucination & Crisp Urdu Nastaliq RTL**: Native `ctx.direction = "rtl"` + `Noto Nastaliq Urdu` vector shaping with `1.85x` vertical clearance and `document.fonts.ready` synchronization so Urdu ligatures render razor-sharp on live preview and `.webm` exports.
- **Mathematically Accurate Business Charts**: Bar charts, metric counters, and comparisons are driven by exact numeric constants—editable in real time without re-running AI.
- **Non-Destructive Post-AI Editing**: Drag elements directly on the canvas, adjust uncompressed **0%–250% Bezier motion curves**, split/trim/crop layers on a multi-scene timeline, layer Web Audio studio beats, and export hardware-accurate 30 FPS `.webm` video with muxed Opus audio.

---

## 2. Core 3-Agent Architecture

Single-shot prompting frequently drops pacing, overflows canvas boundaries, or fails accessibility contrast. VibeMotion Studio orchestrates **three specialized agents sequentially** over Server-Sent Events (SSE), streaming real-time progress and concrete decisions into the collapsible **Live Agent Activity** drawer:

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                   User Brief (English / Urdu / Roman Urdu / Voice)         │
└────────────────────────────────────┬───────────────────────────────────────┘
                                     │ POST /api/motion/agents/run (SSE)
                                     ▼
┌────────────────────────────────────────────────────────────────────────────┐
│  AGENT 1 — Creative Director Agent                                         │
│  • Converts raw prompts & Roman Urdu into a 2–3 scene narrative storyboard │
│  • Plans timing (4s–6s per scene at 30 FPS), palette & kinetic script      │
└────────────────────────────────────┬───────────────────────────────────────┘
                                     │ Storyboard Contract JSON
                                     ▼
┌────────────────────────────────────────────────────────────────────────────┐
│  AGENT 2 — Procedural Motion Architect Agent                               │
│  • Synthesizes bespoke 2D vector scenes ("freeform-group" + charts/cards)  │
│  • Choreographs multi-step keyframes & uncompressed 0%–250% motion curves  │
└────────────────────────────────────┬───────────────────────────────────────┘
                                     │ Raw Multi-Scene JSON Graph
                                     ▼
┌────────────────────────────────────────────────────────────────────────────┐
│  AGENT 3 — Self-Healing QA & Accessibility Agent                           │
│  • Audits & auto-repairs WCAG AA contrast (>= 4.5:1 relative luminance)    │
│  • Clamps font overflow, validates chart series math, enforces Urdu RTL    │
│  • Generates frame-synchronized bottom kinetic captions (toggleable CC)    │
└────────────────────────────────────┬───────────────────────────────────────┘
                                     │ QA-Verified Scene Graph JSON
                                     ▼
┌────────────────────────────────────────────────────────────────────────────┐
│  30 FPS Deterministic Canvas Engine + Timeline + WebM Export + Firestore   │
└────────────────────────────────────────────────────────────────────────────┘
```

```mermaid
flowchart LR
  U[Prompt / Voice / SME Preset] -->|SSE Stream| A1[Agent 1: Creative Director]
  A1 -->|2-3 Scene Storyboard| A2[Agent 2: Motion Architect]
  A2 -->|Vector Scene Graph JSON| A3[Agent 3: Self-Healing QA & A11y]
  A3 -->|Verified JSON + Captions| R[30 FPS Canvas & RTL Renderer]
  R --> E[WebM + Opus Export]
  R --> DB[(Firebase Firestore / Local Fallback)]
```

For full agent schemas, self-healing heuristics, and extensibility details, see [`AGENTS.md`](./AGENTS.md).

---

## 3. Feature Highlights

- **3-Agent Pipeline + Live Agent Activity Drawer**: Real-time SSE status, elapsed timing (`tabular-nums`), storyboard summaries, and exact self-healing QA audit fixes.
- **Pakistan Local SME Mode & Hybrid Voice Input**:
  - 3-way language switcher: `English`, `اردو RTL (Nastaliq)`, and `Bilingual`.
  - 1-click **Pakistan SME Promo Presets**: *Islamabad Restaurant Deal*, *Daraz Flash Sale*, *EdTech Course Launch*, and *Karachi Boutique Eid Drop*.
  - **Hybrid Microphone Dictation**: Live Web Speech API (`ur-PK` / `en-US`) paired with automatic `MediaRecorder` → server-side **Gemini Audio Transcription (`gemini-3.5-transcribe`)** fallback.
- **Uncompressed 0%–250% After Effects Motion Graph**: Draggable SVG Bezier handles + Target Peak Scale slider driving live canvas scale transforms with zero clamping.
- **Full Non-Destructive Video Editor Timeline**: Split/Cut (`S`), Trim In/Out (`[`/`]`), Visual Crop overlay (`C`), Ripple Cut Range, Duplicate, Lock, Hide, 20-step Undo/Redo, plus a dedicated **Audio & Music Waveform Track** with `.mp3/.wav/.ogg` upload, 4 built-in synthesized Studio Beats, and `.webm` Opus audio muxing.
- **Shippable Cloud Persistence (`?project=<id>`)**: Save projects to **Firebase Firestore** (with Google Sign-In) or seamlessly via the Express/browser local fallback. Public-read Firestore rules allow judges and clients to open any `?project=<id>` link instantly without signing in.
- **Multi-Provider BYOK AI Hub**: Works out of the box with **Built-in Google AI Studio Gemini** (zero setup), plus bring-your-own-key routing for **Custom Gemini API**, **Anthropic Claude**, **OpenAI**, and **OpenRouter / DeepSeek / Custom OpenAI-Compatible** endpoints.

---

## 4. Google Cloud & Gemini Stack Utilization

| Google Technology | Role in VibeMotion Studio |
| :--- | :--- |
| **Gemini Structured Generation (`gemini-4-hydrogen`)** | Powers all 3 sequential agents via `@google/genai` server-side structured JSON schemas (`responseSchema`). |
| **Gemini Audio Transcription (`gemini-3.5-transcribe`)** | Server-side `/api/audio/transcribe` fallback capturing spoken English, Urdu, and Roman Urdu briefs. |
| **Firebase Firestore & Authentication** | Cloud persistence for multi-scene project graphs (`/projects/{projectId}`) with hardened ESLint-audited security rules (`allow read` for public `?project=<id>` judge links; owner-verified writes). |
| **Google Cloud Run** | Containerized full-stack Express + Vite TypeScript runtime serving SSE agent orchestration, audio transcription, and static assets on port `3000`. |
| **Google Fonts (`Noto Nastaliq Urdu` + `Plus Jakarta Sans` + `JetBrains Mono`)** | Vector-crisp bilingual studio typography synchronized via `document.fonts.ready`. |

---

## 5. Local Setup & Running

### Prerequisites
- Node.js 20+
- A Gemini API key (`GEMINI_API_KEY`) for built-in server-side generation (or configure a BYOK key directly inside the studio UI).

### Quickstart
```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Add GEMINI_API_KEY="your-key-here" inside .env

# 3. Start full-stack dev server (Express + Vite on port 3000)
npm run dev

# 4. Type-check & production build
npm run lint
npm run build
npm start
```

### Security & BYOK Architecture
- Platform `GEMINI_API_KEY` stays strictly server-side in `server.ts` and is never shipped to the client bundle.
- Optional BYOK keys (Custom Gemini, Anthropic, OpenAI, OpenRouter/DeepSeek) are forwarded solely per-request to the Express proxy and never persisted inside exported `.webm` videos or Firestore project documents.

---

## 6. 3-Minute Judge Live Demo Script

1. **Pakistan SME Urdu RTL 3-Agent Run (60s)**:
   - In the Left Panel, click the **Islamabad Restaurant Deal** or **Daraz Flash Sale** preset under *Pakistan SME Promo Presets*.
   - Notice the studio automatically selects `Bilingual` / `اردو RTL` and `9:16 Vertical Reel`.
   - Click **Launch 3-Agent Pipeline** and watch the **Live Agent Activity** drawer stream **Agent 1 (Creative Director)** → **Agent 2 (Motion Architect)** → **Agent 3 (Self-Healing QA & Accessibility)** in real time.
2. **Verify Deterministic Urdu RTL, WCAG AA Captions & 0%–250% Motion Graph (45s)**:
   - Play the generated 2–3 scene reel on the Center Canvas and toggle **CC** to verify synchronized bottom kinetic captions.
   - Select any layer and drag the **Motion Graph** Bezier handles up to **150%–200%** in the Right Panel—watch the vector element scale live on canvas with crisp Nastaliq typography.
3. **Timeline Edit, Audio Beat & Cloud Shareable Link (45s)**:
   - Click a Studio Beat in the Audio Track, scrub to any frame, and hit **`S`** to split a clip or **`C`** to test interactive canvas cropping.
   - Click **Save Cloud** in the Top Header Bar, open **Cloud Projects**, copy the `?project=<id>` link, and open it in a fresh tab—confirming instant public playback without sign-in.
   - Click **Export (.webm)** to render a font-synchronized 30 FPS `.webm` video with muxed audio.

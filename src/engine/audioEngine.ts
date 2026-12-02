import { AudioClip, AudioTrack, StudioBeatPreset } from '../types/motion';

export interface StudioBeatInfo {
  id: StudioBeatPreset;
  label: string;
  bpm: number;
  vibe: string;
}

export const STUDIO_BEATS: StudioBeatInfo[] = [
  { id: 'upbeat-tech', label: 'Upbeat Tech', bpm: 124, vibe: 'Crisp synth arp & tight kick' },
  { id: 'ambient-synth', label: 'Ambient Synth', bpm: 92, vibe: 'Warm lush pads & sub pulse' },
  { id: 'cinematic-pulse', label: 'Cinematic Pulse', bpm: 110, vibe: 'Deep analog drive & impact' },
  { id: 'pop-click', label: 'Pop Click', bpm: 118, vibe: 'Modern SaaS demo pluck groove' },
];

// Shared in-memory store mapping sourceBufferId -> decoded Web Audio AudioBuffer
// Split clips share the same sourceBufferId so browser RAM is never duplicated.
const bufferRegistry = new Map<string, AudioBuffer>();

export function getAudioBuffer(bufferId: string): AudioBuffer | undefined {
  return bufferRegistry.get(bufferId);
}

export function setAudioBuffer(bufferId: string, buffer: AudioBuffer): void {
  bufferRegistry.set(bufferId, buffer);
}

export function releaseAudioBuffer(bufferId: string): void {
  bufferRegistry.delete(bufferId);
}

/**
 * Releases any decoded AudioBuffers no longer referenced by any live AudioClip,
 * keeping browser RAM light when tracks or clips are deleted.
 */
export function pruneUnusedAudioBuffers(activeBufferIds: Set<string>): void {
  for (const key of Array.from(bufferRegistry.keys())) {
    if (!activeBufferIds.has(key)) {
      bufferRegistry.delete(key);
    }
  }
}

export function formatAudioClock(seconds: number, showTenths = false): string {
  const clamped = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(clamped / 60);
  const secs = clamped - mins * 60;
  if (showTenths) {
    const whole = Math.floor(secs);
    const tenth = Math.floor((secs - whole) * 10 + 0.0001);
    return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenth}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(Math.floor(secs)).padStart(2, '0')}`;
}

export function parseAudioClockInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2) return null;
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || mins < 0 || secs < 0) return null;
    return mins * 60 + secs;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function extractWaveformPeaks(buffer: AudioBuffer, barCount = 240): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channel.length / barCount));
  const raw: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(channel.length, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += step) {
      const abs = Math.abs(channel[j]);
      if (abs > peak) peak = abs;
    }
    raw.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return raw.map((v) => Math.max(0.08, +(v / maxPeak).toFixed(3)));
}

/**
 * Dynamically slices the exact visual waveform peaks from `fullSourcePeaks`
 * for any non-destructive [sourceOffset, sourceOffset + clipDuration] window.
 */
export function slicePeaksForWindow(
  fullSourcePeaks: number[],
  sourceOffset: number,
  clipDuration: number,
  sourceTotalDuration: number,
  sourceType: 'upload' | 'beat',
  barCount = 96
): number[] {
  if (!fullSourcePeaks || fullSourcePeaks.length === 0) {
    return Array.from({ length: barCount }, () => 0.35);
  }
  const totalDur = Math.max(0.1, sourceTotalDuration);
  const len = fullSourcePeaks.length;
  const result: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const ratio = barCount > 1 ? i / (barCount - 1) : 0;
    let sampleSec = sourceOffset + ratio * Math.max(0.05, clipDuration);
    if (sourceType === 'beat') {
      sampleSec = ((sampleSec % totalDur) + totalDur) % totalDur;
    } else {
      sampleSec = Math.max(0, Math.min(totalDur, sampleSec));
    }
    const idx = Math.min(len - 1, Math.max(0, Math.floor((sampleSec / totalDur) * (len - 1))));
    result.push(fullSourcePeaks[idx]);
  }
  return result;
}

/**
 * Synthesizes a rich, musical 16-second stereo AudioBuffer using OfflineAudioContext
 * so users get instant studio-quality background beats with real waveforms & WebM export muxing.
 */
export async function synthesizeStudioBeat(
  preset: StudioBeatPreset,
  durationSec = 16
): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const offline = new OfflineAudioContext(2, Math.floor(sampleRate * durationSec), sampleRate);

  const master = offline.createGain();
  master.gain.value = 0.65;
  master.connect(offline.destination);

  const noiseLen = Math.floor(sampleRate * 0.2);
  const noiseBuffer = offline.createBuffer(1, noiseLen, sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  const triggerKick = (time: number, punch = 150, decay = 0.16, gainVal = 0.7) => {
    const osc = offline.createOscillator();
    const g = offline.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(punch, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + decay);
    g.gain.setValueAtTime(gainVal, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + decay + 0.04);
    osc.connect(g);
    g.connect(master);
    osc.start(time);
    osc.stop(time + decay + 0.05);
  };

  const triggerHat = (time: number, dur = 0.045, vol = 0.16, hpFreq = 7500) => {
    const src = offline.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = hpFreq;
    const g = offline.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(time);
    src.stop(time + dur + 0.01);
  };

  const triggerSynthNote = (
    time: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    cutoff = 2400
  ) => {
    const osc = offline.createOscillator();
    const filter = offline.createBiquadFilter();
    const g = offline.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(220, cutoff * 0.25), time + dur);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(vol, time + Math.min(0.018, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(master);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  };

  if (preset === 'upbeat-tech') {
    const bpm = 124;
    const step = 60 / bpm / 4;
    const arp = [220, 261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];
    const bass = [110, 110, 87.31, 98.0];
    let idx = 0;
    for (let t = 0; t < durationSec; t += step) {
      if (idx % 4 === 0) triggerKick(t, 145, 0.14, 0.65);
      if (idx % 4 === 2) triggerHat(t, 0.06, 0.14, 8200);
      else if (idx % 2 === 1) triggerHat(t, 0.03, 0.07, 9800);

      const barIdx = Math.floor(idx / 16) % bass.length;
      if (idx % 2 === 0) {
        triggerSynthNote(t, bass[barIdx], step * 1.8, 'sawtooth', 0.22, 650);
      }
      const note = arp[idx % arp.length] * (barIdx === 2 ? 0.89 : 1);
      triggerSynthNote(t, note, step * 1.4, 'triangle', 0.16, 3200);
      idx++;
    }
  } else if (preset === 'ambient-synth') {
    const chords = [
      [130.81, 196.0, 246.94, 329.63],
      [110.0, 164.81, 220.0, 261.63],
      [87.31, 130.81, 174.61, 261.63],
      [98.0, 146.83, 196.0, 293.66],
    ];
    const chordDur = 4.0;
    for (let c = 0; c * chordDur < durationSec; c++) {
      const start = c * chordDur;
      const notes = chords[c % chords.length];
      notes.forEach((f, nIdx) => {
        const osc1 = offline.createOscillator();
        const osc2 = offline.createOscillator();
        const filter = offline.createBiquadFilter();
        const g = offline.createGain();
        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        osc1.frequency.value = f;
        osc2.frequency.value = f * 1.004;
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(520, start);
        filter.frequency.linearRampToValueAtTime(1400, start + chordDur * 0.5);
        filter.frequency.linearRampToValueAtTime(480, start + chordDur);

        const amp = nIdx === 0 ? 0.18 : 0.1;
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(amp, start + 0.7);
        g.gain.setValueAtTime(amp * 0.85, start + chordDur - 0.8);
        g.gain.linearRampToValueAtTime(0.001, start + chordDur);

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(g);
        g.connect(master);
        osc1.start(start);
        osc2.start(start);
        osc1.stop(start + chordDur + 0.05);
        osc2.stop(start + chordDur + 0.05);
      });
    }
    const beat = 60 / 92;
    for (let t = 0; t < durationSec; t += beat * 2) {
      triggerKick(t, 82, 0.25, 0.35);
    }
  } else if (preset === 'cinematic-pulse') {
    const bpm = 110;
    const step = 60 / bpm / 4;
    const rootSeq = [55.0, 55.0, 65.41, 49.0];
    let idx = 0;
    for (let t = 0; t < durationSec; t += step) {
      const bar = Math.floor(idx / 16) % rootSeq.length;
      const root = rootSeq[bar];
      if (idx % 16 === 0) triggerKick(t, 110, 0.35, 0.85);
      if (idx % 8 === 4) triggerHat(t, 0.11, 0.14, 3400);

      const accent = idx % 4 === 0 ? 0.28 : 0.14;
      triggerSynthNote(t, root * (idx % 8 === 6 ? 2 : 1), step * 1.1, 'sawtooth', accent, 900);
      if (idx % 8 === 0) {
        triggerSynthNote(t, root * 4, step * 5, 'triangle', 0.14, 2100);
      }
      idx++;
    }
  } else {
    const bpm = 118;
    const step = 60 / bpm / 4;
    const melody = [
      523.25, 0, 659.25, 0, 587.33, 659.25, 783.99, 0, 659.25, 0, 523.25, 0, 440, 0, 493.88, 0,
    ];
    let idx = 0;
    for (let t = 0; t < durationSec; t += step) {
      if (idx % 4 === 0) triggerKick(t, 130, 0.12, 0.55);
      if (idx % 8 === 4) triggerHat(t, 0.055, 0.28, 2200);
      if (idx % 2 === 1) triggerHat(t, 0.025, 0.08, 9000);
      const m = melody[idx % melody.length];
      if (m > 0) {
        triggerSynthNote(t, m, step * 1.8, 'sine', 0.24, 3800);
        triggerSynthNote(t, m * 0.5, step * 1.4, 'triangle', 0.12, 1600);
      }
      idx++;
    }
  }

  return offline.startRendering();
}

export async function decodeUploadedAudioFile(file: File): Promise<AudioBuffer> {
  const arrayBuf = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuf.slice(0));
  } finally {
    ctx.close().catch(() => {});
  }
}

/**
 * Resolves effective audible clips across an unlimited Multi-Track Audio Stack,
 * honoring per-track Mute, Solo (if any track is soloed, only soloed tracks sound),
 * per-track volume (0–150%), and per-clip mute/volume.
 */
export function resolveActiveAudioMix(
  clips: AudioClip[],
  tracks?: AudioTrack[]
): Array<{ clip: AudioClip; effectiveGain: number }> {
  const trackMap = new Map<string, AudioTrack>();
  let anySolo = false;
  if (tracks && tracks.length > 0) {
    for (const tr of tracks) {
      trackMap.set(tr.id, tr);
      if (tr.solo) anySolo = true;
    }
  }

  const mix: Array<{ clip: AudioClip; effectiveGain: number }> = [];
  for (const clip of clips) {
    if (clip.muted || clip.volume <= 0) continue;
    const track = clip.trackId ? trackMap.get(clip.trackId) : undefined;
    if (track) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;
      if (track.volume <= 0) continue;
    }
    const effectiveGain = Math.max(
      0,
      Math.min(1.8, clip.volume * (track ? track.volume : 1))
    );
    if (effectiveGain <= 0.001) continue;
    if (!bufferRegistry.get(clip.sourceBufferId)) continue;
    mix.push({ clip, effectiveGain });
  }
  return mix;
}

export interface ScheduledAudioSession {
  sources: AudioBufferSourceNode[];
  masterGain: GainNode;
  stopSmoothly: () => void;
}

const RAMP_SEC = 0.02; // 20ms linear ramp eliminates clicks, pops, and scene-cut bumps

/**
 * Schedules all active multi-track AudioClips strictly against the continuous
 * Global Video Clock (`startGlobalTimeSeconds`), completely decoupled from scene switches.
 * Honors non-destructive `timelineStart`, `sourceOffset`, `clipDuration`, `sourceTotalDuration`,
 * and explicitly disconnects all Web Audio nodes on completion or teardown.
 */
export function scheduleClipsOnContext(
  ctx: AudioContext,
  destination: AudioNode,
  clips: AudioClip[],
  startGlobalTimeSeconds: number,
  tracks?: AudioTrack[]
): ScheduledAudioSession {
  const activeNodes: AudioBufferSourceNode[] = [];
  const activeGains: GainNode[] = [];
  const now = ctx.currentTime;
  const playheadSec = Math.max(0, startGlobalTimeSeconds);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.linearRampToValueAtTime(1.0, now + RAMP_SEC);
  masterGain.connect(destination);

  const mix = resolveActiveAudioMix(clips, tracks);

  for (const { clip, effectiveGain } of mix) {
    const buffer = bufferRegistry.get(clip.sourceBufferId);
    if (!buffer) continue;

    const clipStartSec = Math.max(0, clip.timelineStart);
    const clipDurationSec = Math.max(0.05, clip.clipDuration);
    const clipEndSec = clipStartSec + clipDurationSec;
    if (clipEndSec <= playheadSec) continue;

    const delaySec = Math.max(0, clipStartSec - playheadSec);
    const elapsedIntoClip = Math.max(0, playheadSec - clipStartSec);
    const remainingSec = Math.max(0.03, clipDurationSec - elapsedIntoClip);

    const isBeat = clip.sourceType === 'beat';
    const rawBufferOffset = Math.max(0, clip.sourceOffset) + elapsedIntoClip;
    const bufferOffset = isBeat
      ? rawBufferOffset % Math.max(0.1, buffer.duration)
      : Math.min(Math.max(0, buffer.duration - 0.05), rawBufferOffset);

    const playableRemaining = isBeat
      ? remainingSec
      : Math.max(0.03, Math.min(remainingSec, buffer.duration - bufferOffset));

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = isBeat;

    const gain = ctx.createGain();
    const startAt = now + delaySec;
    const endAt = startAt + playableRemaining;

    // Smooth Fade-In / Fade-Out + minimum 20ms anti-click edge ramp
    const fadeIn = Math.max(RAMP_SEC, Math.min(clip.fadeInSec || 0, clipDurationSec * 0.45));
    const fadeOut = Math.max(RAMP_SEC, Math.min(clip.fadeOutSec || 0, clipDurationSec * 0.45));

    if (elapsedIntoClip < fadeIn) {
      const currentFadeRatio = Math.max(0.001, elapsedIntoClip / Math.max(0.001, fadeIn));
      const initialGain = Math.max(0.0001, effectiveGain * currentFadeRatio);
      gain.gain.setValueAtTime(initialGain, startAt);
      gain.gain.linearRampToValueAtTime(
        effectiveGain,
        Math.min(endAt, startAt + (fadeIn - elapsedIntoClip))
      );
    } else {
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(effectiveGain, Math.min(endAt, startAt + RAMP_SEC));
    }

    const fadeOutStart = Math.max(startAt + RAMP_SEC, endAt - fadeOut);
    if (fadeOutStart > startAt + RAMP_SEC) {
      gain.gain.setValueAtTime(effectiveGain, fadeOutStart);
    }
    gain.gain.linearRampToValueAtTime(0.0001, endAt);

    src.connect(gain);
    gain.connect(masterGain);

    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    };

    try {
      src.start(startAt, bufferOffset, playableRemaining + RAMP_SEC);
      activeNodes.push(src);
      activeGains.push(gain);
    } catch {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    }
  }

  let stopped = false;
  const stopSmoothly = () => {
    if (stopped) return;
    stopped = true;
    try {
      const t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), t);
      masterGain.gain.linearRampToValueAtTime(0.0001, t + RAMP_SEC);
    } catch {
      // Context may already be closed
    }
    const stopAt = ctx.currentTime + RAMP_SEC + 0.008;
    activeNodes.forEach((src) => {
      try {
        src.stop(stopAt);
      } catch {
        try {
          src.stop();
        } catch {
          // Ignore already stopped nodes
        }
      }
    });
    setTimeout(() => {
      activeNodes.forEach((src) => {
        try {
          src.disconnect();
        } catch {
          // ignore
        }
      });
      activeGains.forEach((g) => {
        try {
          g.disconnect();
        } catch {
          // ignore
        }
      });
      try {
        masterGain.disconnect();
      } catch {
        // ignore
      }
    }, 45);
  };

  return { sources: activeNodes, masterGain, stopSmoothly };
}

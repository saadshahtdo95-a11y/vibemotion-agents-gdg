import React, { useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Crop,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  Sliders,
  Unlock,
} from 'lucide-react';
import {
  getControlPoints,
  getLayerFrameState,
  MOTION_PRESETS,
  sampleMotionGraphPoints,
} from '../engine/interpolation';
import {
  CropBounds,
  MotionCurve,
  MotionLayer,
  MotionScene,
} from '../types/motion';
import { WheelSlider } from './WheelSlider';

interface InspectorAndGraphPanelProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  autoOpenOnSelect: boolean;
  onToggleAutoOpenOnSelect: () => void;
  scene: MotionScene;
  selectedLayer: MotionLayer | null;
  currentFrame: number;
  onUpdateLayer: (layerId: string, updater: (layer: MotionLayer) => MotionLayer) => void;
  onUpdateSceneBg: (bg: string) => void;
  onToggleLockLayer: (layerId: string) => void;
  onToggleHideLayer: (layerId: string) => void;
  onUpdateLayerCrop: (layerId: string, crop: CropBounds) => void;
}

const DEFAULT_CROP: CropBounds = { top: 0, right: 0, bottom: 0, left: 0 };

export const InspectorAndGraphPanel: React.FC<InspectorAndGraphPanelProps> = ({
  isOpen,
  onToggleOpen,
  autoOpenOnSelect,
  onToggleAutoOpenOnSelect,
  scene,
  selectedLayer,
  currentFrame,
  onUpdateLayer,
  onUpdateSceneBg,
  onToggleLockLayer,
  onToggleHideLayer,
  onUpdateLayerCrop,
}) => {
  const [activeTab, setActiveTab] = useState<'properties' | 'graph'>('properties');
  const svgGraphRef = useRef<SVGSVGElement | null>(null);
  const draggingHandleRef = useRef<'p1' | 'p2' | 'p3' | null>(null);

  // Expanded Graph Y-axis: 0% to 250% (0.0 to 2.5)
  const GX0 = 38;
  const GX1 = 262;
  const GY0 = 204; // Y = 0%
  const GYMAX = 18; // Y = 250%
  const MAX_Y_VAL = 2.5;
  const GW = GX1 - GX0;
  const GH_TOTAL = GY0 - GYMAX;

  const normToSvg = (nx: number, ny: number) => ({
    sx: GX0 + Math.max(0, Math.min(1, nx)) * GW,
    sy: GY0 - (Math.max(0, Math.min(MAX_Y_VAL, ny)) / MAX_Y_VAL) * GH_TOTAL,
  });

  const svgToNorm = (clientX: number, clientY: number) => {
    const svg = svgGraphRef.current;
    if (!svg) return { nx: 0.5, ny: 1.0 };
    const rect = svg.getBoundingClientRect();
    const vx = ((clientX - rect.left) / Math.max(1, rect.width)) * 284;
    const vy = ((clientY - rect.top) / Math.max(1, rect.height)) * 230;
    const nx = Math.max(0.02, Math.min(0.98, (vx - GX0) / GW));
    const ny = Math.max(0, Math.min(MAX_Y_VAL, ((GY0 - vy) / GH_TOTAL) * MAX_Y_VAL));
    return { nx, ny };
  };

  const handleGraphPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandleRef.current || !selectedLayer) return;
    const { nx, ny } = svgToNorm(e.clientX, e.clientY);
    const which = draggingHandleRef.current;

    onUpdateLayer(selectedLayer.id, (prev) => {
      const nextCurve: MotionCurve = { ...prev.motionCurve };
      const currentPeak = nextCurve.targetPeak ?? 1.0;

      if (which === 'p1') {
        nextCurve.easeIn = +nx.toFixed(2);
        nextCurve.cp1y = +ny.toFixed(2);
      } else if (which === 'p2') {
        nextCurve.easeOut = +(1 - nx).toFixed(2);
        nextCurve.cp2y = +ny.toFixed(2);
        // Sync overshoot handle height relative to targetPeak
        if (ny > currentPeak) {
          nextCurve.bounce = +Math.min(1, (ny - currentPeak) / 0.65).toFixed(2);
        } else {
          nextCurve.bounce = 0;
        }
      } else if (which === 'p3') {
        const nextPeak = +Math.max(0, Math.min(2.5, ny)).toFixed(2);
        const delta = nextPeak - currentPeak;
        nextCurve.targetPeak = nextPeak;
        // Shift P2 vertically alongside peak so overshoot ratio feels natural
        if (nextCurve.cp2y !== undefined) {
          nextCurve.cp2y = +Math.max(0, Math.min(2.5, nextCurve.cp2y + delta)).toFixed(2);
        }
      }
      return { ...prev, motionCurve: nextCurve };
    });
  };

  const handleGraphPointerUp = () => {
    draggingHandleRef.current = null;
  };

  const renderMotionGraphEditor = () => {
    if (!selectedLayer) {
      return (
        <div className="p-6 text-center text-xs text-slate-400 bg-[#090A0F] border border-[#1E2230] rounded-lg">
          Select any layer on the canvas or timeline to inspect and sculpt its 0%–250% Bezier &amp; Spring motion curve.
        </div>
      );
    }

    const curve = selectedLayer.motionCurve;
    const targetPeak = curve.targetPeak ?? 1.0;
    const { x1, y1, x2, y2, endY } = getControlPoints(curve);
    const sampled = sampleMotionGraphPoints(curve, 64);

    const p0Svg = normToSvg(0, 0);
    const p1Svg = normToSvg(x1, y1);
    const p2Svg = normToSvg(x2, y2);
    const p3Svg = normToSvg(1, endY);

    const valuePolyline = sampled
      .map((pt) => {
        const { sx, sy } = normToSvg(pt.t, pt.value);
        return `${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ');

    const maxVel = Math.max(1.5, ...sampled.map((p) => Math.abs(p.velocity)));
    const velocityPolyline = sampled
      .map((pt) => {
        const { sx, sy } = normToSvg(pt.t, Math.max(0, (pt.velocity / maxVel) * 0.9));
        return `${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ');

    const liveState = getLayerFrameState(
      currentFrame,
      selectedLayer.startFrame,
      selectedLayer.endFrame,
      curve
    );
    const liveMarker = normToSvg(liveState.progress, liveState.eased);
    const gy100 = normToSvg(0, 1.0).sy;

    return (
      <div className="space-y-4">
        {/* Interactive After Effects SVG Curve Canvas (0% to 250%) */}
        <div className="bg-[#090A0F] border border-[#1E2230] rounded-lg p-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5 px-1">
            <span>Scale / Value (0–250%)</span>
            <span className="font-mono text-[#10B981] tabular-nums">
              Live {Math.round(liveState.eased * 100)}%
            </span>
          </div>

          <svg
            ref={svgGraphRef}
            viewBox="0 0 284 230"
            onPointerMove={handleGraphPointerMove}
            onPointerUp={handleGraphPointerUp}
            onPointerLeave={handleGraphPointerUp}
            className="w-full h-auto touch-none select-none"
          >
            {/* Overshoot / Amplification Zone Tint (100% - 250%) */}
            <rect
              x={GX0}
              y={GYMAX}
              width={GW}
              height={Math.max(0, gy100 - GYMAX)}
              fill="rgba(99, 102, 241, 0.06)"
            />

            {/* Horizontal Gridlines: 0%, 50%, 100%, 150%, 200%, 250% */}
            {[
              { val: 0, label: '0%', dashed: false, accent: false },
              { val: 0.5, label: '50%', dashed: false, accent: false },
              { val: 1.0, label: '100%', dashed: true, accent: true },
              { val: 1.5, label: '150%', dashed: true, accent: false },
              { val: 2.0, label: '200%', dashed: true, accent: false },
              { val: 2.5, label: '250%', dashed: false, accent: false },
            ].map((row) => {
              const { sy } = normToSvg(0, row.val);
              return (
                <g key={row.label}>
                  <line
                    x1={GX0}
                    y1={sy}
                    x2={GX1}
                    y2={sy}
                    stroke={
                      row.accent
                        ? 'rgba(16, 185, 129, 0.55)'
                        : row.dashed
                        ? 'rgba(99, 102, 241, 0.35)'
                        : 'rgba(255,255,255,0.07)'
                    }
                    strokeDasharray={row.dashed ? '4 3' : undefined}
                    strokeWidth={1}
                  />
                  <text
                    x={GX0 - 5}
                    y={sy + 3}
                    textAnchor="end"
                    fontSize={9}
                    fill={
                      row.accent
                        ? '#10B981'
                        : row.dashed
                        ? '#818CF8'
                        : '#64748B'
                    }
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {row.label}
                  </text>
                </g>
              );
            })}

            {/* Vertical Time Gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((tx) => {
              const { sx } = normToSvg(tx, 0);
              return (
                <g key={tx}>
                  <line
                    x1={sx}
                    y1={GYMAX}
                    x2={sx}
                    y2={GY0}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth={1}
                  />
                  <text
                    x={sx}
                    y={GY0 + 15}
                    textAnchor="middle"
                    fontSize={9}
                    fill="#64748B"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {Math.round(tx * 100)}%
                  </text>
                </g>
              );
            })}

            {/* Velocity Curve (Subtle Emerald Backdrop) */}
            <polyline
              fill="none"
              stroke="rgba(16, 185, 129, 0.28)"
              strokeWidth={1.4}
              points={velocityPolyline}
            />

            {/* Evaluated Uncompressed Physics + Bezier Motion Curve */}
            <polyline
              fill="none"
              stroke="#6366F1"
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={valuePolyline}
            />

            {/* Bezier Control Tangent Arms */}
            <line
              x1={p0Svg.sx}
              y1={p0Svg.sy}
              x2={p1Svg.sx}
              y2={p1Svg.sy}
              stroke="#F59E0B"
              strokeWidth={1.4}
              strokeDasharray="3 2"
            />
            <line
              x1={p3Svg.sx}
              y1={p3Svg.sy}
              x2={p2Svg.sx}
              y2={p2Svg.sy}
              stroke="#10B981"
              strokeWidth={1.4}
              strokeDasharray="3 2"
            />

            {/* Anchor Origin P0 */}
            <circle cx={p0Svg.sx} cy={p0Svg.sy} r={3.5} fill="#F8FAFC" />

            {/* Live Playhead Puck on Curve */}
            {liveState.visible && (
              <circle
                cx={liveMarker.sx}
                cy={liveMarker.sy}
                r={4.5}
                fill="#FFFFFF"
                stroke="#6366F1"
                strokeWidth={2}
              />
            )}

            {/* Draggable Control Handle P1 (Ease-In) */}
            <circle
              cx={p1Svg.sx}
              cy={p1Svg.sy}
              r={6.5}
              fill="#F59E0B"
              stroke="#090A0F"
              strokeWidth={2}
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingHandleRef.current = 'p1';
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
              }}
            />

            {/* Draggable Control Handle P2 (Ease-Out / Overshoot up to 250%) */}
            <circle
              cx={p2Svg.sx}
              cy={p2Svg.sy}
              r={6.5}
              fill="#10B981"
              stroke="#090A0F"
              strokeWidth={2}
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingHandleRef.current = 'p2';
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
              }}
            />

            {/* Draggable Peak Endpoint Handle P3 (Vertical 0%-250% Target Peak Scale) */}
            <circle
              cx={p3Svg.sx}
              cy={p3Svg.sy}
              r={7}
              fill="#6366F1"
              stroke="#FFFFFF"
              strokeWidth={2}
              className="cursor-ns-resize"
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingHandleRef.current = 'p3';
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
              }}
            />
          </svg>

          <div className="flex items-center justify-between text-[10px] text-slate-500 px-1 mt-1">
            <span>Drag P1 (amber), P2 (emerald) &amp; Peak (indigo)</span>
            <span className="font-mono text-indigo-300 tabular-nums">
              Peak {Math.round(targetPeak * 100)}%
            </span>
          </div>
        </div>

        {/* Target Peak Scale / Value (%) Master Control (0% to 250%) */}
        <div className="p-3.5 rounded-2xl bg-[#0B0D14] border border-indigo-400/35 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Target Peak Scale / Value (%)</span>
            <span className="font-mono text-indigo-300 font-semibold tabular-nums">
              {Math.round(targetPeak * 100)}%
            </span>
          </div>
          <WheelSlider
            min={0}
            max={250}
            step={5}
            value={Math.round(targetPeak * 100)}
            onValueChange={(val) => {
              const nextPeak = +(val / 100).toFixed(2);
              onUpdateLayer(selectedLayer.id, (prev) => {
                const oldPeak = prev.motionCurve.targetPeak ?? 1.0;
                const delta = nextPeak - oldPeak;
                return {
                  ...prev,
                  motionCurve: {
                    ...prev.motionCurve,
                    targetPeak: nextPeak,
                    cp2y:
                      prev.motionCurve.cp2y !== undefined
                        ? +Math.max(0, Math.min(2.5, prev.motionCurve.cp2y + delta)).toFixed(2)
                        : +Math.min(2.5, nextPeak + prev.motionCurve.bounce * 0.62).toFixed(2),
                  },
                };
              });
            }}
            glowColor="indigo"
            aria-label="Target Peak Scale"
            title="Target Peak Scale"
            className="w-full h-1.5 bg-[#12141D]"
          />
          <div className="flex items-center justify-between gap-1 pt-0.5">
            {[50, 100, 150, 200, 250].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => {
                  const nextPeak = pct / 100;
                  onUpdateLayer(selectedLayer.id, (prev) => ({
                    ...prev,
                    motionCurve: {
                      ...prev.motionCurve,
                      targetPeak: nextPeak,
                      cp2y: +Math.min(2.5, nextPeak + prev.motionCurve.bounce * 0.62).toFixed(2),
                    },
                  }));
                }}
                className={`flex-1 py-1 rounded text-[10px] font-mono tabular-nums border cursor-pointer transition-colors ${
                  Math.round(targetPeak * 100) === pct
                    ? 'bg-[#6366F1] border-[#6366F1] text-white'
                    : 'bg-[#12141D] border-[#1E2230] text-slate-400 hover:text-white'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        {/* 5 Motion Curve Presets */}
        <div>
          <div className="text-xs font-semibold text-slate-200 mb-2">Curve Presets</div>
          <div className="grid grid-cols-2 gap-1.5">
            {MOTION_PRESETS.map((preset) => {
              const isActive = curve.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selectedLayer.id, (prev) => ({
                      ...prev,
                      motionCurve: {
                        ...preset.curve,
                        targetPeak: prev.motionCurve.targetPeak ?? 1.0,
                      },
                    }))
                  }
                  className={`px-2.5 py-1.5 rounded-md border text-left text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                    isActive
                      ? 'bg-[#6366F1]/20 border-[#6366F1] text-white'
                      : 'bg-[#090A0F] border-[#1E2230] text-slate-300 hover:border-[#2E344A]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 Physics & Tension Sliders */}
        <div className="space-y-3 pt-1">
          <div className="text-xs font-semibold text-slate-200">Physics Parameters</div>

          {[
            {
              label: 'Ease-In Tension',
              value: curve.easeIn,
              min: 0,
              max: 0.95,
              step: 0.01,
              format: (v: number) => v.toFixed(2),
              onChange: (val: number) =>
                onUpdateLayer(selectedLayer.id, (prev) => ({
                  ...prev,
                  motionCurve: { ...prev.motionCurve, easeIn: val },
                })),
            },
            {
              label: 'Ease-Out Tension',
              value: curve.easeOut,
              min: 0,
              max: 0.95,
              step: 0.01,
              format: (v: number) => v.toFixed(2),
              onChange: (val: number) =>
                onUpdateLayer(selectedLayer.id, (prev) => ({
                  ...prev,
                  motionCurve: { ...prev.motionCurve, easeOut: val },
                })),
            },
            {
              label: 'Spring Bounce / Overshoot',
              value: curve.bounce,
              min: 0,
              max: 1.0,
              step: 0.01,
              format: (v: number) => `${Math.round(v * 100)}%`,
              onChange: (val: number) =>
                onUpdateLayer(selectedLayer.id, (prev) => {
                  const pk = prev.motionCurve.targetPeak ?? 1.0;
                  return {
                    ...prev,
                    motionCurve: {
                      ...prev.motionCurve,
                      bounce: val,
                      cp2y: +Math.min(2.5, pk + val * 0.62).toFixed(2),
                    },
                  };
                }),
            },
            {
              label: 'Speed Multiplier',
              value: curve.speed,
              min: 0.25,
              max: 2.25,
              step: 0.05,
              format: (v: number) => `${v.toFixed(2)}x`,
              onChange: (val: number) =>
                onUpdateLayer(selectedLayer.id, (prev) => ({
                  ...prev,
                  motionCurve: { ...prev.motionCurve, speed: val },
                })),
            },
          ].map((slider) => (
            <div key={slider.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{slider.label}</span>
                <span className="font-mono text-slate-200 tabular-nums text-[11px]">
                  {slider.format(slider.value)}
                </span>
              </div>
              <WheelSlider
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={slider.value}
                onValueChange={(nextVal) => slider.onChange(nextVal)}
                glowColor="indigo"
                aria-label={slider.label}
                title={slider.label}
                className="w-full h-1.5 bg-[#0B0D14]"
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderLayerProperties = () => {
    if (!selectedLayer) {
      return (
        <div className="space-y-4">
          <div className="p-4 bg-[#090A0F] border border-[#1E2230] rounded-lg text-xs text-slate-400">
            Click a layer on the canvas or timeline to edit its constants, typography, crop mask, and data values.
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-slate-400">Scene Background Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={scene.backgroundColor}
                onChange={(e) => onUpdateSceneBg(e.target.value)}
                className="w-8 h-8 rounded border border-[#1E2230] bg-transparent cursor-pointer"
              />
              <input
                type="text"
                value={scene.backgroundColor}
                onChange={(e) => onUpdateSceneBg(e.target.value)}
                className="flex-1 bg-[#090A0F] border border-[#1E2230] rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-200"
              />
            </div>
          </div>
        </div>
      );
    }

    const { props } = selectedLayer;
    const crop = selectedLayer.crop || DEFAULT_CROP;
    const hasCrop = crop.top > 0 || crop.right > 0 || crop.bottom > 0 || crop.left > 0;

    return (
      <div className="space-y-3.5 select-text">
        {/* Layer Name + Quick Lock / Hide */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="block text-[11px] font-medium text-slate-400">Layer Name</label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onToggleLockLayer(selectedLayer.id)}
                title={selectedLayer.locked ? 'Unlock Layer' : 'Lock Layer Position'}
                className={`p-1 rounded border text-[10px] cursor-pointer transition-colors ${
                  selectedLayer.locked
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'bg-[#090A0F] border-[#1E2230] text-slate-400 hover:text-white'
                }`}
              >
                {selectedLayer.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => onToggleHideLayer(selectedLayer.id)}
                title={selectedLayer.hidden ? 'Show Layer' : 'Hide Layer'}
                className={`p-1 rounded border text-[10px] cursor-pointer transition-colors ${
                  selectedLayer.hidden
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    : 'bg-[#090A0F] border-[#1E2230] text-slate-400 hover:text-white'
                }`}
              >
                {selectedLayer.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              </button>
            </div>
          </div>
          <input
            type="text"
            value={selectedLayer.name}
            onChange={(e) =>
              onUpdateLayer(selectedLayer.id, (l) => ({ ...l, name: e.target.value }))
            }
            className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
          />
        </div>

        {/* Primary Text */}
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-slate-400">Primary Text / Headline</label>
          <input
            type="text"
            value={props.text}
            onChange={(e) =>
              onUpdateLayer(selectedLayer.id, (l) => ({
                ...l,
                props: { ...l.props, text: e.target.value },
              }))
            }
            className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
          />
        </div>

        {/* Subtext / Multi-Line Paragraph Body */}
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-slate-400">
            {selectedLayer.type === 'editorial-paragraph'
              ? 'Paragraph Body (Multi-Line)'
              : 'Subtext / Caption'}
          </label>
          {selectedLayer.type === 'editorial-paragraph' ? (
            <textarea
              rows={5}
              dir={props.textDirection === 'rtl' ? 'rtl' : 'auto'}
              value={props.subtext}
              onChange={(e) =>
                onUpdateLayer(selectedLayer.id, (l) => ({
                  ...l,
                  props: { ...l.props, subtext: e.target.value },
                }))
              }
              className={`w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-2 text-xs text-slate-100 focus:outline-none resize-y leading-relaxed select-text ${
                props.fontFamily === 'urdu' ? 'font-urdu text-right' : ''
              }`}
            />
          ) : (
            <input
              type="text"
              dir={props.textDirection === 'rtl' ? 'rtl' : 'auto'}
              value={props.subtext}
              onChange={(e) =>
                onUpdateLayer(selectedLayer.id, (l) => ({
                  ...l,
                  props: { ...l.props, subtext: e.target.value },
                }))
              }
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
            />
          )}
        </div>

        {/* Colors Row */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-400">Text Color</label>
            <div className="flex items-center gap-1.5 bg-[#090A0F] border border-[#1E2230] rounded-md px-2 py-1">
              <input
                type="color"
                value={props.color}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, color: e.target.value },
                  }))
                }
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
              <input
                type="text"
                value={props.color}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, color: e.target.value },
                  }))
                }
                className="w-full bg-transparent text-[11px] font-mono text-slate-200 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-400">Accent Color</label>
            <div className="flex items-center gap-1.5 bg-[#090A0F] border border-[#1E2230] rounded-md px-2 py-1">
              <input
                type="color"
                value={props.accentColor}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, accentColor: e.target.value },
                  }))
                }
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
              <input
                type="text"
                value={props.accentColor}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, accentColor: e.target.value },
                  }))
                }
                className="w-full bg-transparent text-[11px] font-mono text-slate-200 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Position X & Y */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-400">X Position (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={props.x}
              onChange={(e) =>
                onUpdateLayer(selectedLayer.id, (l) => ({
                  ...l,
                  props: { ...l.props, x: Number(e.target.value) || 0 },
                }))
              }
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-400">Y Position (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={props.y}
              onChange={(e) =>
                onUpdateLayer(selectedLayer.id, (l) => ({
                  ...l,
                  props: { ...l.props, y: Number(e.target.value) || 0 },
                }))
              }
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
            />
          </div>
        </div>

        {/* Font Size & Scale */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-400">Font Size (px)</label>
            <input
              type="number"
              min={18}
              max={140}
              value={props.fontSize}
              onChange={(e) =>
                onUpdateLayer(selectedLayer.id, (l) => ({
                  ...l,
                  props: { ...l.props, fontSize: Math.max(16, Number(e.target.value) || 48) },
                }))
              }
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-medium text-slate-400">Base Scale</label>
              <span className="font-mono text-[10px] text-indigo-300 tabular-nums">
                {Math.round(props.scale * 100)}%
              </span>
            </div>
            <input
              type="number"
              min={0.25}
              max={3.0}
              step={0.05}
              value={props.scale}
              onChange={(e) =>
                onUpdateLayer(selectedLayer.id, (l) => ({
                  ...l,
                  props: { ...l.props, scale: Math.max(0.25, Math.min(3.0, Number(e.target.value) || 1)) },
                }))
              }
              className="w-full bg-[#0B0D14] border border-white/10 focus:border-indigo-400 rounded-xl px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
            />
            <WheelSlider
              min={0.25}
              max={3.0}
              step={0.05}
              value={props.scale}
              onValueChange={(nextScale) =>
                onUpdateLayer(selectedLayer.id, (l) => ({
                  ...l,
                  props: { ...l.props, scale: nextScale },
                }))
              }
              glowColor="indigo"
              aria-label="Base Scale Slider"
              title="Base Scale"
              className="w-full h-1.5 bg-[#0B0D14]"
            />
          </div>
        </div>

        {/* Frame Timing */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-400">Start Frame</label>
            <input
              type="number"
              min={0}
              max={Math.max(0, selectedLayer.endFrame - 5)}
              value={selectedLayer.startFrame}
              onChange={(e) => {
                const val = Math.max(0, Math.min(selectedLayer.endFrame - 5, Number(e.target.value) || 0));
                onUpdateLayer(selectedLayer.id, (l) => ({ ...l, startFrame: val }));
              }}
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-400">End Frame</label>
            <input
              type="number"
              min={selectedLayer.startFrame + 5}
              max={scene.durationInFrames}
              value={selectedLayer.endFrame}
              onChange={(e) => {
                const val = Math.max(
                  selectedLayer.startFrame + 5,
                  Math.min(scene.durationInFrames, Number(e.target.value) || scene.durationInFrames)
                );
                onUpdateLayer(selectedLayer.id, (l) => ({ ...l, endFrame: val }));
              }}
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
            />
          </div>
        </div>

        {/* Crop Clipping Mask (0% - 100%) */}
        <div className="space-y-2 pt-2 border-t border-[#1E2230]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
              <Crop className="w-3 h-3 text-[#6366F1]" />
              Layer Crop Mask (%)
            </span>
            {hasCrop && (
              <button
                type="button"
                onClick={() => onUpdateLayerCrop(selectedLayer.id, DEFAULT_CROP)}
                className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Reset
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(['top', 'right', 'bottom', 'left'] as const).map((edge) => (
              <div key={edge} className="space-y-0.5">
                <label className="block text-[10px] capitalize text-slate-500">{edge}</label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={Math.round(crop[edge])}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(90, Number(e.target.value) || 0));
                    onUpdateLayerCrop(selectedLayer.id, { ...crop, [edge]: val });
                  }}
                  className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded px-1.5 py-1 text-[11px] font-mono tabular-nums text-slate-200 focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Conditional Chart Values Editor */}
        {selectedLayer.type === 'bar-chart' && (
          <div className="space-y-1 pt-1 border-t border-[#1E2230]">
            <label className="block text-[11px] font-medium text-slate-400">
              Chart Data Values (comma-separated %)
            </label>
            <input
              type="text"
              value={(props.chartValues || []).join(', ')}
              onChange={(e) => {
                const parsed = e.target.value
                  .split(',')
                  .map((s) => parseFloat(s.trim()))
                  .filter((n) => !Number.isNaN(n));
                if (parsed.length > 0) {
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, chartValues: parsed },
                  }));
                }
              }}
              className="w-full bg-[#090A0F] border border-[#1E2230] focus:border-[#6366F1] rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none"
            />
          </div>
        )}

        {/* Conditional Counter Target Editor */}
        {selectedLayer.type === 'counter' && (
          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#1E2230]">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-400">Prefix</label>
              <input
                type="text"
                value={props.counterPrefix ?? '+'}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, counterPrefix: e.target.value },
                  }))
                }
                className="w-full bg-[#090A0F] border border-[#1E2230] rounded-md px-2 py-1.5 text-xs font-mono text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-400">Target</label>
              <input
                type="number"
                value={props.counterTarget}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, counterTarget: Number(e.target.value) || 0 },
                  }))
                }
                className="w-full bg-[#090A0F] border border-[#1E2230] rounded-md px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-400">Suffix</label>
              <input
                type="text"
                value={props.counterSuffix ?? '%'}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, (l) => ({
                    ...l,
                    props: { ...l.props, counterSuffix: e.target.value },
                  }))
                }
                className="w-full bg-[#090A0F] border border-[#1E2230] rounded-md px-2 py-1.5 text-xs font-mono text-slate-100"
              />
            </div>
          </div>
        )}

        {/* Freeform Atomic Elements Summary */}
        {selectedLayer.type === 'freeform-group' && props.elements && (
          <div className="p-2.5 rounded-lg bg-[#090A0F] border border-[#1E2230] text-[11px] text-slate-400 flex items-center justify-between">
            <span>Freeform Vector Elements</span>
            <span className="font-mono text-[#10B981] tabular-nums">
              {props.elements.length} nodes
            </span>
          </div>
        )}

        {/* Scene Background Quick Access */}
        <div className="space-y-1 pt-2 border-t border-[#1E2230]">
          <label className="block text-[11px] font-medium text-slate-400">Scene Canvas Background</label>
          <div className="flex items-center gap-2 bg-[#090A0F] border border-[#1E2230] rounded-md px-2 py-1">
            <input
              type="color"
              value={scene.backgroundColor}
              onChange={(e) => onUpdateSceneBg(e.target.value)}
              className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
            />
            <input
              type="text"
              value={scene.backgroundColor}
              onChange={(e) => onUpdateSceneBg(e.target.value)}
              className="w-full bg-transparent text-[11px] font-mono text-slate-200 focus:outline-none"
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="relative flex h-full shrink-0 select-none">
      {/* Slim floating expand tab when collapsed */}
      {!isOpen && (
        <button
          type="button"
          onClick={onToggleOpen}
          title="Expand Inspector & Motion Graph"
          aria-label="Expand Inspector & Motion Graph"
          className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-6 h-20 rounded-l-md bg-[#12141B] hover:bg-[#191C26] border border-r-0 border-[#1E212B] text-slate-400 hover:text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      )}

      <aside
        className={`bg-[#11131B] flex flex-col shrink-0 h-full overflow-hidden transition-all duration-200 ease-out ${
          isOpen
            ? 'w-[304px] border-l border-white/10 opacity-100'
            : 'w-0 border-l-0 opacity-0 pointer-events-none'
        }`}
      >
        <div className="w-[304px] h-full flex flex-col overflow-hidden">
          {/* Top Header + Segmented Tabs + Collapse Chevron */}
          <div className="px-3.5 pt-3 pb-3 border-b border-white/10 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-100 tracking-tight">
                Inspector &amp; Curves
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleAutoOpenOnSelect}
                  title={
                    autoOpenOnSelect
                      ? 'Auto-open when selecting a layer is ON'
                      : 'Auto-open when selecting a layer is OFF'
                  }
                  className={`px-2 py-0.5 rounded-lg text-[9px] font-mono border transition-colors cursor-pointer ${
                    autoOpenOnSelect
                      ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-200'
                      : 'bg-[#0B0D14] border-white/10 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Auto-Open {autoOpenOnSelect ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={onToggleOpen}
                  title="Collapse Inspector (or press Tab for Focus Mode)"
                  aria-label="Collapse Inspector"
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0D14] border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('properties')}
                className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'properties'
                    ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sliders className="w-3 h-3 shrink-0" />
                <span>Properties</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('graph')}
                className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'graph'
                    ? 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Activity className="w-3 h-3 shrink-0" />
                <span>Motion Graph</span>
              </button>
            </div>
          </div>

          {/* Scrollable Inspector Body */}
          <div className="flex-1 overflow-y-auto p-4">
            {activeTab === 'properties' ? renderLayerProperties() : renderMotionGraphEditor()}
          </div>
        </div>
      </aside>
    </div>
  );
};

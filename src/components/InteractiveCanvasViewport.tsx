import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Captions, Crop, Crosshair, Lock, Maximize2, RotateCcw } from 'lucide-react';
import { computeLayerBounds, renderSceneAtFrame } from '../engine/canvasRenderer';
import {
  ASPECT_RATIOS,
  AspectRatioKey,
  CropBounds,
  MotionScene,
} from '../types/motion';
import { WheelSlider } from './WheelSlider';

interface InteractiveCanvasViewportProps {
  scene: MotionScene;
  currentFrame: number;
  aspectRatio: AspectRatioKey;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  onMoveLayerPosition: (layerId: string, newX: number, newY: number) => void;
  cropMode: boolean;
  onToggleCropMode: () => void;
  onUpdateLayerCrop: (layerId: string, crop: CropBounds) => void;
  onUpdateSceneCrop: (crop: CropBounds) => void;
  showCaptions: boolean;
  onToggleCaptions: () => void;
  onOpenFullscreenPreview: () => void;
}

const ZERO_CROP: CropBounds = { top: 0, right: 0, bottom: 0, left: 0 };

export const InteractiveCanvasViewport: React.FC<InteractiveCanvasViewportProps> = ({
  scene,
  currentFrame,
  aspectRatio,
  selectedLayerId,
  onSelectLayer,
  onMoveLayerPosition,
  cropMode,
  onToggleCropMode,
  onUpdateLayerCrop,
  onUpdateSceneCrop,
  showCaptions,
  onToggleCaptions,
  onOpenFullscreenPreview,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [containerSize, setContainerSize] = useState({ width: 800, height: 500 });
  const [hoveredLayerId, setHoveredLayerId] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [fontsLoadedTick, setFontsLoadedTick] = useState<number>(0);
  const [activeGuides, setActiveGuides] = useState<{ x?: number; y?: number } | null>(null);

  const dragStateRef = useRef<{
    layerId: string;
    startPointerX: number;
    startPointerY: number;
    initialLayerX: number;
    initialLayerY: number;
  } | null>(null);

  const cropDragRef = useRef<{
    target: 'layer' | 'scene';
    layerId?: string;
    edge: 'top' | 'right' | 'bottom' | 'left';
    box: { x: number; y: number; width: number; height: number };
    initialCrop: CropBounds;
  } | null>(null);

  const spec = ASPECT_RATIOS[aspectRatio];

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextWidth = Math.max(240, Math.floor(entry.contentRect.width - 72));
      const nextHeight = Math.max(200, Math.floor(entry.contentRect.height - 84));
      setContainerSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Compute interactive layer bounding boxes purely during render (no setState inside useEffect)
  const boundsList = useMemo(() => {
    return scene.layers
      .filter(
        (layer) =>
          !layer.hidden &&
          currentFrame >= layer.startFrame &&
          currentFrame <= layer.endFrame
      )
      .map((layer) => computeLayerBounds(layer, spec.width, spec.height, currentFrame));
  }, [scene.layers, currentFrame, spec.width, spec.height]);

  // Safeguard #2: Listen for document.fonts.ready & Noto Nastaliq Urdu load to redraw crisp Urdu ligatures
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    let active = true;

    const bump = () => {
      if (active) setFontsLoadedTick((t) => t + 1);
    };

    document.fonts.ready.then(bump).catch(() => {});
    document.fonts
      .load('700 48px "Noto Nastaliq Urdu"')
      .then(bump)
      .catch(() => {});
    document.fonts.addEventListener?.('loadingdone', bump);

    return () => {
      active = false;
      document.fonts.removeEventListener?.('loadingdone', bump);
    };
  }, []);

  // Imperatively paint deterministic 2D canvas at currentFrame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderSceneAtFrame(ctx, scene, currentFrame, spec.width, spec.height, {
      showCaptions,
    });
  }, [scene, currentFrame, spec.width, spec.height, showCaptions, fontsLoadedTick]);

  const fitRatio = Math.min(
    containerSize.width / spec.width,
    containerSize.height / spec.height
  );
  const displayW = Math.floor(spec.width * fitRatio * zoomScale);
  const displayH = Math.floor(spec.height * fitRatio * zoomScale);

  const clientToLogical = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { lx: 0, ly: 0 };
    const rect = svg.getBoundingClientRect();
    const lx = ((clientX - rect.left) / Math.max(1, rect.width)) * spec.width;
    const ly = ((clientY - rect.top) / Math.max(1, rect.height)) * spec.height;
    return { lx, ly };
  };

  const handleLayerPointerDown = (
    e: React.PointerEvent<SVGGElement>,
    layerId: string
  ) => {
    e.stopPropagation();
    onSelectLayer(layerId);

    const targetLayer = scene.layers.find((l) => l.id === layerId);
    if (!targetLayer || targetLayer.locked || cropMode) return;

    const { lx, ly } = clientToLogical(e.clientX, e.clientY);
    dragStateRef.current = {
      layerId,
      startPointerX: lx,
      startPointerY: ly,
      initialLayerX: targetLayer.props.x,
      initialLayerY: targetLayer.props.y,
    };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (cropDragRef.current) {
      const { target, layerId, edge, box, initialCrop } = cropDragRef.current;
      const { lx, ly } = clientToLogical(e.clientX, e.clientY);
      const next: CropBounds = { ...initialCrop };

      if (edge === 'top') {
        const pct = ((ly - box.y) / Math.max(1, box.height)) * 100;
        next.top = Math.round(Math.max(0, Math.min(92 - initialCrop.bottom, pct)));
      } else if (edge === 'bottom') {
        const pct = ((box.y + box.height - ly) / Math.max(1, box.height)) * 100;
        next.bottom = Math.round(Math.max(0, Math.min(92 - initialCrop.top, pct)));
      } else if (edge === 'left') {
        const pct = ((lx - box.x) / Math.max(1, box.width)) * 100;
        next.left = Math.round(Math.max(0, Math.min(92 - initialCrop.right, pct)));
      } else if (edge === 'right') {
        const pct = ((box.x + box.width - lx) / Math.max(1, box.width)) * 100;
        next.right = Math.round(Math.max(0, Math.min(92 - initialCrop.left, pct)));
      }

      if (target === 'layer' && layerId) {
        onUpdateLayerCrop(layerId, next);
      } else {
        onUpdateSceneCrop(next);
      }
      return;
    }

    if (!dragStateRef.current) return;
    const { layerId, startPointerX, startPointerY, initialLayerX, initialLayerY } =
      dragStateRef.current;
    const { lx, ly } = clientToLogical(e.clientX, e.clientY);

    const deltaPctX = ((lx - startPointerX) / spec.width) * 100;
    const deltaPctY = ((ly - startPointerY) / spec.height) * 100;

    let nextX = Math.max(5, Math.min(95, initialLayerX + deltaPctX));
    let nextY = Math.max(5, Math.min(95, initialLayerY + deltaPctY));

    // Lightweight Canva-style Smart Alignment Guides (±1.5% snap to canvas center or peer layer centers)
    const SNAP_THRESHOLD = 1.5;
    const xTargets: number[] = [50];
    const yTargets: number[] = [50];
    for (const peer of scene.layers) {
      if (peer.id === layerId || peer.hidden) continue;
      xTargets.push(peer.props.x);
      yTargets.push(peer.props.y);
    }

    let snappedX: number | undefined;
    let bestDx = SNAP_THRESHOLD + 0.001;
    for (const tx of xTargets) {
      const d = Math.abs(nextX - tx);
      if (d < bestDx) {
        bestDx = d;
        snappedX = tx;
      }
    }

    let snappedY: number | undefined;
    let bestDy = SNAP_THRESHOLD + 0.001;
    for (const ty of yTargets) {
      const d = Math.abs(nextY - ty);
      if (d < bestDy) {
        bestDy = d;
        snappedY = ty;
      }
    }

    if (snappedX !== undefined) nextX = snappedX;
    if (snappedY !== undefined) nextY = snappedY;

    if (snappedX !== undefined || snappedY !== undefined) {
      setActiveGuides({ x: snappedX, y: snappedY });
    } else {
      setActiveGuides(null);
    }

    onMoveLayerPosition(
      layerId,
      Math.round(nextX * 10) / 10,
      Math.round(nextY * 10) / 10
    );
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
    cropDragRef.current = null;
    setActiveGuides(null);
  };

  const selectedLayer = scene.layers.find((l) => l.id === selectedLayerId) || null;
  const selectedBox = selectedLayer
    ? boundsList.find((b) => b.layerId === selectedLayer.id) || null
    : null;

  // Determine crop target box: selected visible layer or full canvas
  const cropTarget =
    cropMode && selectedLayer && selectedBox
      ? {
          kind: 'layer' as const,
          layerId: selectedLayer.id,
          label: selectedLayer.name,
          box: {
            x: selectedBox.x,
            y: selectedBox.y,
            width: selectedBox.width,
            height: selectedBox.height,
          },
          crop: selectedLayer.crop || ZERO_CROP,
        }
      : cropMode
      ? {
          kind: 'scene' as const,
          layerId: undefined,
          label: 'Canvas Frame',
          box: { x: 0, y: 0, width: spec.width, height: spec.height },
          crop: scene.crop || ZERO_CROP,
        }
      : null;

  return (
    <main
      ref={containerRef}
      className="flex-1 bg-[#0B0C10] studio-dot-grid flex flex-col items-center justify-between overflow-hidden relative select-none"
    >
      {/* Top Stage Context Bar */}
      <div className="w-full h-10 px-4 border-b border-white/10 flex items-center justify-between text-xs text-slate-400 shrink-0 bg-[#11131B]/95">
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums min-w-0">
          <span className="text-slate-100 font-sans font-semibold truncate">{scene.title}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            {spec.width}×{spec.height}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>30 FPS</span>
          {selectedLayer && !cropMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-300 flex items-center gap-1 whitespace-nowrap">
                {selectedLayer.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Crosshair className="w-3 h-3" />}
                X {selectedLayer.props.x.toFixed(1)}% Y {selectedLayer.props.y.toFixed(1)}%
              </span>
            </>
          )}
          {cropMode && cropTarget && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-300 flex items-center gap-1 whitespace-nowrap">
                <Crop className="w-3 h-3" />
                Cropping: {cropTarget.label} (T{cropTarget.crop.top}% R{cropTarget.crop.right}% B{cropTarget.crop.bottom}% L{cropTarget.crop.left}%)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {cropMode && cropTarget && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (cropTarget.kind === 'layer' && cropTarget.layerId) {
                    onUpdateLayerCrop(cropTarget.layerId, ZERO_CROP);
                  } else {
                    onUpdateSceneCrop(ZERO_CROP);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-[11px] text-rose-300 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Reset Crop
              </button>
              <button
                type="button"
                onClick={onToggleCropMode}
                className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] cursor-pointer transition-colors"
              >
                Done
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleCaptions}
            title="Toggle Synchronized WCAG AA Bottom Captions"
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
              showCaptions
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                : 'bg-[#0B0D14] border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Captions className="w-3 h-3" />
            <span>CC</span>
          </button>

          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))}
            title="Zoom Out"
            className="px-2 py-1 rounded-lg bg-[#0B0D14] hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-400/40 text-[11px] font-mono text-slate-300 hover:text-cyan-100 cursor-pointer transition-colors"
          >
            -
          </button>
          <WheelSlider
            min={60}
            max={150}
            step={5}
            value={Math.round(zoomScale * 100)}
            onValueChange={(v) => setZoomScale(+(v / 100).toFixed(2))}
            glowColor="cyan"
            aria-label="Canvas Zoom"
            title="Canvas Zoom"
            className="w-16 h-1.5 bg-[#0B0D14] hidden lg:block"
          />
          <button
            type="button"
            onClick={onOpenFullscreenPreview}
            className="px-2.5 py-1 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-400/35 hover:border-cyan-400/70 text-[11px] font-mono text-cyan-200 hover:text-white flex items-center gap-1 cursor-pointer tabular-nums transition-all"
            title="Open Fullscreen Cinema Preview"
            aria-label="Open Fullscreen Cinema Preview"
          >
            <Maximize2 className="w-2.5 h-2.5 text-cyan-300" />
            <span>{Math.round(fitRatio * zoomScale * 100)}%</span>
          </button>
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
            title="Zoom In"
            className="px-2 py-1 rounded-lg bg-[#0B0D14] hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-400/40 text-[11px] font-mono text-slate-300 hover:text-cyan-100 cursor-pointer transition-colors"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoomScale(1)}
            title="Reset Canvas Zoom to Fit"
            className="px-2 py-1 rounded-lg bg-[#0B0D14] hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-400/40 text-[10px] font-mono text-slate-300 hover:text-cyan-100 cursor-pointer transition-colors"
          >
            Fit
          </button>
        </div>
      </div>

      {/* Centered Composition Stage with Dot-Grid Breathing Room */}
      <div
        className="flex-1 w-full flex items-center justify-center overflow-auto p-6"
        onClick={() => onSelectLayer(null)}
      >
        <div
          style={{ width: `${displayW}px`, height: `${displayH}px` }}
          className="relative rounded-xl overflow-hidden border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.68)] shrink-0 bg-[#0B0C10]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Deterministic 2D Procedural Canvas */}
          <canvas
            ref={canvasRef}
            width={spec.width}
            height={spec.height}
            className="w-full h-full block"
          />

          {/* Interactive SVG Layer Bounding-Box, Drag & Visual Crop Overlay */}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${spec.width} ${spec.height}`}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onClick={() => onSelectLayer(null)}
            className="absolute inset-0 w-full h-full"
          >
            {/* Canva-Style Smart Alignment Guides (visible ONLY while actively dragging) */}
            {activeGuides && (
              <g pointerEvents="none">
                {activeGuides.x !== undefined && (
                  <line
                    x1={(activeGuides.x / 100) * spec.width}
                    y1={0}
                    x2={(activeGuides.x / 100) * spec.width}
                    y2={spec.height}
                    stroke="#A855F7"
                    strokeWidth={Math.max(2, spec.width * 0.0018)}
                    strokeDasharray="12 8"
                    opacity={0.92}
                  />
                )}
                {activeGuides.y !== undefined && (
                  <line
                    x1={0}
                    y1={(activeGuides.y / 100) * spec.height}
                    x2={spec.width}
                    y2={(activeGuides.y / 100) * spec.height}
                    stroke="#A855F7"
                    strokeWidth={Math.max(2, spec.width * 0.0018)}
                    strokeDasharray="12 8"
                    opacity={0.92}
                  />
                )}
              </g>
            )}
            {boundsList.map((box) => {
              const isSelected = box.layerId === selectedLayerId;
              const isHovered = box.layerId === hoveredLayerId;
              const layerMeta = scene.layers.find((l) => l.id === box.layerId);
              const handleSize = Math.max(12, spec.width * 0.0085);
              const isLocked = Boolean(layerMeta?.locked);

              return (
                <g
                  key={box.layerId}
                  onPointerDown={(e) => handleLayerPointerDown(e, box.layerId)}
                  onPointerEnter={() => setHoveredLayerId(box.layerId)}
                  onPointerLeave={() => setHoveredLayerId(null)}
                  onClick={(e) => e.stopPropagation()}
                  className={
                    cropMode
                      ? 'cursor-default'
                      : isLocked
                      ? 'cursor-not-allowed'
                      : 'cursor-move'
                  }
                >
                  {/* Transparent hit target */}
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    fill="transparent"
                  />

                  {/* Hover or Selected Bounding Frame */}
                  {(isSelected || isHovered) && !cropMode && (
                    <rect
                      x={box.x}
                      y={box.y}
                      width={box.width}
                      height={box.height}
                      fill={isSelected ? 'rgba(99, 102, 241, 0.04)' : 'none'}
                      stroke={
                        isSelected
                          ? isLocked
                            ? '#F59E0B'
                            : '#6366F1'
                          : 'rgba(148, 163, 184, 0.55)'
                      }
                      strokeWidth={Math.max(2, spec.width * 0.0018)}
                      strokeDasharray={isSelected && !isLocked ? undefined : '10 6'}
                    />
                  )}

                  {/* Corner Handles & Label Tag when Selected */}
                  {isSelected && !cropMode && (
                    <>
                      {[
                        [box.x, box.y],
                        [box.x + box.width, box.y],
                        [box.x, box.y + box.height],
                        [box.x + box.width, box.y + box.height],
                      ].map(([hx, hy], idx) => (
                        <rect
                          key={idx}
                          x={hx - handleSize / 2}
                          y={hy - handleSize / 2}
                          width={handleSize}
                          height={handleSize}
                          rx={2}
                          fill="#FFFFFF"
                          stroke={isLocked ? '#F59E0B' : '#6366F1'}
                          strokeWidth={Math.max(2, spec.width * 0.0016)}
                        />
                      ))}

                      {layerMeta && (
                        <g transform={`translate(${box.x}, ${Math.max(28, box.y - 10)})`}>
                          <rect
                            x={0}
                            y={-26}
                            width={Math.max(190, layerMeta.name.length * 11 + 60)}
                            height={26}
                            rx={5}
                            fill={isLocked ? '#D97706' : '#6366F1'}
                          />
                          <text
                            x={10}
                            y={-9}
                            fill="#FFFFFF"
                            fontSize={14}
                            fontWeight={600}
                            fontFamily="Plus Jakarta Sans, sans-serif"
                          >
                            {isLocked ? `Locked · ${layerMeta.name}` : layerMeta.name}
                          </text>
                        </g>
                      )}
                    </>
                  )}
                </g>
              );
            })}

            {/* Interactive Visual Crop Overlay (Layer or Full Canvas) */}
            {cropTarget && (() => {
              const { box, crop } = cropTarget;
              const cLeft = box.x + (crop.left / 100) * box.width;
              const cTop = box.y + (crop.top / 100) * box.height;
              const cRight = box.x + box.width - (crop.right / 100) * box.width;
              const cBottom = box.y + box.height - (crop.bottom / 100) * box.height;
              const cW = Math.max(8, cRight - cLeft);
              const cH = Math.max(8, cBottom - cTop);
              const barThickness = Math.max(14, spec.width * 0.01);
              const barLen = Math.max(48, Math.min(120, Math.min(cW, cH) * 0.4));

              const startCropEdge = (
                e: React.PointerEvent<SVGRectElement>,
                edge: 'top' | 'right' | 'bottom' | 'left'
              ) => {
                e.stopPropagation();
                cropDragRef.current = {
                  target: cropTarget.kind,
                  layerId: cropTarget.layerId,
                  edge,
                  box,
                  initialCrop: { ...crop },
                };
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
              };

              return (
                <g onClick={(e) => e.stopPropagation()}>
                  {/* Darkened cropped-out bands */}
                  <rect x={box.x} y={box.y} width={box.width} height={Math.max(0, cTop - box.y)} fill="rgba(0,0,0,0.58)" />
                  <rect x={box.x} y={cBottom} width={box.width} height={Math.max(0, box.y + box.height - cBottom)} fill="rgba(0,0,0,0.58)" />
                  <rect x={box.x} y={cTop} width={Math.max(0, cLeft - box.x)} height={cH} fill="rgba(0,0,0,0.58)" />
                  <rect x={cRight} y={cTop} width={Math.max(0, box.x + box.width - cRight)} height={cH} fill="rgba(0,0,0,0.58)" />

                  {/* Original outer boundary */}
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    fill="none"
                    stroke="rgba(148,163,184,0.4)"
                    strokeWidth={2}
                    strokeDasharray="8 6"
                  />

                  {/* Active Visible Crop Frame */}
                  <rect
                    x={cLeft}
                    y={cTop}
                    width={cW}
                    height={cH}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth={Math.max(3, spec.width * 0.0024)}
                  />

                  {/* Draggable TOP Handle */}
                  <rect
                    x={cLeft + cW / 2 - barLen / 2}
                    y={cTop - barThickness / 2}
                    width={barLen}
                    height={barThickness}
                    rx={barThickness / 2}
                    fill="#10B981"
                    stroke="#090A0F"
                    strokeWidth={3}
                    className="cursor-ns-resize"
                    onPointerDown={(e) => startCropEdge(e, 'top')}
                  />

                  {/* Draggable BOTTOM Handle */}
                  <rect
                    x={cLeft + cW / 2 - barLen / 2}
                    y={cBottom - barThickness / 2}
                    width={barLen}
                    height={barThickness}
                    rx={barThickness / 2}
                    fill="#10B981"
                    stroke="#090A0F"
                    strokeWidth={3}
                    className="cursor-ns-resize"
                    onPointerDown={(e) => startCropEdge(e, 'bottom')}
                  />

                  {/* Draggable LEFT Handle */}
                  <rect
                    x={cLeft - barThickness / 2}
                    y={cTop + cH / 2 - barLen / 2}
                    width={barThickness}
                    height={barLen}
                    rx={barThickness / 2}
                    fill="#10B981"
                    stroke="#090A0F"
                    strokeWidth={3}
                    className="cursor-ew-resize"
                    onPointerDown={(e) => startCropEdge(e, 'left')}
                  />

                  {/* Draggable RIGHT Handle */}
                  <rect
                    x={cRight - barThickness / 2}
                    y={cTop + cH / 2 - barLen / 2}
                    width={barThickness}
                    height={barLen}
                    rx={barThickness / 2}
                    fill="#10B981"
                    stroke="#090A0F"
                    strokeWidth={3}
                    className="cursor-ew-resize"
                    onPointerDown={(e) => startCropEdge(e, 'right')}
                  />
                </g>
              );
            })()}
          </svg>
        </div>
      </div>
    </main>
  );
};

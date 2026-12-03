import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FlipHorizontal,
  FlipVertical,
  Grid,
  Undo2,
  RotateCw,
  X,
} from 'lucide-react';
import {
  COMMON_ASPECT_RATIOS,
  createCustomRatioId,
  getAspectRatioById,
  parseCustomRatio,
} from '../constants/aspectRatios';
import { CropBox, FillSettings, ImageItem, OutputFormat } from '../types';
import {
  calculateCropCoordinates,
  downloadSingleImage,
  flipReframe,
  getDefaultCropBox,
  getMimeAndExtension,
  getOrientedSize,
  rotateReframeClockwise,
  updateCropBoxForRatio,
} from '../utils/imageProcessor';
import { useFillBackground } from '../utils/fillBackground';
import {
  clampFramePosition,
  frameScale,
  isExpanded,
  maxBoxFor,
  maxFrameScale,
  MIN_FRAME_SCALE,
  scaleFrame,
} from '../utils/frame';
import { isEditableTarget } from '../utils/keyboard';
import { CroppedImage, FillLayer, OrientedImage } from './OrientedImage';

interface ReframeModalProps {
  item: ImageItem;
  currentIndex: number;
  totalCount: number;
  onClose: () => void;
  onUpdateItem: (updatedItem: ImageItem) => void;
  onNavigate: (newIndex: number) => void;
}

type DragMode = 'move' | 'tl' | 'tr' | 'bl' | 'br' | null;

export const ReframeModal: React.FC<ReframeModalProps> = ({
  item,
  currentIndex,
  totalCount,
  onClose,
  onUpdateItem,
  onNavigate,
}) => {
  const [showGrid, setShowGrid] = useState(true);
  const [dragMode, setDragMode] = useState<DragMode>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    startBox: CropBox;
    /** Normalized photo units per screen pixel when the drag began. */
    unitX: number;
    unitY: number;
  }>({
    clientX: 0,
    clientY: 0,
    startBox: { x: 0, y: 0, width: 1, height: 1 },
    unitX: 0,
    unitY: 0,
  });

  // The crop box lives in displayed (rotated) image space, so all frame maths uses this size.
  const { width: W, height: H } = getOrientedSize(
    item.originalWidth,
    item.originalHeight,
    item.reframe.rotation
  );
  const currentRatio = getAspectRatioById(item.aspectRatioId);
  const targetRatio = currentRatio.ratio ?? W / H;

  // Active crop box, normalized to the photo (may extend past it when enlarged)
  const activeCropBox: CropBox = useMemo(() => {
    if (item.reframe.cropBox) {
      return item.reframe.cropBox;
    }
    return getDefaultCropBox(W, H, currentRatio.ratio);
  }, [item.reframe.cropBox, W, H, currentRatio.ratio]);

  const cropCoords = useMemo(() => calculateCropCoordinates(item), [item]);

  // The stage shows the photo and the frame together, so an enlarged frame stays in view.
  const view = useMemo(() => {
    const x0 = Math.min(0, activeCropBox.x);
    const y0 = Math.min(0, activeCropBox.y);
    const w = Math.max(1, activeCropBox.x + activeCropBox.width) - x0;
    const h = Math.max(1, activeCropBox.y + activeCropBox.height) - y0;
    return { x0, y0, w, h };
  }, [activeCropBox]);
  const toView = (b: CropBox) => ({
    left: `${((b.x - view.x0) / view.w) * 100}%`,
    top: `${((b.y - view.y0) / view.h) * 100}%`,
    width: `${(b.width / view.w) * 100}%`,
    height: `${(b.height / view.h) * 100}%`,
  });
  const frameRect = {
    l: ((activeCropBox.x - view.x0) / view.w) * 100,
    t: ((activeCropBox.y - view.y0) / view.h) * 100,
    w: (activeCropBox.width / view.w) * 100,
    h: (activeCropBox.height / view.h) * 100,
  };

  const expanded = isExpanded(activeCropBox);
  const fillBg = useFillBackground(item);
  const fill: FillSettings = item.reframe.fill ?? { mode: 'blur' };
  const fillColor = fill.color ?? fillBg?.edgeColor ?? '#ffffff';
  const setFill = (patch: Partial<FillSettings>) =>
    onUpdateItem({ ...item, reframe: { ...item.reframe, fill: { ...fill, ...patch } } });
  const cropAspect = cropCoords.cropWidth / cropCoords.cropHeight;
  const exportsAsPng =
    getMimeAndExtension(item.outputFormat, item.originalFormat, item.name).mimeType === 'image/png';

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // Sliders, number fields and selects use the arrow keys themselves.
      if (isEditableTarget(e.target as HTMLElement | null)) return;
      if (e.key === 'ArrowLeft' && currentIndex > 0) onNavigate(currentIndex - 1);
      if (e.key === 'ArrowRight' && currentIndex < totalCount - 1) onNavigate(currentIndex + 1);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, totalCount, onClose, onNavigate]);

  const updateCropBox = useCallback(
    (newBox: CropBox) => {
      onUpdateItem({
        ...item,
        reframe: {
          ...item.reframe,
          cropBox: newBox,
        },
      });
    },
    [item, onUpdateItem]
  );

  const handleRatioSelect = useCallback(
    (ratioId: string) => {
      const newRatioOption = getAspectRatioById(ratioId);
      const updatedBox = updateCropBoxForRatio(activeCropBox, W, H, newRatioOption.ratio);

      onUpdateItem({
        ...item,
        aspectRatioId: ratioId,
        reframe: {
          ...item.reframe,
          cropBox: updatedBox,
        },
      });
    },
    [activeCropBox, item, onUpdateItem, W, H]
  );

  const parsedCustom = useMemo(() => parseCustomRatio(item.aspectRatioId), [item.aspectRatioId]);
  const isCustomRatio = Boolean(parsedCustom);

  const [customW, setCustomW] = useState<string>(
    parsedCustom ? String(parsedCustom.width) : '5'
  );
  const [customH, setCustomH] = useState<string>(
    parsedCustom ? String(parsedCustom.height) : '7'
  );

  useEffect(() => {
    const pc = parseCustomRatio(item.aspectRatioId);
    if (pc) {
      setCustomW(String(pc.width));
      setCustomH(String(pc.height));
    }
  }, [item.aspectRatioId]);

  const applyCustomRatio = useCallback(
    (wStr: string, hStr: string) => {
      const w = parseFloat(wStr);
      const h = parseFloat(hStr);
      if (!isNaN(w) && !isNaN(h) && w > 0 && h > 0) {
        const customId = createCustomRatioId(w, h);
        handleRatioSelect(customId);
      }
    },
    [handleRatioSelect]
  );

  const handleCustomWChange = (val: string) => {
    setCustomW(val);
    applyCustomRatio(val, customH);
  };

  const handleCustomHChange = (val: string) => {
    setCustomH(val);
    applyCustomRatio(customW, val);
  };

  const handleSwapCustom = () => {
    const nextW = customH;
    const nextH = customW;
    setCustomW(nextW);
    setCustomH(nextH);
    applyCustomRatio(nextW, nextH);
  };

  const handleFormatSelect = (format: OutputFormat) => {
    onUpdateItem({
      ...item,
      outputFormat: format,
    });
  };

  const handleResetReframe = () => {
    const defaultBox = getDefaultCropBox(item.originalWidth, item.originalHeight, currentRatio.ratio);
    onUpdateItem({
      ...item,
      reframe: {
        cropBox: defaultBox,
        offsetX: 0,
        offsetY: 0,
        zoom: 1,
        rotation: 0,
        flipH: false,
        flipV: false,
      },
      resize: {
        mode: 'native',
        scalePercent: 100,
      },
    });
  };

  const handleRotate = () => {
    onUpdateItem({ ...item, reframe: rotateReframeClockwise(item) });
  };

  const handleFlipH = () => {
    onUpdateItem({ ...item, reframe: flipReframe(item, 'h') });
  };

  const handleFlipV = () => {
    onUpdateItem({ ...item, reframe: flipReframe(item, 'v') });
  };

  // Quick alignment positions (Center, Top, Bottom, Left, Right)
  const handleQuickAlign = (align: 'center' | 'top' | 'bottom' | 'left' | 'right') => {
    let newX = activeCropBox.x;
    let newY = activeCropBox.y;

    if (align === 'center') {
      newX = (1 - activeCropBox.width) / 2;
      newY = (1 - activeCropBox.height) / 2;
    } else if (align === 'top') {
      newY = 0;
    } else if (align === 'bottom') {
      newY = 1 - activeCropBox.height;
    } else if (align === 'left') {
      newX = 0;
    } else if (align === 'right') {
      newX = 1 - activeCropBox.width;
    }

    updateCropBox(clampFramePosition({ ...activeCropBox, x: newX, y: newY }));
  };

  // Frame size: 100 % is the largest frame inside the photo; beyond it the frame is enlarged.
  // The slider's last step is exactly "whole photo fits", which is rarely a round percentage.
  const maxScale = maxFrameScale(W, H, targetRatio);
  const maxScalePct = Math.ceil(maxScale * 100 - 1e-6);
  const scaleNow = frameScale(activeCropBox, W, H, targetRatio);
  const currentScale =
    scaleNow >= maxScale - 1e-6 ? maxScalePct : Math.max(20, Math.round(scaleNow * 100));
  const isEnlarged = currentScale > 100 || expanded;

  const handleScaleSliderChange = (newScalePercent: number) => {
    const scale = newScalePercent >= maxScalePct ? maxScale : newScalePercent / 100;
    updateCropBox(scaleFrame(activeCropBox, W, H, targetRatio, scale));
  };

  // Drag start handler (for move or corner resize)
  const startDrag = (
    e: React.MouseEvent | React.TouchEvent,
    mode: DragMode
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    const rect = containerRef.current?.getBoundingClientRect();
    dragStartRef.current = {
      clientX,
      clientY,
      startBox: { ...activeCropBox },
      unitX: rect && rect.width > 0 ? view.w / rect.width : 0,
      unitY: rect && rect.height > 0 ? view.h / rect.height : 0,
    };
    setDragMode(mode);
  };

  // Mouse / Touch Move
  const handlePointerMove = useCallback(
    (e: MouseEvent | TouchEvent) => {
      if (!dragMode) return;

      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

      const { startBox, unitX, unitY } = dragStartRef.current;
      const deltaX = (clientX - dragStartRef.current.clientX) * unitX;
      const deltaY = (clientY - dragStartRef.current.clientY) * unitY;

      if (dragMode === 'move') {
        // Where the frame is larger than the photo the frame fills the stage, so you are
        // sliding the photo inside it: the photo follows the pointer.
        updateCropBox(
          clampFramePosition({
            ...startBox,
            x: startBox.width > 1 ? startBox.x - deltaX : startBox.x + deltaX,
            y: startBox.height > 1 ? startBox.y - deltaY : startBox.y + deltaY,
          })
        );
        return;
      }

      // Corner resize: the opposite corner stays put; the width follows the pointer.
      const left = dragMode === 'tl' || dragMode === 'bl';
      const top = dragMode === 'tl' || dragMode === 'tr';
      const max = maxBoxFor(W, H, targetRatio);
      const scale = Math.max(
        MIN_FRAME_SCALE,
        Math.min(
          maxFrameScale(W, H, targetRatio),
          (startBox.width + (left ? -deltaX : deltaX)) / max.width
        )
      );
      const width = max.width * scale;
      const height = max.height * scale;
      updateCropBox(
        clampFramePosition({
          x: left ? startBox.x + startBox.width - width : startBox.x,
          y: top ? startBox.y + startBox.height - height : startBox.y,
          width,
          height,
        })
      );
    },
    [dragMode, W, H, targetRatio, updateCropBox]
  );

  const handlePointerUp = useCallback(() => {
    setDragMode(null);
  }, []);

  useEffect(() => {
    if (dragMode) {
      window.addEventListener('mousemove', handlePointerMove);
      window.addEventListener('mouseup', handlePointerUp);
      window.addEventListener('touchmove', handlePointerMove);
      window.addEventListener('touchend', handlePointerUp);
    }
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('touchmove', handlePointerMove);
      window.removeEventListener('touchend', handlePointerUp);
    };
  }, [dragMode, handlePointerMove, handlePointerUp]);

  const qualityFill = `${(((item.quality ?? 0.92) - 0.5) / 0.5) * 100}%`;
  const scaleSpan = Math.max(1, maxScalePct - 20);
  // Positions on the track, matching where the 20px thumb's centre sits.
  const onTrack = (fraction: number) => `calc(10px + (100% - 20px) * ${fraction})`;
  const frameFill = onTrack((currentScale - 20) / scaleSpan);
  const frameMark = onTrack(80 / scaleSpan);
  const proofWidth = cropAspect >= 1 ? 132 : Math.round(150 * cropAspect);
  const isNative = item.resize.mode === 'native' || (item.resize.mode === 'scale' && item.resize.scalePercent === 100);

  const toolButton = (pressed?: boolean) =>
    `btn-icon ${pressed ? 'bg-ink text-desk hover:bg-ink' : ''}`;

  return (
    <div
      id="reframe-modal-backdrop"
      className="fixed inset-0 z-50 bg-scrim/40 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
    >
      <div
        id="reframe-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reframe-title"
        className="w-full max-w-6xl max-h-[96vh] flex flex-col overflow-hidden rounded-2xl border border-hairline bg-desk text-ink shadow-tray"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 border-b border-hairline">
          <div className="flex items-baseline gap-3 min-w-0">
            <h3
              id="reframe-title"
              className="m-0 min-w-0 truncate font-serif text-xl leading-7 font-medium tracking-[-0.01em] sm:text-[22px]"
            >
              Recadrer · <em>{item.name}</em>
            </h3>
            <span className="archival whitespace-nowrap">
              Photo {currentIndex + 1} sur {totalCount}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div role="group" aria-label="Navigation entre les photos" className="segmented grid-cols-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => onNavigate(currentIndex - 1)}
                aria-label="Photo précédente"
                title="Photo précédente (←)"
                className="btn-icon size-9 hover:bg-desk"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={currentIndex === totalCount - 1}
                onClick={() => onNavigate(currentIndex + 1)}
                aria-label="Photo suivante"
                title="Photo suivante (→)"
                className="btn-icon size-9 hover:bg-desk"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
            <button
              id="close-reframe-modal-btn"
              type="button"
              onClick={onClose}
              aria-label="Fermer et revenir au lot"
              title="Fermer (Échap)"
              className="btn-icon size-11"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-3 lg:grid-rows-[minmax(0,1fr)] overflow-hidden">
          {/* Proofing stage */}
          <div className="lg:col-span-2 p-4 md:p-6 flex flex-col items-center justify-center gap-3 relative select-none overflow-hidden">
            {/* Fits the stage into whatever space the controls leave (like object-fit: contain). */}
            <div
              className="well w-full flex-1 min-h-[220px] max-h-[58vh] box-border rounded-2xl p-4 flex items-center justify-center"
              style={{ containerType: 'size' }}
            >
              <div className="shrink-0 bg-white p-1.5 rounded shadow-tray">
                <div
                  ref={containerRef}
                  id="original-image-crop-canvas"
                  className="relative overflow-hidden"
                  style={{
                    aspectRatio: `${view.w * W} / ${view.h * H}`,
                    width: `min(calc(100cqw - 12px), calc((100cqh - 12px) * ${(view.w * W) / (view.h * H)}))`,
                  }}
                >
                  {/* Background of an enlarged frame, as it will be exported */}
                  {expanded && (
                    <div className="absolute overflow-hidden pointer-events-none" style={toView(activeCropBox)}>
                      <FillLayer item={item} cropBox={activeCropBox} />
                    </div>
                  )}

                  {/* Full image, rotated and mirrored as it will be exported */}
                  <div className="absolute pointer-events-none" style={toView({ x: 0, y: 0, width: 1, height: 1 })}>
                    <OrientedImage item={item} alt={item.name} />
                  </div>

                  {/* Dimmed surround outside the crop frame */}
                  <div
                    className="absolute top-0 left-0 right-0 bg-ink/50 pointer-events-none"
                    style={{ height: `${frameRect.t}%` }}
                  />
                  <div
                    className="absolute left-0 right-0 bottom-0 bg-ink/50 pointer-events-none"
                    style={{ top: `${frameRect.t + frameRect.h}%` }}
                  />
                  <div
                    className="absolute left-0 bg-ink/50 pointer-events-none"
                    style={{ top: `${frameRect.t}%`, height: `${frameRect.h}%`, width: `${frameRect.l}%` }}
                  />
                  <div
                    className="absolute right-0 bg-ink/50 pointer-events-none"
                    style={{
                      top: `${frameRect.t}%`,
                      height: `${frameRect.h}%`,
                      left: `${frameRect.l + frameRect.w}%`,
                    }}
                  />

                  {/* The photo's own edges, once the frame goes past them */}
                  {expanded && (
                    <div
                      aria-hidden="true"
                      className="absolute border border-dashed border-desk/90 mix-blend-difference pointer-events-none"
                      style={toView({ x: 0, y: 0, width: 1, height: 1 })}
                    />
                  )}

                  {/* Interactive crop frame */}
                  <div
                    id="interactive-crop-frame"
                    onMouseDown={(e) => startDrag(e, 'move')}
                    onTouchStart={(e) => startDrag(e, 'move')}
                    className={`absolute border-2 border-cinnabar ${
                      dragMode === 'move' ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                    style={{
                      left: `${frameRect.l}%`,
                      top: `${frameRect.t}%`,
                      width: `${frameRect.w}%`,
                      height: `${frameRect.h}%`,
                    }}
                  >
                    {showGrid && (
                      <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
                        {Array.from({ length: 9 }, (_, i) => (
                          <span
                            key={i}
                            className={`border-desk/55 ${i % 3 !== 2 ? 'border-r' : ''} ${i < 6 ? 'border-b' : ''}`}
                          />
                        ))}
                      </div>
                    )}

                    <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-ink/80 px-2.5 text-[11px] leading-[18px] font-semibold tracking-[0.05em] text-desk whitespace-nowrap">
                      {currentRatio.name} · {cropCoords.outputWidth} × {cropCoords.outputHeight}
                    </span>

                    {(
                      [
                        ['tl', '-top-[7px] -left-[7px] cursor-nwse-resize'],
                        ['tr', '-top-[7px] -right-[7px] cursor-nesw-resize'],
                        ['bl', '-bottom-[7px] -left-[7px] cursor-nesw-resize'],
                        ['br', '-bottom-[7px] -right-[7px] cursor-nwse-resize'],
                      ] as const
                    ).map(([corner, pos]) => (
                      <div
                        key={corner}
                        onMouseDown={(e) => startDrag(e, corner)}
                        onTouchStart={(e) => startDrag(e, corner)}
                        className={`absolute size-3 rounded-[3px] bg-desk ring-2 ring-cinnabar transition-transform hover:scale-125 ${pos}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Frame tools */}
            <div
              role="toolbar"
              aria-label="Outils de cadrage"
              className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 rounded-full border border-hairline bg-sheet px-2.5 py-1.5 shadow-lifted"
            >
              <label className="label-field flex items-center gap-2.5 px-2">
                Taille du cadre
                <input
                  id="modal-frame-size-slider"
                  type="range"
                  min="20"
                  max={maxScalePct}
                  step="1"
                  value={currentScale}
                  onChange={(e) => handleScaleSliderChange(parseInt(e.target.value, 10))}
                  aria-valuetext={`${currentScale} %${isEnlarged ? ', agrandi au-delà de la photo' : ''}`}
                  className="lp-range lp-range-marked w-28 md:w-40"
                  style={{ '--fill': frameFill, '--mark': frameMark } as React.CSSProperties}
                />
                <span
                  className={`font-serif text-[13px] w-12 whitespace-nowrap text-right tracking-normal ${
                    isEnlarged ? 'text-sienna font-semibold' : 'text-ink'
                  }`}
                >
                  {currentScale} %
                </span>
                {/* Always laid out (hidden under 100 %) so the toolbar keeps its width and the
                    slider doesn't shift under the pointer when crossing 100 %. */}
                <span
                  aria-hidden={!isEnlarged}
                  className={`rounded-full bg-sienna px-2 text-[11px] leading-[18px] font-semibold tracking-[0.05em] text-desk normal-case ${
                    isEnlarged ? '' : 'invisible'
                  }`}
                >
                  Agrandi
                </span>
              </label>
              <span aria-hidden="true" className="w-px h-6 bg-fiber" />
              <button
                type="button"
                onClick={() => setShowGrid(!showGrid)}
                aria-label="Grille des tiers"
                aria-pressed={showGrid}
                title="Grille des tiers"
                className={toolButton(showGrid)}
              >
                <Grid className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleRotate}
                aria-label="Rotation horaire de 90°"
                title="Pivoter de 90°"
                className={toolButton()}
              >
                <RotateCw className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleFlipH}
                aria-label="Symétrie horizontale"
                aria-pressed={item.reframe.flipH}
                title="Symétrie horizontale"
                className={toolButton(item.reframe.flipH)}
              >
                <FlipHorizontal className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleFlipV}
                aria-label="Symétrie verticale"
                aria-pressed={item.reframe.flipV}
                title="Symétrie verticale"
                className={toolButton(item.reframe.flipV)}
              >
                <FlipVertical className="size-4" aria-hidden="true" />
              </button>
              <span aria-hidden="true" className="w-px h-6 bg-fiber" />
              <button
                type="button"
                onClick={handleResetReframe}
                aria-label="Réinitialiser le cadrage et l’orientation"
                title="Réinitialiser le cadrage et l’orientation"
                className={`${toolButton()} text-ink-muted`}
              >
                <Undo2 className="size-4" aria-hidden="true" />
              </button>
            </div>

            <p className="archival m-0 text-center">
              Déplacez le cadre à la souris · tirez un coin pour le redimensionner · ← → pour changer de photo
            </p>
          </div>

          {/* Inspector */}
          <div className="bg-sheet border-t lg:border-t-0 lg:border-l border-hairline p-5 overflow-y-auto flex flex-col gap-[22px]">
            {/* Proof */}
            <div className="flex items-center gap-4">
              <div className="shrink-0 bg-white border border-hairline rounded p-1 shadow-lifted">
                <div
                  className="relative overflow-hidden"
                  style={{ width: `${proofWidth}px`, aspectRatio: `${cropAspect}` }}
                >
                  <CroppedImage item={item} cropBox={activeCropBox} alt="Aperçu recadré" />
                </div>
              </div>
              <div className="min-w-0 flex flex-col gap-1.5">
                <span className="label-caps">Aperçu</span>
                <div className="flex flex-col">
                  <span className="archival leading-[18px]">
                    Origine {item.originalWidth} × {item.originalHeight} px
                  </span>
                  <span className="font-serif text-lg leading-6 font-semibold text-stamp">
                    Export {cropCoords.outputWidth} × {cropCoords.outputHeight} px
                  </span>
                </div>
                <span
                  className={`self-start rounded-full px-2.5 text-[11px] leading-[18px] font-semibold tracking-[0.05em] ${
                    isNative ? 'bg-sage-soft text-sage-ink' : 'bg-well text-ink-muted'
                  }`}
                >
                  {isNative ? 'Définition native' : 'Redimensionné à l’export'}
                </span>
              </div>
            </div>

            {/* Background of an enlarged frame */}
            {expanded && (
              <div className="flex flex-col gap-2.5 rounded-lg border border-sienna/40 bg-white p-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span id="fill-label" className="label-field">
                    Fond
                  </span>
                  <span className="archival">Autour de la photo</span>
                </div>
                <div role="group" aria-labelledby="fill-label" className="segmented grid-cols-2">
                  {(
                    [
                      ['blur', 'Flou'],
                      ['color', 'Couleur'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={fill.mode === mode}
                      onClick={() => setFill({ mode })}
                      className={`segment ${fill.mode === mode ? 'segment-on' : ''}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {fill.mode === 'color' && (
                  <div className="flex flex-wrap items-center gap-1.5" aria-label="Couleur du fond">
                    {(
                      [
                        ['Bords', undefined, fillBg?.edgeColor ?? '#ffffff'],
                        ['Blanc', '#ffffff', '#ffffff'],
                        ['Noir', '#000000', '#000000'],
                      ] as const
                    ).map(([label, value, swatch]) => {
                      const on = fill.color === value;
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setFill({ color: value })}
                          title={label === 'Bords' ? 'Couleur moyenne des bords de la photo' : label}
                          className={`chip ${on ? 'chip-on' : 'chip-off'} gap-1.5`}
                        >
                          <span
                            aria-hidden="true"
                            className="size-3.5 rounded-full ring-1 ring-fiber"
                            style={{ background: swatch }}
                          />
                          {label}
                        </button>
                      );
                    })}
                    <label
                      className={`chip ${
                        fill.color && fill.color !== '#ffffff' && fill.color !== '#000000' ? 'chip-on' : 'chip-off'
                      } gap-1.5 cursor-pointer`}
                    >
                      <input
                        type="color"
                        value={fillColor}
                        onChange={(e) => setFill({ color: e.target.value })}
                        aria-label="Choisir une autre couleur"
                        className="size-4 cursor-pointer border-0 bg-transparent p-0"
                      />
                      Autre
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Stock */}
            <div className="flex flex-col gap-2.5">
              <span id="modal-stock-label" className="label-field">
                Ratio
              </span>
              <div role="radiogroup" aria-labelledby="modal-stock-label" className="flex flex-wrap gap-1.5">
                {COMMON_ASPECT_RATIOS.map((ratio) => {
                  const checked = item.aspectRatioId === ratio.id;
                  return (
                    <button
                      key={ratio.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      title={ratio.description}
                      onClick={() => handleRatioSelect(ratio.id)}
                      className={`chip ${checked ? 'chip-on' : 'chip-off'}`}
                    >
                      {ratio.name}
                    </button>
                  );
                })}
              </div>

              <div
                id="custom-ratio-editor-card"
                className={`rounded-lg border p-3 flex flex-col gap-2.5 transition-colors ${
                  isCustomRatio ? 'border-ink bg-white' : 'border-hairline bg-desk'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold flex items-center gap-1.5">
                    Ratio personnalisé
                    {isCustomRatio && <Check className="size-3.5 text-stamp" aria-hidden="true" />}
                  </span>
                  <span className="archival">Format libre L : H</span>
                </div>
                <div className="flex items-end gap-2">
                  <label className="flex-1 min-w-0 flex flex-col gap-1 label-field">
                    Largeur
                    <input
                      id="custom-ratio-modal-width"
                      type="number"
                      min="0.1"
                      step="any"
                      value={customW}
                      onChange={(e) => handleCustomWChange(e.target.value)}
                      className="field"
                    />
                  </label>
                  <span aria-hidden="true" className="font-serif text-xl leading-10 text-ink-muted">
                    :
                  </span>
                  <label className="flex-1 min-w-0 flex flex-col gap-1 label-field">
                    Hauteur
                    <input
                      id="custom-ratio-modal-height"
                      type="number"
                      min="0.1"
                      step="any"
                      value={customH}
                      onChange={(e) => handleCustomHChange(e.target.value)}
                      className="field"
                    />
                  </label>
                  <button
                    id="swap-custom-ratio-button"
                    type="button"
                    onClick={handleSwapCustom}
                    aria-label="Inverser largeur et hauteur"
                    title="Inverser largeur et hauteur"
                    className="btn-quiet size-10 min-h-0 px-0 shrink-0"
                  >
                    <ArrowLeftRight className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Quick position */}
            <div className="flex flex-col gap-2.5">
              <span id="quick-position-label" className="label-field">
                Alignement rapide
              </span>
              <div role="group" aria-labelledby="quick-position-label" className="segmented grid-cols-5">
                {(
                  [
                    ['left', 'Gauche'],
                    ['center', 'Centre'],
                    ['right', 'Droite'],
                    ['top', 'Haut'],
                    ['bottom', 'Bas'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleQuickAlign(id)}
                    className="segment text-xs hover:bg-desk"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Format and quality */}
            <div className="flex flex-col gap-2.5">
              <label className="label-field flex flex-col gap-1.5">
                Format d’export
                <select
                  value={item.outputFormat}
                  onChange={(e) => handleFormatSelect(e.target.value as OutputFormat)}
                  className="field h-11 tracking-normal"
                >
                  <option value="original">Conserver l’original</option>
                  <option value="jpeg">JPEG — standard</option>
                  <option value="png">PNG — sans perte</option>
                  <option value="webp">WebP — format léger</option>
                </select>
              </label>
              {!exportsAsPng && (
                <>
                  <div className="flex items-baseline justify-between mt-1">
                    <label htmlFor="modal-quality-slider" className="label-field">
                      Qualité de compression
                    </label>
                    <span className="font-serif text-lg leading-6 font-semibold text-stamp">
                      {Math.round((item.quality ?? 0.92) * 100)} %
                    </span>
                  </div>
                  <input
                    id="modal-quality-slider"
                    type="range"
                    min="0.5"
                    max="1.0"
                    step="0.02"
                    value={item.quality ?? 0.92}
                    onChange={(e) => onUpdateItem({ ...item, quality: parseFloat(e.target.value) })}
                    className="lp-range"
                    style={{ '--fill': qualityFill } as React.CSSProperties}
                  />
                </>
              )}
            </div>

            {/* Actions */}
            <div className="mt-auto border-t border-fiber pt-[18px] flex flex-col gap-2.5">
              <button type="button" onClick={onClose} className="btn-stamp min-h-12 text-[15px]">
                <Check className="size-[17px]" aria-hidden="true" />
                Valider et revenir au lot
              </button>
              <button type="button" onClick={() => downloadSingleImage(item)} className="btn-quiet">
                <Download className="size-4" aria-hidden="true" />
                Télécharger cette photo
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

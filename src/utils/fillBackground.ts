import { useEffect, useState } from 'react';
import { ImageItem } from '../types';
import { averageEdgeColor, boxBlur } from './frame';
import { getOrientationMatrix, getOrientedSize, loadImage } from './imageProcessor';

/** Longest side of the blurred copy; it is stretched over the frame, so small is fine. */
const BLUR_SIDE = 64;
const BLUR_RADIUS = 3;
const BLUR_PASSES = 3;

export interface FillBackground {
  /** Small, blurred copy of the photo as displayed (rotated and mirrored), as a data URL. */
  url: string;
  /** Average colour of the photo's edges, #rrggbb. */
  edgeColor: string;
}

const cache = new Map<string, Promise<FillBackground>>();

const keyOf = (item: ImageItem) =>
  `${item.dataUrl}|${item.reframe.rotation}|${item.reframe.flipH}|${item.reframe.flipV}`;

async function build(item: ImageItem): Promise<FillBackground> {
  const img = await loadImage(item.dataUrl);
  const { width: TW, height: TH } = getOrientedSize(
    item.originalWidth,
    item.originalHeight,
    item.reframe.rotation
  );
  const k = BLUR_SIDE / Math.max(TW, TH);
  const w = Math.max(1, Math.round(TW * k));
  const h = Math.max(1, Math.round(TH * k));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Impossible d’obtenir un contexte de dessin 2D');

  // Same orientation as the export, shrunk to w x h.
  const m = getOrientationMatrix(item.originalWidth, item.originalHeight, item.reframe);
  const sx = w / TW;
  const sy = h / TH;
  ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(sx * m.a, sy * m.b, sx * m.c, sy * m.d, sx * m.e, sy * m.f);
  ctx.drawImage(img, 0, 0, item.originalWidth, item.originalHeight);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const pixels = ctx.getImageData(0, 0, w, h);
  const edgeColor = averageEdgeColor(pixels.data, w, h);
  pixels.data.set(boxBlur(pixels.data, w, h, BLUR_RADIUS, BLUR_PASSES));
  ctx.putImageData(pixels, 0, 0);
  return { url: canvas.toDataURL('image/png'), edgeColor };
}

/** The blurred copy and edge colour for a photo in its current orientation (cached). */
export function getFillBackground(item: ImageItem): Promise<FillBackground> {
  const key = keyOf(item);
  let entry = cache.get(key);
  if (!entry) {
    entry = build(item);
    entry.catch(() => cache.delete(key));
    cache.set(key, entry);
  }
  return entry;
}

/** React access to getFillBackground; null until ready. */
export function useFillBackground(item: ImageItem): FillBackground | null {
  const key = keyOf(item);
  const [state, setState] = useState<{ key: string; bg: FillBackground } | null>(null);

  useEffect(() => {
    let live = true;
    getFillBackground(item).then(
      (bg) => live && setState({ key, bg }),
      () => undefined
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state?.key === key ? state.bg : null;
}

import { CropBox } from '../types';

// ---------------------------------------------------------------------------
// Frame geometry
//
// A frame (crop box) is normalized to the displayed photo: 0..1 covers the photo. It may grow
// past the photo ("Agrandi"); the gap is then filled with a background at export.
// ---------------------------------------------------------------------------

const EPS = 1e-6;

/** Largest normalized box of the given pixel aspect ratio that fits a W x H image (100 %). */
export function maxBoxFor(W: number, H: number, ratio: number) {
  return W / H > ratio
    ? { width: (H * ratio) / W, height: 1 }
    : { width: 1, height: W / (ratio * H) };
}

const clampAxis = (pos: number, size: number) =>
  size <= 1 ? Math.max(0, Math.min(1 - size, pos)) : Math.max(1 - size, Math.min(0, pos));

/**
 * On each axis, a frame smaller than the photo stays inside it, and a frame larger than the
 * photo keeps the photo inside it.
 */
export function clampFramePosition(box: CropBox): CropBox {
  return { ...box, x: clampAxis(box.x, box.width), y: clampAxis(box.y, box.height) };
}

/** True when any edge of the frame lies past the photo. */
export function isExpanded(box: CropBox): boolean {
  return box.x < -EPS || box.y < -EPS || box.x + box.width > 1 + EPS || box.y + box.height > 1 + EPS;
}

/** Frame size relative to the largest frame inside the photo (1 = 100 %). */
export function frameScale(box: CropBox, W: number, H: number, ratio: number): number {
  return box.width / maxBoxFor(W, H, ratio).width;
}

/** Largest frame scale: 200 %, or enough for the whole photo to fit in the frame. */
export function maxFrameScale(W: number, H: number, ratio: number): number {
  const max = maxBoxFor(W, H, ratio);
  const wholePhoto = 1 / Math.min(max.width, max.height);
  return Math.max(2, Math.ceil(wholePhoto * 100 - EPS) / 100);
}

export const MIN_FRAME_SCALE = 0.15;

/** Resizes the frame to a scale of the 100 % frame, keeping its centre. */
export function scaleFrame(box: CropBox, W: number, H: number, ratio: number, scale: number): CropBox {
  const max = maxBoxFor(W, H, ratio);
  const s = Math.max(MIN_FRAME_SCALE, Math.min(maxFrameScale(W, H, ratio), scale));
  const width = max.width * s;
  const height = max.height * s;
  return clampFramePosition({
    x: box.x + box.width / 2 - width / 2,
    y: box.y + box.height / 2 - height / 2,
    width,
    height,
  });
}

/**
 * Where the blurred copy of the photo goes: the photo's shape (a square in normalized units),
 * just large enough to cover the frame, centred on it.
 */
export function getFillCoverRect(box: CropBox): CropBox {
  const side = Math.max(box.width, box.height);
  return {
    x: box.x + box.width / 2 - side / 2,
    y: box.y + box.height / 2 - side / 2,
    width: side,
    height: side,
  };
}

// ---------------------------------------------------------------------------
// Fill background pixels (pure, so the browser code that uses them stays thin)
// ---------------------------------------------------------------------------

/** One box-blur pass along rows (dx = 1) or columns, edges clamped. */
function blurLine(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horizontal: boolean) {
  const lines = horizontal ? h : w;
  const len = horizontal ? w : h;
  const at = (line: number, i: number) => (horizontal ? line * w + i : i * w + line) * 4;
  const span = 2 * r + 1;
  for (let line = 0; line < lines; line++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[at(line, Math.min(len - 1, Math.max(0, k))) + c];
      for (let i = 0; i < len; i++) {
        dst[at(line, i) + c] = sum / span;
        sum +=
          src[at(line, Math.min(len - 1, i + r + 1)) + c] - src[at(line, Math.max(0, i - r)) + c];
      }
    }
  }
}

/** Separable box blur repeated `passes` times (≈ Gaussian); returns an opaque copy. */
export function boxBlur(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number,
  passes: number
): Uint8ClampedArray {
  let a = Float32Array.from(data);
  let b = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    blurLine(a, b, w, h, radius, true);
    blurLine(b, a, w, h, radius, false);
  }
  const out = Uint8ClampedArray.from(a);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}

const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/** Average colour of the outermost ring of pixels, as #rrggbb. */
export function averageEdgeColor(data: Uint8ClampedArray, w: number, h: number): string {
  const sum = [0, 0, 0];
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x !== 0 && y !== 0 && x !== w - 1 && y !== h - 1) continue;
      const i = (y * w + x) * 4;
      sum[0] += data[i];
      sum[1] += data[i + 1];
      sum[2] += data[i + 2];
      count++;
    }
  }
  return `#${sum.map((v) => hex(v / Math.max(1, count))).join('')}`;
}

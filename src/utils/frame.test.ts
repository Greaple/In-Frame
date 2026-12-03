import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CropBox, ImageItem } from '../types';
import {
  averageEdgeColor,
  boxBlur,
  clampFramePosition,
  frameScale,
  getFillCoverRect,
  isExpanded,
  maxFrameScale,
  scaleFrame,
} from './frame';
import {
  calculateCropCoordinates,
  getDefaultCropBox,
  rotateReframeClockwise,
  updateCropBoxForRatio,
} from './imageProcessor';

const close = (actual: number, expected: number, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label} expected ${expected} but got ${actual}`);

const assertBox = (actual: CropBox, expected: CropBox) => {
  close(actual.x, expected.x, 'x');
  close(actual.y, expected.y, 'y');
  close(actual.width, expected.width, 'width');
  close(actual.height, expected.height, 'height');
};

function makeItem(cropBox: CropBox, overrides: Partial<ImageItem> = {}): ImageItem {
  return {
    id: 'test',
    file: new File([], 'photo.jpg'),
    name: 'photo.jpg',
    originalWidth: 1000,
    originalHeight: 1000,
    originalSize: 0,
    originalFormat: 'image/jpeg',
    dataUrl: '',
    aspectRatioId: 'original',
    reframe: { cropBox, offsetX: 0, offsetY: 0, zoom: 1, rotation: 0, flipH: false, flipV: false },
    resize: { mode: 'native', scalePercent: 100 },
    outputFormat: 'original',
    quality: 0.92,
    status: 'idle',
    ...overrides,
  };
}

const R16_27 = 16 / 27;

describe('frame position', () => {
  test('an axis smaller than the photo stays inside it; a larger one keeps the photo inside', () => {
    assertBox(clampFramePosition({ x: 0.8, y: -0.5, width: 0.5, height: 1.4 }), {
      x: 0.5,
      y: -0.4,
      width: 0.5,
      height: 1.4,
    });
    assertBox(clampFramePosition({ x: -0.3, y: 0.1, width: 0.5, height: 1.4 }), {
      x: 0,
      y: 0,
      width: 0.5,
      height: 1.4,
    });
  });

  test('a frame inside the photo is not expanded; one past any edge is', () => {
    assert.equal(isExpanded({ x: 0, y: 0, width: 1, height: 1 }), false);
    assert.equal(isExpanded({ x: 0.2, y: 0.1, width: 0.5, height: 0.5 }), false);
    assert.equal(isExpanded({ x: 0.2, y: -0.25, width: 0.6, height: 1.5 }), true);
  });
});

describe('frame scale', () => {
  test('the slider reaches 200 %, or further when the whole photo needs more', () => {
    close(maxFrameScale(1000, 1000, R16_27), 2);
    close(maxFrameScale(900, 1600, 21 / 9), (21 * 1600) / (9 * 900));
  });

  test('at the maximum the whole photo just fits, with no sliver of background', () => {
    const r = 9 / 16;
    const box = scaleFrame({ x: 0, y: 0, width: 1, height: 1 }, 1000, 800, r, maxFrameScale(1000, 800, r));
    assertBox(box, { x: 0, y: 0.5 - box.height / 2, width: 1, height: box.height });
  });

  test('100 % is the largest frame inside the photo', () => {
    close(frameScale(getDefaultCropBox(1000, 1000, R16_27), 1000, 1000, R16_27), 1);
  });

  test('scaling past 100 % keeps the centre and the pixel ratio', () => {
    const box = scaleFrame(getDefaultCropBox(1000, 1000, R16_27), 1000, 1000, R16_27, 1.5);
    assertBox(box, { x: 0.5 - (R16_27 * 1.5) / 2, y: -0.25, width: R16_27 * 1.5, height: 1.5 });
    close(frameScale(box, 1000, 1000, R16_27), 1.5);
  });

  test('scaling is capped at the maximum', () => {
    const box = scaleFrame(getDefaultCropBox(1000, 1000, R16_27), 1000, 1000, R16_27, 10);
    close(box.height, 2);
  });
});

describe('expanded frames elsewhere', () => {
  const enlarged = scaleFrame(getDefaultCropBox(1000, 1000, R16_27), 1000, 1000, R16_27, 1.5);

  test('re-applying the same ratio keeps an enlarged frame', () => {
    assertBox(updateCropBoxForRatio(enlarged, 1000, 1000, R16_27), enlarged);
  });

  test('switching ratio keeps the enlarged scale', () => {
    assertBox(updateCropBoxForRatio(enlarged, 1000, 1000, 1), {
      x: -0.25,
      y: -0.25,
      width: 1.5,
      height: 1.5,
    });
  });

  test('an enlarged frame exports past the photo at native resolution', () => {
    const coords = calculateCropCoordinates(makeItem({ x: 0.2, y: -0.25, width: 0.6, height: 1.5 }));
    close(coords.cropX, 200);
    close(coords.cropY, -250);
    assert.equal(coords.outputWidth, 600);
    assert.equal(coords.outputHeight, 1500);
  });

  test('rotating an enlarged frame keeps it enlarged and the photo inside it', () => {
    const item = makeItem({ x: -0.25, y: -0.25, width: 1.5, height: 1.5 }, {
      originalWidth: 400,
      originalHeight: 200,
    });
    const box = rotateReframeClockwise(item).cropBox!;
    assert.equal(isExpanded(box), true);
    assertBox(box, clampFramePosition(box));
    close(box.width, 1.5);
  });

  test('the blurred fill covers the frame, centred on it', () => {
    assertBox(getFillCoverRect({ x: 0.2, y: -0.25, width: 0.6, height: 1.5 }), {
      x: -0.25,
      y: -0.25,
      width: 1.5,
      height: 1.5,
    });
  });
});

/** RGBA buffer of w x h filled by a colour function. */
const image = (w: number, h: number, colour: (x: number, y: number) => [number, number, number]) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      data.set([...colour(x, y), 255], (y * w + x) * 4);
    }
  }
  return data;
};

describe('fill background pixels', () => {
  test('blurring a flat image leaves it unchanged', () => {
    const flat = image(8, 6, () => [40, 80, 120]);
    assert.deepEqual(boxBlur(flat, 8, 6, 2, 3), flat);
  });

  test('blurring spreads a bright pixel and keeps the overall brightness', () => {
    // A 5 x 5 white patch in the middle of a black 31 x 31 image (8-bit rounding loses a
    // little of the faint tail, hence the 2 % tolerance).
    const patch = image(31, 31, (x, y) =>
      Math.abs(x - 15) <= 2 && Math.abs(y - 15) <= 2 ? [255, 255, 255] : [0, 0, 0]
    );
    const out = boxBlur(patch, 31, 31, 2, 3);
    let total = 0;
    for (let i = 0; i < out.length; i += 4) total += out[i];
    assert.ok(Math.abs(total - 25 * 255) <= 25 * 255 * 0.02, `total red ${total}`);
    assert.ok(out[(15 * 31 + 15) * 4] < 255, 'centre dimmed');
    assert.ok(out[(15 * 31 + 19) * 4] > 0, 'neighbour lit');
    assert.equal(out[3], 255, 'opaque');
  });

  test('edge colour averages only the border pixels', () => {
    const framed = image(6, 5, (x, y) =>
      x === 0 || y === 0 || x === 5 || y === 4 ? [255, 0, 0] : [0, 0, 255]
    );
    assert.equal(averageEdgeColor(framed, 6, 5), '#ff0000');
  });
});

# Agrandir le cadre — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the per-photo frame grow past the photo (slider beyond 100 %), filling the gap with a blurred copy of the photo or a solid colour, identically in preview and export.

**Architecture:** The crop box stays in normalized displayed-image space but may leave [0, 1]. Pure geometry lives in a new `src/utils/frame.ts` (axis clamping, scale, cover rect, blur/edge-colour pixel maths). A small oriented, blurred background per photo is generated once in the browser and cached; preview and export both stretch it over the same cover rect.

**Tech Stack:** React 19, TypeScript, Tailwind 4, Canvas 2D, node:test via tsx.

**Spec:** `docs/superpowers/specs/2026-12-03-expand-frame-design.md`

## Global Constraints

- All UI copy in French. Per-photo only — no batch control.
- Slider: min 20 %, max `max(200 %, whole-photo-fits %)`; 100 % = largest frame inside the photo (unchanged).
- Default fill = blur. Colour default = average colour of the photo's edges. Swatches: bords, `#ffffff`, `#000000`, plus `<input type="color">`.
- No `ctx.filter` (Safari). Fill is opaque in every output format.
- Work on `main`; after each task: `npm test`, `npx vite build`, commit, `git pull --rebase origin main`, `git push origin main`.

## Review Focus

- Re-applying or switching a ratio on an enlarged frame keeps it enlarged (scale > 1), capped at the new ratio's max — test in Task 1.
- Rotating / flipping an enlarged frame keeps the photo inside the frame on expanded axes — test in Task 1.
- An old stored box (inside [0,1]) exports exactly as before — existing tests stay green.
- A photo with transparency exported as PNG with colour fill has no transparent band — covered by drawing the fill first (Task 2, manual check).
- Dragging on an expanded axis moves the photo with the cursor, not the frame against it — manual check in Task 3.

---

### Task 1: Unbounded frame geometry

**Files:**
- Create: `src/utils/frame.ts`, `src/utils/frame.test.ts`
- Modify: `src/utils/imageProcessor.ts` (`updateCropBoxForRatio`, `calculateCropCoordinates`), `package.json` test glob if needed

**Interfaces — Produces:**
- `clampFramePosition(box: CropBox): CropBox` — per axis: size ≤ 1 → pos ∈ [0, 1 − size]; size > 1 → pos ∈ [1 − size, 0].
- `frameScale(box: CropBox, W: number, H: number, ratio: number): number` — `box.width / maxBox.width`.
- `maxFrameScale(W: number, H: number, ratio: number): number` — `max(2, ceil(100 / min(maxBox.w, maxBox.h)) / 100)`.
- `scaleFrame(box: CropBox, W: number, H: number, ratio: number, scale: number): CropBox` — keeps centre, clamps scale to [0.15, maxFrameScale], then `clampFramePosition`.
- `isExpanded(box: CropBox): boolean` — any edge outside [0, 1] by > 1e-6.
- `getFillCoverRect(box: CropBox): CropBox` — square (normalized) of side `max(box.width, box.height)` centred on the frame.

- [ ] Tests: clamp inside-photo axis and expanded axis; `maxFrameScale` for 16:27 on 1000×1000 = 2 and for 21:9 on 900×1600 ≥ 4.14; `scaleFrame(…, 1.5)` keeps centre and ratio; ratio switch keeps scale 1.5; rotate of an enlarged frame stays clamped; `calculateCropCoordinates` of an enlarged box returns `cropX < 0` and output larger than the photo; cover rect of a tall frame is centred with side = height.
- [ ] Run, see them fail; implement; run `npm test` → all pass; commit.

### Task 2: Fill background and export

**Files:**
- Modify: `src/types.ts` (`FillSettings`, `ReframeSettings.fill?`), `src/utils/frame.ts`, `src/utils/imageProcessor.ts` (`processImageItem`)
- Create: `src/utils/fillBackground.ts` (browser-only: generation + cache + `useFillBackground` hook)

**Interfaces — Produces:**
- `type FillMode = 'blur' | 'color'; interface FillSettings { mode: FillMode; color?: string }`
- Pure, in `frame.ts`: `boxBlur(data: Uint8ClampedArray, w: number, h: number, radius: number, passes: number): Uint8ClampedArray` (edge-clamped, alpha forced to 255); `averageEdgeColor(data, w, h): string` (`#rrggbb`).
- `getFillBackground(item: ImageItem): Promise<{ url: string; edgeColor: string }>` — oriented ≤ 64 px canvas, `boxBlur(r=3, passes=3)`, cached by `dataUrl|rotation|flipH|flipV`.
- `useFillBackground(item): { url: string; edgeColor: string } | null`.
- `processImageItem`: if `isExpanded`, paint colour (`fill.color ?? edgeColor`) or draw the blurred image over `getFillCoverRect` mapped to output pixels, then the photo.

- [ ] Tests: `boxBlur` of a single bright pixel spreads and preserves total within 1 %; flat image unchanged; `averageEdgeColor` of a red-bordered, blue-centred image = `#ff0000`.
- [ ] Run, fail, implement, pass, commit.

### Task 3: Editor

**Files:** Modify `src/components/ReframeModal.tsx`, `src/index.css`, `src/components/OrientedImage.tsx`

- Stage view = union of photo and frame; photo, frame, dim overlays and a dashed photo outline (only when expanded) positioned in union %.
- Fill layer clipped to the frame under the photo (`FillLayer` exported from `OrientedImage.tsx`, used by `CroppedImage` too).
- Move: per axis, expanded → photo follows the cursor; else as today. Corners: opposite corner anchored, width capped by `maxFrameScale`, then `clampFramePosition`. Drag scale fixed at drag start.
- Slider 20 → `round(maxFrameScale × 100)`; `.lp-range` gets `--mark` (100 % position) with a tick and a sienna track past it; readout + « Agrandi » tag in sienna above 100.
- Inspector « Fond » section only when expanded: segmented Flou | Couleur; Couleur shows swatches (Bords, Blanc, Noir) and a colour input.

- [ ] Build, check in browser (expand, drag, corners, rotate, reset, fill modes); commit.

### Task 4: Contact sheet

**Files:** Modify `src/components/ImageCard.tsx`

- `CroppedImage` already shows the fill (Task 3); badge reads `« {ratio} · Agrandi »` when expanded.
- [ ] Build, export a ZIP with an enlarged blur and colour print, read pixels back; commit and push.

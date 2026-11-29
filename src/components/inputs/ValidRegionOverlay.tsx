/**
 * The valid-region overlay of the material colour picker's surface (UI-15 S4b): a canvas marking
 * the saturation and brightness positions that, at the surface's hue, fall below the custom
 * minimum contrast against the other accepted colour (invalidRegionGrid, the draft's own check).
 *
 * Explanatory only: hidden from assistive technology, never focusable, and it takes no pointer
 * events, so the surface beneath it receives them; the native ranges stay the accessible controls.
 * It changes nothing: it only draws.
 *
 * - Drawing: the invalid cells, merged into row runs with integer device-pixel edges (shared by
 *   neighbouring cells, so there are no seams), filled with a low-alpha wash of the theme's
 *   `--color-surface-raised`, then clipped and hatched with thin diagonal lines of `--color-fg`:
 *   the marker rings' contrasting pair, so one of them shows over any colour of the surface in
 *   either theme. With either token missing, nothing is drawn: there is no hard-coded colour.
 * - Size: the canvas's CSS size (a ResizeObserver) times the device-pixel ratio, which a
 *   `(resolution: Ndppx)` media query reports when it changes (browser zoom, another monitor).
 * - Theme: the tokens are read from the root element, which carries the theme's `light` or `dark`
 *   class (DisplaySettingsContext), and read again when that class changes (a MutationObserver).
 * - Redraws only when the grid (hue or reference), the size, the ratio or the token values change.
 * - Forced colours: not rendered (supplementary information; the ranges remain).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMediaQuery } from '@hooks/useMediaQuery';
import type { RgbColor } from '@utils/guideColors';
import { invalidRegionGrid, type InvalidRegionGrid } from '@utils/hsv';
import { formatHexColor } from '@utils/materials';

/** Cells along each side of the grid */
export const OVERLAY_GRID_SIZE = 64;
const WASH_ALPHA = 0.4;
const HATCH_ALPHA = 0.45;
/** CSS px between the hatch lines, and their width */
const HATCH_SPACING = 6;
const HATCH_WIDTH = 1;

interface ValidRegionOverlayProps {
  /** The hue the surface shows */
  hue: number;
  /** The other accepted colour, which the positions are measured against */
  reference: RgbColor;
}

interface Inks {
  fg: string;
  raised: string;
}

const readInks = (): Inks => {
  const style = getComputedStyle(document.documentElement);
  return {
    fg: style.getPropertyValue('--color-fg').trim(),
    raised: style.getPropertyValue('--color-surface-raised').trim(),
  };
};

const currentRatio = () => {
  const ratio = window.devicePixelRatio;
  return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
};

/** Draws the grid's invalid cells on a canvas of `width` × `height` device pixels */
function drawInvalidRegion(
  context: CanvasRenderingContext2D,
  grid: InvalidRegionGrid,
  width: number,
  height: number,
  ratio: number,
  inks: Inks,
) {
  const { cols, rows, cells } = grid;
  const edgeX = (col: number) => Math.round((col * width) / cols);
  const edgeY = (row: number) => Math.round((row * height) / rows);

  context.save();
  // Device pixels: the cells' edges are whole pixels, and the clip is fixed in this space
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  context.beginPath();
  let any = false;
  for (let row = 0; row < rows; row++) {
    const y0 = edgeY(row);
    const y1 = edgeY(row + 1);
    if (y1 <= y0) continue;
    let col = 0;
    while (col < cols) {
      if (!cells[row * cols + col]) {
        col++;
        continue;
      }
      const start = col;
      while (col < cols && cells[row * cols + col]) col++;
      const x0 = edgeX(start);
      const x1 = edgeX(col);
      if (x1 > x0) {
        context.rect(x0, y0, x1 - x0, y1 - y0);
        any = true;
      }
    }
  }
  if (any) {
    context.globalAlpha = WASH_ALPHA;
    context.fillStyle = inks.raised;
    context.fill();
    context.clip();
    // CSS px for the hatch, inside the clip set above
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const cssWidth = width / ratio;
    const cssHeight = height / ratio;
    context.globalAlpha = HATCH_ALPHA;
    context.strokeStyle = inks.fg;
    context.lineWidth = HATCH_WIDTH;
    context.beginPath();
    for (let offset = -cssHeight; offset < cssWidth; offset += HATCH_SPACING) {
      context.moveTo(offset, cssHeight);
      context.lineTo(offset + cssHeight, 0);
    }
    context.stroke();
  }
  context.restore();
}

const ValidRegionOverlay = ({ hue, reference }: ValidRegionOverlayProps) => {
  const forcedColors = useMediaQuery('(forced-colors: active)');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { r, g, b } = reference;

  // Only the hue and the reference decide the grid; nothing is computed while hidden
  const grid = useMemo(
    () => (forcedColors ? null : invalidRegionGrid(hue, { r, g, b }, OVERLAY_GRID_SIZE, OVERLAY_GRID_SIZE)),
    [forcedColors, hue, r, g, b],
  );

  // CSS size
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (forcedColors || !canvas) return;
    const update = () => {
      const { width, height } = canvas.getBoundingClientRect();
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [forcedColors]);

  // Device-pixel ratio: a query for the current ratio stops matching when it changes; the new
  // ratio is then read, and this effect registers again for it
  const [ratio, setRatio] = useState(currentRatio);
  useEffect(() => {
    if (forcedColors) return;
    const sync = () => setRatio(currentRatio());
    sync(); // a change while hidden; an unchanged ratio renders nothing
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(`(resolution: ${currentRatio()}dppx)`);
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, [forcedColors, ratio]);

  // Theme inks, read again when the root's theme class changes
  const [inks, setInks] = useState<Inks>({ fg: '', raised: '' });
  useLayoutEffect(() => {
    if (forcedColors) return;
    const update = () => {
      const next = readInks();
      setInks((previous) => (previous.fg === next.fg && previous.raised === next.raised ? previous : next));
    };
    update();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [forcedColors]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !grid) return;
    const width = Math.round(size.width * ratio);
    const height = Math.round(size.height * ratio);
    // Assigning the backing size also clears the canvas and resets the context's state
    canvas.width = width;
    canvas.height = height;
    if (width === 0 || height === 0 || !inks.fg || !inks.raised) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    drawInvalidRegion(context, grid, width, height, ratio, inks);
  }, [grid, size.width, size.height, ratio, inks]);

  if (forcedColors) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-valid-region-overlay=""
      data-hue={hue}
      data-reference={formatHexColor(reference)}
      className="pointer-events-none absolute inset-0 size-full rounded-[inherit]"
    />
  );
};

export default ValidRegionOverlay;

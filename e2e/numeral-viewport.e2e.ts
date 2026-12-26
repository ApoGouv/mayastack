import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const FIFTY_DIGITS = '12345678901234567890123456789012345678901234567890';
const MAX_DIGITS = '9'.repeat(128);

/** Enters a number and waits for its numeral viewer */
async function showNumber(page: Page, digits: string) {
  await page.getByLabel('Decimal integer').fill(digits);
  const viewer = page.getByRole('group', { name: 'Numeral viewer' });
  await expect(viewer).toBeVisible();
  return viewer;
}

/** The first and last digit stacks (by data-digit-index) visible in the viewer */
function visibleStacks(page: Page) {
  return page.evaluate(() => {
    const viewer = document.querySelector('[role="group"][aria-label="Numeral viewer"]')!;
    const box = viewer.getBoundingClientRect();
    const visible = [...viewer.querySelectorAll('g[data-digit-index]')]
      .filter((g) => {
        const r = g.getBoundingClientRect();
        return r.bottom > box.top + 1 && r.top < box.bottom - 1;
      })
      .map((g) => Number(g.getAttribute('data-digit-index')));
    return { first: Math.min(...visible), last: Math.max(...visible), total: viewer.querySelectorAll('g[data-digit-index]').length };
  });
}

const zoomLevel = (page: Page) => page.getByRole('group', { name: 'Zoom controls' }).locator('[aria-live]');

/**
 * Waits until the viewer's zoom animation (UI-13, slice 6), if any, has ended: the paper's own
 * Web Animations finished or cancelled, so its transform no longer applies and boxes on screen
 * are the final layout's. Waits on the animations themselves, never for a fixed time.
 */
async function settleZoom(page: Page) {
  await page.evaluate(async () => {
    const paper = document.querySelector('[data-numeral-paper]');
    if (!paper) return;
    // Any animation started meanwhile is waited for too
    for (let running = paper.getAnimations(); running.length > 0; running = paper.getAnimations()) {
      await Promise.all(running.map((animation) => animation.finished.catch(() => undefined)));
    }
  });
}

/**
 * The viewer card, marked `data-viewer-card` (UI-13), around its heading, which is in the
 * viewer's header row with a result (UI-13, slice 5a) and directly in the card without one
 */
const viewerCard = (page: Page) =>
  page.locator('[data-viewer-card]').filter({ has: page.getByRole('heading', { name: 'Mayan Numeral Stack', exact: true }) });

/** Exports through the real Export menu and returns the downloaded file */
async function exportFile(page: Page, format: 'svg' | 'png') {
  await page.getByRole('group', { name: 'Numeral viewer' }).scrollIntoViewIfNeeded();
  const menuButton = page.getByRole('button', { name: '📦 Export' });
  await expect(menuButton).toBeVisible();
  if ((await menuButton.getAttribute('aria-expanded')) !== 'true') await menuButton.click();
  await page.getByLabel('Export Format').selectOption(format);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: new RegExp(`^Export ${format.toUpperCase()} image`) }).click(),
  ]);
  return { name: download.suggestedFilename(), data: await readFile(await download.path()) };
}

/** Width and height from a PNG's IHDR header */
const pngSize = (png: Buffer) => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

/**
 * Applies colours in the Custom Material dialog, as a user does (UI-15 S5b CP4, replacing the
 * settings panel's colour pickers): opens it from the Custom button, types each hex value in turn,
 * then Apply. A colour typed is proposed against the other colour as it then stands, and is
 * rejected below 3:1 (adjustment is off), so callers give an order in which each meets 3:1. The
 * applied colours are opaque: no control sets a translucent colour since CP4.
 */
async function applyCustomColours(page: Page, colours: readonly (readonly ['Glyph colour' | 'Background colour', string])[]) {
  await page.getByRole('group', { name: 'Stela Material & Glyph Settings' }).locator('[data-material-tile="custom"]').click();
  const dialog = page.getByRole('dialog', { name: 'Custom material' });
  await expect(dialog).toBeVisible();
  for (const [field, hex] of colours) {
    await dialog.getByRole('group', { name: field }).getByRole('textbox', { name: 'Hex' }).fill(hex);
  }
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('bounded numeral viewport', () => {
  test('keeps the viewer and the numeral result bounded for 1 to 128 digits', async ({ page }) => {
    // Changed deliberately in UI-13: the stage has the screen's height (440 px at 1280 × 720,
    // the default, since UI-11 lowered the minimum to 24rem; 448 px before), whatever the
    // numeral's, instead of a 480 px maximum and a short numeral's own
    const result = viewerCard(page);
    const heights: Record<string, { viewer: number; result: number }> = {};
    for (const digits of ['7', FIFTY_DIGITS, '9'.repeat(100), MAX_DIGITS]) {
      const viewer = await showNumber(page, digits);
      heights[digits.length] = { viewer: (await viewer.boundingBox())!.height, result: (await result.boundingBox())!.height };
      expect(heights[digits.length].viewer, `${digits.length} digits`).toBe(440);
    }
    // The result no longer grows with the number (the 128-digit SVG alone is 7,920 px tall)
    expect(heights[1].result).toBe(heights[50].result);
    expect(heights[100].result).toBe(heights[50].result);
    expect(heights[128].result).toBe(heights[50].result);
    expect(heights[128].result).toBeLessThan(720);
  });

  test('starts at the top and scrolls to the middle and the bottom', async ({ page }) => {
    const viewer = await showNumber(page, MAX_DIGITS);
    const start = await visibleStacks(page);
    expect(start.total).toBe(99);
    expect(start.first).toBe(0);

    await viewer.focus();
    // Keyboard scrolling is animated: each key is pressed once the previous scroll has finished
    for (let i = 0; i < 5; i++) {
      const top = await viewer.evaluate((el) => el.scrollTop);
      await page.keyboard.press('PageDown');
      await expect.poll(() => viewer.evaluate((el) => el.scrollTop)).toBeGreaterThan(top);
    }
    const middle = await visibleStacks(page);
    expect(middle.first).toBeGreaterThan(start.last);
    expect(middle.last).toBeLessThan(98);

    await page.keyboard.press('End');
    await expect.poll(async () => (await visibleStacks(page)).last).toBe(98);

    await page.keyboard.press('Home');
    await expect.poll(async () => (await visibleStacks(page)).first).toBe(0);
  });

  test('zooms in, out and resets to 100% at the top', async ({ page }) => {
    const viewer = await showNumber(page, FIFTY_DIGITS);
    const svg = viewer.locator('svg');
    const width = (await svg.boundingBox())!.width;

    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click(); // 125%, 150%, 200%
    await expect(zoomLevel(page)).toHaveText('200%');
    await settleZoom(page); // the final layout, not the zoom animation's (UI-13, slice 6)
    expect((await svg.boundingBox())!.width / width).toBeCloseTo(2, 2);

    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect(zoomLevel(page)).toHaveText('150%');

    await viewer.evaluate((el) => el.scrollTo(200, 1500));
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(zoomLevel(page)).toHaveText('100%');
    expect(await viewer.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([0, 0]);
    expect((await svg.boundingBox())!.width / width).toBeCloseTo(1, 2);
  });

  test('marks the zoom limits', async ({ page }) => {
    await showNumber(page, FIFTY_DIGITS);
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });
    for (let i = 0; i < 5; i++) await zoomIn.click(); // 125%, 150%, 200%, 300%, 400%
    await expect(zoomLevel(page)).toHaveText('400% (maximum zoom)');
    await expect(zoomIn).toHaveAttribute('aria-disabled', 'true');
    // Still focused, and Playwright (like assistive technology) treats it as disabled
    await expect(zoomIn).toBeFocused();
    await expect(zoomIn).toBeDisabled();
  });

  test('uses + - 0 only while the viewer has focus', async ({ page }) => {
    const viewer = await showNumber(page, FIFTY_DIGITS);
    await viewer.focus();
    await page.keyboard.press('+');
    await expect(zoomLevel(page)).toHaveText('125%');
    await page.keyboard.press('-');
    await page.keyboard.press('-');
    await expect(zoomLevel(page)).toHaveText('75%');
    await page.keyboard.press('0');
    await expect(zoomLevel(page)).toHaveText('100%');

    // Typing in the number input is not a shortcut: "0" is typed, the zoom stays
    await page.keyboard.press('+');
    const input = page.getByLabel('Decimal integer');
    await input.focus();
    await input.press('End');
    await input.press('0');
    await expect(input).toHaveValue(`${FIFTY_DIGITS}0`);
    await expect(zoomLevel(page)).toHaveText('125%');
  });

  test('keeps the stage’s structure: the scroller, a padded, clipping stage content, the paper, then the numeral image', async ({ page }) => {
    // Changed deliberately in UI-13: the stage spans the viewer card's content (card less its
    // 16 px padding at each side) instead of 384 px, and its height is the screen's
    for (const [width, height] of [[375, 900], [768, 900], [1280, 900]] as const) {
      await page.setViewportSize({ width, height });
      const viewer = await showNumber(page, FIFTY_DIGITS);
      const card = (await viewerCard(page).boundingBox())!;
      const box = (await viewer.boundingBox())!;
      expect(box.width, `${width}px`).toBe(card.width - 32);
      expect(box.height, `${width}px`).toBe(width >= 1024 ? 620 : 480);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width);
      const structure = await viewer.evaluate((scroller) => {
        const content = scroller.firstElementChild as HTMLElement;
        const style = getComputedStyle(content);
        const s = content.getBoundingClientRect();
        // Changed deliberately in UI-13: the paper, with its 12 px padding, between the stage content and the numeral image
        // Changed deliberately in UI-13: the numeral group, the stage content's only item, holds the paper
        const group = content.querySelector('[data-numeral-group]') as HTMLElement;
        const paper = group.querySelector('[data-numeral-paper]') as HTMLElement;
        const image = paper.querySelector('[data-numeral-image]') as HTMLElement;
        const svg = image.querySelector('svg.mep-svg')!;
        return {
          // Changed deliberately in UI-13: the scroller is the stage, and its child the stage content
          stage: scroller.hasAttribute('data-numeral-stage'),
          viewerCard: scroller.closest('[data-viewer-card]') !== null,
          children: scroller.children.length,
          content: content.hasAttribute('data-numeral-stage-content'),
          overflow: style.overflow,
          padding: style.padding,
          // The stage content spans the whole scrollable area, and at least the scroller
          covers: s.width === scroller.scrollWidth && s.height === scroller.scrollHeight
            && s.width >= scroller.clientWidth && s.height >= scroller.clientHeight,
          contentChildren: content.children.length,
          group: group.parentElement === content,
          groupChildren: group.children.length,
          paperInGroup: paper.parentElement === group,
          imageInPaper: image.parentElement === paper,
          paper: paper.hasAttribute('data-numeral-paper'),
          paperPadding: getComputedStyle(paper).padding,
          paperChildren: paper.children.length,
          image: image.hasAttribute('data-numeral-image'),
          wrapper: image.getAttribute('role'),
          // The SVG artwork, the source of the exports, has none of the viewer's DOM names
          svgParent: svg.parentElement === image,
          svgMarked: [...svg.attributes].some((a) => a.name.startsWith('data-') || a.name.startsWith('aria-') || a.name === 'role'),
          scrollers: [...scroller.querySelectorAll('*')].filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowY)).length,
        };
      });
      expect(structure, `${width}px`).toEqual({
        stage: true, viewerCard: true, children: 1, content: true, overflow: 'clip', padding: '16px', covers: true,
        contentChildren: 1, group: true, groupChildren: 1, paperInGroup: true, imageInPaper: true, paper: true, paperPadding: '12px', paperChildren: 1, image: true, wrapper: 'img',
        svgParent: true, svgMarked: false, scrollers: 0,
      });
    }
  });

  test('works on a phone-sized screen without widening the page', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const viewer = await showNumber(page, MAX_DIGITS);
    expect((await viewer.boundingBox())!.height).toBeLessThanOrEqual(480);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });

  test('also bounds date results', async ({ page }) => {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    await expect(page.getByRole('img', { name: /^Mayan numerals for day 15, month \d+ and year \d+$/ })).toBeVisible();
    expect((await page.getByRole('group', { name: 'Numeral viewer' }).boundingBox())!.height).toBeLessThanOrEqual(480);
  });
});

test.describe('numeral scale and position', () => {
  const LEVELS = ['25%', '50%', '75%', '100%', '125%', '150%', '200%', '300%', '400%'];

  /**
   * Steps the zoom with its buttons to the given level, e.g. "50%", and waits for its animation
   * to end, so what follows sees the final layout
   */
  async function zoomTo(page: Page, level: string) {
    for (;;) {
      const current = (await zoomLevel(page).textContent())!.split(' ')[0];
      const steps = LEVELS.indexOf(level) - LEVELS.indexOf(current);
      if (steps === 0) return settleZoom(page);
      await page.getByRole('button', { name: steps > 0 ? 'Zoom in' : 'Zoom out' }).click();
      await expect(zoomLevel(page)).not.toHaveText(new RegExp(`^${current}`));
    }
  }

  /**
   * The numeral as laid out in the viewer, measured from the boxes on screen: its SVG's size in CSS
   * px and logical size in SVG units, its left edge in the scrollable area, the scroll position,
   * the point at the viewer's centre in SVG units, and any page-level horizontal overflow. Once
   * any zoom animation has ended: the final layout
   */
  const measure = async (page: Page) => {
    await settleZoom(page);
    return page.evaluate(() => {
      const viewer = document.querySelector<HTMLElement>('[role="group"][aria-label="Numeral viewer"]')!;
      const svg = viewer.querySelector('svg')!;
      // The scroller's padding box, inside its border: the scrollable area's origin, at scroll 0
      const box = viewer.getBoundingClientRect();
      const v = { left: box.left + viewer.clientLeft, top: box.top + viewer.clientTop };
      const n = svg.getBoundingClientRect();
      const units = svg.viewBox.baseVal;
      const pxPerUnit = n.width / units.width;
      return {
        width: n.width,
        height: n.height,
        units: { width: units.width, height: units.height },
        left: n.left - v.left + viewer.scrollLeft,
        top: n.top - v.top + viewer.scrollTop,
        scrollLeft: viewer.scrollLeft,
        scrollTop: viewer.scrollTop,
        scrollWidth: viewer.scrollWidth,
        scrollHeight: viewer.scrollHeight,
        clientWidth: viewer.clientWidth,
        clientHeight: viewer.clientHeight,
        sideways: viewer.scrollWidth - viewer.clientWidth,
        pxPerUnit,
        centre: {
          x: (v.left + viewer.clientWidth / 2 - n.left) / pxPerUnit,
          y: (v.top + viewer.clientHeight / 2 - n.top) / pxPerUnit,
        },
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
  };

  /** Expects a measured centre point to be within `px` CSS pixels of a point, at its zoom level */
  const expectCentre = (m: Awaited<ReturnType<typeof measure>>, point: { x: number; y: number }, px: number, what: string) => {
    expect(Math.abs(m.centre.x - point.x) * m.pxPerUnit, `${what}: x`).toBeLessThanOrEqual(px);
    expect(Math.abs(m.centre.y - point.y) * m.pxPerUnit, `${what}: y`).toBeLessThanOrEqual(px);
  };

  /** Chooses the 15th of the calendar's month in Date mode and waits for its numeral */
  async function showDate(page: Page) {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    await expect(page.getByRole('img', { name: /^Mayan numerals for day 15/ })).toBeVisible();
  }

  test('shows the numeral 350 CSS px wide at 100% at every viewport width, in Number and Date modes', async ({ page }) => {
    for (const width of [320, 375, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const digits of ['7', FIFTY_DIGITS]) {
        await showNumber(page, digits);
        const m = await measure(page);
        expect(m.units.width, `${width}px`).toBe(350);
        expect(m.width, `${width}px, ${digits.length} digits`).toBe(350);
        expect(m.height, `${width}px, ${digits.length} digits`).toBe(m.units.height);
      }
    }
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./');
      await showDate(page);
      const m = await measure(page);
      expect(m.units.width, `date, ${width}px`).toBe(350);
      expect(m.width, `date, ${width}px`).toBe(350);
    }
  });

  test('scales the numeral exactly at every zoom level, without page-level horizontal overflow', async ({ page }) => {
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await showNumber(page, FIFTY_DIGITS);
      for (const level of LEVELS) {
        await zoomTo(page, level);
        const zoom = parseFloat(level) / 100;
        const m = await measure(page);
        expect(m.width, `${width}px at ${level}`).toBe(350 * zoom);
        expect(m.height, `${width}px at ${level}`).toBe(m.units.height * zoom);
        expect(m.pageOverflow, `${width}px at ${level}`).toBe(0);
      }
      await page.getByRole('button', { name: 'Reset' }).click();
    }
  });

  test('passes through 125% between 100% and 150% both ways, keeping the point at the centre, in Number and Date modes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const mode of ['number', 'date'] as const) {
      let viewer;
      if (mode === 'number') viewer = await showNumber(page, FIFTY_DIGITS);
      else {
        await showDate(page);
        viewer = page.getByRole('group', { name: 'Numeral viewer' });
      }
      await page.getByRole('button', { name: 'Reset' }).click();
      // The middle of the numeral in view, taken as the user's: the scroll event has arrived
      await viewer.evaluate((el) => el.scrollTo({ top: (el.scrollHeight - el.clientHeight) / 2, behavior: 'instant' }));
      await viewer.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const start = await measure(page);
      expect(start.width, mode).toBe(350);
      for (const level of ['125%', '150%', '125%', '100%']) {
        await zoomTo(page, level);
        const m = await measure(page);
        expect(m.width, `${mode} at ${level}`).toBe(350 * (parseFloat(level) / 100));
        expectCentre(m, start.centre, 1, `${mode} at ${level}`);
        expect(m.pageOverflow, `${mode} at ${level}`).toBe(0);
      }
    }
  });

  test('fits the stage at 125% where the stage is wide enough, and scrolls sideways where it is not', async ({ page }) => {
    // The stage leaves 479 px (1024 px wide) to 647 px (1600 px) for the 437.5 px numeral, and 253 px on a phone
    for (const [width, height, fits] of [
      [375, 667, false], [375, 812, false], [768, 1024, true], [1024, 768, true],
      [1280, 720, true], [1280, 800, true], [1440, 900, true], [1600, 900, true],
    ] as const) {
      await page.setViewportSize({ width, height });
      await showNumber(page, FIFTY_DIGITS);
      await zoomTo(page, '125%');
      const m = await measure(page);
      expect(m.width, `${width} × ${height}`).toBe(437.5);
      if (fits) expect(m.sideways, `${width} × ${height}`).toBe(0);
      else expect(m.sideways, `${width} × ${height}`).toBeGreaterThan(0);
      expect(m.pageOverflow, `${width} × ${height}`).toBe(0);
      await page.getByRole('button', { name: 'Reset' }).click();
    }
  });

  test('centres a numeral narrower than the viewer, which then has no sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const [digits, level] of [['7', '100%'], [FIFTY_DIGITS, '100%'], [FIFTY_DIGITS, '50%'], [FIFTY_DIGITS, '25%']] as const) {
      await showNumber(page, digits);
      await zoomTo(page, level);
      const m = await measure(page);
      expect(m.width, `${digits.length} digits at ${level}`).toBeLessThan(m.clientWidth);
      expect(m.left, `${digits.length} digits at ${level}`).toBeCloseTo((m.clientWidth - m.width) / 2, 3);
      expect(m.sideways, `${digits.length} digits at ${level}`).toBe(0);
      expect(m.centre.x, `${digits.length} digits at ${level}`).toBeCloseTo(175, 3);
      await page.getByRole('button', { name: 'Reset' }).click();
    }
    // Also on a phone, once zoomed out below the viewer's width
    await page.setViewportSize({ width: 375, height: 667 });
    await zoomTo(page, '50%');
    const m = await measure(page);
    expect(m.left).toBeCloseTo((m.clientWidth - 175) / 2, 3);
    expect(m.sideways).toBe(0);
  });

  test('starts a new numeral wider than the viewer at its top, with its horizontal centre in view', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const viewer = await showNumber(page, FIFTY_DIGITS);
    const start = await measure(page);
    expect(start.width).toBeGreaterThan(start.clientWidth);
    expect(start.scrollTop).toBe(0);
    // Scroll positions are whole pixels: the centre is within half a pixel
    expect(Math.abs(start.scrollLeft - start.sideways / 2)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(start.centre.x - 175)).toBeLessThanOrEqual(0.5);

    // A new numeral, from anywhere in the previous one, and at another zoom level
    for (const [digits, level] of [[MAX_DIGITS, '100%'], [FIFTY_DIGITS, '200%']] as const) {
      await zoomTo(page, level);
      await viewer.evaluate((el) => el.scrollTo(0, 1500));
      await showNumber(page, digits);
      await expect.poll(() => viewer.evaluate((el) => el.scrollTop), `${digits.length} digits at ${level}`).toBe(0);
      const m = await measure(page);
      expect(Math.abs(m.centre.x - 175) * m.pxPerUnit, `${digits.length} digits at ${level}`).toBeLessThanOrEqual(0.5);
    }
  });

  test('resets to 100% at the top, centred horizontally', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const viewer = await showNumber(page, FIFTY_DIGITS);
    // From another zoom level, and from 100%
    for (const level of ['200%', '100%']) {
      await zoomTo(page, level);
      await viewer.evaluate((el) => el.scrollTo(0, 1500));
      await page.getByRole('button', { name: 'Reset' }).click();
      await expect(zoomLevel(page)).toHaveText('100%');
      const m = await measure(page);
      expect(m.scrollTop, `from ${level}`).toBe(0);
      expect(Math.abs(m.centre.x - 175), `from ${level}`).toBeLessThanOrEqual(0.5);
    }
  });

  test('keeps the point at the viewer’s centre in place while zooming a numeral wider than the viewer', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const viewer = await showNumber(page, FIFTY_DIGITS);
    await viewer.evaluate((el) => el.scrollTo(10, 900));
    let previous = await measure(page);
    for (const level of ['150%', '200%', '300%', '400%', '300%', '200%', '150%', '100%']) {
      await zoomTo(page, level);
      const m = await measure(page);
      expect(m.width, level).toBeGreaterThan(m.clientWidth);
      // Within the whole-pixel rounding of the scroll position, at the new zoom level
      expectCentre(m, previous.centre, 1, level);
      previous = m;
    }
  });

  test('keeps the point at the viewer’s centre in place while zooming a numeral narrower than the viewer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const viewer = await showNumber(page, FIFTY_DIGITS);
    await zoomTo(page, '50%');
    await viewer.evaluate((el) => el.scrollTo(0, 500));
    const start = await measure(page);
    expect(start.width).toBeLessThan(start.clientWidth);
    expect(start.centre.x).toBeCloseTo(175, 3);
    let previous = start;
    // Narrower, then narrower again, then one step at a time to wider than the viewer and back
    for (const level of ['25%', '50%', '75%', '100%', '150%', '200%', '150%', '100%', '75%', '50%']) {
      await zoomTo(page, level);
      const m = await measure(page);
      expectCentre(m, previous.centre, 1, level);
      // Still the numeral's horizontal centre: off by at most the whole-pixel rounding of the
      // scroll positions on the way (e.g. 86.5 px at 150%), never by a share of the viewer's width
      expect(Math.abs(m.centre.x - 175), level).toBeLessThanOrEqual(1);
      previous = m;
    }
  });

  /** The approved screen sizes and the stage's expected height at each (UI-13, provisional) */
  const SCREENS = [
    // 100svh − 17.5rem. Changed deliberately in UI-11: the lg minimum is now 24rem (384 px), so
    // the screen's height sets the stage here (448 px before, the old 28rem minimum)
    { width: 1280, height: 720, stage: 440 },
    { width: 1280, height: 800, stage: 520 },
    { width: 1440, height: 900, stage: 620 },
    { width: 375, height: 667, stage: 400.2 }, // 60svh
    { width: 375, height: 812, stage: 480 }, // the maximum below lg, 30rem
    { width: 320, height: 568, stage: 340.8 },
  ] as const;

  test('gives the stage the approved height at every approved screen size, the same at every zoom level', async ({ page }) => {
    // Six screen sizes, three zoom levels each, every zoom step waited for
    test.slow();
    const card = viewerCard(page);
    for (const screen of SCREENS) {
      const what = `${screen.width} × ${screen.height}`;
      await page.setViewportSize(screen);
      const viewer = await showNumber(page, FIFTY_DIGITS);
      for (const level of ['25%', '100%', '400%']) {
        await zoomTo(page, level);
        const box = (await viewer.boundingBox())!;
        expect(box.height, `${what} at ${level}`).toBeCloseTo(screen.stage, 0);
        expect((await measure(page)).pageOverflow, `${what} at ${level}`).toBe(0);
      }
      // The stage spans the card's content; from lg, where the card sits beside the others, it fits the screen
      const c = (await card.boundingBox())!;
      expect((await viewer.boundingBox())!.width, what).toBe(c.width - 32);
      if (screen.width >= 1024) expect(c.y + c.height, what).toBeLessThanOrEqual(screen.height);
      await page.getByRole('button', { name: 'Reset' }).click();
    }
  });

  test('gives the stage its 24rem minimum on short desktop screens, and shows four tiers at 100% there without scrolling', async ({ page }) => {
    // UI-11: from lg, the stage is at least 24rem (384 px), lowered from 28rem so the sticky card
    // fits short desktop screens; above it, 100svh − 17.5rem, as before
    for (const screen of [
      { width: 1024, height: 640, stage: 384 }, // the minimum
      { width: 1024, height: 700, stage: 420 },
      { width: 1280, height: 720, stage: 440 },
      { width: 1024, height: 768, stage: 488 }, // unchanged
    ]) {
      await page.setViewportSize(screen);
      const viewer = await showNumber(page, FIFTY_DIGITS);
      expect((await viewer.boundingBox())!.height, `${screen.width} × ${screen.height}`).toBeCloseTo(screen.stage, 0);
    }

    // The minimum's usability floor, the reason it is not lower (23.5rem needs 2 px of scrolling):
    // a four-tier numeral (159999, 19.19.19.19 in base 20) fits whole at 100% on the shortest
    // sticky screen, its paper inside the stage, which does not scroll vertically
    await page.setViewportSize({ width: 1024, height: 640 });
    const viewer = await showNumber(page, '159999');
    await expect(zoomLevel(page)).toHaveText('100%');
    const fit = await viewer.evaluate((stage) => {
      const s = stage.getBoundingClientRect();
      const p = stage.querySelector('[data-numeral-paper]')!.getBoundingClientRect();
      const inner = { top: s.top + stage.clientTop, bottom: s.top + stage.clientTop + stage.clientHeight };
      return {
        tiers: stage.querySelectorAll('g[data-digit-index]').length,
        scrollHeight: stage.scrollHeight,
        clientHeight: stage.clientHeight,
        paperInside: p.top >= inner.top && p.bottom <= inner.bottom,
      };
    });
    expect(fit.tiers).toBe(4);
    expect(fit.scrollHeight, 'no vertical scrolling').toBeLessThanOrEqual(fit.clientHeight);
    expect(fit.paperInside, 'the whole paper in view').toBe(true);
  });

  test('centres a short numeral both ways in the stage, in Number and Date modes, also while it is wider', async ({ page }) => {
    /** The slab's margins in the scrollable area, and whether the stage scrolls each way */
    const margins = async () => {
      const m = await measure(page);
      return {
        ...m,
        top: m.top, bottom: m.scrollHeight - m.top - m.height,
        left: m.left, right: m.scrollWidth - m.left - m.width,
      };
    };
    for (const screen of SCREENS) {
      // A new numeral at each size: a resize alone keeps the scroll position (see the roadmap)
      await page.setViewportSize(screen);
      await page.goto('./');
      await showNumber(page, '7');
      const m = await margins();
      const what = `${screen.width} × ${screen.height}`;
      // Vertically: centred, with no vertical scrolling
      expect(m.scrollHeight, what).toBe(m.clientHeight);
      expect(Math.abs(m.top - m.bottom), what).toBeLessThanOrEqual(1);
      // Horizontally: centred where it fits; on a phone, wider than the stage, it starts at its centre
      // (the slab fits with the stage's 16 px and the paper's 12 px of padding at each side)
      if (m.width + 56 <= m.clientWidth) expect(Math.abs(m.left - m.right), what).toBeLessThanOrEqual(1);
      else expect(Math.abs(m.centre.x - 175), what).toBeLessThanOrEqual(0.5);
    }

    // At 400%, 1,400 px wide and 320 px tall: scrolling sideways, still centred vertically
    for (const screen of [SCREENS[0], SCREENS[4]]) {
      await page.setViewportSize(screen);
      await zoomTo(page, '400%');
      const m = await margins();
      expect(m.sideways).toBeGreaterThan(0);
      expect(m.scrollHeight).toBe(m.clientHeight);
      expect(Math.abs(m.top - m.bottom)).toBeLessThanOrEqual(1);
      await page.getByRole('button', { name: 'Reset' }).click();
    }

    // Date mode's three groups, at most 3 tiers (240 units) tall
    for (const screen of [SCREENS[1], SCREENS[5]]) {
      await page.setViewportSize(screen);
      await page.goto('./');
      await showDate(page);
      const m = await margins();
      expect(m.scrollHeight).toBe(m.clientHeight);
      expect(Math.abs(m.top - m.bottom)).toBeLessThanOrEqual(1);
    }
  });

  test('scrolls a long numeral from its top tier to its bottom tier, with nothing clipped', async ({ page }) => {
    /** Whether the digit stack of an index is drawn whole inside the stage, within its border */
    const wholeInView = (index: number) =>
      page.evaluate((i) => {
        const viewer = document.querySelector<HTMLElement>('[role="group"][aria-label="Numeral viewer"]')!;
        const v = viewer.getBoundingClientRect();
        const g = viewer.querySelector(`g[data-digit-index="${i}"]`)!.getBoundingClientRect();
        return g.height > 0 && g.top >= v.top + viewer.clientTop && g.bottom <= v.top + viewer.clientTop + viewer.clientHeight;
      }, index);
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      const viewer = await showNumber(page, MAX_DIGITS);
      for (const level of screen.width === 1280 && screen.height === 720 ? ['100%', '400%'] : ['100%']) {
        await zoomTo(page, level);
        const what = `${screen.width} × ${screen.height} at ${level}`;
        await viewer.evaluate((el) => el.scrollTo(el.scrollLeft, 0));
        const top = await measure(page);
        // The top tier, the highest place value, after the stage's 16 px padding and the
        // paper's 12 px (changed deliberately in UI-13; the paper's does not zoom)
        expect(top.top, what).toBe(28);
        expect(await wholeInView(0), what).toBe(true);
        await viewer.evaluate((el) => el.scrollTo(el.scrollLeft, el.scrollHeight));
        const bottom = await measure(page);
        // The bottom tier, the units, with both paddings below it: the scrollable area is the numeral and the paddings
        expect(bottom.scrollHeight - bottom.top - bottom.height, what).toBe(28);
        expect(bottom.scrollHeight, what).toBe(bottom.height + 56);
        expect(await wholeInView(98), what).toBe(true);
      }
      await page.getByRole('button', { name: 'Reset' }).click();
    }
  });

  test('keeps the anchor in the numeral’s own coordinates with the stage’s padding, where a share of the scrollable area would not', async ({ page }) => {
    /**
     * Zooms one step from the start of an axis, where the padding counts the most, and expects
     * the centre point to stay within 1 px, while the position a share of the scrollable area
     * (the anchor before UI-13) would give is at least 3 px away, beyond the rounding
     */
    async function step(level: string, axis: 'x' | 'y') {
      await page.getByRole('group', { name: 'Numeral viewer' }).evaluate(
        (el, a) => (a === 'x' ? el.scrollTo(0, el.scrollTop) : el.scrollTo(el.scrollLeft, 0)), axis);
      const before = await measure(page);
      await zoomTo(page, level);
      const after = await measure(page);
      expectCentre(after, before.centre, 1, `${axis} at ${level}`);
      const [offset, client, size, newClient, newSize, actual] = axis === 'x'
        ? [before.scrollLeft, before.clientWidth, before.scrollWidth, after.clientWidth, after.scrollWidth, after.scrollLeft]
        : [before.scrollTop, before.clientHeight, before.scrollHeight, after.clientHeight, after.scrollHeight, after.scrollTop];
      const share = (offset + client / 2) / size;
      const byShare = Math.min(Math.max(share * newSize - newClient / 2, 0), newSize - newClient);
      expect(Math.abs(actual - byShare), `${axis} at ${level}: a share would give ${byShare}`).toBeGreaterThanOrEqual(3);
    }

    // Horizontally: on a narrow phone, where the numeral is wider than the stage
    await page.setViewportSize({ width: 320, height: 568 });
    const viewer = await showNumber(page, FIFTY_DIGITS);
    await zoomTo(page, '200%');
    await viewer.evaluate((el) => el.scrollTo(0, 600));
    for (const level of ['300%', '400%']) await step(level, 'x');

    // Vertically: the largest numeral, from 25%, where the padding is largest against its height
    await page.setViewportSize({ width: 1280, height: 800 });
    await showNumber(page, MAX_DIGITS);
    await zoomTo(page, '25%');
    for (const level of ['50%', '75%', '100%']) await step(level, 'y');
  });

  test('keeps the zoom controls and stage above the floating Export trigger on phones, and Export in the header, above the stage and clear of the zoom controls and glyphs, on desktop at 100% and 400%', async ({ page }) => {
    // Seven screen and mode combinations, two zoom levels each on desktop
    test.slow();
    const exportButton = page.getByRole('button', { name: '📦 Export' });
    const intersects = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const zoomButtons = () => Promise.all(['Zoom out', 'Zoom in', 'Reset'].map(async (name) =>
      (await page.getByRole('button', { name, exact: true }).boundingBox())!));

    // On phones the trigger floats over the page: with the viewer's controls scrolled to the top
    // of the screen, the controls and the whole stage are above it
    for (const screen of [SCREENS[3], SCREENS[4], SCREENS[5]]) {
      await page.setViewportSize(screen);
      const viewer = await showNumber(page, MAX_DIGITS);
      await page.getByRole('group', { name: 'Zoom controls' }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      const trigger = (await exportButton.boundingBox())!;
      const stage = (await viewer.boundingBox())!;
      expect(stage.y + stage.height, `${screen.width} × ${screen.height}`).toBeLessThanOrEqual(trigger.y);
      for (const button of await zoomButtons()) expect(intersects(button, trigger)).toBe(false);
    }

    // Changed deliberately in UI-11: where the viewer sticks (these desktop sizes), Export is in
    // the viewer's header, above the stage, instead of floating over its bottom-right corner. It
    // overlaps neither the zoom controls nor the glyphs, scrolled to the bottom-right corner
    for (const screen of [SCREENS[0], SCREENS[1]]) {
      await page.setViewportSize(screen);
      for (const mode of ['number', 'date'] as const) {
        await page.goto('./');
        const viewer = mode === 'number' ? await showNumber(page, MAX_DIGITS) : (await showDate(page), page.getByRole('group', { name: 'Numeral viewer' }));
        for (const level of ['100%', '400%']) {
          await zoomTo(page, level);
          await viewer.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollHeight));
          const trigger = (await exportButton.boundingBox())!;
          const glyphs = await viewer.locator('g[data-digit-index]').evaluateAll((gs) =>
            gs.map((g) => g.getBoundingClientRect()).filter((r) => r.height > 0).map(({ x, y, width, height }) => ({ x, y, width, height })));
          const what = `${screen.width} × ${screen.height}, ${mode} at ${level}`;
          const stage = (await viewer.boundingBox())!;
          expect(trigger.y + trigger.height, what).toBeLessThanOrEqual(stage.y);
          expect(glyphs.filter((g) => intersects(g, trigger)), what).toEqual([]);
          for (const button of await zoomButtons()) expect(intersects(button, trigger), what).toBe(false);
        }
      }
    }
  });

  // Wider than the viewer at 100% to 400% on a phone; through every level for the vertical anchor
  for (const [width, digits, cycle] of [
    [375, FIFTY_DIGITS, ['400%', '100%']],
    [1280, MAX_DIGITS, ['25%', '400%', '100%']],
  ] as const) {
    test(`returns to the same position after switching between zoom levels repeatedly, without drift, at ${width}px`, async ({ page }) => {
      // Five cycles of up to 16 zoom steps each, every step waited for
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      const viewer = await showNumber(page, digits);
      await page.getByRole('button', { name: 'Reset' }).click();
      await viewer.evaluate((el) => el.scrollTo(20, 2000));
      const start = await measure(page);
      const ends: { scrollLeft: number; scrollTop: number }[] = [];
      for (let i = 0; i < 5; i++) {
        for (const level of cycle) await zoomTo(page, level);
        const m = await measure(page);
        // Within the rounding of the smallest level visited, never further with each cycle
        expectCentre(m, start.centre, width === 375 ? 1 : 4, `${width}px, cycle ${i + 1}`);
        ends.push({ scrollLeft: m.scrollLeft, scrollTop: m.scrollTop });
      }
      expect(ends.slice(1), `${width}px`).toEqual(Array(4).fill(ends[0]));
    });
  }

  test.describe('viewer header and zoom toolbar (UI-13 slice 5a)', () => {
    const heading = (page: Page) => page.getByRole('heading', { level: 2, name: 'Mayan Numeral Stack', exact: true });
    const controls = (page: Page) => page.getByRole('group', { name: 'Zoom controls' });

    /** The heading's cluster in the header row: the heading and the tier-direction indicator (slice 5b) */
    const cluster = (page: Page) => heading(page).locator('xpath=..');
    const indicator = (page: Page) => heading(page).locator('xpath=following-sibling::*[1]');

    /** The header row's parts and the stage, as laid out on screen, and the card's content box */
    const headerLayout = async (page: Page) => {
      const card = (await viewerCard(page).boundingBox())!;
      const [h, c, stage, cl, ind] = await Promise.all(
        [heading(page), controls(page), page.getByRole('group', { name: 'Numeral viewer' }), cluster(page), indicator(page)]
          .map(async (locator) => (await locator.boundingBox())!));
      const parts = await controls(page).evaluate((group) =>
        [...group.children].map((el) => {
          const b = el.getBoundingClientRect();
          return { tag: el.tagName.toLowerCase(), name: el.getAttribute('aria-label') ?? el.textContent!.trim(), x: b.x, y: b.y, width: b.width, height: b.height };
        }));
      const content = { left: card.x + 16, right: card.x + card.width - 16, width: card.width - 32 };
      // The row's trailing group: the zoom controls, with Export after them where the viewer sticks
      // (UI-11), or the controls alone where Export floats
      const exportButton = page.getByRole('button', { name: '📦 Export' });
      const exportInHeader = await exportButton.evaluate((button) =>
        !!button.parentElement?.previousElementSibling?.matches('[role="group"][aria-label="Zoom controls"]'));
      const trailing = exportInHeader ? (await controls(page).locator('xpath=..').boundingBox())! : c;
      const exportBox = exportInHeader ? (await exportButton.boundingBox())! : null;
      return { card, content, heading: h, controls: c, stage, parts, cluster: cl, indicator: ind, trailing, exportBox };
    };

    // The six approved sizes, the lg boundary and a tablet width
    const SIZES = [...SCREENS, { width: 1024, height: 768 }, { width: 768, height: 1024 }];

    test('puts the heading and the zoom controls in one header row above the stage, wrapping only where they do not fit', async ({ page }) => {
      test.slow();
      for (const size of SIZES) {
        const what = `${size.width} × ${size.height}`;
        await page.setViewportSize({ width: size.width, height: size.height });
        await showNumber(page, FIFTY_DIGITS);
        const { card, content, heading: h, controls: c, stage, parts, cluster: cl, indicator: ind, trailing: t, exportBox } = await headerLayout(page);

        // UI-11: Export is in the header exactly where the viewer sticks (64rem wide, 40rem tall):
        // right after the zoom controls, 8 px from them, as tall as them and centred on them
        expect(exportBox !== null, what).toBe(size.width >= 1024 && size.height >= 640);
        if (exportBox) {
          expect(exportBox.x - (c.x + c.width), what).toBeCloseTo(8, 0);
          expect(exportBox.height, what).toBeCloseTo(c.height, 0);
          expect(Math.abs(exportBox.y + exportBox.height / 2 - (c.y + c.height / 2)), what).toBeLessThanOrEqual(1);
          expect(exportBox.x + exportBox.width, what).toBeCloseTo(content.right, 0);
        }

        // At the top of the card, within its content box, with no page-level overflow
        expect(Math.min(h.y, c.y) - card.y, what).toBeCloseTo(16, 0);
        for (const box of [h, t, ind]) {
          expect(box.x, what).toBeGreaterThanOrEqual(content.left - 0.5);
          expect(box.x + box.width, what).toBeLessThanOrEqual(content.right + 0.5);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), what).toBe(0);

        // Beside the heading where both fit with the 12 px gap, otherwise on their own line under it,
        // never overlapping it. Changed deliberately in UI-13 (slice 5b): the heading is in a
        // cluster with the tier-direction indicator, which wraps first, so the controls still go
        // under it only where the heading alone leaves no room; beside it, they are centred on
        // the cluster, which has two lines where the indicator is under the heading
        // Changed deliberately in UI-11: where Export is in the header, the controls and Export
        // (the trailing group, t) wrap and stand together
        const wraps = h.width + 12 + t.width > content.width;
        if (wraps) {
          expect(t.y, what).toBeGreaterThanOrEqual(cl.y + cl.height);
          expect(t.x, what).toBeCloseTo(content.left, 0);
        } else {
          expect(Math.abs(t.y + t.height / 2 - (cl.y + cl.height / 2)), what).toBeLessThanOrEqual(1);
          expect(t.x + t.width, what).toBeCloseTo(content.right, 0);
          expect(cl.x + cl.width, what).toBeLessThanOrEqual(t.x - 12 + 0.5);
        }
        // Phones wrap; tablets and desktops stay on one row (the measured threshold, 462 px since
        // the compact toolbar, is recorded in the roadmap rather than asserted here, so font
        // metrics can move it)
        expect(wraps, what).toBe(size.width <= 375);

        // The indicator: beside the heading, centred on it, where it fits in the room the controls
        // leave; otherwise under the heading, at its start
        const room = wraps ? content.width : content.width - 12 - t.width;
        const indicatorWraps = h.width + 12 + ind.width > room;
        if (indicatorWraps) {
          expect(ind.y, what).toBeGreaterThanOrEqual(h.y + h.height);
          expect(ind.x, what).toBeCloseTo(h.x, 0);
        } else {
          expect(Math.abs(ind.y + ind.height / 2 - (h.y + h.height / 2)), what).toBeLessThanOrEqual(1);
          expect(ind.x, what).toBeCloseTo(h.x + h.width + 12, 0);
        }
        // Robust at these sizes: one row on desktops; both wrapped on phones (the measured
        // thresholds are in the roadmap)
        if (size.width >= 1280) expect(indicatorWraps, what).toBe(false);
        if (size.width <= 375) expect(indicatorWraps, what).toBe(true);
        // The heading on one line, the indicator never wrapping within itself or clipped
        expect(h.height, what).toBeLessThanOrEqual(28.5);
        expect(ind.height, what).toBeLessThanOrEqual(20.5);
        expect(await indicator(page).evaluate((el) => el.scrollWidth - el.clientWidth), what).toBeLessThanOrEqual(0);

        // The controls in one row, in order, with buttons of at least 24 × 24 px
        expect(parts.map((p) => p.name), what).toEqual(['Zoom out', '100%', 'Zoom in', '', 'Reset']);
        for (const p of parts) expect(Math.abs(p.y + p.height / 2 - (c.y + c.height / 2)), `${what}: ${p.name}`).toBeLessThanOrEqual(1);
        for (let i = 1; i < parts.length; i++) expect(parts[i].x, what).toBeGreaterThan(parts[i - 1].x + parts[i - 1].width - 0.5);
        for (const p of parts.filter((part) => part.tag === 'button')) {
          expect(p.width, `${what}: ${p.name}`).toBeGreaterThanOrEqual(24);
          expect(p.height, `${what}: ${p.name}`).toBeGreaterThanOrEqual(24);
        }

        // The stage 12 px under the header row; its height is unchanged (17.5rem offset kept)
        expect(stage.y - Math.max(cl.y + cl.height, t.y + t.height), what).toBeCloseTo(12, 0);
        // 1024 × 768: 100svh − 17.5rem; 768 × 1024: the 30rem maximum below lg
        const expected = 'stage' in size ? size.stage : size.width >= 1024 ? size.height - 280 : 480;
        expect(stage.height, what).toBeCloseTo(expected, 0);
        if (size.width >= 1024) expect(card.y + card.height, what).toBeLessThanOrEqual(size.height);
      }
    });

    test('shows the tier-direction indicator for the tallest group, within the card, without overflow (slice 5b)', async ({ page }) => {
      for (const width of [1280, 1024, 375, 320]) {
        await page.setViewportSize({ width, height: 800 });
        for (const [digits, shown] of [['7', '1 tier · 20⁰'], [MAX_DIGITS, 'Top: 20⁹⁸ ↓ Bottom: 20⁰']]) {
          await showNumber(page, digits);
          await expect(indicator(page).locator('[aria-hidden="true"]'), `${width}px`).toHaveText(shown);
          const { content, indicator: ind } = await headerLayout(page);
          expect(ind.x, `${width}px`).toBeGreaterThanOrEqual(content.left - 0.5);
          expect(ind.x + ind.width, `${width}px`).toBeLessThanOrEqual(content.right + 0.5);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBe(0);
        }
      }
      // Date mode: the year's three tiers, not the day's one
      await showDate(page);
      await expect(indicator(page).locator('[aria-hidden="true"]')).toHaveText('Top: 20² ↓ Bottom: 20⁰');
      await expect(indicator(page)).toHaveText(/Top tier 20 to the power of 2, down to the bottom tier, 20 to the power of 0$/);
      // The heading's accessible name is unchanged, and the indicator is not part of the numeral
      await expect(heading(page)).toHaveAccessibleName('Mayan Numeral Stack');
      expect(await page.locator('svg.mep-svg').evaluate((svg) => svg.textContent)).not.toMatch(/Top|tier/);
    });

    test('keeps Zoom in, Reset and the percentage in place at every zoom level', async ({ page }) => {
      for (const size of [{ width: 1280, height: 800 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(size);
        await showNumber(page, FIFTY_DIGITS);
        const positions = new Set<string>();
        for (const level of LEVELS) {
          await zoomTo(page, level);
          const { parts } = await headerLayout(page);
          positions.add(JSON.stringify(parts.map((p) => [p.x, p.width].map((v) => Math.round(v * 2) / 2))));
        }
        expect(positions.size, `${size.width} × ${size.height}`).toBe(1);
        await page.getByRole('button', { name: 'Reset' }).click();
      }
    });

    test('keeps the tab order and the shortcuts: Zoom out, Zoom in, Reset, then the viewer', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      const viewer = await showNumber(page, FIFTY_DIGITS);
      await page.getByRole('button', { name: 'Zoom out' }).focus();
      for (const name of ['Zoom in', 'Reset']) {
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
      }
      await page.keyboard.press('Tab');
      await expect(viewer).toBeFocused();
      await page.keyboard.press('+');
      await expect(zoomLevel(page)).toHaveText('125%');
      await page.keyboard.press('0');
      await expect(zoomLevel(page)).toHaveText('100%');
      // The percentage and the separator are never focused
      await expect(controls(page).locator('span[aria-live], span[aria-hidden="true"]')).toHaveCount(2);
      expect(await controls(page).locator('span').evaluateAll((spans) => spans.filter((s) => (s as HTMLElement).tabIndex >= 0).length)).toBe(0);
    });

    test('keeps the point at the viewer’s centre while the header wraps and unwraps', async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });
      const viewer = await showNumber(page, MAX_DIGITS);
      await zoomTo(page, '400%');
      await viewer.evaluate((el) => el.scrollTo(300, 5000));
      // Two frames, for the scroll event to be followed
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const start = await measure(page);
      for (const [width, height, wraps] of [[375, 667, true], [768, 1024, false], [320, 568, true], [768, 1024, false]] as const) {
        await page.setViewportSize({ width, height });
        await expect.poll(async () => {
          const m = await measure(page);
          return Math.max(Math.abs(m.centre.x - start.centre.x), Math.abs(m.centre.y - start.centre.y)) * m.pxPerUnit;
        }, `${width} × ${height}`).toBeLessThanOrEqual(1);
        const { heading: h, controls: c } = await headerLayout(page);
        expect(c.y >= h.y + h.height, `${width} × ${height}`).toBe(wraps);
      }
      // Back at the starting size, exactly where it was
      expect(Math.abs((await measure(page)).scrollTop - start.scrollTop)).toBeLessThanOrEqual(1);
    });
  });

  test.describe('glyph key (UI-13 slice 5c)', () => {
    const key = (page: Page) => page.getByRole('list', { name: 'Glyph key' });
    // The theme's muted text colour, the labels'; and its accent text colour, the glyphs'
    const FG_MUTED = { light: 'rgb(79, 71, 56)', dark: 'rgb(194, 182, 157)' } as const;
    const ACCENT_FG = { light: 'rgb(115, 92, 0)', dark: 'rgb(229, 193, 88)' } as const;

    /** The key, its entries' glyphs and labels, and the stage and card around it, as laid out */
    const keyLayout = (page: Page) =>
      key(page).evaluate((list) => {
        const box = (el: Element) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return { x, y, width, height };
        };
        const stage = document.querySelector('[role="group"][aria-label="Numeral viewer"]')!;
        const card = stage.closest('[data-viewer-card]')!;
        return {
          list: box(list),
          stage: box(stage),
          card: box(card),
          entries: [...list.children].map((item) => {
            const svg = item.querySelector('svg')!;
            const glyph = (svg.firstElementChild as SVGGraphicsElement).getBBox();
            const { x, y, width, height } = svg.viewBox.baseVal;
            return {
              item: box(item),
              svg: box(svg),
              label: box(item.querySelector('span')!),
              text: item.textContent!,
              viewBox: { x, y, width, height },
              glyph: { x: glyph.x, y: glyph.y, width: glyph.width, height: glyph.height },
              color: getComputedStyle(svg).color,
              overflow: getComputedStyle(svg).overflow,
              labelColor: getComputedStyle(item).color,
              clipped: item.scrollWidth - item.clientWidth,
            };
          }),
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

    test('shows the actual glyphs at 0.6 of their size beside their labels, in one row under the stage, in both themes', async ({ page }) => {
      // Seven screen sizes in each theme
      test.slow();
      for (const theme of ['light', 'dark'] as const) {
        await page.evaluate((theme) => localStorage.setItem('mayastack:theme', theme), theme);
        for (const screen of [...SCREENS, { width: 1024, height: 768, stage: 488 }]) {
          const what = `${theme}, ${screen.width} × ${screen.height}`;
          await page.setViewportSize(screen);
          await page.goto('./');
          await showNumber(page, FIFTY_DIGITS);
          const { list, stage, card, entries, pageOverflow } = await keyLayout(page);

          expect(entries.map((e) => e.text), what).toEqual(['Shell = 0', 'Dot = 1', 'Bar = 5']);
          // 12 px under the stage, the last thing in the card, across its content box
          expect(list.y - (stage.y + stage.height), what).toBeCloseTo(12, 0);
          expect(card.y + card.height - (list.y + list.height), what).toBeCloseTo(16, 0);
          expect(list.x, what).toBeCloseTo(card.x + 16, 0);
          expect(list.width, what).toBeCloseTo(card.width - 32, 0);
          // The stage's height is unchanged (slice 5d refines it); from lg, the card still fits the screen
          expect(stage.height, what).toBeCloseTo(screen.stage, 0);
          if (screen.width >= 1024) expect(card.y + card.height, what).toBeLessThanOrEqual(screen.height);
          expect(pageOverflow, what).toBe(0);

          // One row at every approved size, starting at the content edge, in line with the
          // heading and the stage: it fits 256 px, the narrowest content box
          const first = entries[0].item;
          for (const e of entries) expect(e.item.y, what).toBeCloseTo(first.y, 0);
          expect(first.x, what).toBeCloseTo(list.x, 1);
          expect(first.x, what).toBeCloseTo(stage.x, 1);

          for (const e of entries) {
            const which = `${what}: ${e.text}`;
            // The glyph fills its viewBox exactly, drawn at scale 1: the shell's outline with its
            // stroke's outer half; the dot's circle; the bar's line, whose 6-unit stroke its box omits
            if (e.text === 'Shell = 0') {
              expect(e.viewBox.x, which).toBeCloseTo(e.glyph.x - 0.75, 3);
              expect(e.viewBox.y, which).toBeCloseTo(e.glyph.y - 0.75, 3);
              expect(e.viewBox.width, which).toBeCloseTo(e.glyph.width + 1.5, 3);
              expect(e.viewBox.height, which).toBeCloseTo(e.glyph.height + 1.5, 3);
            } else if (e.text === 'Dot = 1') {
              expect(e.viewBox, which).toEqual(e.glyph);
            } else {
              expect([e.viewBox.x, e.viewBox.width, e.viewBox.height], which).toEqual([e.glyph.x, e.glyph.width, 6]);
              expect(e.glyph.y, which).toBe(3);
            }
            // At 0.6 of the viewer's size at 100%, keeping the glyph's proportions
            expect(e.svg.width, which).toBeCloseTo(e.viewBox.width * 0.6, 1);
            expect(e.svg.height, which).toBeCloseTo(e.viewBox.height * 0.6, 1);
            // Before its label, centred on it, nothing clipped; the glyph in the accent text
            // colour, not clipped to its flush viewBox, and the label in the muted text colour
            expect(Math.abs(e.svg.y + e.svg.height / 2 - (e.label.y + e.label.height / 2)), which).toBeLessThanOrEqual(0.5);
            expect(e.svg.x + e.svg.width, which).toBeLessThanOrEqual(e.label.x);
            expect(e.clipped, which).toBe(0);
            expect(e.color, which).toBe(ACCENT_FG[theme]);
            expect(e.overflow, which).toBe('visible');
            expect(e.labelColor, which).toBe(FG_MUTED[theme]);
          }
        }
      }
    });

    test('wraps whole entries, each glyph staying beside its label, where the key is narrow', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await showNumber(page, '26');
      // Narrower than any screen makes it, to see how it wraps
      await key(page).evaluate((list) => { list.style.width = '120px'; });
      const { list, entries } = await keyLayout(page);

      expect(new Set(entries.map((e) => Math.round(e.item.y))).size).toBeGreaterThan(1);
      for (const e of entries) {
        expect(Math.abs(e.svg.y + e.svg.height / 2 - (e.label.y + e.label.height / 2)), e.text).toBeLessThanOrEqual(0.5);
        expect(e.svg.x + e.svg.width, e.text).toBeLessThanOrEqual(e.label.x);
        expect(e.item.x, e.text).toBeGreaterThanOrEqual(list.x - 0.5);
        expect(e.item.x + e.item.width, e.text).toBeLessThanOrEqual(list.x + list.width + 0.5);
        expect(e.clipped, e.text).toBe(0);
      }
    });

    test('is in Date mode too, outside the numeral’s SVG, and not shown without a result', async ({ page }) => {
      await showDate(page);
      await expect(key(page).getByRole('listitem')).toHaveText(['Shell = 0', 'Dot = 1', 'Bar = 5']);
      expect(await key(page).evaluate((list) => list.closest('svg, [role="group"][aria-label="Numeral viewer"]'))).toBeNull();
      expect(await page.locator('svg.mep-svg').evaluate((svg) => svg.textContent)).not.toMatch(/Shell|Dot|Bar/);

      await page.getByRole('radio', { name: 'Number' }).check();
      await page.getByLabel('Decimal integer').fill('');
      await expect(key(page)).toHaveCount(0);
    });
  });

  test.describe('resizing the screen (UI-13 slice 4.1)', () => {
    /** Waits two frames: for scroll events and resize reports from what happened before */
    const settle = (page: Page) =>
      page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

    /** Resizes the screen and waits until the viewer shows a point at its centre again */
    async function resizeTo(page: Page, size: { width: number; height: number }, point: { x: number; y: number }, what: string) {
      await page.setViewportSize(size);
      await expect.poll(async () => {
        const m = await measure(page);
        return Math.max(Math.abs(m.centre.x - point.x), Math.abs(m.centre.y - point.y)) * m.pxPerUnit;
      }, what).toBeLessThanOrEqual(1);
    }

    test('keeps the point at the viewer’s centre, both ways, through resizes', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const viewer = await showNumber(page, MAX_DIGITS);
      await zoomTo(page, '400%');
      await viewer.evaluate((el) => el.scrollTo(300, 5000));
      await settle(page);
      const start = await measure(page);
      expect(start.width).toBeGreaterThan(start.clientWidth);

      // Slice 4 measured a shift of 188 CSS px from 1280 to 375 px at 400%, before this slice
      for (const size of [{ width: 375, height: 667 }, { width: 320, height: 568 }, { width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
        await resizeTo(page, size, start.centre, `${size.width} × ${size.height}`);
        const m = await measure(page);
        expect(m.pageOverflow, `${size.width} × ${size.height}`).toBe(0);
      }
    });

    test('keeps a new numeral’s start, and the start after Reset, through resizes', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      const viewer = await showNumber(page, MAX_DIGITS);
      for (const size of [{ width: 1280, height: 720 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(size);
        await settle(page);
        const m = await measure(page);
        expect(m.scrollTop, `${size.width}px`).toBe(0);
        expect(Math.abs(m.centre.x - 175) * m.pxPerUnit, `${size.width}px`).toBeLessThanOrEqual(1);
      }

      await zoomTo(page, '200%');
      await viewer.evaluate((el) => el.scrollTo(100, 3000));
      await settle(page);
      await page.getByRole('button', { name: 'Reset' }).click();
      await expect(zoomLevel(page)).toHaveText('100%');
      await page.setViewportSize({ width: 1440, height: 900 });
      await settle(page);
      const m = await measure(page);
      expect(m.scrollTop).toBe(0);
      expect(Math.abs(m.centre.x - 175) * m.pxPerUnit).toBeLessThanOrEqual(1);
    });

    test('keeps a point scrolled to after a resize correction, then returns to a point a wider viewer clamped', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      const viewer = await showNumber(page, MAX_DIGITS);
      await zoomTo(page, '400%');
      await viewer.evaluate((el) => el.scrollTo(200, 4000));
      await settle(page);
      const first = (await measure(page)).centre;
      await resizeTo(page, { width: 1280, height: 800 }, first, 'first point at 1280px');

      // Scrolled after the correction: the new point is kept
      await viewer.evaluate((el) => el.scrollTo(el.scrollWidth, 9000));
      await settle(page);
      const second = await measure(page);
      expect(second.scrollLeft).toBe(second.sideways); // at the right edge
      await resizeTo(page, { width: 375, height: 667 }, second.centre, 'second point at 375px');

      // At the right edge of the narrow viewer: wider, it can only come part of the way...
      await viewer.evaluate((el) => el.scrollTo(el.scrollWidth, 9000));
      await settle(page);
      const edge = await measure(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await settle(page);
      const clamped = await measure(page);
      expect(clamped.scrollLeft).toBe(clamped.sideways);
      expect(Math.abs(clamped.centre.x - edge.centre.x) * clamped.pxPerUnit).toBeGreaterThan(50);
      // ...and narrow again, it returns to the point it was showing
      await resizeTo(page, { width: 375, height: 667 }, edge.centre, 'back at 375px');
    });

    // Headless Chromium still reports whole-pixel scroll positions at this scale; fractional
    // positions are covered by NumeralViewport.test.tsx
    test.describe('at 150% display scaling', () => {
      test.use({ deviceScaleFactor: 1.5 });

      test('keeps the point through repeated resizes, without drift', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        const viewer = await showNumber(page, MAX_DIGITS);
        await zoomTo(page, '300%');
        await viewer.evaluate((el) => el.scrollTo(250.4, 4321.7));
        await settle(page);
        const start = await measure(page);
        const ends: number[][] = [];
        for (let i = 0; i < 4; i++) {
          await resizeTo(page, { width: 375, height: 667 }, start.centre, `cycle ${i + 1} at 375px`);
          await resizeTo(page, { width: 1280, height: 800 }, start.centre, `cycle ${i + 1} at 1280px`);
          const m = await measure(page);
          ends.push([m.scrollLeft, m.scrollTop]);
        }
        expect(ends.slice(1)).toEqual(Array(3).fill(ends[0]));
      });
    });
  });
});

test.describe('export with the viewport', () => {
  // The trigger's placement below sm (375px) and from sm (768px)
  for (const width of [375, 768]) {
    test(`offers Export for the largest number wherever the page is scrolled at ${width}px`, async ({ page }) => {
      // In the one-column layout (below 1024px), the base-20 and settings cards follow the result
      // card: at the end of the page it is scrolled out of view, above the viewport
      await page.setViewportSize({ width, height: 400 });
      await showNumber(page, MAX_DIGITS);
      const exportButton = page.getByRole('button', { name: '📦 Export' });
      const resultCard = viewerCard(page);

      // Top of the page
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(exportButton).toBeInViewport();

      // End of the page: the result card is out of view
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const pageEnd = await page.evaluate(() => window.scrollY);
      expect(pageEnd).toBeGreaterThan(0);
      await expect(resultCard).not.toBeInViewport();
      await expect(exportButton).toBeInViewport();

      // Export works from there, with its whole dialog in view, without scrolling the page
      await exportButton.click();
      await expect(exportButton).toHaveAttribute('aria-expanded', 'true');
      const dialog = page.getByRole('dialog', { name: 'Export Options' });
      const dialogExport = page.getByRole('button', { name: /^Export SVG image/ });
      for (const control of [dialog, page.getByLabel('Export Format'), page.getByLabel('Size Preset'), dialogExport]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      const [download] = await Promise.all([page.waitForEvent('download'), dialogExport.click()]);
      expect(download.suggestedFilename()).toBe('mayan-numeral-number-9999999999...9999999999-128-digits.svg');
      expect(await page.evaluate(() => window.scrollY)).toBe(pageEnd);
      await expect(resultCard).not.toBeInViewport();
      await exportButton.click(); // close the menu
      await expect(exportButton).toBeInViewport();

      // No result, no Export
      await page.getByLabel('Decimal integer').fill('12.5');
      await expect(exportButton).toHaveCount(0);
    });
  }

  test('exports the same complete SVG before and after zooming and scrolling', async ({ page }) => {
    const viewer = await showNumber(page, MAX_DIGITS);
    const before = await exportFile(page, 'svg');

    await page.getByRole('button', { name: '📦 Export' }).click(); // close the menu
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await viewer.evaluate((el) => el.scrollTo(100, 12000));
    const after = await exportFile(page, 'svg');

    expect(after.name).toBe('mayan-numeral-number-9999999999...9999999999-128-digits.svg');
    expect(after.data.equals(before.data)).toBe(true);
    const svg = after.data.toString('utf-8');
    expect(svg).toContain('width="350" height="7920" viewBox="0 0 350 7920"');
    expect(svg.match(/data-digit-index=/g)).toHaveLength(99);
  });

  // UI-13, slice 5c: the glyph key, on screen beside the numeral, is never exported
  test('exports only the numeral’s own glyphs, at its own size, with the glyph key on screen', async ({ page }) => {
    // 26 = 1 × 20¹ + 6 × 20⁰: two dots and a bar; the key draws one more dot, outside the SVG
    await showNumber(page, '26');
    const key = page.getByRole('list', { name: 'Glyph key' });
    await expect(key).toBeVisible();
    expect(await page.locator('svg.mep-svg circle').count()).toBe(2);
    expect(await key.locator('circle').count()).toBe(1);

    const svg = (await exportFile(page, 'svg')).data.toString('utf-8');
    expect(svg).toContain('width="350" height="160" viewBox="0 0 350 160"');
    expect(svg.match(/<circle/g)).toHaveLength(2);
    expect(svg).not.toMatch(/Shell|Dot = |Bar = |Glyph key|<ul|<li/);
    expect(pngSize((await exportFile(page, 'png')).data)).toEqual({ width: 350, height: 160 });
  });

  test('exports a complete, identical PNG at the original size before and after zooming', async ({ page }) => {
    const viewer = await showNumber(page, FIFTY_DIGITS);
    const before = await exportFile(page, 'png');

    await page.getByRole('button', { name: '📦 Export' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await viewer.evaluate((el) => el.scrollTo(50, 800));
    const after = await exportFile(page, 'png');

    expect(after.name).toBe('mayan-numeral-number-1234567890...1234567890-50-digits.png');
    // 38 base-20 digits × 80 units tall, 350 units wide: the whole numeral
    expect(pngSize(after.data)).toEqual({ width: 350, height: 3040 });
    expect(after.data.equals(before.data)).toBe(true);
  });
});

test.describe('PNG export size limits', () => {
  /** Opens the Export menu with the given format selected */
  async function openExportMenu(page: Page, format: 'svg' | 'png') {
    await page.getByRole('button', { name: '📦 Export' }).click();
    await page.getByLabel('Export Format').selectOption(format);
  }

  test('marks PNG sizes that are too large, before they can be chosen', async ({ page }) => {
    await showNumber(page, MAX_DIGITS);
    await openExportMenu(page, 'png');

    const sizes = page.getByLabel('Size Preset');
    await expect(sizes.getByRole('option', { name: /^Original Size \(350×7920px\)$/ })).toBeEnabled();
    await expect(sizes.getByRole('option', { name: /^Custom Size/ })).toBeEnabled();
    // Within the limits at 128 digits: Small and Medium; only Large is too tall
    await expect(sizes.getByRole('option', { name: /^Small \(600×13577px\)$/ })).toBeEnabled();
    await expect(sizes.getByRole('option', { name: /^Medium \(1200×27154px\)$/ })).toBeEnabled();
    await expect(sizes.getByRole('option', { name: /^Large \(2400×54309px\) – PNG too large$/ })).toBeDisabled();
  });

  test('explains an unsupported PNG size and still exports it as SVG', async ({ page }) => {
    await showNumber(page, MAX_DIGITS);
    await openExportMenu(page, 'svg');
    await page.getByLabel('Size Preset').selectOption('large');

    // Switching to PNG keeps the chosen size, explains why it is unavailable and blocks the export
    await page.getByLabel('Export Format').selectOption('png');
    await expect(page.getByRole('alert')).toHaveText(
      'PNG isn’t available at this size. PNG export is limited to 32,767 px in width and height, the most some browsers can draw; this one would be 2,400 × 54,309 px. Choose a smaller size, or export as SVG.'
    );
    await expect(page.getByRole('button', { name: /^Export PNG image/ })).toBeDisabled();

    // The same size as SVG exports the complete numeral at that size
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await page.getByLabel('Export Format').selectOption('svg');
        await page.getByRole('button', { name: /^Export SVG image/ }).click();
      })(),
    ]);
    const svg = (await readFile(await download.path())).toString('utf-8');
    expect(svg).toContain('width="2400" height="54309" viewBox="0 0 350 7920"');
    expect(svg.match(/data-digit-index=/g)).toHaveLength(99);
  });

  test('offers the real sizes immediately after a number is entered, with no transient 0 × 0', async ({ page }) => {
    await page.getByLabel('Decimal integer').fill(FIFTY_DIGITS);
    await openExportMenu(page, 'png');

    const sizes = page.getByLabel('Size Preset');
    await expect(sizes.getByRole('option', { name: 'Original Size (350×3040px)' })).toBeEnabled();
    await expect(sizes.getByRole('option', { name: 'Small (600×5211px)' })).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Export PNG image/ })).toBeEnabled();
  });

  test('exports the complete PNG of the largest number at its original size', async ({ page }) => {
    await showNumber(page, MAX_DIGITS);
    const png = await exportFile(page, 'png');

    expect(png.name).toBe('mayan-numeral-number-9999999999...9999999999-128-digits.png');
    expect(pngSize(png.data)).toEqual({ width: 350, height: 7920 });
  });
});

test.describe('base-20 representation', () => {
  // Changed deliberately in UI-07: Number mode's formula is its own region, named after the
  // "Positional Sum Formula" label, with "+" between the terms and spoken exponents
  const representation = (page: Page) => page.getByRole('region', { name: 'Positional Sum Formula' });
  const resultTop = async (page: Page) =>
    (await viewerCard(page).boundingBox())!.y;

  test('stops growing with the number, so the page stays the same height', async ({ page }) => {
    await showNumber(page, '9'.repeat(100));
    const at100 = { box: (await representation(page).boundingBox())!.height, result: await resultTop(page) };
    await showNumber(page, MAX_DIGITS);
    const atMax = { box: (await representation(page).boundingBox())!.height, result: await resultTop(page) };

    // Capped: more digits, same height
    expect(atMax.box).toBe(at100.box);
    expect(atMax.result).toBe(at100.result);
    expect(atMax.box).toBeLessThan(400);
  });

  test('keeps the complete, exact representation of the largest number', async ({ page }) => {
    await showNumber(page, MAX_DIGITS);
    const html = await representation(page).innerHTML();
    // Each term: the emphasised digit, then "× 20" and its exponent
    const terms = [...html.matchAll(/>(\d+)<\/span> × 20<sup aria-hidden="true">(\d+)<\/sup>/g)];

    expect(terms).toHaveLength(99);
    expect(terms.reduce((sum, [, digit, exponent]) => sum + BigInt(digit) * 20n ** BigInt(exponent), 0n)).toBe(BigInt(MAX_DIGITS));
  });

  test('can be scrolled from beginning to end with the keyboard', async ({ page }) => {
    await showNumber(page, MAX_DIGITS);
    const region = representation(page);
    const position = () => region.evaluate((el) => ({ top: el.scrollTop, atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 1 }));

    await region.focus();
    await expect(region).toBeFocused();
    // Keyboard scrolling is animated: each key is pressed once the previous scroll has finished
    await page.keyboard.press('End');
    await expect.poll(async () => (await position()).atEnd).toBe(true);
    await page.keyboard.press('Home');
    await expect.poll(async () => (await position()).top).toBe(0);
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => (await position()).top).toBeGreaterThan(0);
  });

  test('stays plain text, at its natural height, for small numbers and dates', async ({ page }) => {
    await showNumber(page, '123');
    const base20 = page.getByRole('heading', { name: 'Base-20 Representation', exact: true }).locator('..');
    // As screen readers get it: exponents in words, not "6 × 201"
    await expect.poll(() => base20.ariaSnapshot()).toContain('- text: 6 × 20 to the power of 1 + 3 × 20 to the power of 0\n');
    await expect(representation(page)).toHaveCount(0);

    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    await expect(page.getByText('15 × 200', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: /in base 20, expanded form/ })).toHaveCount(0);
  });
});

test.describe('date input', () => {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /** The expanded base-20 HTML of a number, e.g. "1 × 20<sup>1</sup> • 5 × 20<sup>0</sup>" for 25 */
  const expanded = (n: number) => {
    const digits: number[] = [];
    for (let rest = n; rest > 0 || digits.length === 0; rest = Math.floor(rest / 20)) digits.unshift(rest % 20);
    return digits.map((digit, i) => `${digit} × 20<sup>${digits.length - 1 - i}</sup>`).join(' • ');
  };

  /** The base-20 representation shown under a label (Day, Month or Year) */
  const representation = (page: Page, label: string) =>
    page.getByText(label, { exact: true }).locator('xpath=following-sibling::div[1]');

  /** The day, month and year of the calendar day that has focus, from its name */
  const focusedDay = async (page: Page) => {
    const name = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
    const [, month, day, year] = /^Choose \w+, (\w+) (\d+)\w\w, (\d{4})$/.exec(name)!;
    return { day: Number(day), month: MONTHS.indexOf(month) + 1, year: Number(year) };
  };

  const expectRepresentations = async (page: Page, date: { day: number; month: number; year: number }) => {
    await expect(representation(page, 'Day')).toHaveJSProperty('innerHTML', expanded(date.day));
    await expect(representation(page, 'Month')).toHaveJSProperty('innerHTML', expanded(date.month));
    await expect(representation(page, 'Year')).toHaveJSProperty('innerHTML', expanded(date.year));
  };

  test('can open the calendar and choose and change a date with the keyboard alone', async ({ page }) => {
    const field = page.getByLabel('Date input');
    const calendarDays = page.getByRole('gridcell', { name: /^Choose / });
    await page.getByRole('radio', { name: 'Date' }).check();

    // Tab from the mode selection opens the calendar on the field
    await page.keyboard.press('Tab');
    await expect(field).toBeFocused();
    await expect(calendarDays.first()).toBeVisible();

    // Escape closes it, and Enter reopens it
    await page.keyboard.press('Escape');
    await expect(calendarDays).toHaveCount(0);
    await expect(field).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(calendarDays.first()).toBeVisible();

    // The arrow keys move through the days and Enter chooses one, closing the calendar
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    const chosen = await focusedDay(page);
    await page.keyboard.press('Enter');
    await expect(calendarDays).toHaveCount(0);
    await expect(field).toBeFocused();
    const pad = (n: number) => String(n).padStart(2, '0');
    await expect(field).toHaveValue(`${pad(chosen.day)}-${pad(chosen.month)}-${chosen.year}`);
    await expectRepresentations(page, chosen);

    // Choosing another date updates the representations
    await page.keyboard.press('ArrowDown');
    await expect(calendarDays.first()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    const changed = await focusedDay(page);
    await page.keyboard.press('Enter');
    await expect(field).toHaveValue(`${pad(changed.day)}-${pad(changed.month)}-${changed.year}`);
    await expectRepresentations(page, changed);
  });

  test('still opens and chooses a date with the mouse', async ({ page }) => {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    await expect(representation(page, 'Day')).toHaveJSProperty('innerHTML', expanded(15));

    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 16th, \d{4}$/ }).first().click();
    await expect(page.getByRole('gridcell', { name: /^Choose / })).toHaveCount(0);
    await expect(representation(page, 'Day')).toHaveJSProperty('innerHTML', expanded(16));
  });
});

test.describe('custom export size', () => {
  test('exports a PNG at the width and height typed from the keyboard', async ({ page }) => {
    await showNumber(page, '123');
    await page.getByRole('button', { name: '📦 Export' }).click();
    await page.getByLabel('Export Format').selectOption('png');
    await page.getByLabel('Size Preset').selectOption('custom');

    const width = page.getByLabel('Width (px)');
    const height = page.getByLabel('Height (px)');
    const exportButton = page.getByRole('button', { name: /^Export PNG image/ });

    // Clearing a field leaves it empty, with a message, and nothing to export
    await width.fill('');
    await expect(width).toHaveValue('');
    await expect(width).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Enter a width from 100 to 5,000 px.')).toBeVisible();
    await expect(exportButton).toBeDisabled();

    // Out-of-range values are reported, not changed
    await width.pressSequentially('50');
    await expect(width).toHaveValue('50');
    await expect(page.getByText('Width must be from 100 to 5,000 px.')).toBeVisible();
    await expect(exportButton).toBeDisabled();

    await width.fill('');
    await width.pressSequentially('500');
    await height.fill('');
    await height.pressSequentially('400');
    await expect(width).toHaveValue('500');
    await expect(height).toHaveValue('400');
    await expect(exportButton).toBeEnabled();

    const png = await exportFile(page, 'png');
    expect(pngSize(png.data)).toEqual({ width: 500, height: 400 });
  });
});

test.describe('browser storage', () => {
  test('the app works with default settings when site storage is blocked', async ({ page }) => {
    // As in a browser that blocks site data: reading localStorage itself throws
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
    });
    await page.goto('./');

    await expect(page.getByRole('heading', { name: /Convert to Mayan Numerals/ })).toBeVisible();
    const themeButton = page.getByRole('button', { name: /^Theme selector/ });
    await expect(themeButton).toHaveAttribute('aria-label', 'Theme selector (current: system)');

    // Settings still change for the visit, without being saved
    await themeButton.click();
    await page.getByRole('menuitem', { name: 'Dark' }).click();
    await expect(themeButton).toHaveAttribute('aria-label', 'Theme selector (current: dark)');
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await themeButton.click();
    await page.getByRole('menuitem', { name: 'Light' }).click();
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);

    await showNumber(page, '123');
    const grid = page.getByRole('switch', { name: 'Show Grid:' });
    await grid.click();
    await expect(grid).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: '📦 Export' })).toBeVisible();

    // Colours too, including the save that waits 300 ms, which fails quietly. Changed in UI-15 S5b
    // CP4: chosen with a material preset, as the colour pickers are gone (not yet run: CP5)
    await page.clock.install();
    await page
      .getByRole('group', { name: 'Stela Material & Glyph Settings' })
      .locator('[data-material-tile="dark-stela"]')
      .click();
    await expect(page.locator('svg.mep-svg')).toHaveAttribute('style', /color: rgb\(242, 202, 80\)/);
    await expect(page.locator('svg.mep-svg rect').first()).toHaveAttribute('fill', 'rgba(29, 32, 38, 1)');
    await page.clock.runFor(300);
    expect(errors).toEqual([]);
  });

  /** The glyph colour (from the SVG's style) and the background fill of the rendered numeral */
  const renderedColours = (page: Page) =>
    page.locator('svg.mep-svg').evaluate((svg) => ({
      glyph: (svg as SVGSVGElement).style.color,
      background: svg.querySelector('rect')!.getAttribute('fill'),
    }));

  test('starts from a valid, opaque saved pair, and exports it', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('mayastack:backgroundColor', '{"r":10,"g":20,"b":30,"a":1}');
      localStorage.setItem('mayastack:glyphColor', '{"r":200,"g":100,"b":0,"a":1}');
    });
    await page.reload();

    // The initial 0 is shown: its numeral has both saved colours
    expect(await renderedColours(page)).toEqual({ glyph: 'rgb(200, 100, 0)', background: 'rgba(10, 20, 30, 1)' });
    const exported = (await exportFile(page, 'svg')).data.toString('utf-8');
    expect(exported).toContain('style="color: rgb(200, 100, 0);"');
    expect(exported).toContain('fill="rgba(10, 20, 30, 1)"');
    expect(await page.evaluate(() => [localStorage.getItem('mayastack:backgroundColor'), localStorage.getItem('mayastack:glyphColor')]))
      .toEqual(['{"r":10,"g":20,"b":30,"a":1}', '{"r":200,"g":100,"b":0,"a":1}']);
  });

  test('replaces a translucent or invalid saved pair with Limestone as a whole, removes it, and exports Limestone', async ({ page }) => {
    // A translucent background and an invalid glyph colour: neither is kept, nor mixed with a default
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', 'true');
      localStorage.setItem('mayastack:backgroundColor', '{"r":10,"g":20,"b":30,"a":0.5}');
      localStorage.setItem('mayastack:glyphColor', '{"r":300,"g":0,"b":0,"a":1}');
    });
    await page.reload();

    expect(await renderedColours(page)).toEqual({ glyph: 'rgb(20, 23, 29)', background: 'rgba(250, 248, 245, 1)' });
    // The replacement is reported in the settings panel, without blocking anything (UI-15 S2)
    const notice = page
      .getByRole('group', { name: 'Stela Material & Glyph Settings' })
      .getByRole('status')
      .filter({ hasText: 'Your saved colours couldn’t be used, so the Limestone material has been restored.' });
    await expect(notice).toBeVisible();
    const exported = (await exportFile(page, 'svg')).data.toString('utf-8');
    expect(exported).toContain('style="color: rgb(20, 23, 29);"');
    expect(exported).toContain('fill="rgba(250, 248, 245, 1)"');
    // Both saved entries are removed, so the next load starts from nothing saved
    const saved = () =>
      page.evaluate(() => [localStorage.getItem('mayastack:backgroundColor'), localStorage.getItem('mayastack:glyphColor')]);
    expect(await saved()).toEqual([null, null]);
    // Dismissed for the visit; then, with nothing saved, the next load is Limestone, the default,
    // without the notice
    await page.getByRole('button', { name: 'Dismiss notice' }).click();
    await expect(notice).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Stela Material & Glyph Settings' })).toBeFocused();
    await page.reload();
    expect(await saved()).toEqual([null, null]);
    expect(await renderedColours(page)).toEqual({ glyph: 'rgb(20, 23, 29)', background: 'rgba(250, 248, 245, 1)' });
    await expect(page.getByRole('status').filter({ hasText: 'Limestone material has been restored' })).toHaveCount(0);
  });

  test('fits the unsupported-material notice, with its Dismiss button, inside the settings panel on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', 'true');
      localStorage.setItem('mayastack:backgroundColor', 'x');
    });
    await page.reload();

    const panel = page.getByRole('group', { name: 'Stela Material & Glyph Settings' });
    const notice = panel.getByRole('status');
    const dismiss = panel.getByRole('button', { name: 'Dismiss notice' });
    await notice.scrollIntoViewIfNeeded();
    await expect(notice).toBeVisible();
    const [panelBox, noticeBox, dismissBox] = await Promise.all([panel.boundingBox(), notice.boundingBox(), dismiss.boundingBox()]);
    // The text wraps beside the button, and both stay within the panel
    for (const box of [noticeBox!, dismissBox!]) {
      expect(box.x).toBeGreaterThanOrEqual(panelBox!.x);
      expect(box.x + box.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width);
    }
    expect(noticeBox!.x + noticeBox!.width).toBeLessThanOrEqual(dismissBox!.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Dismissed with the keyboard, focus moving to the panel rather than being lost
    await dismiss.focus();
    await page.keyboard.press('Enter');
    await expect(notice).toHaveCount(0);
    await expect(panel).toBeFocused();
    // Shown with the shared focus ring, as keyboard focus
    expect(await panel.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
    // From the panel, Tab goes on to its first control: the material selector's checked preset,
    // Limestone after the recovery (UI-15 S3). Changed deliberately in UI-15 S7-CP2: the Material
    // hint's information button comes first
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('button', { name: 'About Material', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('radio', { name: 'Limestone', exact: true })).toBeFocused();
    await expect(panel.getByRole('radio', { name: 'Limestone', exact: true })).toBeChecked();
  });

  // Changed in UI-15 S5b CP4: the colours are applied in the Custom Material dialog, as the settings
  // panel's colour pickers are gone ("saves colours chosen with the picker once they settle, or at
  // once when the page is left"). Not yet run: CP5
  test('saves colours applied in the Custom Material dialog 300 ms later, or at once when the page is left', async ({ page }) => {
    // Paused, timers stand still until the test moves them, so only leaving the page can save a
    // waiting colour
    await page.clock.install();
    await page.reload();
    await showNumber(page, '123');
    await page.clock.pauseAt(Date.now() + 1000);
    const saved = () =>
      page.evaluate(() => [localStorage.getItem('mayastack:backgroundColor'), localStorage.getItem('mayastack:glyphColor')]);

    // The background colour, over Limestone's glyph: saved 300 ms after Apply, with the glyph
    // colour, as a pair
    await applyCustomColours(page, [['Background colour', '#D9E4F0']]);
    await page.clock.runFor(299);
    expect(await saved()).toEqual([null, null]);
    await page.clock.runFor(1);
    const [background, glyph] = await saved();
    expect(background).toBe('{"r":217,"g":228,"b":240,"a":1}');
    expect(glyph).toBe('{"r":20,"g":23,"b":29,"a":1}');

    // The glyph colour (dark red): left waiting, then saved with the background by the reload
    await applyCustomColours(page, [['Glyph colour', '#5A1E14']]);
    expect(await saved()).toEqual([background, glyph]);
    const chosen = await renderedColours(page);
    expect(chosen).toEqual({ glyph: 'rgb(90, 30, 20)', background: 'rgba(217, 228, 240, 1)' });

    await page.reload();
    const [restoredBackground, restoredGlyph] = await saved();
    expect(restoredBackground).toBe(background);
    expect(restoredGlyph).toBe('{"r":90,"g":30,"b":20,"a":1}');
    expect(await renderedColours(page)).toEqual(chosen);
    // The export uses the restored colours
    const exported = (await exportFile(page, 'svg')).data.toString('utf-8');
    expect(exported).toContain(`fill="${chosen.background}"`);
    expect(exported).toContain(`style="color: ${chosen.glyph};"`);
  });
});

test.describe('material selector (UI-15 S3)', () => {
  const settingsPanel = (page: Page) => page.getByRole('group', { name: 'Stela Material & Glyph Settings' });
  const materialGroup = (page: Page) => settingsPanel(page).getByRole('group', { name: 'Material' });
  const preset = (page: Page, name: string) => materialGroup(page).getByRole('radio', { name, exact: true });
  // A tile is the preset's label: users click it, as the radio itself is visually hidden
  const tileFor = (page: Page, id: string) => materialGroup(page).locator(`[data-material-tile="${id}"]`);
  const customTile = (page: Page) => tileFor(page, 'custom');
  const checkedPresets = (page: Page) =>
    materialGroup(page).getByRole('radio').evaluateAll((radios) =>
      radios.filter((radio) => (radio as HTMLInputElement).checked).map((radio) => (radio as HTMLInputElement).value)
    );
  const renderedColours = (page: Page) =>
    page.locator('svg.mep-svg').evaluate((svg) => ({
      glyph: (svg as SVGSVGElement).style.color,
      background: svg.querySelector('rect')!.getAttribute('fill'),
    }));
  const saved = (page: Page) =>
    page.evaluate(() => [localStorage.getItem('mayastack:backgroundColor'), localStorage.getItem('mayastack:glyphColor')]);
  const LIMESTONE_COLOURS = { glyph: 'rgb(20, 23, 29)', background: 'rgba(250, 248, 245, 1)' };
  const DARK_STELA_COLOURS = { glyph: 'rgb(242, 202, 80)', background: 'rgba(29, 32, 38, 1)' };
  const DARK_STELA_SAVED = ['{"r":29,"g":32,"b":38,"a":1}', '{"r":242,"g":202,"b":80,"a":1}'];

  async function chooseTheme(page: Page, name: 'Light' | 'Dark') {
    await page.getByRole('button', { name: /^Theme selector/ }).click();
    await page.getByRole('menuitem', { name }).click();
    await expect(page.locator('html')).toHaveClass(name === 'Dark' ? /\bdark\b/ : /\blight\b/);
  }

  // Changed deliberately in UI-15 S5b (CP1): Custom is now a button, the next Tab stop after the group
  test('moves between the presets with the arrow keys, applying each, and Tab moves on to the Custom button', async ({ page }) => {
    await expect(preset(page, 'Limestone')).toBeChecked();
    expect(await renderedColours(page)).toEqual(LIMESTONE_COLOURS);

    // Tab enters the group at the checked preset, shown with the shared focus outline on its tile.
    // Changed deliberately in UI-15 S7-CP2: after the Material hint's information button
    await settingsPanel(page).focus();
    await page.keyboard.press('Tab');
    await expect(materialGroup(page).getByRole('button', { name: 'About Material', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(preset(page, 'Limestone')).toBeFocused();
    const limestoneTile = materialGroup(page).locator('[data-material-tile="limestone"]');
    expect(await limestoneTile.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');

    // An arrow key selects the next preset and applies both its colours at once
    await page.keyboard.press('ArrowRight');
    await expect(preset(page, 'Dark Stela')).toBeFocused();
    await expect(preset(page, 'Dark Stela')).toBeChecked();
    await expect.poll(() => renderedColours(page)).toEqual(DARK_STELA_COLOURS);
    // The focus outline follows focus, separate from the selection's ring
    expect(await limestoneTile.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
    await expect(customTile(page)).not.toHaveAttribute('data-material-current');

    // Past the last preset the arrows wrap to the first, never reaching Custom
    for (const value of ['obsidian-basalt', 'weathered-limestone', 'limestone']) {
      await page.keyboard.press('ArrowRight');
      expect(await checkedPresets(page)).toEqual([value]);
    }
    await page.keyboard.press('ArrowLeft');
    expect(await checkedPresets(page)).toEqual(['weathered-limestone']);
    await expect(customTile(page)).not.toHaveAttribute('data-material-current');

    // Tab leaves the group for the Custom button, without opening it
    await page.keyboard.press('Tab');
    await expect(settingsPanel(page).getByRole('button', { name: 'Custom', exact: true })).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // And on to Show Grid (changed in UI-15 S5b CP4: the colour pickers that came between are
    // gone; not yet run: CP5)
    await page.keyboard.press('Tab');
    await expect(settingsPanel(page).getByRole('switch', { name: 'Show Grid:' })).toBeFocused();
  });

  test('saves the chosen preset in the existing format and keeps it selected after a reload', async ({ page }) => {
    await tileFor(page, 'dark-stela').click();
    await expect(preset(page, 'Dark Stela')).toBeChecked();
    await expect.poll(() => saved(page)).toEqual(DARK_STELA_SAVED);
    await page.reload();
    await expect(preset(page, 'Dark Stela')).toBeChecked();
    expect(await renderedColours(page)).toEqual(DARK_STELA_COLOURS);
  });

  // Changed in UI-15 S5b CP4: the pair is changed in the Custom Material dialog, as the colour
  // pickers are gone ("shows Custom, with no preset checked, once a colour picker changes the
  // pair"). Not yet run: CP5
  test('shows Custom, with no preset checked, once the Custom Material dialog applies a pair that matches no preset', async ({ page }) => {
    await applyCustomColours(page, [['Background colour', '#D9E4F0']]);
    expect(await renderedColours(page)).toEqual({ glyph: LIMESTONE_COLOURS.glyph, background: 'rgba(217, 228, 240, 1)' });

    expect(await checkedPresets(page)).toEqual([]);
    await expect(customTile(page)).toHaveAttribute('data-material-current', 'true');
    await expect(customTile(page).locator('[data-material-check]')).toBeVisible();
    await expect(customTile(page)).toContainText('Custom (current material)');
    // Choosing a preset again replaces the custom pair
    await tileFor(page, 'limestone').click();
    await expect(preset(page, 'Limestone')).toBeChecked();
    await expect(customTile(page)).not.toHaveAttribute('data-material-current');
    expect(await renderedColours(page)).toEqual(LIMESTONE_COLOURS);
  });

  test('keeps the material, its colours and its saved values when the theme changes', async ({ page }) => {
    await tileFor(page, 'dark-stela').click();
    await expect.poll(() => saved(page)).toEqual(DARK_STELA_SAVED);

    for (const theme of ['Dark', 'Light', 'Dark'] as const) {
      await chooseTheme(page, theme);
      await expect(preset(page, 'Dark Stela')).toBeChecked();
      expect(await renderedColours(page)).toEqual(DARK_STELA_COLOURS);
      expect(await saved(page)).toEqual(DARK_STELA_SAVED);
    }
    // The tiles show the materials' own colours, the same in both themes
    const swatch = materialGroup(page).locator('[data-material-tile="dark-stela"] [data-material-swatch]');
    const darkImage = await swatch.evaluate((el) => getComputedStyle(el).backgroundImage);
    await chooseTheme(page, 'Light');
    expect(await swatch.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe(darkImage);
    expect(darkImage).toContain('rgb(242, 202, 80)');
    expect(darkImage).toContain('rgb(29, 32, 38)');
  });

  test('fits all five tiles inside the settings panel at 320 px, without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await materialGroup(page).scrollIntoViewIfNeeded();
    const panelBox = (await settingsPanel(page).boundingBox())!;
    const tiles = materialGroup(page).locator('[data-material-tile]');
    await expect(tiles).toHaveCount(5);
    for (const tile of await tiles.all()) {
      await expect(tile).toBeVisible();
      const box = (await tile.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(panelBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(panelBox.x + panelBox.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  for (const theme of ['Light', 'Dark'] as const) {
    test(`shows a preset's exact colours in a tooltip on hover, in inverse colours, in the ${theme} theme`, async ({ page }) => {
      await chooseTheme(page, theme);
      const tooltip = page.getByRole('tooltip');
      await tileFor(page, 'obsidian-basalt').hover();
      await expect(tooltip).toHaveText('Glyphs: #E8DFD1 Background: #090B0E');
      // Two labelled lines, the first above the second: Glyphs, then Background, as in the tile
      const lines = tooltip.locator('[data-material-colour]');
      await expect(lines).toHaveText(['Glyphs: #E8DFD1', 'Background: #090B0E']);
      expect((await lines.nth(0).boundingBox())!.y).toBeLessThan((await lines.nth(1).boundingBox())!.y);
      // Each line starts with a small rounded square of its colour, outlined, hidden from
      // assistive technology, before its text, both lines' swatches in one column
      const swatches = await lines.evaluateAll((els) =>
        els.map((line) => {
          const swatch = line.querySelector<HTMLElement>('[data-material-colour-swatch]')!;
          const s = getComputedStyle(swatch);
          const box = swatch.getBoundingClientRect();
          const text = document.createRange();
          text.selectNodeContents(line);
          text.setStartAfter(swatch);
          return {
            first: line.firstElementChild === swatch,
            hidden: swatch.getAttribute('aria-hidden'),
            colour: s.backgroundColor,
            radius: s.borderTopLeftRadius,
            border: [s.borderTopWidth, s.borderTopStyle],
            size: [box.width, box.height],
            left: box.left,
            gap: text.getBoundingClientRect().left - box.right,
            centred: Math.abs(box.top + box.height / 2 - (line.getBoundingClientRect().top + line.getBoundingClientRect().height / 2)),
          };
        })
      );
      expect(swatches.map((s) => s.colour)).toEqual(['rgb(232, 223, 209)', 'rgb(9, 11, 14)']);
      for (const s of swatches) {
        expect(s.first).toBe(true);
        expect(s.hidden).toBe('true');
        expect(s.size).toEqual([10, 10]);
        expect(s.radius).toBe('2px');
        expect(s.border).toEqual(['1px', 'solid']);
        expect(s.gap).toBeCloseTo(6, 0);
        expect(s.centred).toBeLessThanOrEqual(1);
      }
      expect(swatches[0].left).toBe(swatches[1].left);
      // Above the tile
      expect((await tooltip.boundingBox())!.y + (await tooltip.boundingBox())!.height).toBeLessThanOrEqual(
        (await tileFor(page, 'obsidian-basalt').boundingBox())!.y
      );
      // Inverse colours, legible in either theme
      const colours = await tooltip.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
      expect(colours[0]).not.toBe(colours[1]);
      // Hovering shows, it does not select
      expect(await checkedPresets(page)).toEqual(['limestone']);

      await tileFor(page, 'dark-stela').hover();
      await expect(tooltip).toHaveText('Glyphs: #F2CA50 Background: #1D2026');
      // Clicking through the tooltip's neighbourhood still selects: it never takes the pointer
      await tileFor(page, 'dark-stela').click();
      await expect(preset(page, 'Dark Stela')).toBeChecked();

      await page.mouse.move(0, 0);
      await expect(tooltip).toHaveCount(0);
      // Changed deliberately in UI-15 S5b (CP3c): the Custom tile has its own. While a preset is
      // current, it invites a custom material (not yet run: CP5)
      await customTile(page).hover();
      await expect(tooltip).toHaveText('Create your own stela colours');
    });
  }

  test('shows the focused preset’s colours on keyboard focus, follows the arrow keys, and closes with Escape', async ({ page }) => {
    // Changed deliberately in UI-15 S7-CP2: the tooltip shown, excluding one closing. Tab now
    // passes the Material hint's button first; as the preset's tooltip opens, the coordinator hides
    // that hint at once (`visibility: hidden`, never painted beside it), but react-tooltip keeps its
    // element, with its closing class, until its fade's end unmounts it
    const tooltip = page.locator('[role="tooltip"]:not(.react-tooltip__closing)');
    // Tab follows the previous focus at once: the tooltip still opens (react-tooltip's own focus
    // handling dropped a focus change within 50 ms of the previous one). Changed deliberately in
    // UI-15 S7-CP2: the Material hint's information button comes first, its hint shown, then
    // replaced by the preset's colours
    await settingsPanel(page).focus();
    await page.keyboard.press('Tab');
    await expect(materialGroup(page).getByRole('button', { name: 'About Material', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(preset(page, 'Limestone')).toBeFocused();
    await expect(tooltip).toHaveText('Glyphs: #14171D Background: #FAF8F5');
    // The radio is described by the same colours, whether or not the tooltip is open
    await expect(preset(page, 'Limestone')).toHaveAccessibleDescription('Glyphs: #14171D Background: #FAF8F5');
    await expect(preset(page, 'Limestone')).toHaveAccessibleName('Limestone');

    // The arrow keys still move and select, and the tooltip follows focus
    await page.keyboard.press('ArrowRight');
    await expect(preset(page, 'Dark Stela')).toBeFocused();
    await expect(preset(page, 'Dark Stela')).toBeChecked();
    await expect(tooltip).toHaveText('Glyphs: #F2CA50 Background: #1D2026');
    // The focus outline is still on the focused tile
    expect(await tileFor(page, 'dark-stela').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');

    // Escape closes the tooltip only: focus and the selection stay, and the arrows still work
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await expect(preset(page, 'Dark Stela')).toBeFocused();
    await expect(preset(page, 'Dark Stela')).toHaveAccessibleDescription('Glyphs: #F2CA50 Background: #1D2026');
    await page.keyboard.press('ArrowRight');
    await expect(preset(page, 'Obsidian Basalt')).toBeChecked();
    await expect(tooltip).toHaveText('Glyphs: #E8DFD1 Background: #090B0E');

    // Keys pressed in quick succession: the tooltip shows the preset finally focused, never an
    // earlier one (react-tooltip's own listeners dropped changes within 50 ms of each other)
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(preset(page, 'Dark Stela')).toBeFocused();
    await expect(tooltip).toHaveText('Glyphs: #F2CA50 Background: #1D2026');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(preset(page, 'Weathered Limestone')).toBeFocused();
    await expect(tooltip).toHaveText('Glyphs: #101319 Background: #C7BC9F');

    // Tab leaves the group for the Custom button (UI-15 S5b); the shared tooltip follows focus
    // to it, inviting a custom material while a preset is current (CP3c)
    await page.keyboard.press('Tab');
    await expect(settingsPanel(page).getByRole('button', { name: 'Custom', exact: true })).toBeFocused();
    await expect(tooltip).toHaveText('Create your own stela colours');

    // Escape also dismisses the Custom tile's tooltip.
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
  });

  test('keeps every preset’s tooltip inside the screen at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await materialGroup(page).scrollIntoViewIfNeeded();
    const tooltip = page.getByRole('tooltip');
    for (const [id, text] of [
      ['limestone', 'Glyphs: #14171D Background: #FAF8F5'],
      ['dark-stela', 'Glyphs: #F2CA50 Background: #1D2026'],
      ['obsidian-basalt', 'Glyphs: #E8DFD1 Background: #090B0E'],
      ['weathered-limestone', 'Glyphs: #101319 Background: #C7BC9F'],
    ] as const) {
      await tileFor(page, id).hover();
      await expect(tooltip).toHaveText(text);
      // Wait for it to be placed, then check it lies fully on screen
      await expect.poll(async () => {
        const box = (await tooltip.boundingBox())!;
        return box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 640;
      }, id).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('keeps the selection perceivable in forced-colours mode', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await tileFor(page, 'dark-stela').click();
    const tile = (id: string) => materialGroup(page).locator(`[data-material-tile="${id}"]`);
    const border = (id: string) => tile(id).evaluate((el) => getComputedStyle(el).borderTopColor);

    // The selected tile's border takes the system highlight, unlike the others; its check stays
    expect(await border('dark-stela')).not.toBe(await border('limestone'));
    expect(await border('dark-stela')).not.toBe(await border('custom'));
    await expect(tile('dark-stela').locator('[data-material-check]')).toBeVisible();
    await expect(tile('limestone').locator('[data-material-check]')).toHaveCount(0);
    // The swatches keep the materials' own colours
    expect(await tile('dark-stela').locator('[data-material-swatch]').evaluate((el) => getComputedStyle(el).backgroundImage))
      .toContain('rgb(242, 202, 80)');
    // Keyboard focus still shows its outline
    await preset(page, 'Dark Stela').focus();
    await page.keyboard.press('ArrowRight');
    expect(await tile('obsidian-basalt').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  });
});

test.describe('settings hint tooltips (UI-15 S7-CP2)', () => {
  const MATERIAL_HINT =
    'The glyph and background colours of the stela, in the viewer and in SVG and PNG exports. Choose a preset, or Custom to pick your own.';
  const SWITCH_HINTS = [
    ['Show Grid:', 'Draws a grid behind the numeral, in the viewer and in SVG and PNG exports.'],
    ['Show Place Tier Guides:', 'Shades a card behind each place tier of the numeral.'],
    ['Show Dividing Hairlines:', 'Draws a thin line between neighbouring place tiers.'],
    // Changed deliberately in UI-15's S7 follow-up: the narrow-width note, moved from the Viewer guides paragraph
    [
      'Show Tier Annotations:',
      "Shows each tier's power of 20 and, in Number mode, its digit. On narrow viewer widths, tier annotations are hidden.",
    ],
  ] as const;
  const settingsPanel = (page: Page) => page.getByRole('group', { name: 'Stela Material & Glyph Settings' });
  const materialGroup = (page: Page) => settingsPanel(page).getByRole('group', { name: 'Material', exact: true });
  const aboutMaterial = (page: Page) => settingsPanel(page).getByRole('button', { name: 'About Material', exact: true });
  const toggle = (page: Page, name: string) => settingsPanel(page).getByRole('switch', { name, exact: true });
  const labelOf = (page: Page, name: string) => settingsPanel(page).locator('label', { hasText: name });
  const preset = (page: Page, name: string) => materialGroup(page).getByRole('radio', { name, exact: true });
  const customTile = (page: Page) => materialGroup(page).locator('[data-material-tile="custom"]');
  /**
   * The tooltip shown: neither closing (`react-tooltip__closing`, react-tooltip's 150 ms fade-out,
   * after which it is removed) nor dismissed (hidden at once, `invisible`, UI-15 S7-CP2 corrections)
   */
  const shownTooltip = (page: Page) => page.locator('[role="tooltip"]:not(.react-tooltip__closing):not(.invisible)');

  test('names the Material group "Material" alone, and its button "About Material", described by the hint', async ({ page }) => {
    await expect(materialGroup(page)).toHaveCount(1);
    await expect(materialGroup(page)).toHaveAccessibleName('Material');
    await expect(aboutMaterial(page)).toHaveAccessibleName('About Material');
    await expect(aboutMaterial(page)).toHaveAccessibleDescription(MATERIAL_HINT);
    for (const [name, hint] of SWITCH_HINTS) {
      await expect(toggle(page, name)).toHaveAccessibleName(name);
      await expect(toggle(page, name)).toHaveAccessibleDescription(hint);
    }

    // While the hint is shown, the button's description is still its own, once: react-tooltip
    // describes only the icon it is placed on, which is hidden from assistive technology
    await aboutMaterial(page).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const tooltip = shownTooltip(page);
    await expect(tooltip).toHaveText(MATERIAL_HINT);
    await expect(aboutMaterial(page)).toHaveAccessibleDescription(MATERIAL_HINT);
    const tooltipId = await tooltip.getAttribute('id');
    const referrers = await page.evaluate(
      (id) => [...document.querySelectorAll(`[aria-describedby~="${id}"]`)].map((el) => ({
        hidden: el.closest('[aria-hidden="true"]') !== null,
        insideButton: el.closest('[data-material-hint-button]') !== null,
      })),
      tooltipId
    );
    expect(referrers).toEqual([{ hidden: true, insideButton: true }]);
  });

  test('gives the About Material button a target of at least 24 × 24 px, without changing the legend’s height', async ({ page }) => {
    for (const width of [320, 375, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await aboutMaterial(page).scrollIntoViewIfNeeded();
      const box = (await aboutMaterial(page).boundingBox())!;
      expect(box.width, `${width}px`).toBeGreaterThanOrEqual(24);
      expect(box.height, `${width}px`).toBeGreaterThanOrEqual(24);
      // Not overlapping the label before it
      const label = (await materialGroup(page).getByText('Material', { exact: true }).boundingBox())!;
      expect(box.x, `${width}px`).toBeGreaterThanOrEqual(label.x + label.width - 0.5);
      // The legend keeps the line height of its small text
      const legendHeight = await materialGroup(page).locator('legend').evaluate((el) => el.getBoundingClientRect().height);
      expect(legendHeight, `${width}px`).toBeLessThanOrEqual(20.5);
    }
  });

  test('shows each hint on keyboard focus, with Escape closing it only; the Material button shows it on Enter and Space too', async ({ page }) => {
    const tooltip = shownTooltip(page);
    await settingsPanel(page).focus();
    await page.keyboard.press('Tab');
    await expect(aboutMaterial(page)).toBeFocused();
    await expect(tooltip).toHaveText(MATERIAL_HINT);
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await expect(aboutMaterial(page)).toBeFocused();
    // Activation shows it, and again shows it rather than closing it
    await page.keyboard.press('Enter');
    await expect(tooltip).toHaveText(MATERIAL_HINT);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    await expect(tooltip).toHaveText(MATERIAL_HINT);
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(tooltip).toHaveText(MATERIAL_HINT);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    for (const [name, hint] of SWITCH_HINTS) {
      await toggle(page, name).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(toggle(page, name)).toBeFocused();
      await expect(tooltip, name).toHaveText(hint);
      await expect(tooltip).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(tooltip, name).toHaveCount(0);
      await expect(toggle(page, name)).toBeFocused();
      await expect(toggle(page, name)).toHaveAttribute('aria-checked', 'false');
    }
  });

  test('shows a hint on hovering a switch’s label or icon, never the switch, and none on a mouse click', async ({ page }) => {
    const tooltip = shownTooltip(page);
    const [name, hint] = SWITCH_HINTS[0];
    await toggle(page, name).hover();
    await page.waitForTimeout(200);
    await expect(tooltip).toHaveCount(0);
    await labelOf(page, name).hover();
    await expect(tooltip).toHaveText(hint);
    await toggle(page, name).hover();
    await expect(tooltip).toHaveCount(0);
    await toggle(page, name).locator('xpath=..').locator('[data-hint-icon]').hover();
    await expect(tooltip).toHaveText(hint);
    await page.mouse.move(0, 0);
    await expect(tooltip).toHaveCount(0);
    // A click on the switch (not keyboard focus) shows no hint
    await toggle(page, name).click();
    await page.waitForTimeout(200);
    await expect(tooltip).toHaveCount(0);
    await toggle(page, name).click();
  });

  test('shows one tooltip at a time between the presets and the hints, never restoring the one displaced', async ({ page }) => {
    const tooltip = shownTooltip(page);
    // A focused preset, then a hovered hint
    await preset(page, 'Limestone').focus();
    await page.keyboard.press('ArrowRight');
    await expect(preset(page, 'Dark Stela')).toBeFocused();
    await expect(tooltip).toHaveText('Glyphs: #F2CA50 Background: #1D2026');
    await labelOf(page, 'Show Grid:').hover();
    await expect(tooltip).toHaveText(SWITCH_HINTS[0][1]);
    // The preset's is removed once faded out, not merely hidden
    await expect(page.getByRole('tooltip')).toHaveCount(1);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    await expect(tooltip).toHaveCount(0);
    await expect(preset(page, 'Dark Stela')).toBeFocused();

    // A focused switch's hint, then a hovered preset
    await toggle(page, 'Show Place Tier Guides:').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(tooltip).toHaveText(SWITCH_HINTS[1][1]);
    await materialGroup(page).locator('[data-material-tile="obsidian-basalt"]').hover();
    await expect(tooltip).toHaveText('Glyphs: #E8DFD1 Background: #090B0E');
    await expect(page.getByRole('tooltip')).toHaveCount(1);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    await expect(tooltip).toHaveCount(0);
  });

  test('closes a hint left open as Custom opens from the keyboard, so the first Escape closes the dialog', async ({ page }) => {
    const tooltip = shownTooltip(page);
    // Custom has keyboard focus, then the pointer rests on a hint area
    await preset(page, 'Limestone').focus();
    await page.keyboard.press('Tab');
    await expect(customTile(page)).toBeFocused();
    await expect(tooltip).toHaveText('Create your own stela colours');
    await labelOf(page, 'Show Grid:').hover();
    await expect(tooltip).toHaveText(SWITCH_HINTS[0][1]);

    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(tooltip).toHaveCount(0);
    // The first Escape closes the dialog, focus returning to Custom
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(customTile(page)).toBeFocused();
    // No tooltip comes back, while the pointer stays still
    await page.waitForTimeout(300);
    await expect(tooltip).toHaveCount(0);
  });

  for (const width of [320, 375]) {
    test(`keeps every hint inside the screen at ${width} px, with the switch rows fitting the panel`, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      const tooltip = shownTooltip(page);
      const onScreen = async () => {
        const box = (await tooltip.boundingBox())!;
        return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 640;
      };
      await aboutMaterial(page).scrollIntoViewIfNeeded();
      await aboutMaterial(page).hover();
      await expect(tooltip).toHaveText(MATERIAL_HINT);
      await expect.poll(onScreen, 'Material').toBe(true);
      const panelBox = (await settingsPanel(page).boundingBox())!;
      for (const [name, hint] of SWITCH_HINTS) {
        await labelOf(page, name).scrollIntoViewIfNeeded();
        await labelOf(page, name).hover();
        await expect(tooltip).toHaveText(hint);
        await expect.poll(onScreen, name).toBe(true);
        // The label, its icon and the switch stay within the panel
        for (const box of [
          (await labelOf(page, name).boundingBox())!,
          (await toggle(page, name).locator('xpath=..').locator('[data-hint-icon]').boundingBox())!,
          (await toggle(page, name).boundingBox())!,
        ]) {
          expect(box.x, name).toBeGreaterThanOrEqual(panelBox.x);
          expect(box.x + box.width, name).toBeLessThanOrEqual(panelBox.x + panelBox.width);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});

/*
 * UI-15 S7-CP2 corrections, in Chromium: a dismissed tooltip hidden at once; hover suppressed after
 * the Custom dialog for a pointer that has not moved; react-tooltip's lost reopen recovered; the
 * placement above or below, never beside, clear of the control's focus ring; forced colours.
 */
test.describe('settings and preset tooltips: corrections (UI-15 S7-CP2 corrections)', () => {
  const GRID_HINT = 'Draws a grid behind the numeral, in the viewer and in SVG and PNG exports.';
  const GUIDES_HINT = 'Shades a card behind each place tier of the numeral.';
  const INVITATION = 'Create your own stela colours';
  const SWITCHES = ['Show Grid:', 'Show Place Tier Guides:', 'Show Dividing Hairlines:', 'Show Tier Annotations:'] as const;
  const PRESETS = ['Limestone', 'Dark Stela', 'Obsidian Basalt', 'Weathered Limestone'] as const;
  const settingsPanel = (page: Page) => page.getByRole('group', { name: 'Stela Material & Glyph Settings' });
  const materialGroup = (page: Page) => settingsPanel(page).getByRole('group', { name: 'Material', exact: true });
  const aboutMaterial = (page: Page) => settingsPanel(page).getByRole('button', { name: 'About Material', exact: true });
  const toggle = (page: Page, name: string) => settingsPanel(page).getByRole('switch', { name, exact: true });
  const labelOf = (page: Page, name: string) => settingsPanel(page).locator('label', { hasText: name });
  const preset = (page: Page, name: string) => materialGroup(page).getByRole('radio', { name, exact: true });
  const tileOf = (page: Page, name: string) => preset(page, name).locator('xpath=ancestor::label[1]');
  const customTile = (page: Page) => materialGroup(page).locator('[data-material-tile="custom"]');
  /** Painted: rendered, visible and not fully transparent, whether shown or fading out */
  const paintedTexts = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role="tooltip"]')]
        .filter((tooltip) => {
          const style = getComputedStyle(tooltip);
          return style.visibility === 'visible' && parseFloat(style.opacity) > 0;
        })
        .map((tooltip) => tooltip.textContent)
    );
  /** Waits until exactly this tooltip is painted, at its full opacity */
  const expectShownAlone = (page: Page, text: string) =>
    expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll('[role="tooltip"]')]
            .filter((tooltip) => getComputedStyle(tooltip).visibility === 'visible' && parseFloat(getComputedStyle(tooltip).opacity) > 0)
            .map((tooltip) => `${tooltip.textContent}@${getComputedStyle(tooltip).opacity}`)
        )
      )
      .toEqual([expect.stringMatching(new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}@(0\\.9|1)$`))]);
  /** Keyboard use first, so a script's focus is shown (`:focus-visible`), as Chromium decides it */
  const useKeyboard = async (page: Page) => {
    await settingsPanel(page).focus();
    await page.keyboard.press('Tab');
  };

  /** Records, every frame, the tooltips painted and whether a dialog is open, until stopped */
  async function startFrameSampler(page: Page) {
    await page.evaluate(() => {
      const frames: { painted: string[]; dialog: boolean }[] = [];
      let running = true;
      const tick = () => {
        if (!running) return;
        frames.push({
          painted: [...document.querySelectorAll('[role="tooltip"]')]
            .filter((tooltip) => getComputedStyle(tooltip).visibility === 'visible' && parseFloat(getComputedStyle(tooltip).opacity) > 0)
            .map((tooltip) => tooltip.textContent ?? ''),
          dialog: document.querySelector('dialog[open]') !== null,
        });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      (window as unknown as { stopSampler: () => typeof frames }).stopSampler = () => {
        running = false;
        return frames;
      };
    });
  }
  const stopFrameSampler = (page: Page) =>
    page.evaluate(() => (window as unknown as { stopSampler: () => { painted: string[]; dialog: boolean }[] }).stopSampler());

  /** The most tooltip nodes in Chromium's accessibility tree, read repeatedly for `ms` */
  async function mostAccessibleTooltips(page: Page, ms: number) {
    const cdp = await page.context().newCDPSession(page);
    let most = 0;
    let reads = 0;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: { ignored: boolean; role?: { value: string } }[] };
      most = Math.max(most, nodes.filter((node) => !node.ignored && node.role?.value === 'tooltip').length);
      reads++;
    }
    await cdp.detach();
    return { most, reads };
  }

  const OWNERSHIP_CASES: { name: string; first: (page: Page) => Promise<void>; second: (page: Page) => Promise<void> }[] = [
    {
      name: 'a focused preset, then a hovered hint',
      first: async (page) => {
        await preset(page, 'Dark Stela').focus();
        await expectShownAlone(page, 'Glyphs: #F2CA50 Background: #1D2026');
      },
      second: (page) => labelOf(page, 'Show Grid:').hover(),
    },
    {
      name: 'a focused switch, then a hovered preset',
      first: async (page) => {
        await toggle(page, 'Show Place Tier Guides:').focus();
        await expectShownAlone(page, GUIDES_HINT);
      },
      second: (page) => tileOf(page, 'Obsidian Basalt').hover(),
    },
    {
      name: 'Tab from About Material to a preset',
      first: async (page) => {
        await aboutMaterial(page).focus();
        await expectShownAlone(page, 'The glyph and background colours of the stela, in the viewer and in SVG and PNG exports. Choose a preset, or Custom to pick your own.');
      },
      second: (page) => page.keyboard.press('Tab'),
    },
  ];

  for (const { name, first, second } of OWNERSHIP_CASES) {
    test(`never paints or exposes two tooltips at once: ${name}`, async ({ page }) => {
      await useKeyboard(page);
      await first(page);
      await startFrameSampler(page);
      const [, tree] = await Promise.all([second(page), mostAccessibleTooltips(page, 400)]);
      await page.waitForTimeout(100);
      const frames = await stopFrameSampler(page);
      expect(frames.length).toBeGreaterThan(10);
      for (const frame of frames) expect(frame.painted.length, JSON.stringify(frame)).toBeLessThanOrEqual(1);
      expect(tree.most).toBeLessThanOrEqual(1);
      // The newer tooltip is shown in the end
      expect(frames.at(-1)!.painted).toHaveLength(1);
    });
  }

  test('paints and exposes no tooltip once the Custom dialog opens', async ({ page }) => {
    await useKeyboard(page);
    await customTile(page).focus();
    await expectShownAlone(page, INVITATION);
    await labelOf(page, 'Show Grid:').hover();
    await expectShownAlone(page, GRID_HINT);
    await startFrameSampler(page);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    const tree = await mostAccessibleTooltips(page, 300);
    const frames = await stopFrameSampler(page);
    const withDialog = frames.filter((frame) => frame.dialog);
    expect(withDialog.length).toBeGreaterThan(5);
    for (const frame of withDialog) expect(frame.painted, JSON.stringify(frame)).toEqual([]);
    expect(tree.most).toBe(0);
  });

  const ORDINARY_CLOSES: { name: string; open: (page: Page) => Promise<void>; close: (page: Page) => Promise<void> }[] = [
    {
      name: 'Escape',
      open: (page) => toggle(page, 'Show Grid:').focus(),
      close: (page) => page.keyboard.press('Escape'),
    },
    {
      name: 'blur',
      open: (page) => toggle(page, 'Show Grid:').focus(),
      close: (page) => toggle(page, 'Show Grid:').blur(),
    },
    {
      name: 'pointer leave',
      open: async (page) => {
        // Nothing focused, so leaving closes the hint rather than showing a focused one
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await labelOf(page, 'Show Grid:').hover();
      },
      close: (page) => page.mouse.move(1, 1),
    },
  ];

  for (const { name, open, close } of ORDINARY_CLOSES) {
    test(`keeps the fade-out for an ordinary close: ${name}`, async ({ page }) => {
      await useKeyboard(page);
      await open(page);
      await expect.poll(() => paintedTexts(page)).toHaveLength(1);
      await page.waitForTimeout(200);
      // Sampling every frame from before the close
      await page.evaluate(() => {
        const seen: number[] = [];
        let running = true;
        const tick = () => {
          if (!running) return;
          for (const tooltip of document.querySelectorAll('[role="tooltip"].react-tooltip__closing')) {
            if (getComputedStyle(tooltip).visibility === 'visible') seen.push(parseFloat(getComputedStyle(tooltip).opacity));
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        (window as unknown as { stopFade: () => number[] }).stopFade = () => {
          running = false;
          return seen;
        };
      });
      await close(page);
      await page.waitForTimeout(400);
      const seen = await page.evaluate(() => (window as unknown as { stopFade: () => number[] }).stopFade());
      // Visible, fading, between full and none
      expect(seen.some((opacity) => opacity > 0.05 && opacity < 0.85)).toBe(true);
    });
  }

  test('keeps the presets’ tooltip moving between tiles as before: never hidden, ending on the hovered tile', async ({ page }) => {
    await tileOf(page, 'Limestone').hover();
    await expectShownAlone(page, 'Glyphs: #14171D Background: #FAF8F5');
    await startFrameSampler(page);
    const hidden = page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          let seen = false;
          const start = performance.now();
          const tick = () => {
            if (document.querySelector('[role="tooltip"].invisible')) seen = true;
            if (performance.now() - start < 400) requestAnimationFrame(tick);
            else resolve(seen);
          };
          requestAnimationFrame(tick);
        })
    );
    await tileOf(page, 'Dark Stela').hover();
    expect(await hidden).toBe(false);
    const frames = await stopFrameSampler(page);
    for (const frame of frames) expect(frame.painted.length).toBeLessThanOrEqual(1);
    await expectShownAlone(page, 'Glyphs: #F2CA50 Background: #1D2026');
  });

  test('never loses a tooltip reopened 100–200 ms after Escape closed it: presets and settings hints', async ({ page }) => {
    test.setTimeout(120_000);
    await useKeyboard(page);
    const sweep = (pair: { first: string; second: string; expected: string }) =>
      page.evaluate(async ({ first, second, expected }) => {
        const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
        const painted = () =>
          [...document.querySelectorAll('[role="tooltip"]')].filter(
            (tooltip) => getComputedStyle(tooltip).visibility === 'visible' && parseFloat(getComputedStyle(tooltip).opacity) > 0.5
          );
        const lost: number[] = [];
        let trials = 0;
        for (let delay = 100; delay <= 200; delay += 4) {
          (document.querySelector(first) as HTMLElement).focus();
          await wait(300);
          document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          await wait(delay);
          (document.querySelector(second) as HTMLElement).focus();
          await wait(400);
          trials++;
          if (!painted().some((tooltip) => tooltip.textContent === expected)) lost.push(delay);
        }
        return { trials, lost };
      }, pair);
    const presets = await sweep({
      first: 'input[type="radio"][value="limestone"]',
      second: 'input[type="radio"][value="dark-stela"]',
      expected: 'Glyphs: #F2CA50 Background: #1D2026',
    });
    const switchIds = await Promise.all(['Show Grid:', 'Show Place Tier Guides:'].map((name) => toggle(page, name).getAttribute('id')));
    const hints = await sweep({ first: `[id="${switchIds[0]}"]`, second: `[id="${switchIds[1]}"]`, expected: GUIDES_HINT });
    expect(presets.lost).toEqual([]);
    expect(hints.lost).toEqual([]);
  });

  for (const width of [375, 1280]) {
    test.describe(`with the pointer still as the Custom dialog closes, at ${width} px`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
      });

      test('shows no hint for a pointer resting on a hint area, until it leaves and enters again', async ({ page }) => {
        await useKeyboard(page);
        await labelOf(page, 'Show Grid:').scrollIntoViewIfNeeded();
        await labelOf(page, 'Show Grid:').hover();
        await expectShownAlone(page, GRID_HINT);
        await customTile(page).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(customTile(page)).toBeFocused();
        await page.waitForTimeout(400);
        expect(await paintedTexts(page)).toEqual([]);
        // A real leave and enter
        await page.mouse.move(1, 1);
        await labelOf(page, 'Show Grid:').hover();
        await expectShownAlone(page, GRID_HINT);
      });

      test('shows no tooltip for a pointer resting on the Custom tile, until it leaves and enters again', async ({ page }) => {
        await customTile(page).scrollIntoViewIfNeeded();
        await customTile(page).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.waitForTimeout(400);
        expect(await paintedTexts(page)).toEqual([]);
        await page.mouse.move(1, 1);
        await customTile(page).hover();
        await expectShownAlone(page, INVITATION);
      });
    });
  }

  test('shows a hint at once on the first hover after the dialog, for a pointer moved away while it was open', async ({ page }) => {
    await useKeyboard(page);
    await labelOf(page, 'Show Grid:').hover();
    await expectShownAlone(page, GRID_HINT);
    await customTile(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.mouse.move(5, 5, { steps: 3 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await labelOf(page, 'Show Grid:').hover();
    await expectShownAlone(page, GRID_HINT);
  });

  /**
   * The shown tooltip, its arrow and the focused control's focus-ring box (the control grown by its
   * outline's offset and width: a preset's ring is on its tile), with the screen's size
   */
  const measureFocused = (page: Page) =>
    page.evaluate(() => {
      const box = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      const tooltip = [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')].find(
        (t) => getComputedStyle(t).visibility === 'visible' && t.classList.contains('react-tooltip__show')
      )!;
      const active = document.activeElement as HTMLElement;
      const ringElement = active.matches('input[type="radio"]') ? active.closest('label')! : active;
      const style = getComputedStyle(ringElement);
      const grow = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const r = ringElement.getBoundingClientRect();
      return {
        place: [...tooltip.classList].find((c) => c.startsWith('react-tooltip__place-'))!.replace('react-tooltip__place-', ''),
        tooltip: box(tooltip.getBoundingClientRect()),
        arrow: box(tooltip.querySelector('.react-tooltip-arrow')!.getBoundingClientRect()),
        ring: { left: r.left - grow, top: r.top - grow, right: r.right + grow, bottom: r.bottom + grow },
        outline: { style: style.outlineStyle, width: parseFloat(style.outlineWidth), focusVisible: active.matches(':focus-visible') },
        opacity: getComputedStyle(tooltip).opacity,
        border: { style: getComputedStyle(tooltip).borderTopStyle, width: parseFloat(getComputedStyle(tooltip).borderTopWidth) },
        colours: { background: getComputedStyle(tooltip).backgroundColor, text: getComputedStyle(tooltip).color },
        screen: { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth },
      };
    });
  type Box = { left: number; top: number; right: number; bottom: number };
  const intersects = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  /** The system colours in forced-colours mode, as a probe element computes them */
  const systemColours = (page: Page) =>
    page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'background: Canvas; color: CanvasText; position: fixed;';
      document.body.append(probe);
      const colours = { background: getComputedStyle(probe).backgroundColor, text: getComputedStyle(probe).color };
      probe.remove();
      return colours;
    });

  const MODES = [
    { name: 'light', colorScheme: 'light', forcedColors: 'none' },
    { name: 'dark', colorScheme: 'dark', forcedColors: 'none' },
    { name: 'forced colours', colorScheme: 'light', forcedColors: 'active' },
  ] as const;
  const SIZES = [
    { width: 320, height: 640 },
    { width: 375, height: 667 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ] as const;

  for (const mode of MODES) {
    for (const size of SIZES) {
      test(`keeps every panel and preset tooltip above or below its control, clear of its focus ring: ${size.width} px, ${mode.name}`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme: mode.colorScheme, forcedColors: mode.forcedColors });
        await page.setViewportSize(size);
        await page.goto('./');
        await useKeyboard(page);
        const system = mode.forcedColors === 'active' ? await systemColours(page) : null;
        const controls: [string, () => ReturnType<Page['locator']>][] = [
          ['About Material', () => aboutMaterial(page)],
          ...PRESETS.map((name): [string, () => ReturnType<Page['locator']>] => [name, () => preset(page, name)]),
          ['Custom', () => customTile(page)],
          ...SWITCHES.map((name): [string, () => ReturnType<Page['locator']>] => [name, () => toggle(page, name)]),
        ];
        for (const [name, control] of controls) {
          await control().focus();
          await expect.poll(() => page.evaluate(() =>
            [...document.querySelectorAll('[role="tooltip"].react-tooltip__show')].some((t) => getComputedStyle(t).visibility === 'visible' && ['0.9', '1'].includes(getComputedStyle(t).opacity))
          ), name).toBe(true);
          const m = await measureFocused(page);
          expect(['top', 'bottom'], name).toContain(m.place);
          expect(intersects(m.tooltip, m.ring), `${name}: tooltip over the focus ring ${JSON.stringify(m)}`).toBe(false);
          expect(intersects(m.arrow, m.ring), `${name}: arrow over the focus ring ${JSON.stringify(m)}`).toBe(false);
          expect(m.tooltip.left, name).toBeGreaterThanOrEqual(0);
          expect(m.tooltip.right, name).toBeLessThanOrEqual(m.screen.width);
          expect(m.tooltip.top, name).toBeGreaterThanOrEqual(0);
          expect(m.tooltip.bottom, name).toBeLessThanOrEqual(m.screen.height);
          expect(m.screen.scrollWidth, name).toBeLessThanOrEqual(m.screen.width);
          expect(m.outline, name).toEqual({ style: 'solid', width: 2, focusVisible: true });
          if (system) {
            expect(m.opacity, name).toBe('1');
            expect(m.border.style, name).toBe('solid');
            expect(m.border.width, name).toBeGreaterThanOrEqual(1);
            expect(m.colours, name).toEqual(system);
          }
        }
      });
    }
  }

  for (const size of SIZES) {
    test(`keeps hovered hints and preset tooltips clear of their controls: ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      const cases: [string, () => ReturnType<Page['locator']>, () => ReturnType<Page['locator']>][] = [
        ['About Material', () => aboutMaterial(page), () => aboutMaterial(page)],
        ...SWITCHES.map((name): [string, () => ReturnType<Page['locator']>, () => ReturnType<Page['locator']>] => [name, () => labelOf(page, name), () => toggle(page, name)]),
        ...PRESETS.map((name): [string, () => ReturnType<Page['locator']>, () => ReturnType<Page['locator']>] => [name, () => tileOf(page, name), () => tileOf(page, name)]),
        ['Custom', () => customTile(page), () => customTile(page)],
      ];
      for (const [name, target, control] of cases) {
        await target().scrollIntoViewIfNeeded();
        await target().hover();
        await expect.poll(() => page.evaluate(() =>
          [...document.querySelectorAll('[role="tooltip"].react-tooltip__show')].some((t) => getComputedStyle(t).visibility === 'visible' && ['0.9', '1'].includes(getComputedStyle(t).opacity))
        ), name).toBe(true);
        const controlBox = (await control().boundingBox())!;
        const ring = { left: controlBox.x - 4, top: controlBox.y - 4, right: controlBox.x + controlBox.width + 4, bottom: controlBox.y + controlBox.height + 4 };
        const { tooltip, arrow, place } = await page.evaluate(() => {
          const t = [...document.querySelectorAll('[role="tooltip"].react-tooltip__show')].find((el) => getComputedStyle(el).visibility === 'visible')!;
          const b = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
          return { tooltip: b(t.getBoundingClientRect()), arrow: b(t.querySelector('.react-tooltip-arrow')!.getBoundingClientRect()), place: t.className.match(/react-tooltip__place-(\w+)/)![1] };
        });
        expect(['top', 'bottom'], name).toContain(place);
        expect(intersects(tooltip, ring), `${name}: ${JSON.stringify({ tooltip, ring })}`).toBe(false);
        expect(intersects(arrow, ring), `${name}: ${JSON.stringify({ arrow, ring })}`).toBe(false);
        await page.mouse.move(1, 1);
      }
    });
  }

  for (const size of SIZES) {
    test(`falls back below a control at the top of the screen, still clear of its focus ring: ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await useKeyboard(page);
      // Room to scroll any control to the top of the screen
      await page.evaluate(() => (document.body.style.paddingBottom = '200vh'));
      for (const [name, control, ringOf] of [
        ['About Material', aboutMaterial(page), aboutMaterial(page)],
        ['Show Grid:', toggle(page, 'Show Grid:'), toggle(page, 'Show Grid:')],
        ['Dark Stela', preset(page, 'Dark Stela'), tileOf(page, 'Dark Stela')],
        ['Custom', customTile(page), customTile(page)],
      ] as const) {
        await page.mouse.move(1, 1);
        await page.keyboard.press('Escape');
        // So its focus below is a new one, which shows its tooltip
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        // The control's ring box 4 px below the top of the screen, before its focus: no room above it
        await ringOf.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 8));
        expect(await ringOf.evaluate((element) => element.getBoundingClientRect().top), name).toBeCloseTo(8, 0);
        await control.focus();
        await expect.poll(async () => (await measureFocused(page).catch(() => null))?.place, name).toBe('bottom');
        await expect.poll(() => page.evaluate(() =>
          [...document.querySelectorAll('[role="tooltip"].react-tooltip__show')].some((t) => ['0.9', '1'].includes(getComputedStyle(t).opacity))
        )).toBe(true);
        const m = await measureFocused(page);
        expect(intersects(m.tooltip, m.ring), `${name}: ${JSON.stringify(m)}`).toBe(false);
        expect(intersects(m.arrow, m.ring), `${name}: ${JSON.stringify(m)}`).toBe(false);
        expect(m.tooltip.right, name).toBeLessThanOrEqual(m.screen.width);
        expect(m.tooltip.left, name).toBeGreaterThanOrEqual(0);
      }
    });
  }

  test('shifts a tooltip sideways to stay on screen, rather than flipping it beside its anchor: About Material at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await useKeyboard(page);
    await aboutMaterial(page).focus();
    await expectShownAlone(page, 'The glyph and background colours of the stela, in the viewer and in SVG and PNG exports. Choose a preset, or Custom to pick your own.');
    const { place, tooltip, anchor } = await page.evaluate(() => {
      const t = document.querySelector('[role="tooltip"].react-tooltip__show')!;
      const a = document.querySelector('[data-material-hint-button] [data-hint-icon]')!.getBoundingClientRect();
      const r = t.getBoundingClientRect();
      return { place: t.className.match(/react-tooltip__place-(\w+)/)![1], tooltip: { left: r.left, right: r.right }, anchor: { centre: a.left + a.width / 2 } };
    });
    // Above, or below where there is no room above (the long hint near the top of the screen), never beside
    expect(['top', 'bottom']).toContain(place);
    // Not centred on its anchor: shifted to stay 5 px inside the screen
    expect(Math.abs((tooltip.left + tooltip.right) / 2 - anchor.centre)).toBeGreaterThan(5);
    expect(tooltip.left).toBeGreaterThanOrEqual(5 - 0.5);
  });

  /**
   * The arrow in each of react-tooltip's four placements, in the shown tooltip: placed as react-tooltip
   * places it (its place class, which turns it, and its inline offset: the arrow's centre on the box's
   * edge, 3 px beyond it, as react-tooltip computes for an 8 px arrow and no border prop; along the
   * edge, where it was shown for top and bottom, centred for left and right). The middleware gives top
   * or bottom only: left and right are set here, so the arrow's look is known for all four. Measured
   * with the arrow's class and again without its added classes, in one task, so nothing re-renders
   * between; then restored
   */
  const ARROW_CLASSES = ['forced-colors:border-r', 'forced-colors:border-b', 'forced-colors:border-[CanvasText]'];
  const measureArrowPlacements = (page: Page) =>
    page.evaluate((added) => {
      const tooltip = [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')].find(
        (t) => getComputedStyle(t).visibility === 'visible' && t.classList.contains('react-tooltip__show')
      )!;
      const arrow = tooltip.querySelector<HTMLElement>('.react-tooltip-arrow')!;
      const placeClass = [...tooltip.classList].find((c) => c.startsWith('react-tooltip__place-'))!;
      const shownPlace = placeClass.replace('react-tooltip__place-', '');
      const shownStyle = arrow.getAttribute('style') ?? '';
      const shownLeft = arrow.style.left;
      const box = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
      const STATIC: Record<string, 'bottom' | 'top' | 'right' | 'left'> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
      const measure = () => {
        const style = getComputedStyle(arrow);
        const side = (s: 'Top' | 'Right' | 'Bottom' | 'Left') => ({
          width: style.getPropertyValue(`border-${s.toLowerCase()}-width`),
          style: style.getPropertyValue(`border-${s.toLowerCase()}-style`),
          colour: style.getPropertyValue(`border-${s.toLowerCase()}-color`),
        });
        // The corner where the right and bottom edges meet, from the arrow's centre, as turned
        const m = new DOMMatrix(style.transform);
        // (+ 0: a rounded -0 as 0)
        const corner = { x: Math.round(m.a * 4 + m.c * 4) + 0, y: Math.round(m.b * 4 + m.d * 4) + 0 };
        return {
          rect: box(arrow.getBoundingClientRect()),
          size: { width: arrow.offsetWidth, height: arrow.offsetHeight },
          borders: { top: side('Top'), right: side('Right'), bottom: side('Bottom'), left: side('Left') },
          corner,
        };
      };
      const results = (['top', 'bottom', 'left', 'right'] as const).map((place) => {
        const current = [...tooltip.classList].find((c) => c.startsWith('react-tooltip__place-'))!;
        tooltip.classList.replace(current, `react-tooltip__place-${place}`);
        arrow.style.left = place === 'top' || place === 'bottom' ? shownLeft : '';
        arrow.style.top = place === 'left' || place === 'right' ? `${tooltip.clientHeight / 2 - 4}px` : '';
        arrow.style.right = '';
        arrow.style.bottom = '';
        arrow.style[STATIC[place]] = '-3px';
        const withClass = measure();
        arrow.classList.remove(...added);
        const without = measure();
        arrow.classList.add(...added);
        return { place, withClass, without, tooltip: box(tooltip.getBoundingClientRect()) };
      });
      // Restored as shown
      tooltip.classList.replace([...tooltip.classList].find((c) => c.startsWith('react-tooltip__place-'))!, placeClass);
      arrow.setAttribute('style', shownStyle);
      return { shownPlace, arrowClasses: [...arrow.classList], results };
    }, ARROW_CLASSES);

  /** For each placement, the arrow's outward direction and the edge of the box it points beyond */
  const OUTWARD = {
    top: { corner: { x: 0, y: 6 }, beyond: (a: Box, t: Box) => a.bottom - t.bottom },
    bottom: { corner: { x: 0, y: -6 }, beyond: (a: Box, t: Box) => t.top - a.top },
    left: { corner: { x: 6, y: 0 }, beyond: (a: Box, t: Box) => a.right - t.right },
    right: { corner: { x: -6, y: 0 }, beyond: (a: Box, t: Box) => t.left - a.left },
  } as const;

  for (const mode of MODES) {
    for (const size of [SIZES[0], SIZES[3]]) {
      test(`borders the tooltips’ arrow in forced colours only, in all four placements, unchanged in size and place: ${size.width} px, ${mode.name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: mode.colorScheme, forcedColors: mode.forcedColors });
        await page.setViewportSize(size);
        await page.goto('./');
        await useKeyboard(page);
        const system = mode.forcedColors === 'active' ? await systemColours(page) : null;
        for (const [name, control] of [
          ['Show Grid: hint', toggle(page, 'Show Grid:')],
          ['Dark Stela preset', preset(page, 'Dark Stela')],
        ] as const) {
          await control.focus();
          await expect.poll(() => page.evaluate(() =>
            [...document.querySelectorAll('[role="tooltip"].react-tooltip__show')].some((t) => getComputedStyle(t).visibility === 'visible' && ['0.9', '1'].includes(getComputedStyle(t).opacity))
          ), name).toBe(true);
          const { shownPlace, arrowClasses, results } = await measureArrowPlacements(page);
          // Both tooltip systems: react-tooltip's arrow with the shared class
          expect(arrowClasses, name).toEqual(expect.arrayContaining(['react-tooltip-arrow', ...ARROW_CLASSES]));
          expect(['top', 'bottom'], name).toContain(shownPlace);
          for (const { place, withClass, without, tooltip } of results) {
            const label = `${name}, ${place}`;
            const { right, bottom, top, left } = withClass.borders;
            // No border is 0 px wide (the base styles make every border solid, 0 px wide)
            if (system) {
              // Its two outer edges: 1 px, solid, CanvasText; the edges inside the box none
              for (const edge of [right, bottom]) expect(edge, label).toEqual({ width: '1px', style: 'solid', colour: system.text });
              for (const edge of [top, left]) expect(edge.width, label).toBe('0px');
            } else {
              // No border added outside forced colours
              for (const edge of [top, right, bottom, left]) expect(edge.width, label).toBe('0px');
            }
            // The bordered corner points away from the box, beyond its edge
            expect(withClass.corner, label).toEqual(OUTWARD[place].corner);
            expect(OUTWARD[place].beyond(withClass.rect, tooltip), label).toBeGreaterThan(3);
            // The class neither resizes nor moves the arrow
            expect(withClass.size, label).toEqual({ width: 8, height: 8 });
            expect(withClass.size, label).toEqual(without.size);
            expect(withClass.rect, label).toEqual(without.rect);
          }
        }
      });
    }
  }
});

test.describe('export filenames', () => {
  test('names SVG and PNG exports after the number', async ({ page }) => {
    await showNumber(page, '123');
    expect((await exportFile(page, 'svg')).name).toBe('mayan-numeral-number-123.svg');
    expect((await exportFile(page, 'png')).name).toBe('mayan-numeral-number-123.png');
  });

  test('writes out numbers of up to 30 digits and abbreviates longer ones', async ({ page }) => {
    const thirtyDigits = '123456789012345678901234567890';
    await showNumber(page, thirtyDigits);
    expect((await exportFile(page, 'svg')).name).toBe(`mayan-numeral-number-${thirtyDigits}.svg`);

    await showNumber(page, MAX_DIGITS);
    const svg = await exportFile(page, 'svg');
    expect(svg.name).toBe('mayan-numeral-number-9999999999...9999999999-128-digits.svg');
    expect(svg.name.length).toBeLessThanOrEqual(59);
    // Only the name is shortened: the file holds the complete numeral
    expect(svg.data.toString('utf-8').match(/data-digit-index=/g)).toHaveLength(99);
  });

  test('names date exports after the day, month and year', async ({ page }) => {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    const [, month, year] = (await page.getByLabel('Date input').inputValue()).split('-').map(Number);

    expect((await exportFile(page, 'svg')).name).toBe(`mayan-numeral-date-15-${month}-${year}.svg`);
    expect((await exportFile(page, 'png')).name).toBe(`mayan-numeral-date-15-${month}-${year}.png`);
  });
});

test.describe('screen-only tier guides', () => {
  // 19 × 20⁴ + 0 × 20³ + 19 × 20² + 1 × 20 + 0: 5 tiers, with the tallest digit (19) and the shell (0)
  const FIVE_TIERS = '3047620';

  const settingsPanel = (page: Page) => page.getByRole('group', { name: 'Stela Material & Glyph Settings' });
  const bandsSwitch = (page: Page) => page.getByRole('switch', { name: 'Show Place Tier Guides:' });
  const hairlinesSwitch = (page: Page) => page.getByRole('switch', { name: 'Show Dividing Hairlines:' });
  const viewerGroup = (page: Page) => page.getByRole('group', { name: 'Numeral viewer' });
  const hairlines = (page: Page) => viewerGroup(page).locator('[data-tier-hairline]');
  const bands = (page: Page) => viewerGroup(page).locator('[data-place-tier-band]');

  /** Opens the app with saved settings, as a returning visitor would */
  async function openWith(page: Page, saved: Record<string, string>) {
    await page.addInitScript((saved) => {
      for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value);
    }, saved);
    await page.reload();
  }
  const BOTH_ON = { 'mayastack:showPlaceTierGuides': 'true', 'mayastack:showTierHairlines': 'true' };

  /**
   * Checks every hairline in view against the rendered numeral: its centre is where its boundary
   * falls in the SVG, between the stacks above and below it, and it spans exactly its group.
   * `stacksPerGroup` is each group's number of digit stacks, in their order in the SVG.
   * Returns how many hairlines were checked, and what was wrong.
   */
  const checkHairlines = (page: Page, stacksPerGroup: number[]) =>
    // Once any zoom animation has ended: the final layout
    settleZoom(page).then(() => page.evaluate((stacksPerGroup) => {
      const TOLERANCE = 1; // px: HTML and SVG positions may round differently
      const viewer = document.querySelector('[role="group"][aria-label="Numeral viewer"]')!;
      const view = viewer.getBoundingClientRect();
      const svg = viewer.querySelector('svg.mep-svg')!.getBoundingClientRect();
      const stacks = [...viewer.querySelectorAll('g[data-digit-index]')].map((g) => g.getBoundingClientRect());
      const maxTiers = Math.max(...stacksPerGroup);
      // px per SVG unit: groups 100 units wide, 25 apart (Number mode has one group, 350 wide)
      const groupWidth = stacksPerGroup.length === 1 ? 350 : 100;
      const unit = svg.width / (stacksPerGroup.length * groupWidth + (stacksPerGroup.length - 1) * 25);
      const problems: string[] = [];
      let checked = 0;

      for (const guide of viewer.querySelectorAll<HTMLElement>('[data-tier-hairline]')) {
        const box = guide.getBoundingClientRect();
        const y = box.top + box.height / 2;
        if (y < view.top || y > view.bottom) continue; // scrolled out of view
        checked++;
        const group = Number(guide.dataset.groupIndex);
        const k = Number(guide.dataset.boundary);
        const first = stacksPerGroup.slice(0, group).reduce((sum, n) => sum + n, 0);
        const above = stacks[first + stacksPerGroup[group] - 1 - k];
        const below = stacks[first + stacksPerGroup[group] - k];
        const expectedY = svg.top + ((maxTiers - k) / maxTiers) * svg.height;
        // Across the group's whole width, exactly as its cards (changed deliberately in UI-13,
        // from 3% in at each side): in Number mode, the whole numeral
        const expectedLeft = svg.left + group * (groupWidth + 25) * unit;
        const expectedWidth = groupWidth * unit;

        const name = `group ${group}, boundary ${k}`;
        if (Math.abs(y - expectedY) > TOLERANCE) problems.push(`${name}: y ${y}, expected ${expectedY}`);
        if (y < above.bottom - TOLERANCE) problems.push(`${name}: over the stack above (bottom ${above.bottom}, y ${y})`);
        if (y > below.top + TOLERANCE) problems.push(`${name}: over the stack below (top ${below.top}, y ${y})`);
        if (Math.abs(box.left - expectedLeft) > TOLERANCE) problems.push(`${name}: left ${box.left}, expected ${expectedLeft}`);
        if (Math.abs(box.width - expectedWidth) > TOLERANCE) problems.push(`${name}: width ${box.width}, expected ${expectedWidth}`);
        for (const stack of [above, below]) {
          if (stack.left < box.left - TOLERANCE || stack.right > box.right + TOLERANCE) problems.push(`${name}: narrower than its stacks`);
        }
        if (box.height > 1.01) problems.push(`${name}: ${box.height} px thick`);
      }
      return { checked, problems };
    }, stacksPerGroup));

  /**
   * Checks every band in view against the rendered numeral: it covers its tier's 80-unit cell,
   * less 2 units at its top and bottom, spans exactly its group, and contains its tier's digit
   * stack. Each group has exactly one band per tier of its own, and none above them.
   * Returns how many bands were checked, and what was wrong.
   */
  const checkBands = (page: Page, stacksPerGroup: number[]) =>
    settleZoom(page).then(() => page.evaluate((stacksPerGroup) => {
      const TOLERANCE = 1; // px
      const viewer = document.querySelector('[role="group"][aria-label="Numeral viewer"]')!;
      const view = viewer.getBoundingClientRect();
      const svg = viewer.querySelector('svg.mep-svg')!.getBoundingClientRect();
      const stacks = [...viewer.querySelectorAll('g[data-digit-index]')].map((g) => g.getBoundingClientRect());
      const maxTiers = Math.max(...stacksPerGroup);
      const groupWidth = stacksPerGroup.length === 1 ? 350 : 100;
      const unit = svg.width / (stacksPerGroup.length * groupWidth + (stacksPerGroup.length - 1) * 25);
      const problems: string[] = [];
      let checked = 0;

      const all = [...viewer.querySelectorAll<HTMLElement>('[data-place-tier-band]')];
      stacksPerGroup.forEach((tiers, group) => {
        const exponents = all.filter((b) => Number(b.dataset.groupIndex) === group).map((b) => Number(b.dataset.exponent));
        if (exponents.join() !== [...Array(tiers).keys()].join()) problems.push(`group ${group}: bands ${exponents}, expected ${tiers}`);
      });

      for (const band of all) {
        const box = band.getBoundingClientRect();
        if (box.bottom < view.top || box.top > view.bottom) continue; // scrolled out of view
        checked++;
        const group = Number(band.dataset.groupIndex);
        const e = Number(band.dataset.exponent);
        const first = stacksPerGroup.slice(0, group).reduce((sum, n) => sum + n, 0);
        const stack = stacks[first + stacksPerGroup[group] - 1 - e];
        const cellTop = svg.top + ((maxTiers - 1 - e) / maxTiers) * svg.height;
        // Across the group's whole width (changed deliberately in UI-13, from 3% in at each side,
        // as the hairlines): in Number mode, the whole numeral
        const expectedLeft = svg.left + group * (groupWidth + 25) * unit;
        const expectedWidth = groupWidth * unit;

        const name = `group ${group}, exponent ${e}`;
        if (Math.abs(box.top - (cellTop + 2 * unit)) > TOLERANCE) problems.push(`${name}: top ${box.top}, expected ${cellTop + 2 * unit}`);
        if (Math.abs(box.height - 76 * unit) > TOLERANCE) problems.push(`${name}: height ${box.height}, expected ${76 * unit}`);
        if (Math.abs(box.left - expectedLeft) > TOLERANCE) problems.push(`${name}: left ${box.left}, expected ${expectedLeft}`);
        if (Math.abs(box.width - expectedWidth) > TOLERANCE) problems.push(`${name}: width ${box.width}, expected ${expectedWidth}`);
        if (stack.top < box.top - TOLERANCE || stack.bottom > box.bottom + TOLERANCE
          || stack.left < box.left - TOLERANCE || stack.right > box.right + TOLERANCE) {
          problems.push(`${name}: does not contain its stack`);
        }
      }
      return { checked, problems };
    }, stacksPerGroup));

  const enterDate25th = async (page: Page) => {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 25th, \d{4}$/ }).first().click();
    await expect(page.getByRole('img', { name: /^Mayan numerals for day 25, month \d+ and year \d+$/ })).toBeVisible();
  };

  test('are off by default, in the settings panel, and each stays on after a reload on its own', async ({ page }) => {
    await showNumber(page, FIVE_TIERS);
    const guidesGroup = settingsPanel(page).getByRole('group', { name: 'Viewer guides' });
    // Corrected in UI-15 (stale since UI-10, which added the third switch, Show Tier Annotations):
    // the group holds the three viewer-guide switches, in this order, and no other
    const guideSwitches = guidesGroup.getByRole('switch');
    await expect(guideSwitches).toHaveCount(3);
    for (const [i, name] of ['Show Place Tier Guides:', 'Show Dividing Hairlines:', 'Show Tier Annotations:'].entries()) {
      await expect(guideSwitches.nth(i)).toHaveAccessibleName(name);
    }
    await expect(guidesGroup.getByText('Shown on screen only, not included in exports.')).toBeVisible();
    await expect(viewerCard(page).getByRole('switch')).toHaveCount(0);
    await expect(bandsSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await expect(hairlinesSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await expect(guideSwitches.nth(2)).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('[data-place-tier-guides], [data-tier-hairlines]')).toHaveCount(0);

    await bandsSwitch(page).click();
    await expect(bands(page)).toHaveCount(5);
    await expect(hairlines(page)).toHaveCount(0);
    const saved = () => page.evaluate(() => [localStorage.getItem('mayastack:showPlaceTierGuides'), localStorage.getItem('mayastack:showTierHairlines')]);
    expect(await saved()).toEqual(['true', null]);
    // Not the exportable grid, which stays off
    await expect(page.getByRole('switch', { name: 'Show Grid:' })).toHaveAttribute('aria-checked', 'false');

    await page.reload();
    await showNumber(page, FIVE_TIERS);
    await expect(bandsSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await expect(hairlinesSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await expect(bands(page)).toHaveCount(5);

    await hairlinesSwitch(page).click();
    await bandsSwitch(page).click();
    expect(await saved()).toEqual(['false', 'true']);
    await page.reload();
    await showNumber(page, FIVE_TIERS);
    await expect(bandsSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await expect(hairlinesSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await expect(hairlines(page)).toHaveCount(4);
    await expect(bands(page)).toHaveCount(0);
  });

  test('stay aligned with the tiers at 25%, 100% and 400% zoom', async ({ page }) => {
    await openWith(page, BOTH_ON);
    await showNumber(page, FIVE_TIERS);
    const zoomOut = page.getByRole('button', { name: 'Zoom out' });
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });

    for (const [level, button, presses] of [['100%', zoomIn, 0], ['25%', zoomOut, 3], ['400%', zoomIn, 8]] as const) {
      for (let i = 0; i < presses; i++) await button.click();
      await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
      const lines = await checkHairlines(page, [5]);
      const shaded = await checkBands(page, [5]);
      // At 400% the numeral is taller than the viewer, which shows only some of the guides
      if (level === '400%') {
        expect(lines.checked, level).toBeGreaterThan(0);
        expect(shaded.checked, level).toBeGreaterThan(0);
      } else {
        expect(lines.checked, level).toBe(4);
        expect(shaded.checked, level).toBe(5);
      }
      expect(lines.problems, level).toEqual([]);
      expect(shaded.problems, level).toEqual([]);
    }
  });

  test('stay aligned while a large numeral is scrolled', async ({ page }) => {
    await openWith(page, BOTH_ON);
    const viewer = await showNumber(page, MAX_DIGITS);
    await expect(hairlines(page)).toHaveCount(98);
    await expect(bands(page)).toHaveCount(99);
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomLevel(page)).toHaveText(/^400%/);

    for (const fraction of [0, 0.37, 0.5, 1]) {
      await viewer.evaluate((el, f) => el.scrollTo((el.scrollWidth - el.clientWidth) * f, (el.scrollHeight - el.clientHeight) * f), fraction);
      for (const result of [await checkHairlines(page, [99]), await checkBands(page, [99])]) {
        expect(result.checked, `scrolled to ${fraction}`).toBeGreaterThan(0);
        expect(result.problems, `scrolled to ${fraction}`).toEqual([]);
      }
    }
  });

  test('follow each Date-mode group, whose tier counts differ, and shade nothing above a shorter one', async ({ page }) => {
    await openWith(page, BOTH_ON);
    await enterDate25th(page);

    // Day 25: 2 tiers, one hairline; any month: 1 tier, none; a year from 400 to 7,999: 3 tiers, two
    const groupsOf = (locator: ReturnType<typeof bands>) =>
      locator.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.groupIndex));
    expect(await groupsOf(hairlines(page))).toEqual(['0', '2', '2']);
    expect(await groupsOf(bands(page))).toEqual(['0', '0', '1', '2', '2', '2']);
    for (const [level, presses] of [['100%', 0], ['25%', 3], ['400%', 8]] as const) {
      const button = page.getByRole('button', { name: level === '400%' ? 'Zoom in' : 'Zoom out' });
      for (let i = 0; i < presses; i++) await button.click();
      await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
      const lines = await checkHairlines(page, [2, 1, 3]);
      const shaded = await checkBands(page, [2, 1, 3]);
      // At 400% the numeral is taller than the viewer, which shows only some of the guides
      if (level === '400%') {
        expect(lines.checked, level).toBeGreaterThan(0);
        expect(shaded.checked, level).toBeGreaterThan(0);
      } else {
        expect(lines.checked, level).toBe(3);
        expect(shaded.checked, level).toBe(6);
      }
      expect(lines.problems, level).toEqual([]);
      expect(shaded.problems, level).toEqual([]);
    }
  });

  /** A computed CSS colour, `rgb(…)` or `rgba(…)`, as channels and alpha */
  const parseColour = (css: string) => {
    const [r, g, b, a = 1] = css.match(/[\d.]+/g)!.map(Number);
    return { r, g, b, a };
  };
  type Rgb = { r: number; g: number; b: number };
  const over = (top: Rgb & { a: number }, under: Rgb): Rgb => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
  });
  /** WCAG 2.x contrast ratio of two opaque colours */
  const contrast = (x: Rgb, y: Rgb) => {
    const lum = ({ r, g, b }: Rgb) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
    return (hi + 0.05) / (lo + 0.05);
  };
  // The viewer's canvas behind a translucent numeral background (VIEWER_BACKDROP in src/utils/guideColors.ts)
  const BACKDROP = { light: { r: 246, g: 241, b: 231 }, dark: { r: 16, g: 19, b: 25 } };

  test('match the viewer backdrop the guide colours assume, in both themes', async ({ page }) => {
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((theme) => localStorage.setItem('mayastack:theme', theme), theme);
      await page.reload();
      await showNumber(page, FIVE_TIERS);
      // The backdrop is marked once, on the viewer's scroller, whose colour is the one shown through it
      const backdrop = page.locator('[data-numeral-backdrop]');
      await expect(backdrop).toHaveCount(1);
      expect(await backdrop.evaluate((el) => el.matches('[role="group"][aria-label="Numeral viewer"]'))).toBe(true);
      const canvas = await backdrop.evaluate((el) => {
        let bg = 'rgba(0, 0, 0, 0)';
        for (let e: Element | null = el; e && bg === 'rgba(0, 0, 0, 0)'; e = e.parentElement) bg = getComputedStyle(e).backgroundColor;
        return bg;
      });
      const { r, g, b } = BACKDROP[theme];
      expect(canvas, theme).toBe(`rgb(${r}, ${g}, ${b})`);
    }
  });

  // Changed in UI-15 S5b CP4 (not yet run: CP5). Retired: the two transparent-background cases
  // ("transparent, over the light canvas" and "over the dark canvas"), which set alpha 0 with the
  // settings panel's colour picker. No control sets a translucent colour since CP4, and a saved
  // translucent pair is not restored, so a browser cannot reach them; compositing a translucent
  // background over the viewer's backdrop stays covered in src/utils/guideColors.test.ts. Each case
  // now also gives the glyph colour it applies in the Custom Material dialog: one meeting 3:1
  // against its background, so that Apply accepts it
  for (const [name, background, theme, glyph] of [
    ['white', { r: 255, g: 255, b: 255, a: 1 }, 'light', { hex: '#000000', css: 'rgb(0, 0, 0)' }],
    ['white in the dark theme', { r: 255, g: 255, b: 255, a: 1 }, 'dark', { hex: '#000000', css: 'rgb(0, 0, 0)' }],
    ['mid grey', { r: 119, g: 119, b: 119, a: 1 }, 'light', { hex: '#000000', css: 'rgb(0, 0, 0)' }],
    ['navy', { r: 20, g: 40, b: 90, a: 1 }, 'light', { hex: '#FFFFFF', css: 'rgb(255, 255, 255)' }],
    ['black', { r: 0, g: 0, b: 0, a: 1 }, 'dark', { hex: '#FFFFFF', css: 'rgb(255, 255, 255)' }],
  ] as const) {
    test(`adapt their colours to a ${name} background: hairlines at 3:1, subtle cards`, async ({ page }) => {
      await openWith(page, {
        ...BOTH_ON,
        'mayastack:theme': theme,
        'mayastack:backgroundColor': JSON.stringify(background),
        'mayastack:glyphColor': '{"r":212,"g":175,"b":55,"a":1}',
      });
      await showNumber(page, FIVE_TIERS);
      const svg = viewerGroup(page).locator('svg.mep-svg');
      await expect(svg.locator('rect').first()).toHaveAttribute('fill', `rgba(${background.r}, ${background.g}, ${background.b}, ${background.a})`);
      await page.mouse.move(0, 0); // no card hovered
      const colours = (locator: ReturnType<typeof bands>) =>
        locator.evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
      const lineColours = await colours(hairlines(page));
      const cardColours = await colours(bands(page));
      expect(new Set(lineColours).size).toBe(1);
      expect(new Set(cardColours).size).toBe(1);

      // The background as the viewer shows it, then each guide composited over it
      const shown = over(background, BACKDROP[theme]);
      const card = over(parseColour(cardColours[0]), shown);
      const line = over(parseColour(lineColours[0]), shown);
      expect(contrast(line, shown)).toBeGreaterThanOrEqual(3);
      expect(contrast(line, card)).toBeGreaterThanOrEqual(3);
      expect(contrast(card, shown)).toBeGreaterThanOrEqual(1.24);
      expect(contrast(card, shown)).toBeLessThan(1.27);

      // The glyph colour plays no part: changed alone in the Custom Material dialog, the background
      // kept exactly
      await expect(svg).toHaveAttribute('style', /color: rgb\(212, 175, 55\)/);
      await applyCustomColours(page, [['Glyph colour', glyph.hex]]);
      await expect(svg).toHaveAttribute('style', `color: ${glyph.css};`);
      await expect(svg.locator('rect').first()).toHaveAttribute('fill', `rgba(${background.r}, ${background.g}, ${background.b}, ${background.a})`);
      await page.mouse.move(0, 0);
      expect(await colours(hairlines(page))).toEqual(lineColours);
      expect(await colours(bands(page))).toEqual(cardColours);
    });
  }

  test('draw the cards behind the SVG and the hairlines over it', async ({ page }) => {
    await openWith(page, BOTH_ON);
    await showNumber(page, FIVE_TIERS);
    const layers = await page.getByRole('img', { name: /^Mayan numeral for 3047620/ }).evaluate((wrapper) =>
      [...wrapper.children].map((el) =>
        el.hasAttribute('data-place-tier-guides') ? 'cards' : el.hasAttribute('data-tier-hairlines') ? 'hairlines' : el.tagName.toLowerCase()
      )
    );
    expect(layers).toEqual(['cards', 'svg', 'hairlines']);
    // On screen only, the SVG's own background is transparent. Changed deliberately in UI-13:
    // the viewer's paper paints it, behind the cards' layer, which paints only the cards
    const styles = await viewerGroup(page).evaluate((viewer) => {
      const svg = viewer.querySelector('svg.mep-svg')!;
      return {
        svgPosition: getComputedStyle(svg).position,
        rectFill: getComputedStyle(svg.querySelector('rect')!).fill,
        rectAttribute: svg.querySelector('rect')!.getAttribute('fill'),
        layer: getComputedStyle(viewer.querySelector('[data-place-tier-guides]')!).backgroundColor,
        paper: getComputedStyle(viewer.querySelector('[data-numeral-paper]')!).backgroundColor,
      };
    });
    expect(styles).toEqual({
      svgPosition: 'relative',
      rectFill: 'rgba(0, 0, 0, 0)',
      rectAttribute: 'rgba(250, 248, 245, 1)',
      layer: 'rgba(0, 0, 0, 0)',
      paper: 'rgb(250, 248, 245)',
    });

    // Without the cards, the SVG is not lifted, and its background stays transparent over the paper
    await bandsSwitch(page).click();
    const plain = await viewerGroup(page).evaluate((viewer) => {
      const svg = viewer.querySelector('svg.mep-svg')!;
      return [
        getComputedStyle(svg).position,
        getComputedStyle(svg.querySelector('rect')!).fill,
        getComputedStyle(viewer.querySelector('[data-numeral-paper]')!).backgroundColor,
      ];
    });
    expect(plain).toEqual(['static', 'rgba(0, 0, 0, 0)', 'rgb(250, 248, 245)']);
  });

  // The screen-only rule keys on the SVG's first child: with the grid on, that must still be the
  // background, made transparent, while the grid's rectangle is painted over the cards
  test('keep the exportable grid painted over the cards, with only the background transparent', async ({ page }) => {
    const background = { r: 60, g: 60, b: 70 }; // dark, so the grid's light #ddd lines stand out
    await openWith(page, {
      ...BOTH_ON,
      'mayastack:showGrid': 'true',
      // A complete pair: the default glyph colour, as before pairs were saved together
      'mayastack:backgroundColor': JSON.stringify({ ...background, a: 1 }),
      'mayastack:glyphColor': '{"r":0,"g":0,"b":0,"a":1}',
    });
    const viewer = await showNumber(page, FIVE_TIERS);
    await page.mouse.move(0, 0); // no card hovered
    await expect(bands(page)).toHaveCount(5);
    await expect(hairlines(page)).toHaveCount(4);

    const rects = () =>
      viewerGroup(page).evaluate((viewer) => {
        const svg = viewer.querySelector('svg.mep-svg')!;
        const first = svg.firstElementChild!;
        const grid = svg.querySelector(':scope > rect[fill="url(#grid)"]')!;
        return {
          svgPosition: getComputedStyle(svg).position,
          first: first.localName,
          firstAttribute: first.getAttribute('fill'),
          firstFill: getComputedStyle(first).fill,
          gridIsFirst: grid === first,
          gridFill: getComputedStyle(grid).fill,
        };
      });
    expect(await rects()).toEqual({
      svgPosition: 'relative',
      first: 'rect',
      firstAttribute: 'rgba(60, 60, 70, 1)',
      firstFill: 'rgba(0, 0, 0, 0)',
      gridIsFirst: false,
      gridFill: expect.stringMatching(/^url\(.*#grid"?\)$/),
    });

    /**
     * The colours along a row of the top tier, from a screenshot: 30 units down, between the
     * grid's horizontal lines (every 20 units) and clear of the glyphs (from about 41 units), and
     * from 15 to 335 units across, within the card (0 to 350 since UI-13), crossing its vertical lines
     */
    const row = async () => {
      await viewer.scrollIntoViewIfNeeded();
      const svg = (await viewer.locator('svg.mep-svg').boundingBox())!;
      const unit = svg.width / 350;
      const y = Math.round(svg.y + 30 * unit);
      const [from, to] = [Math.ceil(svg.x + 15 * unit), Math.floor(svg.x + 335 * unit)];
      const png = await page.screenshot({ clip: { x: from, y, width: to - from, height: 1 } });
      return page.evaluate(async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [image.width, image.height];
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, image.width, 1).data;
        return Array.from({ length: image.width }, (_, x) => ({ r: pixels[4 * x], g: pixels[4 * x + 1], b: pixels[4 * x + 2] }));
      }, png.toString('base64'));
    };
    // The grid's vertical lines crossing the row: runs of pixels lighter than the card or
    // background around them. At about 1 px per unit, a line is antialiased over one or two
    // pixels, at about half strength, so each run must add up to a clear lift (at least 40)
    const lighterBy = (pixel: Rgb, base: Rgb) => Math.min(...(['r', 'g', 'b'] as const).map((c) => pixel[c] - base[c]));
    const gridLines = (pixels: Rgb[], base: Rgb) => {
      const runs: number[] = [];
      let run = 0;
      for (const lift of [...pixels.map((p) => lighterBy(p, base)), 0]) {
        if (lift >= 8) run += lift;
        else if (run > 0) {
          runs.push(run);
          run = 0;
        }
      }
      return { lines: runs.filter((sum) => sum >= 40).length, runs: runs.length };
    };
    const nearly = (pixels: Rgb[], base: Rgb) =>
      pixels.filter((p) => (['r', 'g', 'b'] as const).every((c) => Math.abs(p[c] - base[c]) <= 2)).length;

    const carded = over(parseColour(await bands(page).first().evaluate((el) => getComputedStyle(el).backgroundColor)), background);
    expect(Math.max(...(['r', 'g', 'b'] as const).map((c) => Math.abs(carded[c] - background[c])))).toBeGreaterThanOrEqual(5);

    // The grid's vertical lines (16 cross the row) show over the card, which shows between them
    const withGrid = await row();
    expect(gridLines(withGrid, carded)).toEqual({ lines: 16, runs: 16 });
    expect(nearly(withGrid, carded)).toBeGreaterThan(withGrid.length / 2);

    // Those light pixels are the grid's: without it, the row is the card alone
    await page.getByRole('switch', { name: 'Show Grid:' }).click();
    await page.mouse.move(0, 0);
    const cardOnly = await row();
    expect(gridLines(cardOnly, carded)).toEqual({ lines: 0, runs: 0 });
    expect(nearly(cardOnly, carded)).toBe(cardOnly.length);

    // Without the guides, the paper's background shows under the same grid (UI-13: the SVG's own stays transparent)
    await page.getByRole('switch', { name: 'Show Grid:' }).click();
    await bandsSwitch(page).click();
    await hairlinesSwitch(page).click();
    await expect(bands(page)).toHaveCount(0);
    await expect(hairlines(page)).toHaveCount(0);
    const plain = await rects();
    expect(plain).toMatchObject({ svgPosition: 'static', first: 'rect', firstFill: 'rgba(0, 0, 0, 0)', gridIsFirst: false });
    const withoutGuides = await row();
    expect(gridLines(withoutGuides, background)).toEqual({ lines: 16, runs: 16 });
    expect(nearly(withoutGuides, background)).toBeGreaterThan(withoutGuides.length / 2);
  });

  test('never change the exported SVG or PNG', async ({ page }) => {
    await showNumber(page, FIVE_TIERS);
    const svgOff = await exportFile(page, 'svg');
    const pngOff = await exportFile(page, 'png');
    await page.getByRole('button', { name: '📦 Export' }).click(); // close the menu

    await bandsSwitch(page).click();
    await hairlinesSwitch(page).click();
    await expect(bands(page)).toHaveCount(5);
    await expect(hairlines(page)).toHaveCount(4);
    // With a card hovered too
    const viewer = viewerGroup(page);
    await viewer.scrollIntoViewIfNeeded();
    const card = (await bands(page).last().boundingBox())!;
    await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
    await expect(bands(page).last()).toHaveAttribute('data-hovered', 'true');
    const svgOn = await exportFile(page, 'svg');
    const pngOn = await exportFile(page, 'png');

    expect(svgOn.data.equals(svgOff.data)).toBe(true);
    expect(pngOn.data.equals(pngOff.data)).toBe(true);
    expect(svgOn.data.toString('utf-8')).not.toMatch(/tier-(guide|band|hairline)|underlay/);
    // 5 tiers × 80 units tall, 350 wide: the numeral alone
    expect(pngSize(pngOn.data)).toEqual({ width: 350, height: 400 });
    await expect(viewerGroup(page).locator('svg')).toHaveCount(1);
  });

  // The cards are behind the SVG, so the glyphs are drawn over them exactly as over the
  // background: an opaque glyph keeps its colour, and a translucent one shows the card through it.
  // Changed in UI-15 S5b CP4 (not yet run: CP5). Retired: the alpha 0.5 case, which set the glyph's
  // alpha with the settings panel's colour picker; no control sets a translucent colour since CP4,
  // and a saved translucent pair is not restored, so a browser cannot reach it. Painting a colour
  // over another by its alpha stays covered in src/utils/guideColors.test.ts
  for (const alpha of [1]) {
    test(`leave glyphs with an alpha of ${alpha} drawn over the cards, unchanged`, async ({ page }) => {
      const glyph = { r: 180, g: 40, b: 20 };
      const background = { r: 240, g: 230, b: 200 };
      await openWith(page, {
        'mayastack:glyphColor': JSON.stringify({ ...glyph, a: 1 }),
        'mayastack:backgroundColor': JSON.stringify({ ...background, a: 1 }),
      });
      const viewer = await showNumber(page, FIVE_TIERS);
      await expect(viewer.locator('svg.mep-svg')).toHaveAttribute(
        'style',
        `color: ${alpha === 1 ? `rgb(${glyph.r}, ${glyph.g}, ${glyph.b})` : `rgba(${glyph.r}, ${glyph.g}, ${glyph.b}, ${alpha})`};`
      );
      await page.mouse.move(0, 0); // no card hovered

      /** The colour of each point, from a screenshot of the numeral, measured where it is now */
      const sample = async () => {
        await viewer.scrollIntoViewIfNeeded();
        // The middle of the top tier's lowest bar (19: three bars), a point of its card clear of
        // any glyph, a point of its card near its side (UI-13: the cards have no side inset), and
        // a point in the 4-unit gap between the top two tiers' cards
        const bar = (await viewer.locator('g[data-digit-index="0"] path').first().boundingBox())!;
        const svg = (await viewer.locator('svg.mep-svg').boundingBox())!;
        const unit = svg.width / 350;
        const points = {
          glyph: { x: Math.round(bar.x + bar.width / 2), y: Math.round(bar.y + bar.height / 2) },
          card: { x: Math.round(svg.x + 30 * unit), y: Math.round(svg.y + 40 * unit) },
          side: { x: Math.round(svg.x + 4 * unit), y: Math.round(svg.y + 40 * unit) },
          gap: { x: Math.round(svg.x + 30 * unit), y: Math.round(svg.y + 80 * unit) },
        };
        const clip = { x: Math.floor(svg.x), y: Math.floor(svg.y), width: Math.ceil(svg.width), height: Math.ceil(Math.min(svg.height, 200)) };
        const png = await page.screenshot({ clip });
        return page.evaluate(async ({ data, points, clip }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          return Object.fromEntries(Object.entries(points).map(([name, { x, y }]) => {
            const [r, g, b] = context.getImageData(x - clip.x, y - clip.y, 1, 1).data;
            return [name, { r, g, b }];
          }));
        }, { data: png.toString('base64'), points, clip });
      };

      const off = await sample();
      await bandsSwitch(page).click();
      await expect(bands(page)).toHaveCount(5);
      await page.mouse.move(0, 0);
      const on = await sample();
      const cardColour = parseColour(await bands(page).last().evaluate((el) => getComputedStyle(el).backgroundColor));

      // Compositing in the browser rounds to whole channel values
      const close = (actual: Rgb, expected: Rgb) =>
        (['r', 'g', 'b'] as const).forEach((c) =>
          expect(Math.abs(actual[c] - expected[c]), `${JSON.stringify(actual)} vs ${JSON.stringify(expected)}`).toBeLessThanOrEqual(2)
        );

      // Without cards: the glyph over the background
      close(off.glyph, over({ ...glyph, a: alpha }, background));
      close(off.card, background);
      // With them: the card is visible, also near its side, the gap between cards is not, and
      // the glyph is drawn over the card
      const carded = over(cardColour, background);
      close(on.card, carded);
      close(on.side, carded);
      close(off.side, background);
      close(on.gap, background);
      close(on.glyph, over({ ...glyph, a: alpha }, carded));
      expect(Math.max(...(['r', 'g', 'b'] as const).map((c) => Math.abs(on.card[c] - off.card[c])))).toBeGreaterThanOrEqual(5);
      // An opaque glyph keeps its exact colour
      if (alpha === 1) expect(on.glyph).toEqual(off.glyph);
    });
  }

  test('strengthen the card under the mouse, with a shadow, without taking the pointer', async ({ page }) => {
    await openWith(page, { 'mayastack:showPlaceTierGuides': 'true' });
    const viewer = await showNumber(page, FIVE_TIERS);
    await viewer.scrollIntoViewIfNeeded();
    const hovered = () =>
      bands(page).evaluateAll((els) => els.filter((el) => el.hasAttribute('data-hovered')).map((el) => (el as HTMLElement).dataset.exponent));
    const top = bands(page).last(); // exponent 4, at the top
    const resting = await top.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await hovered()).toEqual([]);

    const box = (await top.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(hovered).toEqual(['4']);
    const style = await top.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, shadow: s.boxShadow, duration: s.transitionDuration };
    });
    expect(parseColour(style.bg).a).toBeGreaterThan(parseColour(resting).a);
    expect(style.shadow).not.toBe('none');
    expect(style.duration).toBe('0.15s');

    // Under the pointer is the SVG, never the cards' layer
    const hit = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y)!;
      return { inCards: !!el.closest('[data-place-tier-guides]'), inViewer: !!el.closest('[aria-label="Numeral viewer"]') };
    }, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(hit).toEqual({ inCards: false, inViewer: true });

    // Between two cards, none is hovered; leaving the numeral clears it too
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 2);
    await expect.poll(hovered).toEqual([]);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(hovered).toEqual(['4']);
    await page.mouse.move(0, 0);
    await expect.poll(hovered).toEqual([]);

    // The viewer still scrolls under the pointer, and the hover follows the card now under it
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomLevel(page)).toHaveText(/^400%/);
    await viewer.evaluate((el) => el.scrollTo(0, 0)); // zooming kept the middle in view
    await viewer.scrollIntoViewIfNeeded();
    const view = (await viewer.boundingBox())!;
    await page.mouse.move(view.x + view.width / 2, view.y + 40);
    await expect.poll(hovered).toEqual(['4']);
    await page.mouse.wheel(0, 700);
    await expect.poll(() => viewer.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect.poll(async () => (await hovered())[0] ?? 'gap').not.toBe('4');
    expect((await hovered()).length).toBeLessThanOrEqual(1);
  });

  test('change the hovered card without a transition when reduced motion is preferred', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openWith(page, { 'mayastack:showPlaceTierGuides': 'true' });
    await showNumber(page, FIVE_TIERS);
    // The app's reduced-motion rule leaves 0.01 ms (src/index.css), and the cards add no transition of their own
    const duration = await bands(page).first().evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(parseFloat(duration)).toBeLessThanOrEqual(0.00001);
  });

  test('let the pointer through to the viewer, which still scrolls under them', async ({ page }) => {
    await openWith(page, BOTH_ON);
    const viewer = await showNumber(page, MAX_DIGITS);
    await viewer.scrollIntoViewIfNeeded();
    // The topmost hairline and band, in view while the viewer is at its top (the first are at the bottom)
    for (const guide of [hairlines(page).last(), bands(page).last()]) {
      const box = (await guide.boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const hit = await page.evaluate(([x, y]) => {
        const el = document.elementFromPoint(x, y)!;
        return { inOverlay: !!el.closest('[data-place-tier-guides], [data-tier-hairlines]'), inViewer: !!el.closest('[aria-label="Numeral viewer"]') };
      }, [x, y]);
      expect(hit).toEqual({ inOverlay: false, inViewer: true });
    }

    const box = (await bands(page).last().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => viewer.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test('switch with the keyboard after Show Grid, and leave the viewer’s controls as they were', async ({ page }) => {
    const viewer = await showNumber(page, FIVE_TIERS);
    // Changed deliberately in UI-11: at this size (1280 × 720) the viewer sticks, so Export is in
    // its header, between Reset and the viewer: Zoom out, Zoom in, Reset, Export, then the viewer
    const exportButton = page.getByRole('button', { name: '📦 Export' });
    expect(await exportButton.evaluate((b) =>
      !!b.parentElement?.previousElementSibling?.matches('[role="group"][aria-label="Zoom controls"]'))).toBe(true);
    await page.getByRole('button', { name: 'Zoom out', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Reset', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(exportButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(viewer).toBeFocused();

    await page.getByRole('switch', { name: 'Show Grid:' }).focus();
    await page.keyboard.press('Tab');
    await expect(bandsSwitch(page)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(bandsSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Tab');
    await expect(hairlinesSwitch(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(hairlinesSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await expect(bands(page)).toHaveCount(5);
    await expect(hairlines(page)).toHaveCount(4);
    await expect(page.getByRole('switch', { name: 'Show Grid:' })).toHaveAttribute('aria-checked', 'false');

    await viewer.focus();
    await page.keyboard.press('+');
    await expect(zoomLevel(page)).toHaveText('125%');
    await page.keyboard.press('0');
    await expect(zoomLevel(page)).toHaveText('100%');
    // The numeral is still one labelled image, the guides hidden from assistive technology
    await expect(page.getByRole('img', { name: /^Mayan numeral for 3047620: 5 stacked/ })).toBeVisible();
    await expect(page.locator('[data-place-tier-guides]')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('[data-tier-hairlines]')).toHaveAttribute('aria-hidden', 'true');
  });

  for (const width of [375, 768, 1280]) {
    test(`keep the guide switches in the settings card at ${width}px, without widening the page`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await showNumber(page, FIVE_TIERS);
      await bandsSwitch(page).click();
      await hairlinesSwitch(page).click();
      for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
      await expect(zoomLevel(page)).toHaveText(/^400%/);

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const panel = (await settingsPanel(page).boundingBox())!;
      for (const label of ['Show Place Tier Guides:', 'Show Dividing Hairlines:', 'Shown on screen only, not included in exports.']) {
        await expect(page.getByText(label, { exact: true })).toBeVisible();
      }
      // Each switch and its label inside the panel, side by side, without overlapping
      for (const toggle of [bandsSwitch(page), hairlinesSwitch(page)]) {
        await expect(toggle).toBeVisible();
        const box = (await toggle.boundingBox())!;
        const name = (await toggle.getAttribute('id'))!;
        const label = (await page.locator(`label[for="${name}"]`).boundingBox())!;
        for (const b of [box, label]) {
          expect(b.x).toBeGreaterThanOrEqual(panel.x - 1);
          expect(b.x + b.width).toBeLessThanOrEqual(panel.x + panel.width + 1);
        }
        expect(label.x + label.width).toBeLessThanOrEqual(box.x + 1);
      }
      // The second switch is below the first
      const [first, second] = [(await bandsSwitch(page).boundingBox())!, (await hairlinesSwitch(page).boundingBox())!];
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
    });
  }

  /**
   * UI-13: the viewer's paper, between the stage box and the zoom wrapper, paints the numeral's
   * background once across its fixed 12 px padding and the numeral, with the SVG's own
   * background rectangle transparent on screen; the guides keep their geometry inside the zoom
   * wrapper, and the exports are the SVG alone.
   */
  test.describe('viewer paper (UI-13)', () => {
    // 1 × 20³: 4 tiers, 350 × 320 units; at 150%, 525 × 480 px, which with both paddings fits
    // the 1440 × 900 stage (686 × 620 px), centred, away from its inset shadow and the Export trigger
    const FOUR_TIERS = '8000';
    // Changed in UI-15 S5b CP4: opaque (it was translucent, alpha 0.35, set with the colour picker)
    const NAVY = { r: 20, g: 40, b: 90, a: 1 };

    /** The paper's and the zoom wrapper's boxes on screen, in CSS px */
    /** Once any zoom animation has ended: the final layout */
    const boxes = (page: Page) =>
      settleZoom(page).then(() => page.evaluate(() => {
        const rect = (el: Element) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        };
        const paper = document.querySelector('[data-numeral-paper]')!;
        const wrapper = paper.querySelector(':scope > [data-numeral-image]')!;
        return { paper: rect(paper), wrapper: rect(wrapper), svg: rect(wrapper.querySelector('svg.mep-svg')!), dpr: devicePixelRatio };
      }));

    test('keeps a fixed 12 px margin around the zoom wrapper, clear of the guides, which keep their geometry', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openWith(page, BOTH_ON);
      const viewer = await showNumber(page, FIVE_TIERS);
      const zoomIn = page.getByRole('button', { name: 'Zoom in' });
      const zoomOut = page.getByRole('button', { name: 'Zoom out' });
      for (const [level, button, presses] of [['100%', zoomIn, 0], ['25%', zoomOut, 3], ['125%', zoomIn, 4], ['150%', zoomIn, 1], ['400%', zoomIn, 3]] as const) {
        for (let i = 0; i < presses; i++) await button.click();
        await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
        await viewer.evaluate((el) => el.scrollTo(0, 0));
        const { paper, wrapper, svg } = await boxes(page);
        // The same 12 px at every zoom level, on all four sides: the padding does not zoom
        for (const [side, gap] of Object.entries({
          left: wrapper.left - paper.left, top: wrapper.top - paper.top,
          right: paper.right - wrapper.right, bottom: paper.bottom - wrapper.bottom,
        })) expect(gap, `${side} at ${level}`).toBeCloseTo(12, 1);
        // The zoom wrapper is the numeral's box, at its zoomed size
        expect(svg, level).toEqual(wrapper);
        expect(wrapper.width, level).toBeCloseTo(350 * (parseFloat(level) / 100), 1);

        // Every band and hairline lies within the zoom wrapper, never in the paper's margin
        const outside = await viewer.evaluate((el, w) =>
          [...el.querySelectorAll('[data-place-tier-band], [data-tier-hairline]')]
            .map((g) => g.getBoundingClientRect())
            .filter((r) => r.left < w.left - 0.5 || r.right > w.right + 0.5 || r.top < w.top - 0.5 || r.bottom > w.bottom + 0.5).length,
        wrapper);
        expect(outside, level).toBe(0);
        // Each band and each hairline spans the zoom wrapper exactly, from its left edge to its
        // right (UI-13), so the hairlines' ends meet the bands' sides
        const spans = (selector: string) => viewer.evaluate((el, selector) =>
          [...el.querySelectorAll(selector)].map((b) => {
            const r = b.getBoundingClientRect();
            return { left: r.left, right: r.right, width: r.width };
          }), selector);
        for (const [guide, count] of [['[data-place-tier-band]', 5], ['[data-tier-hairline]', 4]] as const) {
          const found = await spans(guide);
          expect(found, `${guide} at ${level}`).toHaveLength(count);
          for (const box of found) {
            expect(Math.abs(box.left - wrapper.left), `${guide} at ${level}: left`).toBeLessThanOrEqual(0.05);
            expect(Math.abs(box.right - wrapper.right), `${guide} at ${level}: right`).toBeLessThanOrEqual(0.05);
            expect(Math.abs(box.width - wrapper.width), `${guide} at ${level}: width`).toBeLessThanOrEqual(0.05);
          }
        }
        // And they keep their alignment with the tiers, the cards' insets and the gaps between them
        for (const result of [await checkBands(page, [5]), await checkHairlines(page, [5])]) {
          expect(result.checked, level).toBeGreaterThan(0);
          expect(result.problems, level).toEqual([]);
        }
      }
      // Hairlines between the tiers only: 4 for 5 tiers
      await expect(hairlines(page)).toHaveCount(4);
    });

    /**
     * Samples, from a screenshot of the paper at device resolution, four lines that cross from
     * the paper's padding into the SVG, one across each edge, all clear of the glyphs, the cards
     * and the hairlines: the side rows in the 4-unit gap between the top two tiers' cards, midway
     * between the upper card's bottom edge and the hairline's top edge (both cards and hairline
     * span the numeral's width since UI-13); the columns within the cards' 2-unit top and bottom
     * insets. Returns each line's pixels, in device pixels.
     */
    async function boundaryLines(page: Page) {
      await page.mouse.move(0, 0); // no card hovered
      // The page at its top, where the whole viewer is on screen, clear of the sticky header
      // (clicking the guide switches may have scrolled it)
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      const { paper, wrapper, dpr } = await boxes(page);
      const header = await page.evaluate(() => document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
      expect(paper.top, 'the paper below the page header').toBeGreaterThan(header);
      const unit = wrapper.width / 350;
      // Inside the paper's box, clear of its edge and shadow, which are drawn outside it
      const clip = {
        x: Math.ceil(paper.left) + 1, y: Math.ceil(paper.top) + 1,
        width: Math.floor(paper.right) - 1 - (Math.ceil(paper.left) + 1),
        height: Math.floor(paper.bottom) - 1 - (Math.ceil(paper.top) + 1),
      };
      // The upper card ends 2 units above the boundary at 80 units; the 1 px hairline is centred on it
      const tierGap = wrapper.top + (78 * unit + (80 * unit - 0.5)) / 2;
      const midX = wrapper.left + wrapper.width / 2;
      // [from, to] in CSS px, along x for a row and along y for a column, each across one edge
      const lines = {
        left: { along: 'x', at: tierGap, from: clip.x, to: wrapper.left + 8 * unit, edge: wrapper.left },
        right: { along: 'x', at: tierGap, from: wrapper.right - 8 * unit, to: clip.x + clip.width, edge: wrapper.right },
        top: { along: 'y', at: midX, from: clip.y, to: wrapper.top + 1 * unit, edge: wrapper.top },
        bottom: { along: 'y', at: midX, from: wrapper.bottom - 1 * unit, to: clip.y + clip.height, edge: wrapper.bottom },
      } as const;
      for (const [name, line] of Object.entries(lines)) {
        // Each line reaches at least 1.4 CSS px into the padding and into the SVG
        expect(Math.min(line.edge - line.from, line.to - line.edge), name).toBeGreaterThanOrEqual(1.4);
      }
      const png = await page.screenshot({ clip });
      return page.evaluate(async ({ data, clip, dpr, lines }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [image.width, image.height];
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const pixel = (x: number, y: number) => {
          const [r, g, b] = context.getImageData(x, y, 1, 1).data;
          return { r, g, b };
        };
        return {
          scale: image.width / clip.width,
          dpr,
          lines: Object.fromEntries(Object.entries(lines).map(([name, l]) => {
            const origin = l.along === 'x' ? clip.x : clip.y;
            const across = Math.round(((l.along === 'x' ? l.at - clip.y : l.at - clip.x)) * dpr);
            const [from, to] = [Math.ceil((l.from - origin) * dpr), Math.floor((l.to - origin) * dpr) - 1];
            const pixels = [];
            for (let p = from; p <= to; p++) pixels.push(l.along === 'x' ? pixel(p, across) : pixel(across, p));
            return [name, pixels];
          })),
        };
      }, { data: png.toString('base64'), clip, dpr, lines });
    }

    /** Expects every pixel of every line to be the background, composited once over the canvas */
    function expectSinglePaint(sampled: Awaited<ReturnType<typeof boundaryLines>>, expected: Rgb, what: string) {
      for (const [name, pixels] of Object.entries(sampled.lines)) {
        expect(pixels.length, `${what}, ${name}`).toBeGreaterThanOrEqual(4);
        for (const [i, p] of pixels.entries()) {
          for (const c of ['r', 'g', 'b'] as const) {
            // No seam: every pixel, on both sides of the edge, as its neighbour (rounding only)
            if (i > 0) expect(Math.abs(p[c] - pixels[i - 1][c]), `${what}, ${name}, pixel ${i}: ${JSON.stringify(pixels)}`).toBeLessThanOrEqual(1);
            // Painted once: a second translucent layer would darken it far beyond rounding
            expect(Math.abs(p[c] - expected[c]), `${what}, ${name}, pixel ${i}: ${JSON.stringify(p)} vs ${JSON.stringify(expected)}`).toBeLessThanOrEqual(2);
          }
        }
      }
    }

    for (const [dpr, themes] of [[1.5, ['light', 'dark']], [2, ['light']]] as const) {
      test.describe(`at ${dpr * 100}% display scaling`, () => {
        test.use({ deviceScaleFactor: dpr, viewport: { width: 1440, height: 900 } });

        for (const theme of themes) {
          test(`paints the background once across the padding and the SVG, with no seam, at 150% zoom, guides off and on (${theme})`, async ({ page }) => {
            // Pixel-by-pixel samplings at up to 200% display scaling: near the default 30 s when
            // tests run in parallel. Changed in UI-15 S5b CP4 (not yet run: CP5). Retired: the
            // translucent background case, which set its alpha with the settings panel's colour
            // picker; no control sets a translucent colour since CP4, and a saved translucent pair is
            // not restored, so a browser cannot reach it (and a second paint of an opaque colour
            // looks the same). The seam check stays, on the opaque background
            test.slow();
            for (const [name, background] of [['opaque white', { r: 255, g: 255, b: 255, a: 1 }]] as const) {
              await openWith(page, {
                'mayastack:theme': theme,
                'mayastack:backgroundColor': JSON.stringify(background),
                'mayastack:glyphColor': '{"r":0,"g":0,"b":0,"a":1}',
                'mayastack:showPlaceTierGuides': 'false',
                'mayastack:showTierHairlines': 'false',
              });
              const viewer = await showNumber(page, FOUR_TIERS);
              await expect(viewer.locator('svg.mep-svg rect').first()).toHaveAttribute(
                'fill',
                `rgba(${background.r}, ${background.g}, ${background.b}, ${background.a})`
              );
              for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Zoom in' }).click(); // 125%, 150%
              await expect(zoomLevel(page)).toHaveText('150%');
              await viewer.scrollIntoViewIfNeeded();
              // Short enough to be centred, so nothing scrolls
              expect(await viewer.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
              const expected = over(background, BACKDROP[theme]);

              const off = await boundaryLines(page);
              expect(off.dpr).toBe(dpr);
              expect(off.scale).toBeCloseTo(dpr, 1);
              // A fractional device-pixel position, where separately painted areas would leave a seam
              expectSinglePaint(off, expected, `${name}, guides off`);

              await bandsSwitch(page).click();
              await hairlinesSwitch(page).click();
              await expect(bands(page)).toHaveCount(4);
              await expect(hairlines(page)).toHaveCount(3);
              expectSinglePaint(await boundaryLines(page), expected, `${name}, guides on`);
              // Reset for the next background (saved preferences, overridden by the next init script)
              await page.evaluate(() => localStorage.clear());
            }
          });
        }
      });
    }

    // Changed in UI-15 S5b CP4 (not yet run: CP5): an opaque background, saved and restored, in place
    // of a translucent one set with the settings panel's colour picker ("… with the SVG’s own
    // translucent background and size unchanged"), which no control can set since CP4
    test('exports neither the paper nor its padding, with the SVG’s own background and size unchanged', async ({ page }) => {
      await openWith(page, {
        'mayastack:backgroundColor': JSON.stringify(NAVY),
        'mayastack:glyphColor': '{"r":0,"g":0,"b":0,"a":1}',
      });
      const viewer = await showNumber(page, FOUR_TIERS);
      await expect(viewer.locator('svg.mep-svg rect').first()).toHaveAttribute('fill', 'rgba(20, 40, 90, 1)');
      const svgBefore = await exportFile(page, 'svg');
      const pngBefore = await exportFile(page, 'png');
      await page.getByRole('button', { name: '📦 Export' }).click(); // close the menu

      // Zoomed and with both guides, where the paper paints the background on screen
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await expect(zoomLevel(page)).toHaveText('125%');
      await bandsSwitch(page).click();
      await hairlinesSwitch(page).click();
      const svgAfter = await exportFile(page, 'svg');
      const pngAfter = await exportFile(page, 'png');
      expect(svgAfter.data.equals(svgBefore.data)).toBe(true);
      expect(pngAfter.data.equals(pngBefore.data)).toBe(true);

      // The SVG's background rectangle keeps its fill in the file; no paper, padding or edge
      const svg = svgAfter.data.toString('utf-8');
      expect(svg).toMatch(/^<svg[^>]* width="350" height="320"/);
      expect(svg).toMatch(/<rect x="0" y="0" width="100%" height="100%" fill="rgba\(20, 40, 90, 1\)"/);
      expect(svg).not.toMatch(/numeral-paper|ring-|shadow|padding/);
      // The PNG is the numeral alone, at its own size, its corner the background
      expect(pngSize(pngAfter.data)).toEqual({ width: 350, height: 320 });
      const corner = await page.evaluate(async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [image.width, image.height];
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const [r, g, b, a] = context.getImageData(1, 1, 1, 1).data;
        return { r, g, b, a };
      }, pngAfter.data.toString('base64'));
      expect(corner.a).toBe(255);
      for (const c of ['r', 'g', 'b'] as const) expect(Math.abs(corner[c] - NAVY[c])).toBeLessThanOrEqual(3);
    });
  });
});

test.describe('zoom animation (UI-13 slice 6)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  /** Something the sampler does in the page, at a frame: a zoom control, a scroll, or a stage resize */
  type Step =
    | { at: number; do: 'zoom in' | 'zoom out' | 'reset' | 'key +' | 'key -' }
    | { at: number; do: 'scroll by'; top: number }
    | { at: number; do: 'stage height'; height: string };

  /**
   * Samples every frame in the page, from just before the first step until the paper has had no
   * running animation for 3 frames (at most 2 s): the numeral image's box as drawn, the stage's
   * scroll extent and position, and the paper's running animations; and every animation started
   * on the paper meanwhile, with its final play state. Each frame is sampled first, as painted,
   * then its steps run, in the page, so a step lands during an animation deterministically; the
   * next frame is the first to show its result. Clicks and key events are the real controls'
   * (`click()` and `keydown` on the viewer), handled by React.
   * The viewer's `stage height` step sets an inline height on the stage, as a layout change would,
   * and an empty height removes it again: a test-only resize, observed by the viewer.
   */
  const sample = (page: Page, steps: Step[]) =>
    page.evaluate(async (steps) => {
      const viewer = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
      const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
      const image = document.querySelector<HTMLElement>('[data-numeral-image]')!;
      const units = document.querySelector<SVGSVGElement>('svg.mep-svg')!.viewBox.baseVal.width;
      const button = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
      const frames: {
        image: { left: number; top: number; width: number; height: number };
        centre: { x: number; y: number };
        pxPerUnit: number;
        scrollWidth: number;
        scrollHeight: number;
        scrollTop: number;
        animations: { duration: unknown; easing: unknown; transform: string }[];
      }[] = [];
      // Every animation started on the paper, also one cancelled before any frame sampled it
      const seen: Animation[] = [];
      const animate = paper.animate;
      paper.animate = function (...args: Parameters<HTMLElement['animate']>) {
        const animation = animate.apply(paper, args);
        seen.push(animation);
        return animation;
      };
      const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      let still = 0;
      for (let frame = 0; frame < 120 && still < 3; frame++) {
        await nextFrame();
        const r = image.getBoundingClientRect();
        const v = viewer.getBoundingClientRect();
        const pxPerUnit = r.width / units;
        const running = paper.getAnimations();
        frames.push({
          image: { left: r.left, top: r.top, width: r.width, height: r.height },
          centre: {
            x: (v.left + viewer.clientLeft + viewer.clientWidth / 2 - r.left) / pxPerUnit,
            y: (v.top + viewer.clientTop + viewer.clientHeight / 2 - r.top) / pxPerUnit,
          },
          pxPerUnit,
          scrollWidth: viewer.scrollWidth,
          scrollHeight: viewer.scrollHeight,
          scrollTop: viewer.scrollTop,
          animations: running.map((a) => {
            const timing = a.effect!.getTiming();
            return { duration: timing.duration, easing: timing.easing, transform: getComputedStyle(paper).transform };
          }),
        });
        const lastStep = Math.max(...steps.map((s) => s.at));
        still = frame >= lastStep && running.length === 0 ? still + 1 : 0;
        // Then this frame's steps: sampled from the next frame on
        for (const step of steps.filter((s) => s.at === frame)) {
          if (step.do === 'zoom in') button('Zoom in').click();
          else if (step.do === 'zoom out') button('Zoom out').click();
          else if (step.do === 'reset') button('Reset').click();
          else if (step.do === 'key +' || step.do === 'key -') {
            viewer.dispatchEvent(new KeyboardEvent('keydown', { key: step.do.slice(-1), bubbles: true, cancelable: true }));
          } else if (step.do === 'scroll by') viewer.scrollBy({ top: step.top, behavior: 'instant' });
          else if (step.do === 'stage height') viewer.style.height = step.height;
        }
      }
      delete (paper as Partial<HTMLElement>).animate; // the prototype's again
      return {
        frames,
        animations: seen.map((a) => a.playState),
        paperTransform: getComputedStyle(paper).transform,
        paperStyle: paper.getAttribute('style'),
      };
    }, steps);

  type Sampled = Awaited<ReturnType<typeof sample>>;

  /** How far each frame's drawn centre point is from a point, in CSS px at the drawn scale */
  const drift = ({ frames }: Sampled, point: { x: number; y: number }) =>
    frames.map((f) => Math.max(Math.abs(f.centre.x - point.x), Math.abs(f.centre.y - point.y)) * f.pxPerUnit);

  /** Counts the paper's `animate` calls from now on, whatever triggers them */
  const countAnimations = (page: Page) =>
    page.evaluate(() => {
      const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
      const original = paper.animate.bind(paper);
      (window as unknown as { zoomAnimations: number }).zoomAnimations = 0;
      paper.animate = (...args: Parameters<HTMLElement['animate']>) => {
        (window as unknown as { zoomAnimations: number }).zoomAnimations++;
        return original(...args);
      };
    });
  const animationCount = (page: Page) => page.evaluate(() => (window as unknown as { zoomAnimations: number }).zoomAnimations);

  /** The 99-tier numeral, scrolled to its middle, where no zoom is clamped; the point at the centre */
  async function showLargeAtMiddle(page: Page) {
    const viewer = await showNumber(page, MAX_DIGITS);
    await viewer.scrollIntoViewIfNeeded();
    await viewer.evaluate((el) => el.scrollTo({ top: (el.scrollHeight - el.clientHeight) / 2, behavior: 'instant' }));
    // The scroll event arrives, and is taken as the user's view
    await viewer.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return viewer;
  }

  /** The point at the stage's centre in the final layout, in SVG units, once nothing animates */
  const layoutCentre = async (page: Page) => {
    await settleZoom(page);
    return page.evaluate(() => {
      const viewer = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
      const r = document.querySelector('[data-numeral-image]')!.getBoundingClientRect();
      const v = viewer.getBoundingClientRect();
      const pxPerUnit = r.width / document.querySelector<SVGSVGElement>('svg.mep-svg')!.viewBox.baseVal.width;
      return {
        x: (v.left + viewer.clientLeft + viewer.clientWidth / 2 - r.left) / pxPerUnit,
        y: (v.top + viewer.clientTop + viewer.clientHeight / 2 - r.top) / pxPerUnit,
      };
    });
  };

  test('eases the paper from the earlier scale to the final layout, keeping the anchor, zooming in and out', async ({ page }) => {
    await showLargeAtMiddle(page);
    const point = await layoutCentre(page);

    for (const [step, from, to] of [['zoom in', 350, 437.5], ['zoom out', 437.5, 350], ['zoom out', 350, 262.5]] as const) {
      const sampled = await sample(page, [{ at: 1, do: step }]);
      const { frames } = sampled;
      // From the frame after the step's, the zoom's first laid out
      const after = frames.slice(2);
      // One animation, on the paper, with the approved timing; ended with nothing left on the paper
      expect(sampled.animations, step).toEqual(['finished']);
      const timings = after.flatMap((f) => f.animations);
      expect(timings.length, `${step}: frames animated`).toBeGreaterThanOrEqual(3);
      for (const t of timings) expect([t.duration, t.easing], step).toEqual([200, 'cubic-bezier(0.4, 0, 0.2, 1)']);
      expect(sampled.paperTransform, step).toBe('none');
      expect(sampled.paperStyle, step).not.toMatch(/transform/);
      // Drawn at the earlier size at first, then easing, only ever between the two, to the final one
      expect(frames[0].image.width, step).toBeCloseTo(from, 1);
      const widths = after.map((f) => f.image.width);
      for (const w of widths) expect(Math.min(from, to) - 0.5 <= w && w <= Math.max(from, to) + 0.5, `${step}: ${w}`).toBe(true);
      expect(widths.some((w) => Math.abs(w - from) > 1 && Math.abs(w - to) > 1), `${step}: an intermediate frame`).toBe(true);
      expect(widths.at(-1), step).toBeCloseTo(to, 3);
      // The anchor stays at the centre in every frame, and the scrollable area is the final layout's throughout
      for (const [i, d] of drift(sampled, point).entries()) expect(d, `${step}, frame ${i}`).toBeLessThanOrEqual(1);
      const final = frames.at(-1)!;
      for (const f of after) expect([f.scrollWidth, f.scrollHeight], step).toEqual([final.scrollWidth, final.scrollHeight]);
    }
    // The final layout: the paper's 12 px padding, and the exact width
    const paper = await page.evaluate(() => {
      const p = document.querySelector('[data-numeral-paper]')!.getBoundingClientRect();
      const i = document.querySelector('[data-numeral-image]')!.getBoundingClientRect();
      return [i.left - p.left, i.top - p.top, p.right - i.right, p.bottom - i.bottom, i.width];
    });
    for (const gap of paper.slice(0, 4)) expect(gap).toBeCloseTo(12, 1);
    expect(paper[4]).toBeCloseTo(262.5, 3);
  });

  test('keeps the anchor and the final scrollable area through 25% to 400% and back, on the 99-tier numeral', async ({ page }) => {
    test.slow();
    await showLargeAtMiddle(page);
    const point = await layoutCentre(page);
    // With the keyboard shortcuts, each step's animation running to its end
    const expected = [262.5, 175, 87.5, 175, 262.5, 350, 437.5, 525, 700, 1050, 1400, 1050, 700, 525, 437.5, 350];
    const keys = ['-', '-', '-', '+', '+', '+', '+', '+', '+', '+', '+', '-', '-', '-', '-', '-'] as const;
    for (const [i, key] of keys.entries()) {
      const sampled = await sample(page, [{ at: 1, do: `key ${key}` }]);
      const what = `step ${i + 1} (${key}) to ${expected[i]} px`;
      expect(sampled.animations, what).toEqual(['finished']);
      const final = sampled.frames.at(-1)!;
      expect(final.image.width, what).toBeCloseTo(expected[i], 3);
      for (const f of sampled.frames.slice(2)) expect([f.scrollWidth, f.scrollHeight], what).toEqual([final.scrollWidth, final.scrollHeight]);
      expect(Math.max(...drift(sampled, point)), what).toBeLessThanOrEqual(1);
    }
    await expect(zoomLevel(page)).toHaveText('100%');
  });

  test('animates the real controls and the keyboard shortcuts, but not Reset, a new numeral, Date mode or a limit', async ({ page }) => {
    const viewer = await showNumber(page, FIFTY_DIGITS);
    await countAnimations(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await settleZoom(page);
    await viewer.focus();
    await page.keyboard.press('+');
    await settleZoom(page);
    await page.keyboard.press('-');
    await settleZoom(page);
    expect(await animationCount(page)).toBe(3);
    // Reset, the button and 0: instant
    await page.getByRole('button', { name: 'Reset' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await settleZoom(page);
    await viewer.focus();
    await page.keyboard.press('0');
    await expect(zoomLevel(page)).toHaveText('100%');
    expect(await animationCount(page)).toBe(4);
    // A new numeral, and Date mode: no animation
    await showNumber(page, '8000');
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    await expect(page.getByRole('img', { name: /^Mayan numerals for day 15/ })).toBeVisible();
    expect(await page.locator('[data-numeral-paper]').evaluate((p) => p.getAnimations().length)).toBe(0);
    // At the limit, a further zoom changes nothing and animates nothing (the paper may be new)
    await countAnimations(page);
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomLevel(page)).toHaveText(/^400%/);
    await settleZoom(page);
    const atLimit = await animationCount(page);
    // aria-disabled at the limit, so not clickable for Playwright: the click event itself
    await page.getByRole('button', { name: 'Zoom in' }).dispatchEvent('click');
    await expect(zoomLevel(page)).toHaveText(/^400%/);
    expect(await animationCount(page)).toBe(atLimit);
    expect(await page.locator('[data-numeral-paper]').evaluate((p) => p.getAnimations().length)).toBe(0);
  });

  test('follows each Date-mode zoom with the numeral centred, as without the animation', async ({ page }) => {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 25th, \d{4}$/ }).first().click();
    await expect(page.getByRole('img', { name: /^Mayan numerals for day 25/ })).toBeVisible();
    await page.getByRole('group', { name: 'Numeral viewer' }).scrollIntoViewIfNeeded();
    // 350 × 240 units: centred in the stage at 100% and at 125%, so the anchor is its middle
    const point = await layoutCentre(page);
    expect(point.x).toBeCloseTo(175, 0);
    for (const step of ['zoom in', 'zoom out'] as const) {
      const sampled = await sample(page, [{ at: 1, do: step }]);
      expect(sampled.animations, step).toEqual(['finished']);
      expect(Math.max(...drift(sampled, point)), step).toBeLessThanOrEqual(1);
    }
    await expect(zoomLevel(page)).toHaveText('100%');
  });

  test('retargets rapid zooms from where the numeral is drawn, one animation at a time, ending exactly', async ({ page }) => {
    await showLargeAtMiddle(page);
    const point = await layoutCentre(page);
    // Four zooms in, two frames apart (100% → 125% → 150% → 200% → 300%), then two out (200%,
    // 150%): each during the previous one's animation
    const sampled = await sample(page, [
      { at: 1, do: 'zoom in' },
      { at: 3, do: 'zoom in' },
      { at: 5, do: 'zoom in' },
      { at: 7, do: 'key +' },
      { at: 9, do: 'zoom out' },
      { at: 11, do: 'key -' },
    ]);
    expect(sampled.animations).toEqual(['idle', 'idle', 'idle', 'idle', 'idle', 'finished']);
    for (const f of sampled.frames) expect(f.animations.length).toBeLessThanOrEqual(1);
    // No jump back at a retarget: each new animation continues from where the numeral is drawn,
    // so every frame's drawn width is between the previous frame's and the layout width then in
    // effect (laid out from the frame after each step's), never past either. A restart from
    // either layout would leave that range. Changed deliberately with the slower-starting easing
    // (2026-11-07): the zoom out at frame 9 can still grow the numeral, drawn short of the 300%
    // layout, towards 200%'s, so "only shrinks after frame 9" no longer holds; this checks the
    // same property directly
    const widths = sampled.frames.map((f) => f.image.width);
    const layoutWidth = (frame: number) => {
      const done = [350, 437.5, 525, 700, 1050, 700, 525].slice(0, 1 + [1, 3, 5, 7, 9, 11].filter((at) => at < frame).length);
      return done.at(-1)!;
    };
    for (let i = 1; i < widths.length; i++) {
      const [from, to] = [widths[i - 1], layoutWidth(i)];
      const within = Math.min(from, to) - 0.5 <= widths[i] && widths[i] <= Math.max(from, to) + 0.5;
      expect(within, `frame ${i}: ${widths[i]}, not from ${from} towards ${to} (${widths})`).toBe(true);
    }
    // The anchor holds in every frame, and the end is the final layout of 150%, exactly
    expect(Math.max(...drift(sampled, point))).toBeLessThanOrEqual(1);
    expect(widths.at(-1)).toBeCloseTo(525, 3);
    expect(sampled.paperTransform).toBe('none');
    await expect(zoomLevel(page)).toHaveText('150%');
  });

  test('ends the animation for a resize during it, and keeps the anchor through resizes during and after', async ({ page }) => {
    const viewer = await showLargeAtMiddle(page);
    const point = await layoutCentre(page);
    // The stage made shorter two frames into the zoom's animation
    const during = await sample(page, [{ at: 1, do: 'zoom in' }, { at: 3, do: 'stage height', height: '300px' }]);
    expect(during.animations).toEqual(['idle']); // cancelled by the resize correction, not finished
    expect(during.paperTransform).toBe('none');
    // In every frame, the resize's correction included
    expect(Math.max(...drift(during, point))).toBeLessThanOrEqual(1);
    expect(await viewer.evaluate((el) => el.clientHeight)).toBeLessThan(300);
    // Back to its own height, then the window resized immediately after the next zoom
    await sample(page, [{ at: 1, do: 'stage height', height: '' }]);
    expect((await layoutCentre(page)).y).toBeCloseTo(point.y, 0);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.setViewportSize({ width: 1024, height: 768 });
    await settleZoom(page);
    const after = await layoutCentre(page);
    const pxPerUnit = 350 / 350;
    expect(Math.abs(after.y - point.y) * pxPerUnit).toBeLessThanOrEqual(1);
    expect(Math.abs(after.x - point.x) * pxPerUnit).toBeLessThanOrEqual(1);
  });

  test('ends the animation for the user’s scrolling, which then becomes the view to keep', async ({ page }) => {
    const viewer = await showLargeAtMiddle(page);
    const scrolled = await sample(page, [{ at: 1, do: 'zoom in' }, { at: 3, do: 'scroll by', top: 400 }]);
    expect(scrolled.animations).toEqual(['idle']);
    expect(scrolled.paperTransform).toBe('none');
    // The scrolled-to point is kept by the next zoom
    const point = await layoutCentre(page);
    const next = await sample(page, [{ at: 1, do: 'zoom out' }]);
    expect(Math.max(...drift(next, point))).toBeLessThanOrEqual(1);

    // A real mouse wheel, right after a zoom: the view follows it once its animation has ended
    const box = (await viewer.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const top = await viewer.evaluate((el) => el.scrollTop);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.mouse.wheel(0, 500);
    await expect.poll(() => viewer.evaluate((el) => el.scrollTop)).toBeGreaterThan(top + 100);
    await settleZoom(page);
    const wheeled = await layoutCentre(page);
    const kept = await sample(page, [{ at: 1, do: 'zoom in' }]);
    expect(Math.max(...drift(kept, wheeled))).toBeLessThanOrEqual(1);
  });

  test('zooms at once, with no animation, when reduced motion is preferred, and animates again without it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await showLargeAtMiddle(page);
    const point = await layoutCentre(page);
    // Levels at which the numeral fits the stage's width (125%, 100% and 75% at 1280 px); wider
    // levels with reduced motion are tested in the click-only group's reduced-motion tests,
    // with the zoom wrapper's own transitions
    const reduced = await sample(page, [{ at: 1, do: 'zoom in' }, { at: 4, do: 'key -' }, { at: 7, do: 'zoom out' }]);
    expect(reduced.animations).toEqual([]);
    // Nor on the zoom wrapper: no transitions, which the global reduced-motion rule would give it
    expect(await page.locator('[data-numeral-image]').evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none');
    for (const f of reduced.frames) expect(f.animations).toEqual([]);
    // Each zoom's final width from its first laid-out frame on, never an intermediate one
    expect(reduced.frames.map((f) => f.image.width)).toEqual([350, 350, 437.5, 437.5, 437.5, 350, 350, 350, 262.5, 262.5]);
    expect(Math.max(...drift(reduced, point))).toBeLessThanOrEqual(1);

    // A change of preference applies from the next zoom
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const animated = await sample(page, [{ at: 1, do: 'zoom out' }]);
    expect(animated.animations).toEqual(['finished']);
  });

  test('exports the same SVG after an animated zoom has ended as before it', async ({ page }) => {
    await showNumber(page, FIFTY_DIGITS);
    const before = await exportFile(page, 'svg');
    await page.getByRole('button', { name: '📦 Export' }).click(); // close the menu
    const sampled = await sample(page, [{ at: 1, do: 'zoom in' }, { at: 2, do: 'zoom in' }]);
    expect(sampled.animations).toEqual(['idle', 'finished']);
    const after = await exportFile(page, 'svg');
    expect(after.data.equals(before.data)).toBe(true);
  });

  /*
   * UI-10, changed deliberately in UI-13 slice 3a-2: while a zoom animation runs the labels are
   * hidden, and the gutters stay visible, opaque and laid out, whether the zoomed layout fits the
   * stage or scrolls sideways: they are drawn moving with the paper (their own animation, checked
   * frame by frame in the next test), so the paper no longer slides under them and no background
   * has to clear. Their layout (offsets, which ignore transforms) never changes for the zoom.
   */
  test('keeps the annotation gutters opaque and laid out while zooming out, with the labels hidden, whether the layout fits or scrolls', async ({ page }) => {
    // With the gutters shown, the stage content and the paper have no horizontal padding (UI-13):
    // up to 150% the numeral and its gutters fit (525 + 96 px), their group centred; at 200%
    // (700 + 96 px) and above they do not, and the stage scrolls sideways under the sticky gutters
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.addInitScript(() => localStorage.setItem('mayastack:showTierAnnotations', 'true'));
    await page.reload();
    const viewer = await showNumber(page, '3047620');
    await viewer.scrollIntoViewIfNeeded();
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });

    // Whether the layout fits the stage sideways before the zoom, and at its level
    for (const [from, to, clicksIn, fitsBefore, fitsAfter] of [
      ['125%', '100%', 1, true, true],
      ['150%', '125%', 2, true, true],
      ['200%', '150%', 2, false, true],
      ['300%', '200%', 2, false, false],
    ] as const) {
      for (let i = 0; i < clicksIn; i++) await zoomIn.click();
      await expect(zoomLevel(page)).toHaveText(new RegExp(`^${from}`));
      await settleZoom(page);
      // The viewer clears its mark in the animation's own end handler
      await expect(viewer).not.toHaveAttribute('data-zooming');

      const result = await page.evaluate(async () => {
        const stage = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
        const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
        const gutters = [...document.querySelectorAll<HTMLElement>('[data-numeral-annotations]')];
        const boxes = [...document.querySelectorAll<HTMLElement>('[data-numeral-annotations-box]')];
        const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        // The gutters, their labels, the gutters' and the paper's untransformed layout (offsets
        // ignore transforms, which both are drawn with meanwhile), and the scroll
        const snapshot = () => ({
          visibility: gutters.map((g) => getComputedStyle(g).visibility),
          opacity: gutters.map((g) => getComputedStyle(g).opacity),
          background: gutters.map((g) => getComputedStyle(g).backgroundColor),
          labels: boxes.map((b) => getComputedStyle(b).visibility),
          display: gutters.map((g) => getComputedStyle(g).display),
          gutters: gutters.map((g) => [g.offsetLeft, g.offsetTop, g.offsetWidth, g.offsetHeight]),
          paper: [paper.offsetLeft, paper.offsetTop, paper.offsetWidth, paper.offsetHeight],
          scroll: [stage.scrollLeft, stage.scrollTop],
          fits: stage.scrollWidth <= stage.clientWidth,
        });
        const settledBefore = snapshot();
        // The real control. React renders the click's update in a microtask, and the animation
        // starts in its layout effect: sampled once that has run, well within the 200 ms (checked
        // below by the animation still running)
        document.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!.click();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const running = paper.getAnimations().length;
        const zooming = stage.getAttribute('data-zooming');
        const during = snapshot();
        // Waits on the animation itself, then a frame for the viewer's own end handler
        for (let a = paper.getAnimations(); a.length > 0; a = paper.getAnimations()) {
          await Promise.all(a.map((x) => x.finished.catch(() => undefined)));
        }
        await nextFrame();
        return { settledBefore, running, zooming, during, after: snapshot(), stillZooming: stage.hasAttribute('data-zooming') };
      });

      const label = `${from} → ${to}`;
      await expect(zoomLevel(page)).toHaveText(new RegExp(`^${to}`));
      const settled = result.settledBefore;
      // Before the zoom: gutters and labels shown, opaque; the layout fits the stage, or not, as intended
      expect(settled.visibility, label).toEqual(['visible', 'visible']);
      expect(settled.labels, label).toEqual(['visible', 'visible']);
      expect(settled.opacity, label).toEqual(['1', '1']);
      expect(settled.display, label).toEqual(['flex', 'flex']);
      expect(settled.background[0], label).not.toBe('rgba(0, 0, 0, 0)');
      expect(settled.background[1], label).toBe(settled.background[0]);
      expect(settled.fits, label).toBe(fitsBefore);
      expect(result.after.fits, label).toBe(fitsAfter);
      // During the animation, marked for the zoomed layout: the labels hidden; the gutters still
      // visible, laid out and opaque, whether it fits or scrolls sideways
      expect([result.running, result.zooming], label).toEqual([1, fitsAfter ? 'fit' : '']);
      expect(result.during.labels, label).toEqual(['hidden', 'hidden']);
      expect(result.during.visibility, label).toEqual(['visible', 'visible']);
      expect(result.during.opacity, label).toEqual(['1', '1']);
      expect(result.during.display, label).toEqual(['flex', 'flex']);
      expect(result.during.background, label).toEqual(settled.background);
      // Afterwards: as before the zoom
      expect(result.stillZooming, label).toBe(false);
      expect(result.after.labels, label).toEqual(['visible', 'visible']);
      expect(result.after.visibility, label).toEqual(['visible', 'visible']);
      expect(result.after.background, label).toEqual(settled.background);
      // Hiding and showing the labels moves no layout and no scroll position: the gutters' and the
      // paper's untransformed layout and the scroll are the same during and after
      expect(result.during.gutters, label).toEqual(result.after.gutters);
      expect(result.during.paper, label).toEqual(result.after.paper);
      expect(result.during.scroll, label).toEqual(result.after.scroll);
      for (const r of result.after.gutters) expect(r[2], label).toBeCloseTo(48, 1);
    }
  });

  /*
   * UI-13, slice 3a-2: the annotation gutters are drawn moving with the paper, each from where it
   * was drawn to its final place sideways, and on the paper's drawn top and bottom. Sampled in the
   * page: just before the zoom, right after it starts (microtasks only, so no frame has passed and
   * the animations are at their start), every frame until nothing has animated for 2 frames, and
   * settled. At 1600 px the stage fits the five-tier numeral and its gutters up to 150%, and
   * scrolls sideways from 200%.
   */
  type GutterAction = { at: number; do: 'zoom in' | 'zoom out' | 'scroll by'; left?: number };

  const sampleGutters = (page: Page, first: 'zoom in' | 'zoom out', later: GutterAction[] = []) =>
    page.evaluate(
      async ({ first, later }) => {
        const stage = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
        const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
        const gutter = (side: string) => document.querySelector<HTMLElement>(`[data-numeral-annotations="${side}"]`)!;
        const box = (el: HTMLElement) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const snap = () => ({
          paper: box(paper),
          start: box(gutter('start')),
          end: box(gutter('end')),
          paperAnimations: paper.getAnimations().length,
          gutterAnimations: gutter('start').getAnimations().length + gutter('end').getAnimations().length,
          fits: stage.scrollWidth <= stage.clientWidth,
        });
        const button = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
        const act = async (what: 'zoom in' | 'zoom out') => {
          button(what === 'zoom in' ? 'Zoom in' : 'Zoom out').click();
          // React renders the click in a microtask, and starts the animations in its layout effect
          await Promise.resolve();
          await Promise.resolve();
        };
        const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const before = snap();
        await act(first);
        const atStart = snap();
        const frames: (ReturnType<typeof snap> & { frame: number })[] = [];
        const replaced: { before: ReturnType<typeof snap>; after: ReturnType<typeof snap> }[] = [];
        let still = 0;
        for (let frame = 0; frame < 120 && still < 2; frame++) {
          await nextFrame();
          const now = snap();
          frames.push({ ...now, frame });
          const pending = later.some((s) => s.at > frame);
          still = !pending && now.paperAnimations + now.gutterAnimations === 0 ? still + 1 : 0;
          for (const step of later.filter((s) => s.at === frame)) {
            if (step.do === 'scroll by') stage.scrollBy({ left: step.left ?? 0, behavior: 'instant' });
            else {
              const was = snap();
              await act(step.do);
              replaced.push({ before: was, after: snap() });
            }
          }
        }
        return { before, atStart, frames, replaced, settled: snap() };
      },
      { first, later }
    );

  type GutterSampled = Awaited<ReturnType<typeof sampleGutters>>;

  /**
   * Checks a sampled zoom. With the gutters shown, the paper has no horizontal padding (UI-13), so
   * its animation scales none beside them: no gap opens between the paper and a gutter in any
   * frame (with the 12 px padding, one of 12 px × |scale − 1| opened at the start). While the
   * layout fits before and after, the paper also never slides under a gutter: they touch.
   */
  const checkGutterZoom = (sampled: GutterSampled, label: string) => {
    const { before, atStart, frames, settled } = sampled;
    // Rounding of drawn boxes only
    const tolerance = 0.5;
    const fitsThroughout = before.fits && settled.fits;
    // Started together: the paper's animation and both gutters'
    expect([atStart.paperAnimations, atStart.gutterAnimations], `${label}: started`).toEqual([1, 2]);
    // No jump at the start: each gutter is drawn where it was
    for (const side of ['start', 'end'] as const) {
      expect(Math.abs(atStart[side].left - before[side].left), `${label}: ${side} at the start`).toBeLessThanOrEqual(0.5);
    }
    const checked = [atStart, ...frames];
    for (const [i, f] of checked.entries()) {
      const at = `${label}, sample ${i}`;
      for (const side of ['start', 'end'] as const) {
        // On the paper's drawn top and bottom, in every frame
        expect(Math.abs(f[side].top - f.paper.top), `${at}: ${side} top`).toBeLessThanOrEqual(0.5);
        expect(Math.abs(f[side].bottom - f.paper.bottom), `${at}: ${side} bottom`).toBeLessThanOrEqual(0.5);
        expect(f[side].right - f[side].left, `${at}: ${side} width`).toBeCloseTo(48, 0);
      }
      // No gap between the paper and either gutter
      expect(f.paper.left - f.start.right, `${at}: start-side gap`).toBeLessThanOrEqual(tolerance);
      expect(f.end.left - f.paper.right, `${at}: end-side gap`).toBeLessThanOrEqual(tolerance);
      if (fitsThroughout) {
        expect(Math.abs(f.paper.left - f.start.right), `${at}: start side touches`).toBeLessThanOrEqual(tolerance);
        expect(Math.abs(f.end.left - f.paper.right), `${at}: end side touches`).toBeLessThanOrEqual(tolerance);
      }
    }
    // Something was drawn part-way, and it ended: nothing left running, nothing transformed
    expect(frames.some((f) => f.gutterAnimations === 2), `${label}: animated frames`).toBe(true);
    expect([settled.paperAnimations, settled.gutterAnimations], `${label}: ended`).toEqual([0, 0]);
    // No jump at the end: the last animated frame is already close to the final place
    const lastAnimated = [...frames].reverse().find((f) => f.gutterAnimations > 0)!;
    for (const side of ['start', 'end'] as const) {
      const travel = Math.abs(settled[side].left - before[side].left);
      expect(Math.abs(settled[side].left - lastAnimated[side].left), `${label}: ${side} at the end`).toBeLessThanOrEqual(
        Math.max(1, 0.2 * travel)
      );
    }
  };

  async function showAnnotatedAt1600(page: Page) {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.addInitScript(() => localStorage.setItem('mayastack:showTierAnnotations', 'true'));
    await page.reload();
    const viewer = await showNumber(page, '3047620');
    await viewer.scrollIntoViewIfNeeded();
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);
    return viewer;
  }

  test('moves the annotation gutters with the paper, frame by frame, fitting, overflowing and across the boundary, both ways', async ({ page }) => {
    await showAnnotatedAt1600(page);
    for (const [step, zFrom, zTo, fitsBefore, fitsAfter] of [
      ['zoom in', 1, 1.25, true, true],
      ['zoom in', 1.25, 1.5, true, true],
      ['zoom in', 1.5, 2, true, false],
      ['zoom in', 2, 3, false, false],
      ['zoom out', 3, 2, false, false],
      ['zoom out', 2, 1.5, false, true],
      ['zoom out', 1.5, 1.25, true, true],
      ['zoom out', 1.25, 1, true, true],
    ] as const) {
      const label = `${zFrom * 100}% → ${zTo * 100}%`;
      const sampled = await sampleGutters(page, step);
      expect([sampled.before.fits, sampled.settled.fits], label).toEqual([fitsBefore, fitsAfter]);
      checkGutterZoom(sampled, label);
      await expect(zoomLevel(page)).toHaveText(new RegExp(`^${zTo * 100}%`));
    }
  });

  test('moves them from the scroll limits, where a gutter starts or stops sticking', async ({ page }) => {
    const viewer = await showAnnotatedAt1600(page);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomLevel(page)).toHaveText(/^200%/);
    await settleZoom(page);
    for (const [limit, label] of [['start', 'from the scroll start'], ['end', 'from the scroll end']] as const) {
      await viewer.evaluate(
        (el, limit) => el.scrollTo({ left: limit === 'start' ? 0 : el.scrollWidth, behavior: 'instant' }),
        limit
      );
      await viewer.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const zoomedIn = await sampleGutters(page, 'zoom in');
      // At a limit one gutter is in the flow and the other stuck: both flush with the stage's
      // edges, as the stage content has no horizontal padding while they are shown (UI-13)
      const stage = await viewer.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left + el.clientLeft, right: r.left + el.clientLeft + el.clientWidth };
      });
      expect(Math.abs(zoomedIn.before.start.left - stage.left), `${label}: start`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(stage.right - zoomedIn.before.end.right), `${label}: end`).toBeLessThanOrEqual(0.5);
      checkGutterZoom(zoomedIn, `200% → 300% ${label}`);
      checkGutterZoom(await sampleGutters(page, 'zoom out'), `300% → 200% after the ${label}`);
    }
  });

  test('replaces a zoom across the boundary from where the gutters are drawn, and ends them with a scroll or at once with reduced motion', async ({ page }) => {
    const viewer = await showAnnotatedAt1600(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomLevel(page)).toHaveText(/^150%/);
    await settleZoom(page);

    // 150% → 200% (fit → overflow), replaced at frame 3 by 200% → 300%
    const replaced = await sampleGutters(page, 'zoom in', [{ at: 3, do: 'zoom in' }]);
    expect(replaced.replaced).toHaveLength(1);
    const [swap] = replaced.replaced;
    expect([swap.after.paperAnimations, swap.after.gutterAnimations]).toEqual([1, 2]);
    for (const side of ['start', 'end'] as const) {
      expect(Math.abs(swap.after[side].left - swap.before[side].left), `${side} at the replacement`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(swap.after[side].top - swap.before[side].top), `${side} top at the replacement`).toBeLessThanOrEqual(
        12 * Math.abs(2 / 3 - 1) + 0.5
      );
    }
    expect([replaced.settled.paperAnimations, replaced.settled.gutterAnimations]).toEqual([0, 0]);
    await expect(zoomLevel(page)).toHaveText(/^300%/);

    // 300% → 200%, ended by the user's scrolling at frame 2: everything at its final layout at once
    const scrolled = await sampleGutters(page, 'zoom out', [{ at: 2, do: 'scroll by', left: 40 }]);
    const afterScroll = scrolled.frames.find((f) => f.frame === 3)!;
    expect([afterScroll.paperAnimations, afterScroll.gutterAnimations]).toEqual([0, 0]);
    expect(afterScroll.start).toEqual(scrolled.settled.start);
    expect(afterScroll.end).toEqual(scrolled.settled.end);

    // The labels' box keeps its fade back in with motion, a transition of its opacity only
    const boxTransitions = () =>
      page.locator('[data-numeral-annotations-box]').evaluateAll((boxes) => boxes.map((b) => getComputedStyle(b).transitionProperty));
    expect(await boxTransitions()).toEqual(['opacity', 'opacity']);

    // Reduced motion: no animation at all, across the boundary too, gutters at once on the paper
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Nor any transition of the labels' box, whose height the global reduced-motion rule would
    // otherwise transition for 0.01 ms, while the zoom's anchored scroll is measured (src/index.css)
    expect(await boxTransitions()).toEqual(['none', 'none']);
    for (const step of ['zoom out', 'zoom in'] as const) {
      const instant = await sampleGutters(page, step);
      expect([instant.atStart.paperAnimations, instant.atStart.gutterAnimations], step).toEqual([0, 0]);
      expect(instant.atStart.start, step).toEqual(instant.settled.start);
      expect(instant.atStart.end, step).toEqual(instant.settled.end);
      expect(Math.abs(instant.atStart.start.top - instant.atStart.paper.top), step).toBeLessThanOrEqual(0.5);
    }
    await expect(viewer).not.toHaveAttribute('data-zooming');
  });

  /*
   * The zoom buttons and the + and - shortcuts are click-only: one level per activation, nothing
   * on pointerdown, nothing repeated while a button or a key is held. A held press's timing is
   * driven by Playwright's clock, installed once the page is set up, so each test runs exactly
   * the time it names, and no test waits for a fixed time. The zoom animations are the
   * browser's, in real time, and are waited for through `settleZoom`.
   */
  test.describe('click-only zoom buttons and shortcuts', () => {
    const zoomIn = (page: Page) => page.getByRole('button', { name: 'Zoom in' });
    const zoomOut = (page: Page) => page.getByRole('button', { name: 'Zoom out' });

    /** Records every animation started on the paper from now on, for its final play state */
    const recordAnimations = (page: Page) =>
      page.evaluate(() => {
        const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
        const seen: Animation[] = [];
        (window as unknown as { recordedAnimations: Animation[] }).recordedAnimations = seen;
        const animate = paper.animate.bind(paper);
        paper.animate = (...args: Parameters<HTMLElement['animate']>) => {
          const animation = animate(...args);
          seen.push(animation);
          return animation;
        };
      });
    const recorded = (page: Page) =>
      page.evaluate(() => (window as unknown as { recordedAnimations: Animation[] }).recordedAnimations.map((a) => a.playState));
    const runningOnPaper = (page: Page) =>
      page.locator('[data-numeral-paper]').evaluate((paper) => paper.getAnimations().length);

    /** Presses the primary mouse button over a button, and holds it */
    const mouseDownOn = async (page: Page, button: ReturnType<typeof zoomIn>) => {
      const box = (await button.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
    };

    /**
     * The 99-tier numeral at its middle, then the clock, paused, so timers run only through
     * `runFor`, and every paper animation recorded
     */
    async function setUp(page: Page) {
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await showLargeAtMiddle(page);
      await page.clock.install();
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await recordAnimations(page);
      return errors;
    }

    /*
     * The reduced-motion regression (UI-13, slice 6 refinement): the global reduced-motion rule
     * gave the zoom wrapper a 0.01 ms width transition, so a zoom's anchored scroll position was
     * measured on the previous level's layout, and clamped to it, once the numeral was wider than
     * the stage (at 1280 × 800, from the 99-tier numeral's middle: 0, 72 and 201 px of horizontal
     * scroll at 200%, 300% and 400% instead of 36, 211 and 386).
     */
    test.describe('with reduced motion, at levels wider than the stage', () => {
      test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
      });

      /**
       * Zooms with a button click or a key, run in the page, and reads, once React has laid out
       * the new level (the wrapper's inline width changed): the wrapper's running animations and
       * its transition property, before any frame passes
       */
      const zoomAndInspect = (page: Page, how: 'button' | 'key') =>
        page.evaluate(
          (how) =>
            new Promise<{ animations: string[]; transitionProperty: string; paper: number }>((resolve) => {
              const image = document.querySelector<HTMLElement>('[data-numeral-image]')!;
              const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
              new MutationObserver((_, observer) => {
                observer.disconnect();
                resolve({
                  animations: image.getAnimations().map((a) => `${a.constructor.name}:${(a as CSSTransition).transitionProperty ?? ''}`),
                  transitionProperty: getComputedStyle(image).transitionProperty,
                  paper: paper.getAnimations().length,
                });
              }).observe(image, { attributes: true, attributeFilter: ['style'] });
              if (how === 'button') document.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!.click();
              else {
                document
                  .querySelector('[data-numeral-stage]')!
                  .dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
              }
            }),
          how
        );

      /** The stage's horizontal scroll position, and its largest */
      const scrollX = (page: Page) =>
        page.locator('[data-numeral-stage]').evaluate((el) => ({ left: el.scrollLeft, max: el.scrollWidth - el.clientWidth }));

      for (const how of ['button', 'key'] as const) {
        test(`keeps the anchor both ways, with no width transition, zooming in with the ${how}`, async ({ page }) => {
          await showLargeAtMiddle(page);
          const point = await layoutCentre(page);
          expect(point.x).toBeCloseTo(175, 0);
          // 100% → 125% and 150% (still fitting), then 200%, 300% and 400%, each wider than the stage
          for (const [level, expectedLeft] of [['125%', 0], ['150%', 0], ['200%', 36], ['300%', 211], ['400%', 386]] as const) {
            const inspected = await zoomAndInspect(page, how);
            expect(inspected, level).toEqual({ animations: [], transitionProperty: 'none', paper: 0 });
            await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
            const zoom = parseInt(level) / 100;
            const centre = await layoutCentre(page);
            expect(Math.abs(centre.x - point.x) * zoom, `${level}: horizontally`).toBeLessThanOrEqual(1);
            expect(Math.abs(centre.y - point.y) * zoom, `${level}: vertically`).toBeLessThanOrEqual(1);
            const { left, max } = await scrollX(page);
            // The reported positions, at this viewport, where the stage is 684 px wide
            expect(Math.abs(left - expectedLeft), `${level}: scrollLeft ${left}`).toBeLessThanOrEqual(1);
            if (level !== '125%' && level !== '150%') expect(left, level).toBeLessThan(max);
          }
        });
      }

      test('keeps the anchor zooming out too, each step instant, with no width transition', async ({ page }) => {
        await showLargeAtMiddle(page);
        const point = await layoutCentre(page);
        for (const level of ['125%', '150%', '200%', '300%', '400%']) {
          await zoomIn(page).click();
          await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
        }
        for (const [level, width] of [['300%', 1050], ['200%', 700], ['150%', 525], ['125%', 437.5], ['100%', 350]] as const) {
          await zoomOut(page).click();
          await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
          // The final width at once, laid out: no transition on the zoom wrapper
          const wrapper = await page.locator('[data-numeral-image]').evaluate((el) => ({
            style: el.style.width,
            box: el.getBoundingClientRect().width,
            animations: el.getAnimations().length,
            transitionProperty: getComputedStyle(el).transitionProperty,
          }));
          expect(wrapper, level).toEqual({ style: `${width}px`, box: width, animations: 0, transitionProperty: 'none' });
          expect(await runningOnPaper(page), level).toBe(0);
          const centre = await layoutCentre(page);
          const zoom = parseInt(level) / 100;
          expect(Math.abs(centre.x - point.x) * zoom, `${level}: horizontally`).toBeLessThanOrEqual(1);
          expect(Math.abs(centre.y - point.y) * zoom, `${level}: vertically`).toBeLessThanOrEqual(1);
        }
      });
    });

    test('changes exactly one level for a click, with nothing repeated after it', async ({ page }) => {
      const errors = await setUp(page);
      await zoomIn(page).click();
      await expect(zoomLevel(page)).toHaveText('125%');
      await page.clock.runFor(3000);
      await expect(zoomLevel(page)).toHaveText('125%');
      await settleZoom(page);
      await zoomOut(page).click();
      await page.clock.runFor(3000);
      await expect(zoomLevel(page)).toHaveText('100%');
      await settleZoom(page);
      expect(await recorded(page)).toEqual(['finished', 'finished']);
      expect(errors).toEqual([]);
    });

    test('does not zoom on press, however long the button is held: one level, from its click', async ({ page }) => {
      const errors = await setUp(page);
      await mouseDownOn(page, zoomIn(page));
      // Nothing on pointerdown, and nothing while it is held
      await page.clock.runFor(3000);
      await expect(zoomLevel(page)).toHaveText('100%');
      expect(await recorded(page)).toEqual([]);
      await page.mouse.up(); // the click
      await expect(zoomLevel(page)).toHaveText('125%');
      await page.clock.runFor(3000);
      await expect(zoomLevel(page)).toHaveText('125%');
      await settleZoom(page);
      expect(await recorded(page)).toEqual(['finished']);
      expect(errors).toEqual([]);
    });

    test('does not zoom for a press released outside the button, and leaves nothing pending for the next click', async ({ page }) => {
      await setUp(page);
      await mouseDownOn(page, zoomOut(page));
      await page.mouse.move(5, 5);
      await page.mouse.up(); // no click on the button
      await page.clock.runFor(3000);
      await expect(zoomLevel(page)).toHaveText('100%');
      expect(await recorded(page)).toEqual([]);
      // The next activation, by the mouse or the keyboard, is a step
      await zoomOut(page).click();
      await expect(zoomLevel(page)).toHaveText('75%');
      await zoomOut(page).focus();
      await page.keyboard.press('Enter');
      await expect(zoomLevel(page)).toHaveText('50%');
    });

    test('stops at the limits, without errors or further animations, and the other button then works', async ({ page }) => {
      const errors = await setUp(page);
      for (const level of ['125%', '150%', '200%', '300%', '400%']) {
        await zoomIn(page).click();
        await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
        await settleZoom(page);
      }
      await expect(zoomLevel(page)).toHaveText('400% (maximum zoom)');
      expect(await recorded(page)).toHaveLength(5);
      // At the limit, a press and its click do nothing
      await mouseDownOn(page, zoomIn(page));
      await page.clock.runFor(3000);
      await page.mouse.up();
      await expect(zoomLevel(page)).toHaveText('400% (maximum zoom)');
      expect(await recorded(page)).toHaveLength(5);
      expect(await runningOnPaper(page)).toBe(0);
      // The other button, as usual, and down to the minimum
      for (const level of ['300%', '200%', '150%', '125%', '100%', '75%', '50%', '25%']) {
        await zoomOut(page).click();
        await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
        await settleZoom(page);
      }
      await expect(zoomLevel(page)).toHaveText('25% (minimum zoom)');
      await mouseDownOn(page, zoomOut(page));
      await page.clock.runFor(3000);
      await page.mouse.up();
      await expect(zoomLevel(page)).toHaveText('25% (minimum zoom)');
      expect(await recorded(page)).toHaveLength(13);
      expect(errors).toEqual([]);
    });

    test('keeps one level per Enter or Space on a button, and the viewer’s shortcuts', async ({ page }) => {
      await setUp(page);
      await zoomIn(page).focus();
      await page.keyboard.press('Enter');
      await expect(zoomLevel(page)).toHaveText('125%');
      await page.keyboard.press('Space');
      await expect(zoomLevel(page)).toHaveText('150%');
      await page.clock.runFor(3000);
      await expect(zoomLevel(page)).toHaveText('150%');
      await expect(zoomIn(page)).toBeFocused();
      const viewer = page.getByRole('group', { name: 'Numeral viewer' });
      await viewer.focus();
      await page.keyboard.press('+');
      await expect(zoomLevel(page)).toHaveText('200%');
      await page.keyboard.press('-');
      await expect(zoomLevel(page)).toHaveText('150%');
      await page.keyboard.press('0');
      await expect(zoomLevel(page)).toHaveText('100%');
    });

    test('zooms one level for a held + or - shortcut: the key repeating is ignored', async ({ page }) => {
      await setUp(page);
      await page.getByRole('group', { name: 'Numeral viewer' }).focus();
      await page.evaluate(() => {
        const w = window as unknown as { keydowns: boolean[] };
        w.keydowns = [];
        document.querySelector('[data-numeral-stage]')!.addEventListener('keydown', (e) => w.keydowns.push((e as KeyboardEvent).repeat));
      });
      // A key held down: the first keydown, then repeated ones (Playwright sends a keydown for a key
      // already down with `repeat` set, as the operating system's auto-repeat does)
      const hold = async (key: string) => {
        for (let i = 0; i < 6; i++) await page.keyboard.down(key);
        await page.keyboard.up(key);
      };
      await hold('+');
      await expect(zoomLevel(page)).toHaveText('125%');
      await page.clock.runFor(3000);
      await expect(zoomLevel(page)).toHaveText('125%');
      // Released and pressed again: a new key press
      await hold('+');
      await expect(zoomLevel(page)).toHaveText('150%');
      await hold('-');
      await expect(zoomLevel(page)).toHaveText('125%');
      await hold('-');
      await expect(zoomLevel(page)).toHaveText('100%');
      const keydowns = await page.evaluate(() => (window as unknown as { keydowns: boolean[] }).keydowns);
      expect(keydowns.filter((repeat) => !repeat)).toHaveLength(4);
      expect(keydowns.filter((repeat) => repeat)).toHaveLength(20);
      await settleZoom(page);
      // One animation for each key press, none for a repeat (a press may retarget the one before)
      const states = await recorded(page);
      expect(states).toHaveLength(4);
      expect(states.at(-1)).toBe('finished');
    });

    test.describe('with touch', () => {
      test.use({ hasTouch: true });

      /** One finger, through Chromium's touch input: touch(type, at) starts, moves or lifts it */
      const finger = async (page: Page) => {
        const cdp = await page.context().newCDPSession(page);
        return (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
          cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
      };
      const centreOf = async (button: ReturnType<typeof zoomIn>) => {
        const box = (await button.boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };

      test('changes exactly one level for a tap, its click included', async ({ page }) => {
        await setUp(page);
        await zoomIn(page).tap();
        await expect(zoomLevel(page)).toHaveText('125%');
        await page.clock.runFor(3000);
        await expect(zoomLevel(page)).toHaveText('125%');
        await settleZoom(page);
        expect(await recorded(page)).toEqual(['finished']);
      });

      test('does not zoom when a touch begins on a button and the browser takes it over to scroll', async ({ page }) => {
        await setUp(page);
        const touch = await finger(page);
        const at = await centreOf(zoomIn(page));
        await page.evaluate(() => {
          const w = window as unknown as { cancelledPointer?: string };
          window.addEventListener('pointercancel', (e) => (w.cancelledPointer = e.pointerType), { once: true });
        });
        await touch('touchStart', at);
        // Nothing on the touch itself, nor while the finger rests on the button
        await page.clock.runFor(3000);
        await expect(zoomLevel(page)).toHaveText('100%');
        // A drag from the button: the page pans, which cancels the pointer, and sends no click
        for (let dy = 20; dy <= 200; dy += 20) await touch('touchMove', { x: at.x, y: at.y + dy });
        await expect.poll(() => page.evaluate(() => (window as unknown as { cancelledPointer?: string }).cancelledPointer)).toBe('touch');
        await touch('touchEnd');
        await page.clock.runFor(3000);
        await expect(zoomLevel(page)).toHaveText('100%');
        expect(await recorded(page)).toEqual([]);
      });
    });
  });
});

/*
 * UI-13: while the annotation gutters are shown, the stage content and the paper have no
 * horizontal padding, under the gutters' own container query (`@min-[31rem]`): the gutters take
 * its place. They sit flush with the stage's edges at every scroll position, and the paper's
 * edge is the numeral image's. Where the stage is narrower than 31rem the gutters are hidden and
 * both paddings are as without annotations; vertical padding is never removed.
 */
test.describe('annotation gutter geometry (UI-13)', () => {
  /** Chooses the 15th of the calendar's month in Date mode and waits for its numeral */
  async function showDate(page: Page) {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    await expect(page.getByRole('img', { name: /^Mayan numerals for day 15/ })).toBeVisible();
  }

  async function withAnnotations(page: Page, width: number) {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('mayastack:showTierAnnotations', 'true'));
    await page.reload();
  }

  const annotationSwitch = (page: Page) => page.getByRole('switch', { name: 'Show Tier Annotations:' });

  /** The stage's, the stage content's, the paper's and the gutters' geometry, as laid out */
  const geometry = (page: Page) =>
    page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
      const content = document.querySelector<HTMLElement>('[data-numeral-stage-content]')!;
      const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
      const image = document.querySelector<HTMLElement>('[data-numeral-image]')!;
      const r = stage.getBoundingClientRect();
      const padding = (el: HTMLElement) => {
        const s = getComputedStyle(el);
        return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat);
      };
      const gutter = (side: string) => {
        const g = document.querySelector<HTMLElement>(`[data-numeral-annotations="${side}"]`);
        if (!g) return null;
        const b = g.getBoundingClientRect();
        return { display: getComputedStyle(g).display, left: b.left, right: b.right, width: b.width };
      };
      const box = (el: HTMLElement) => {
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right };
      };
      return {
        clientWidth: stage.clientWidth,
        edges: { left: r.left + stage.clientLeft, right: r.left + stage.clientLeft + stage.clientWidth },
        fits: stage.scrollWidth <= stage.clientWidth,
        maxScroll: stage.scrollWidth - stage.clientWidth,
        contentPadding: padding(content),
        paperPadding: padding(paper),
        paper: box(paper),
        image: box(image),
        start: gutter('start'),
        end: gutter('end'),
      };
    });

  const twoFrames = (page: Page) =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  for (const mode of ['number', 'date'] as const) {
    test(`keeps both gutters flush with the stage's edges at every scroll position, at 200% and 400% (${mode})`, async ({ page }) => {
      await withAnnotations(page, 1280);
      if (mode === 'number') await showNumber(page, '3047620');
      else await showDate(page);
      const viewer = page.getByRole('group', { name: 'Numeral viewer' });
      await viewer.scrollIntoViewIfNeeded();
      await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);
      const zoomIn = page.getByRole('button', { name: 'Zoom in' });

      for (const [level, clicks] of [['200%', 3], ['400%', 2]] as const) {
        for (let i = 0; i < clicks; i++) await zoomIn.click();
        await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
        await settleZoom(page);
        const { maxScroll, fits } = await geometry(page);
        expect(fits, level).toBe(false);
        for (const [where, fraction] of [['leftmost', 0], ['middle', 0.5], ['rightmost', 1]] as const) {
          await viewer.evaluate((el, left) => el.scrollTo({ left, behavior: 'instant' }), Math.round(maxScroll * fraction));
          await twoFrames(page);
          const g = await geometry(page);
          const at = `${mode}, ${level}, ${where}`;
          expect(g.start!.display, at).toBe('flex');
          expect(g.end!.display, at).toBe('flex');
          // Symmetric, also in Date mode, whose end gutter is empty
          expect(g.start!.width, at).toBeCloseTo(48, 1);
          expect(g.end!.width, at).toBeCloseTo(48, 1);
          expect(Math.abs(g.start!.left - g.edges.left), `${at}: start flush`).toBeLessThanOrEqual(0.5);
          expect(Math.abs(g.edges.right - g.end!.right), `${at}: end flush`).toBeLessThanOrEqual(0.5);
          // Vertical padding kept, horizontal padding gone
          expect(g.contentPadding, at).toEqual([16, 0, 16, 0]);
          expect(g.paperPadding, at).toEqual([12, 0, 12, 0]);
        }
      }
    });
  }

  test('removes the horizontal padding only while the gutters are shown: not below 31rem, nor without annotations', async ({ page }) => {
    // At 600 px the stage is wider than 31rem (496 px) and the gutters are shown; at 540 px it is
    // narrower, and they are hidden although the annotations are on
    await withAnnotations(page, 600);
    await showNumber(page, '3047620');
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);

    const wide = await geometry(page);
    expect(wide.clientWidth).toBeGreaterThanOrEqual(496);
    expect([wide.start!.display, wide.end!.display]).toEqual(['flex', 'flex']);
    expect(wide.contentPadding).toEqual([16, 0, 16, 0]);
    expect(wide.paperPadding).toEqual([12, 0, 12, 0]);
    // The numeral fits at 100% (350 + 96 = 446 px): the paper's edges are the image's, and each
    // gutter touches the paper
    expect(wide.fits).toBe(true);
    expect(Math.abs(wide.paper.left - wide.image.left)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(wide.paper.right - wide.image.right)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(wide.paper.left - wide.start!.right)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(wide.end!.left - wide.paper.right)).toBeLessThanOrEqual(0.5);

    await page.setViewportSize({ width: 540, height: 900 });
    await twoFrames(page);
    const narrow = await geometry(page);
    expect(narrow.clientWidth).toBeLessThan(496);
    expect([narrow.start!.display, narrow.end!.display]).toEqual(['none', 'none']);
    expect(narrow.contentPadding).toEqual([16, 16, 16, 16]);
    expect(narrow.paperPadding).toEqual([12, 12, 12, 12]);

    // Back above the threshold, then without annotations: the padding as it always was
    await page.setViewportSize({ width: 1280, height: 900 });
    await twoFrames(page);
    expect((await geometry(page)).contentPadding).toEqual([16, 0, 16, 0]);
    await annotationSwitch(page).click();
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(0);
    const plain = await geometry(page);
    expect(plain.contentPadding).toEqual([16, 16, 16, 16]);
    expect(plain.paperPadding).toEqual([12, 12, 12, 12]);
  });

  test('keeps the point at the centre when annotations are toggled at an overflowing zoom with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await withAnnotations(page, 1280);
    const viewer = await showNumber(page, '3047620');
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);
    // The stage content and the paper are out of the global 0.01 ms reduced-motion transition, so
    // their padding is final when the kept view is measured (src/index.css)
    const transitions = await page.evaluate(() =>
      ['[data-numeral-stage-content]', '[data-numeral-paper]'].map((s) => getComputedStyle(document.querySelector(s)!).transitionProperty)
    );
    expect(transitions).toEqual(['none', 'none']);

    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomLevel(page)).toHaveText(/^200%/);
    const { fits, maxScroll } = await geometry(page);
    expect(fits).toBe(false);
    // The user scrolls away from the start, to the middle of the sideways range: a point that
    // stays reachable without the gutters, whose layout is narrower (towards either end the
    // browser would clamp it, and the viewer keeps it as the intended view, by design)
    await viewer.evaluate((el, left) => el.scrollTo({ left, top: 60, behavior: 'instant' }), Math.round(maxScroll / 2));
    await twoFrames(page);

    /** The image point at the stage's centre, as fractions of the image, and the image's size */
    const centre = () =>
      page.evaluate(() => {
        const stage = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
        const image = document.querySelector<HTMLElement>('[data-numeral-image]')!.getBoundingClientRect();
        const r = stage.getBoundingClientRect();
        const x = r.left + stage.clientLeft + stage.clientWidth / 2;
        const y = r.top + stage.clientTop + stage.clientHeight / 2;
        return { fx: (x - image.left) / image.width, fy: (y - image.top) / image.height, width: image.width, height: image.height };
      });
    const offBy = (a: Awaited<ReturnType<typeof centre>>, b: Awaited<ReturnType<typeof centre>>) =>
      Math.max(Math.abs(a.fx - b.fx) * a.width, Math.abs(a.fy - b.fy) * a.height);

    const point = await centre();
    for (const [shown, label] of [[false, 'hidden'], [true, 'shown again']] as const) {
      await annotationSwitch(page).click();
      await expect(page.locator('[data-numeral-annotations]')).toHaveCount(shown ? 2 : 0);
      await twoFrames(page);
      const g = await geometry(page);
      expect(g.contentPadding, label).toEqual(shown ? [16, 0, 16, 0] : [16, 16, 16, 16]);
      expect(offBy(await centre(), point), `annotations ${label}`).toBeLessThanOrEqual(1);
    }
  });
});

/*
 * UI-13: the paper's side bleed under the annotation gutters. The paper's edge and a gutter's meet
 * exactly (the geometry tests above), but each is antialiased on its own where that edge falls on
 * a fraction of a device pixel: while a zoom animates, and at rest at fractional display scaling.
 * Without the bleed, the paper's dark ring and the stage's dark backdrop showed through that
 * seam; the bleed, two offset shadows of the gutters' colour under the gutters, covers it. Checked
 * on rendered pixels, since every bounding rect already matches. In the dark theme, where the
 * ring and the backdrop differ most from the paper; the colour expected is the gutters' own.
 */
test.describe('paper side bleed under the annotation gutters (UI-13)', () => {
  test.use({ colorScheme: 'dark' });

  /** Marks the paper as without the bleed, or with it again, in the page only (React keeps it) */
  const setBleed = (page: Page, on: boolean) =>
    page.evaluate((on) => {
      const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
      if (on) paper.setAttribute('data-numeral-gutter-bleed', '');
      else paper.removeAttribute('data-numeral-gutter-bleed');
    }, on);

  const frames = (page: Page) =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  /**
   * How far the seams between the paper and the gutters depart from the gutters' colour, as drawn
   * now: for a narrow strip around each of the paper's drawn edges (±4 CSS px, over the paper's
   * middle 60%), each device-pixel column's median of the largest channel difference from the
   * start gutter's computed background (0 to 255), and the worst column of both seams
   */
  async function seamDeparture(page: Page) {
    const { paper, colour } = await page.evaluate(() => {
      const p = document.querySelector('[data-numeral-paper]')!.getBoundingClientRect();
      const bg = getComputedStyle(document.querySelector('[data-numeral-annotations="start"]')!).backgroundColor;
      return { paper: { left: p.left, right: p.right, top: p.top, height: p.height }, colour: bg.match(/[\d.]+/g)!.slice(0, 3).map(Number) };
    });
    const y = Math.ceil(paper.top + 0.2 * paper.height);
    const height = Math.floor(0.6 * paper.height);
    let worst = 0;
    for (const edge of [paper.left, paper.right]) {
      const png = await page.screenshot({ clip: { x: Math.floor(edge) - 4, y, width: 9, height } });
      const departure = await page.evaluate(
        async ({ data, colour }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          [canvas.width, canvas.height] = [image.width, image.height];
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          const pixels = context.getImageData(0, 0, image.width, image.height).data;
          let worstColumn = 0;
          for (let x = 0; x < image.width; x++) {
            const column: number[] = [];
            for (let row = 0; row < image.height; row++) {
              const k = 4 * (row * image.width + x);
              column.push(Math.max(...[0, 1, 2].map((c) => Math.abs(pixels[k + c] - colour[c]))));
            }
            column.sort((a, b) => a - b);
            worstColumn = Math.max(worstColumn, column[Math.floor(column.length / 2)]);
          }
          return worstColumn;
        },
        { data: png.toString('base64'), colour }
      );
      worst = Math.max(worst, departure);
    }
    return worst;
  }

  /**
   * Zooms one step and measures the seams with the zoom animation paused part-way (the paper's
   * and both gutters', at the same time), then ends it; returns the worst departure of all frames
   */
  async function zoomSeams(page: Page, button: 'Zoom in' | 'Zoom out') {
    await page.getByRole('button', { name: button }).click();
    let worst = 0;
    for (const time of [40, 100, 160]) {
      const animations = await page.evaluate((time) => {
        const all = ['[data-numeral-paper]', '[data-numeral-annotations="start"]', '[data-numeral-annotations="end"]'].flatMap((s) =>
          document.querySelector(s)!.getAnimations()
        );
        for (const a of all) {
          a.pause();
          a.currentTime = time;
        }
        return all.length;
      }, time);
      expect(animations, `${button} at ${time} ms: animated`).toBe(3);
      await frames(page);
      worst = Math.max(worst, await seamDeparture(page));
    }
    await page.evaluate(() => document.querySelector('[data-numeral-paper]')!.getAnimations().forEach((a) => a.finish()));
    await settleZoom(page);
    return worst;
  }

  /** Each channel within this of the gutters' colour: no seam (measured 0 with the bleed) */
  const SEAMLESS = 4;

  async function showAnnotated(page: Page, width: number) {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('mayastack:showTierAnnotations', 'true'));
    await page.reload();
    const viewer = await showNumber(page, '3047620');
    await viewer.scrollIntoViewIfNeeded();
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);
    return viewer;
  }

  for (const deviceScaleFactor of [1, 1.5]) {
    test.describe(`at a device scale factor of ${deviceScaleFactor}`, () => {
      test.use({ deviceScaleFactor });

      test('shows no seam between the paper and the gutters while zooming out and in, nor once settled', async ({ page }) => {
        // At 1600 px the layout fits from 25% to 150%: each gutter touches the paper
        await showAnnotated(page, 1600);
        const seams: Record<string, number> = {};
        for (const bleed of [false, true]) {
          await setBleed(page, bleed);
          const label = bleed ? 'with the bleed' : 'without';
          seams[`${label}: settled`] = await seamDeparture(page);
          seams[`${label}: 100% → 75%`] = await zoomSeams(page, 'Zoom out');
          seams[`${label}: 75% → 100%`] = await zoomSeams(page, 'Zoom in');
        }
        const all = JSON.stringify(seams);
        // The measurement sees the seam: without the bleed it shows while animating, both ways,
        // and settled too at fractional scaling
        expect(seams['without: 100% → 75%'], all).toBeGreaterThan(SEAMLESS);
        expect(seams['without: 75% → 100%'], all).toBeGreaterThan(SEAMLESS);
        if (!Number.isInteger(deviceScaleFactor)) expect(seams['without: settled'], all).toBeGreaterThan(SEAMLESS);
        // With it, nowhere
        for (const key of ['with the bleed: settled', 'with the bleed: 100% → 75%', 'with the bleed: 75% → 100%']) {
          expect(seams[key], `${key}: ${all}`).toBeLessThanOrEqual(SEAMLESS);
        }
        // Also down to the smallest zoom level and back
        for (const [step, button] of [['100% → 75%', 'Zoom out'], ['75% → 50%', 'Zoom out'], ['50% → 25%', 'Zoom out'], ['25% → 50%', 'Zoom in']] as const) {
          expect(await zoomSeams(page, button), step).toBeLessThanOrEqual(SEAMLESS);
        }
        expect(await seamDeparture(page), '50%, settled').toBeLessThanOrEqual(SEAMLESS);
      });
    });
  }

  /** The paper's computed box-shadow, its and the gutters' boxes, and the stage's scroll geometry */
  const paperState = (page: Page) =>
    page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
      const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
      const rect = (el: Element | null) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return [b.left, b.top, b.width, b.height];
      };
      const start = document.querySelector('[data-numeral-annotations="start"]');
      return {
        boxShadow: getComputedStyle(paper).boxShadow,
        gutterColour: start ? getComputedStyle(start).backgroundColor : null,
        rects: [rect(paper), rect(start), rect(document.querySelector('[data-numeral-annotations="end"]'))],
        scroll: [stage.scrollWidth, stage.scrollHeight, stage.clientWidth, stage.scrollLeft, stage.scrollTop],
        fits: stage.scrollWidth <= stage.clientWidth,
      };
    });

  // Changed deliberately in UI-15, Part B: at rest the bleed replaces the paper's ring and shadow,
  // which the numeral group then carries around the gutters and the paper (see the group frame's
  // tests below, which also check the paper's frame while a zoom animates)
  test('adds the bleed in place of the paper’s ring and shadow, only while the gutters are shown, and moves nothing', async ({ page }) => {
    const viewer = await showAnnotated(page, 1600);
    const annotationSwitch = page.getByRole('switch', { name: 'Show Tier Annotations:' });

    // The paper as without annotations: its ring (1 px, no blur) and `shadow-sm` (two blurred shadows)
    await annotationSwitch.click();
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(0);
    const plain = (await paperState(page)).boxShadow;
    expect(plain).toMatch(/ 0px 0px 0px 1px/);
    expect(plain).toMatch(/ 0px 1px 3px 0px/);
    expect(plain).toMatch(/ 0px 1px 2px -1px/);
    await annotationSwitch.click();
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);

    // Fitting (100%) and overflowing (200%, scrolled to the middle)
    for (const [level, clicks, fits] of [['100%', 0, true], ['200%', 3, false]] as const) {
      for (let i = 0; i < clicks; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
      await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
      await settleZoom(page);
      if (!fits) await viewer.evaluate((el) => el.scrollTo({ left: Math.round((el.scrollWidth - el.clientWidth) / 2), behavior: 'instant' }));
      await frames(page);
      const shown = await paperState(page);
      expect(shown.fits, level).toBe(fits);
      // The gutters' own colour on both sides, and nothing else: the group carries the frame
      const colour = shown.gutterColour!;
      expect(shown.boxShadow, level).toBe(`${colour} -8px 0px 0px 0px, ${colour} 8px 0px 0px 0px`);
      // A box-shadow is no layout: the same boxes and scroll geometry without the bleed
      await setBleed(page, false);
      await frames(page);
      const without = await paperState(page);
      expect(without.boxShadow, level).toBe(plain);
      expect(without.rects, level).toEqual(shown.rects);
      expect(without.scroll, level).toEqual(shown.scroll);
      await setBleed(page, true);
    }

    // Below 31rem the gutters are hidden, and the paper is as without annotations
    await page.setViewportSize({ width: 540, height: 900 });
    await frames(page);
    const narrow = await paperState(page);
    expect(narrow.rects[1]).toEqual([0, 0, 0, 0]);
    expect(narrow.boxShadow).toBe(plain);
  });
});

/*
 * UI-15, Part B: the viewer's frame around the whole numeral group. While the annotation gutters
 * are shown, their opaque backgrounds lay over the paper's sides, so the paper's own ring and
 * shadow framed the paper's top and bottom only. The group (gutters and paper) now carries the
 * ring and `shadow-sm`, at rest; the paper keeps only its bleed. While a zoom animates, the group
 * (never animated) shows no frame and the paper its own, drawn moving with it. Below 31rem, and
 * without annotations, the paper's own frame is as it always was. Checked on computed styles and,
 * for the frame's continuity around the gutters, on rendered pixels.
 */
test.describe('numeral group frame around the annotation gutters (UI-15, Part B)', () => {
  /** Chooses the 15th of the calendar's month in Date mode and waits for its numeral */
  async function showDate(page: Page) {
    await page.getByRole('radio', { name: 'Date' }).check();
    await page.getByLabel('Date input').click();
    await page.getByRole('gridcell', { name: /^Choose .* 15th, \d{4}$/ }).first().click();
    await expect(page.getByRole('img', { name: /^Mayan numerals for day 15/ })).toBeVisible();
  }

  async function showAnnotated(page: Page, width: number, mode: 'number' | 'date' = 'number') {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('mayastack:showTierAnnotations', 'true'));
    await page.reload();
    if (mode === 'number') await showNumber(page, '3047620');
    else await showDate(page);
    const viewer = page.getByRole('group', { name: 'Numeral viewer' });
    await viewer.scrollIntoViewIfNeeded();
    await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);
    return viewer;
  }

  const annotationSwitch = (page: Page) => page.getByRole('switch', { name: 'Show Tier Annotations:' });

  const frames = (page: Page) =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  /** The group's and the paper's computed frames, every box involved, and the scroll geometry */
  const frameState = (page: Page) =>
    page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
      const group = document.querySelector<HTMLElement>('[data-numeral-group]')!;
      const paper = document.querySelector<HTMLElement>('[data-numeral-paper]')!;
      const rect = (el: Element | null) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return [b.left, b.top, b.width, b.height];
      };
      const start = document.querySelector('[data-numeral-annotations="start"]');
      const end = document.querySelector('[data-numeral-annotations="end"]');
      return {
        zooming: stage.hasAttribute('data-zooming'),
        group: getComputedStyle(group).boxShadow,
        paper: getComputedStyle(paper).boxShadow,
        gutterColour: start ? getComputedStyle(start).backgroundColor : null,
        displays: [start, end].map((g) => (g ? getComputedStyle(g).display : null)),
        rects: {
          group: rect(group),
          paper: rect(paper),
          image: rect(document.querySelector('[data-numeral-image]')),
          start: rect(start),
          end: rect(end),
          content: rect(document.querySelector('[data-numeral-stage-content]')),
        },
        scroll: [stage.scrollWidth, stage.scrollHeight, stage.clientWidth, stage.clientHeight, stage.scrollLeft, stage.scrollTop],
        fits: stage.scrollWidth <= stage.clientWidth,
      };
    });

  /**
   * How far the pixels just outside each of the group's drawn edges depart from the stage's
   * `canvas`, as rendered: for every position along an edge (its corners excepted, and only the
   * part inside the stage's visible area), the larger departure (largest channel difference, 0 to
   * 255) of the two device-pixel lines wholly outside the group's box, where its ring lies; then
   * the smallest of these along the edge. A frame continuous along the whole edge departs
   * everywhere; one missing anywhere along it (e.g. beside the gutters) departs nowhere there.
   */
  async function edgeDepartures(page: Page) {
    const { box, view, canvas } = await page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('[data-numeral-stage]')!;
      const g = document.querySelector('[data-numeral-group]')!.getBoundingClientRect();
      const s = stage.getBoundingClientRect();
      const left = s.left + stage.clientLeft;
      const top = s.top + stage.clientTop;
      return {
        box: { left: g.left, top: g.top, right: g.right, bottom: g.bottom },
        view: { left, top, right: left + stage.clientWidth, bottom: top + stage.clientHeight },
        canvas: getComputedStyle(stage).backgroundColor.match(/[\d.]+/g)!.slice(0, 3).map(Number),
      };
    });
    const clip = { x: Math.floor(view.left), y: Math.floor(view.top) };
    const png = await page.screenshot({
      clip: { ...clip, width: Math.ceil(view.right) - clip.x, height: Math.ceil(view.bottom) - clip.y },
    });
    return page.evaluate(
      async ({ data, canvas, box, view, clip }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const c = document.createElement('canvas');
        [c.width, c.height] = [image.width, image.height];
        const context = c.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, image.width, image.height).data;
        const departure = (x: number, y: number) => {
          if (x < 0 || y < 0 || x >= image.width || y >= image.height) return -1;
          const k = 4 * (y * image.width + x);
          return Math.max(...[0, 1, 2].map((ch) => Math.abs(pixels[k + ch] - canvas[ch])));
        };
        // In the screenshot's pixels (device scale 1); the lines wholly outside the box
        const L = box.left - clip.x, R = box.right - clip.x, T = box.top - clip.y, B = box.bottom - clip.y;
        const outside = { left: Math.floor(L - 1), right: Math.ceil(R), top: Math.floor(T - 1), bottom: Math.ceil(B) };
        // Along each edge, within the stage's visible area, 4 px clear of the corners
        const across = [Math.ceil(Math.max(L, view.left - clip.x)) + 4, Math.floor(Math.min(R, view.right - clip.x)) - 4];
        const down = [Math.ceil(Math.max(T, view.top - clip.y)) + 4, Math.floor(Math.min(B, view.bottom - clip.y)) - 4];
        const along = (from: number, to: number, at: (i: number) => number) => {
          let least = Infinity;
          for (let i = from; i <= to; i++) least = Math.min(least, at(i));
          return from <= to ? least : null;
        };
        return {
          left: along(down[0], down[1], (y) => Math.max(departure(outside.left, y), departure(outside.left - 1, y))),
          right: along(down[0], down[1], (y) => Math.max(departure(outside.right, y), departure(outside.right + 1, y))),
          top: along(across[0], across[1], (x) => Math.max(departure(x, outside.top), departure(x, outside.top - 1))),
          bottom: along(across[0], across[1], (x) => Math.max(departure(x, outside.bottom), departure(x, outside.bottom + 1))),
        };
      },
      { data: png.toString('base64'), canvas, box, view, clip }
    );
  }

  /** Every pixel just outside the edge departs at least this far from `canvas`: the ring is there */
  const FRAMED = 8;

  /** Hides the group's frame in the page only, to compare the layout with and without it */
  const withoutGroupFrame = (page: Page) =>
    page.addStyleTag({ content: '[data-numeral-group] { box-shadow: none !important; }' });

  for (const mode of ['number', 'date'] as const) {
    test(`frames the whole group, gutters included, with the paper's own frame dropped, at 100% (${mode})`, async ({ page }) => {
      // The paper's frame without annotations, for comparison: ring (1 px, no blur) and `shadow-sm`
      await showAnnotated(page, 1280, mode);
      await annotationSwitch(page).click();
      await expect(page.locator('[data-numeral-annotations]')).toHaveCount(0);
      const plain = await frameState(page);
      expect(plain.group).toBe('none');
      expect(plain.paper).toMatch(/ 0px 0px 0px 1px/);
      expect(plain.paper).toMatch(/ 0px 1px 3px 0px/);
      expect(plain.paper).toMatch(/ 0px 1px 2px -1px/);
      await annotationSwitch(page).click();
      await expect(page.locator('[data-numeral-annotations]')).toHaveCount(2);
      await frames(page);

      const s = await frameState(page);
      expect(s.fits).toBe(true);
      expect(s.zooming).toBe(false);
      // Both gutters shown, also Date mode's empty end gutter
      expect(s.displays).toEqual(['flex', 'flex']);
      // The group has exactly the paper's former frame; the paper only its bleed
      expect(s.group).toBe(plain.paper);
      const colour = s.gutterColour!;
      expect(s.paper).toBe(`${colour} -8px 0px 0px 0px, ${colour} 8px 0px 0px 0px`);
      // The group's box is the gutters' and the paper's together: start gutter, paper, end gutter
      const [gl, gt, gw, gh] = s.rects.group!;
      const [pl, pt, pw, ph] = s.rects.paper!;
      const [sl, , sw] = s.rects.start!;
      const [el, , ew] = s.rects.end!;
      expect(Math.abs(sl - gl)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(el + ew - (gl + gw))).toBeLessThanOrEqual(0.5);
      expect(Math.abs(sl + sw - pl)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(pl + pw - el)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(pt - gt)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(pt + ph - (gt + gh))).toBeLessThanOrEqual(0.5);

      // Drawn, continuous along all four edges, beside and above the gutters too
      const edges = await edgeDepartures(page);
      for (const side of ['left', 'right', 'top', 'bottom'] as const) {
        expect(edges[side], `${side}: ${JSON.stringify(edges)}`).toBeGreaterThan(FRAMED);
      }

      // A box-shadow is no layout: the same boxes and scroll geometry without the group's frame
      await withoutGroupFrame(page);
      await frames(page);
      const bare = await frameState(page);
      expect(bare.group).toBe('none');
      expect(bare.rects).toEqual(s.rects);
      expect(bare.scroll).toEqual(s.scroll);
      // ...and then, the sides beside the gutters are unframed: what the group's frame adds
      const bareEdges = await edgeDepartures(page);
      expect(bareEdges.left, JSON.stringify(bareEdges)).toBeLessThanOrEqual(FRAMED);
      expect(bareEdges.right, JSON.stringify(bareEdges)).toBeLessThanOrEqual(FRAMED);
    });
  }

  test('keeps the group frame at 200%, overflowing sideways, with the top edge drawn across the visible stage', async ({ page }) => {
    const viewer = await showAnnotated(page, 1280);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomLevel(page)).toHaveText(/^200%/);
    await settleZoom(page);
    await viewer.evaluate((el) => el.scrollTo({ left: Math.round((el.scrollWidth - el.clientWidth) / 2), top: 0, behavior: 'instant' }));
    await frames(page);

    const s = await frameState(page);
    expect(s.fits).toBe(false);
    expect(s.zooming).toBe(false);
    expect(s.group).toMatch(/ 0px 0px 0px 1px/);
    expect(s.group).toMatch(/ 0px 1px 3px 0px/);
    const colour = s.gutterColour!;
    expect(s.paper).toBe(`${colour} -8px 0px 0px 0px, ${colour} 8px 0px 0px 0px`);
    // The top edge, across everything visible: above both gutters and the paper
    const edges = await edgeDepartures(page);
    expect(edges.top, JSON.stringify(edges)).toBeGreaterThan(FRAMED);

    await withoutGroupFrame(page);
    await frames(page);
    const bare = await frameState(page);
    expect(bare.rects).toEqual(s.rects);
    expect(bare.scroll).toEqual(s.scroll);
  });

  test('hides the group frame while a zoom animates, the paper showing its own, and restores it once settled', async ({ page }) => {
    await showAnnotated(page, 1600);
    const settled = await frameState(page);
    const colour = settled.gutterColour!;
    const bleed = `${colour} -8px 0px 0px 0px, ${colour} 8px 0px 0px 0px`;

    for (const [button, level] of [['Zoom in', '125%'], ['Zoom in', '150%'], ['Zoom out', '125%']] as const) {
      await page.getByRole('button', { name: button }).click();
      // Paused part-way (the paper's and both gutters' animations), so the state is the animation's
      const animations = await page.evaluate(() => {
        const all = ['[data-numeral-paper]', '[data-numeral-annotations="start"]', '[data-numeral-annotations="end"]'].flatMap((s) =>
          document.querySelector(s)!.getAnimations()
        );
        for (const a of all) {
          a.pause();
          a.currentTime = 100;
        }
        return all.length;
      });
      expect(animations, `${level}: animated`).toBe(3);
      await frames(page);
      const during = await frameState(page);
      expect(during.zooming, level).toBe(true);
      expect(during.group, level).toBe('none');
      // The bleed, then the paper's own ring and shadow, as before UI-15, Part B
      expect(during.paper, level).toBe(`${bleed}, ${settled.group}`);

      await page.evaluate(() => document.querySelector('[data-numeral-paper]')!.getAnimations().forEach((a) => a.finish()));
      await settleZoom(page);
      await expect(zoomLevel(page)).toHaveText(new RegExp(`^${level}`));
      await frames(page);
      const after = await frameState(page);
      expect(after.zooming, level).toBe(false);
      expect(after.group, level).toBe(settled.group);
      expect(after.paper, level).toBe(bleed);
    }
  });

  test('frames only the paper, as always, below 31rem and without annotations', async ({ page }) => {
    await showAnnotated(page, 1280);
    const framed = await frameState(page);

    // Below 31rem the gutters are hidden although the annotations are on
    await page.setViewportSize({ width: 540, height: 900 });
    await frames(page);
    const narrow = await frameState(page);
    expect(narrow.displays).toEqual(['none', 'none']);
    expect(narrow.group).toBe('none');
    expect(narrow.paper).toBe(framed.group);

    // Without annotations, at either width
    for (const width of [540, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      if (width === 540) {
        await annotationSwitch(page).click();
        await expect(page.locator('[data-numeral-annotations]')).toHaveCount(0);
      }
      await frames(page);
      const plain = await frameState(page);
      expect(plain.group, `${width}px`).toBe('none');
      expect(plain.paper, `${width}px`).toBe(framed.group);
    }
  });
});

/**
 * The annotation labels' contrast (the correction after UI-11): the labels take inks chosen for
 * their gutter's colour, the paper's as shown, at least 4.5:1 (SC 1.4.3, 12 px normal text) for
 * the powers and the digits alike, whatever the theme. Measured as the browser renders them: each
 * label's computed colour against its gutter's computed background.
 */
test.describe('annotation label contrast', () => {
  // 19 × 20⁴ + 0 × 20³ + 19 × 20² + 1 × 20 + 0: 5 tiers, powers and digits, zero included
  const FIVE_TIERS = '3047620';

  // The representative papers: the current default, UI-15's four presets, and two custom colours
  const PAPERS = [
    ['White (the current default)', { r: 0xff, g: 0xff, b: 0xff }],
    ['Limestone', { r: 0xfa, g: 0xf8, b: 0xf5 }],
    ['Weathered Limestone', { r: 0xc7, g: 0xbc, b: 0x9f }],
    ['Dark Stela', { r: 0x1d, g: 0x20, b: 0x26 }],
    ['Obsidian Basalt', { r: 0x09, g: 0x0b, b: 0x0e }],
    ['Black', { r: 0x00, g: 0x00, b: 0x00 }],
    ['Mid grey', { r: 0x77, g: 0x77, b: 0x77 }],
  ] as const;

  // The labels' preferred inks (ANNOTATION_LABEL_INKS in src/utils/guideColors.ts): the light
  // theme's fg-subtle and accent-fg over light papers, the dark theme's over dark ones
  const PREFERRED_INKS = {
    light: { 'fg-subtle': 'rgb(107, 98, 80)', 'accent-fg': 'rgb(115, 92, 0)' },
    dark: { 'fg-subtle': 'rgb(165, 154, 132)', 'accent-fg': 'rgb(229, 193, 88)' },
  } as const;

  type Rgb = { r: number; g: number; b: number };
  const parse = (css: string) => {
    const [r, g, b, a = 1] = css.match(/[\d.]+/g)!.map(Number);
    return { r, g, b, a };
  };
  /** WCAG 2.x contrast ratio of two opaque colours */
  const contrast = (x: Rgb, y: Rgb) => {
    const lum = ({ r, g, b }: Rgb) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
    return (hi + 0.05) / (lo + 0.05);
  };

  test('match the theme tokens the label inks start from, in both themes', async ({ page }) => {
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((theme) => localStorage.setItem('mayastack:theme', theme), theme);
      await page.reload();
      const tokens = await page.evaluate(() =>
        Object.fromEntries(
          ['fg-subtle', 'accent-fg'].map((token) => {
            const probe = document.createElement('span');
            probe.style.color = `var(--color-${token})`;
            document.body.append(probe);
            const colour = getComputedStyle(probe).color;
            probe.remove();
            return [token, colour];
          })
        )
      );
      expect(tokens, theme).toEqual(PREFERRED_INKS[theme]);
    }
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`reach 4.5:1 for powers and digits on every representative paper in the ${theme} theme`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const report: string[] = [];
      for (const [name, paper] of PAPERS) {
        await page.evaluate(
          ({ theme, paper }) => {
            localStorage.setItem('mayastack:theme', theme);
            localStorage.setItem('mayastack:showTierAnnotations', 'true');
            // A complete, opaque pair: the labels take their colours from the paper alone
            localStorage.setItem('mayastack:backgroundColor', JSON.stringify({ ...paper, a: 1 }));
            localStorage.setItem('mayastack:glyphColor', '{"r":0,"g":0,"b":0,"a":1}');
          },
          { theme, paper }
        );
        await page.reload();
        await showNumber(page, FIVE_TIERS);
        await expect(page.locator('[data-numeral-annotations="start"] [data-tier-annotation]')).toHaveCount(5);
        await expect(page.locator('[data-numeral-annotations="end"] [data-tier-annotation]')).toHaveCount(5);

        const measured = await page.evaluate(() => {
          const opacity = (el: Element | null) => {
            let o = 1;
            for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
            return o;
          };
          return (['start', 'end'] as const).map((side) => {
            const gutter = document.querySelector<HTMLElement>(`[data-numeral-annotations="${side}"]`)!;
            // Every visible piece of text: each row's label and, for digits, its brackets
            const labels = [...gutter.querySelectorAll<HTMLElement>('[data-tier-annotation] span')];
            // Each row (one digit annotation in the end gutter): its own colour and its brackets'
            const rows = [...gutter.querySelectorAll<HTMLElement>('[data-tier-annotation]')].map((row) => ({
              text: row.textContent,
              colour: getComputedStyle(row).color,
              brackets: [...row.querySelectorAll<HTMLElement>('[data-tier-annotation-bracket]')].map((b) => ({
                text: b.textContent,
                colour: getComputedStyle(b).color,
              })),
            }));
            return {
              side,
              display: getComputedStyle(gutter).display,
              background: getComputedStyle(gutter).backgroundColor,
              colours: [...new Set(labels.map((el) => getComputedStyle(el).color))],
              count: labels.length,
              opacity: Math.min(...labels.map(opacity)),
              rows,
            };
          });
        });

        // The digit annotations (Number mode, end gutter): five rows, each digit in exactly two
        // brackets, both rendered in their digit annotation's own computed colour
        const digitRows = measured.find((m) => m.side === 'end')!.rows;
        expect(digitRows.map((row) => row.text), `${theme}, ${name}`).toEqual(['[0]', '[1]', '[19]', '[0]', '[19]']);
        for (const row of digitRows) {
          const label = `${theme}, ${name}, digit ${row.text}`;
          expect(row.brackets.map((b) => b.text), label).toEqual(['[', ']']);
          for (const bracket of row.brackets) expect(bracket.colour, label).toBe(row.colour);
        }

        for (const { side, display, background, colours, count, opacity } of measured) {
          const label = `${theme}, ${name}, ${side}`;
          expect(display, label).toBe('flex');
          expect(count, label).toBeGreaterThan(0);
          const bg = parse(background);
          // The gutter is opaque and is the paper's colour, which the labels are drawn on
          expect(bg, label).toEqual({ ...paper, a: 1 });
          expect(opacity, label).toBe(1);
          // One colour per gutter, the same for every row, digits and their brackets alike
          expect(colours, label).toHaveLength(1);
          const fg = parse(colours[0]);
          expect(fg.a, label).toBe(1);
          const ratio = contrast(fg, bg);
          report.push(`${label}: ${colours[0]} on ${background} = ${ratio.toFixed(2)}`);
          expect(ratio, label).toBeGreaterThanOrEqual(4.5);
        }
      }
      test.info().annotations.push({ type: 'contrast', description: report.join('\n') });
    });
  }

  test('use the same inks for a paper in both themes: the paper decides, not the theme', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const inks: Record<string, string[]> = {};
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((theme) => {
        localStorage.setItem('mayastack:theme', theme);
        localStorage.setItem('mayastack:showTierAnnotations', 'true');
        // No saved colours: the default paper, Limestone
        localStorage.removeItem('mayastack:backgroundColor');
        localStorage.removeItem('mayastack:glyphColor');
      }, theme);
      await page.reload();
      await showNumber(page, FIVE_TIERS);
      inks[theme] = await page.evaluate(() =>
        ['start', 'end'].map((side) =>
          getComputedStyle(document.querySelector(`[data-numeral-annotations="${side}"] [data-tier-annotation]`)!).color
        )
      );
    }
    // The default Limestone paper takes the light theme's tokens in the dark theme too
    expect(inks.light).toEqual([PREFERRED_INKS.light['fg-subtle'], PREFERRED_INKS.light['accent-fg']]);
    expect(inks.dark).toEqual(inks.light);
  });
});

// UI-15 S5b, CP3c refinements (2026-11-30). Not yet run: browser verification is pending CP5
test.describe('Custom Material dialog preview layout (UI-15 S5b, CP3c refinements)', () => {
  const VIEWPORTS = [
    { width: 320, height: 568 },
    { width: 360, height: 640 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
    { width: 1280, height: 600 },
  ];

  for (const viewport of VIEWPORTS) {
    test(`fits the whole numeral without scrolling, with Random colours clear of it, at ${viewport.width} × ${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto('./');
      await page.getByRole('group', { name: 'Stela Material & Glyph Settings' }).locator('[data-material-tile="custom"]').click();
      const dialog = page.getByRole('dialog');
      const preview = dialog.getByRole('group', { name: 'Preview' });
      await expect(preview).toBeVisible();
      const random = dialog.getByRole('button', { name: 'Random colours' });
      await expect(random).toBeVisible();

      const layout = await preview.evaluate((group) => {
        const box = (el: Element) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        };
        const svg = group.querySelector('svg.mep-svg')!;
        const glyphs = [...svg.querySelectorAll('g[data-digit-index]')].map(box);
        const button = group.parentElement!.querySelector('button[aria-label="Random colours"]')!;
        return {
          group: box(group),
          scroll: { width: group.scrollWidth, height: group.scrollHeight, clientWidth: group.clientWidth, clientHeight: group.clientHeight },
          svg: box(svg),
          svgAttributes: [svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox')],
          glyphs: {
            count: glyphs.length,
            left: Math.min(...glyphs.map((g) => g.left)),
            top: Math.min(...glyphs.map((g) => g.top)),
            right: Math.max(...glyphs.map((g) => g.right)),
            bottom: Math.max(...glyphs.map((g) => g.bottom)),
          },
          button: box(button),
        };
      });

      // No scrolling either way: the numeral is scaled to fit, not clipped
      expect(layout.scroll.width).toBeLessThanOrEqual(layout.scroll.clientWidth);
      expect(layout.scroll.height).toBeLessThanOrEqual(layout.scroll.clientHeight);
      // The SVG itself is unchanged, and shown whole, inside the preview, in its own proportions
      expect(layout.svgAttributes).toEqual(['350', '240', '0 0 350 240']);
      expect(layout.svg.left).toBeGreaterThanOrEqual(layout.group.left - 0.5);
      expect(layout.svg.right).toBeLessThanOrEqual(layout.group.right + 0.5);
      expect(layout.svg.top).toBeGreaterThanOrEqual(layout.group.top - 0.5);
      expect(layout.svg.bottom).toBeLessThanOrEqual(layout.group.bottom + 0.5);
      expect(layout.svg.width / layout.svg.height).toBeCloseTo(350 / 240, 2);
      // At 100% wherever the preview has room for 350 × 240
      if (viewport.height >= 800 && viewport.width >= 390) {
        expect(layout.svg.width).toBeCloseTo(350, 0);
        expect(layout.svg.height).toBeCloseTo(240, 0);
      }
      // All three stacks visible
      expect(layout.glyphs.count).toBe(3);
      expect(layout.glyphs.top).toBeGreaterThanOrEqual(layout.group.top - 0.5);
      expect(layout.glyphs.bottom).toBeLessThanOrEqual(layout.group.bottom + 0.5);

      // Random colours: 36 px, 8 px in from the preview's lower-right corner, inside it
      expect(layout.button.width).toBeCloseTo(36, 0);
      expect(layout.button.height).toBeCloseTo(36, 0);
      expect(layout.button.right).toBeCloseTo(layout.group.right - 8, 0);
      expect(layout.button.bottom).toBeCloseTo(layout.group.bottom - 8, 0);
      // Clear of every glyph
      const overlaps =
        layout.button.left < layout.glyphs.right &&
        layout.button.right > layout.glyphs.left &&
        layout.button.top < layout.glyphs.bottom &&
        layout.button.bottom > layout.glyphs.top;
      expect(overlaps).toBe(false);
      expect(layout.button.left - layout.glyphs.right).toBeGreaterThan(40);

      // Operable from the keyboard: after the preview in Tab order, its press announced once
      await preview.focus();
      await page.keyboard.press('Tab');
      await expect(random).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog.locator('[data-random-announcement]')).toHaveText(/^Random colours: glyph #[0-9A-F]{6}, background #[0-9A-F]{6}\.$/);
      await expect(dialog).toBeVisible();
    });
  }

  test('opens the adjustment hint from its label and icon, never the switch itself; keyboard focus still opens it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await page.getByRole('group', { name: 'Stela Material & Glyph Settings' }).locator('[data-material-tile="custom"]').click();
    const dialog = page.getByRole('dialog');
    const toggle = dialog.getByRole('switch', { name: 'Adjust to meet contrast' });
    const hint = dialog.getByRole('tooltip');
    const HINT = 'When enabled, colours chosen outside the valid contrast area are automatically adjusted to a nearby colour that meets the 3:1 contrast minimum.';
    await expect(toggle).toBeFocused();
    await expect(hint).toHaveCount(0);

    await toggle.hover();
    await page.waitForTimeout(200);
    await expect(hint).toHaveCount(0);
    await dialog.getByText('Adjust to meet contrast', { exact: true }).hover();
    await expect(hint).toHaveText(HINT);
    await toggle.hover();
    await expect(hint).toHaveCount(0);
    await toggle.locator('xpath=..').locator('[data-hint-icon]').hover();
    await expect(hint).toHaveText(HINT);

    await page.mouse.move(0, 0);
    await expect(hint).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(toggle).toBeFocused();
    await expect(hint).toHaveText(HINT);
  });
});

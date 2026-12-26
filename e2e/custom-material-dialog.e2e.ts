import { expect, test, type Locator, type Page } from '@playwright/test';

// The Custom Material dialog's sticky preview band and the controls scrolling under it (UI-15
// S5b, CP5 finding G1.6-b). While the band is sticky (screens at least 32rem tall), a control
// focused by Tab or Shift+Tab is kept below the band with its whole focus ring, by the scrolling
// body's top scroll padding: the band's measured height and 0.5rem. Shorter screens, where the
// band scrolls with the body, have no such padding.

type Size = { width: number; height: number };

/** How far the shared focus ring reaches beyond a control: its 2px offset and 2px width */
const FOCUS_RING = 4;

/** Sticky-band sizes: a desktop and the bottom sheet of a small phone */
const STICKY_SIZES: readonly Size[] = [
  { width: 1280, height: 720 },
  { width: 360, height: 640 },
];
/** Screens under 32rem tall, where the band is not sticky: a short desktop, a phone in landscape, a short bottom sheet */
const NON_STICKY_SIZES: readonly Size[] = [
  { width: 1024, height: 500 },
  { width: 740, height: 360 },
  { width: 360, height: 480 },
];

async function openDialog(page: Page, size: Size) {
  await page.setViewportSize(size);
  await page.goto('./');
  await page.getByRole('group', { name: 'Stela Material & Glyph Settings' }).locator('[data-material-tile="custom"]').click();
  const dialog = page.getByRole('dialog', { name: 'Custom material' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The band, the scrolling body and the focused control, as they stand */
function layout(page: Page) {
  return page.evaluate(() => {
    const band = document.querySelector('[data-material-preview-band]')!;
    const body = document.querySelector<HTMLElement>('[data-material-dialog-body]')!;
    const focused = document.activeElement!;
    const style = getComputedStyle(focused);
    const bandBox = band.getBoundingClientRect();
    const bodyBox = body.getBoundingClientRect();
    const focusBox = focused.getBoundingClientRect();
    return {
      bandPosition: getComputedStyle(band).position,
      bandTop: bandBox.top,
      bandBottom: bandBox.bottom,
      bandHeight: bandBox.height,
      bodyTop: bodyBox.top,
      bodyBottom: bodyBox.bottom,
      scrollTop: body.scrollTop,
      scrollPaddingTop: getComputedStyle(body).scrollPaddingTop,
      focusTop: focusBox.top,
      focusBottom: focusBox.bottom,
      // How far the focus ring reaches beyond the control: its outline's offset and width
      ring: style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth),
    };
  });
}

/**
 * Scrolls the body so that `target` lies under the sticky band (its top at the body's top, or as
 * near as the body scrolls), then focuses `from` without scrolling: the state a keyboard user
 * reaches after scrolling down
 */
async function hideUnderBand(page: Page, target: Locator, from: Locator) {
  const targetHandle = await target.elementHandle();
  const fromHandle = await from.elementHandle();
  await page.evaluate(
    ([targetElement, fromElement]) => {
      const body = document.querySelector<HTMLElement>('[data-material-dialog-body]')!;
      body.scrollTop += targetElement!.getBoundingClientRect().top - body.getBoundingClientRect().top;
      (fromElement as HTMLElement).focus({ preventScroll: true });
    },
    [targetHandle, fromHandle] as const
  );
  const box = await target.boundingBox();
  const { bandBottom } = await layout(page);
  // The precondition: the band covers the control, or at least its focus ring, before it is
  // focused (where the body cannot scroll far enough to hide it wholly, e.g. the glyph Hue slider
  // at 1280 × 720)
  expect(box!.y - FOCUS_RING).toBeLessThan(bandBottom);
}

for (const size of STICKY_SIZES) {
  test.describe(`at ${size.width} × ${size.height}, with the preview band sticky`, () => {
    test('opens at the top, the band flush with the body, with top scroll padding of the band’s height and 0.5rem', async ({ page }) => {
      const dialog = await openDialog(page, size);
      await expect(dialog.getByRole('switch', { name: 'Adjust to meet contrast' })).toBeFocused();
      const state = await layout(page);
      expect(state.bandPosition).toBe('sticky');
      expect(state.scrollTop).toBe(0);
      expect(state.bandTop).toBeCloseTo(state.bodyTop, 0);
      expect(parseFloat(state.scrollPaddingTop)).toBeCloseTo(state.bandHeight + 8, 0);
    });

    const cases: { title: string; key: 'Tab' | 'Shift+Tab'; target: (dialog: Locator) => Locator; from: (dialog: Locator) => Locator }[] = [
      {
        title: 'Tab from Random colours to the adjustment switch',
        key: 'Tab',
        target: (dialog) => dialog.getByRole('switch', { name: 'Adjust to meet contrast' }),
        from: (dialog) => dialog.getByRole('button', { name: 'Random colours' }),
      },
      {
        title: 'Shift+Tab from the glyph Hue slider to the adjustment switch',
        key: 'Shift+Tab',
        target: (dialog) => dialog.getByRole('switch', { name: 'Adjust to meet contrast' }),
        from: (dialog) => dialog.getByRole('group', { name: 'Glyph colour' }).getByRole('slider', { name: 'Hue' }),
      },
      {
        title: 'Tab from the adjustment switch to the glyph Hue slider',
        key: 'Tab',
        target: (dialog) => dialog.getByRole('group', { name: 'Glyph colour' }).getByRole('slider', { name: 'Hue' }),
        from: (dialog) => dialog.getByRole('switch', { name: 'Adjust to meet contrast' }),
      },
      {
        title: 'Shift+Tab from the glyph Saturation slider to the glyph Hue slider',
        key: 'Shift+Tab',
        target: (dialog) => dialog.getByRole('group', { name: 'Glyph colour' }).getByRole('slider', { name: 'Hue' }),
        from: (dialog) => dialog.getByRole('group', { name: 'Glyph colour' }).getByRole('slider', { name: 'Saturation' }),
      },
    ];

    for (const { title, key, target, from } of cases) {
      test(`${title} shows the control and its whole focus ring below the band`, async ({ page }) => {
        const dialog = await openDialog(page, size);
        await hideUnderBand(page, target(dialog), from(dialog));
        await page.keyboard.press(key);
        await expect(target(dialog)).toBeFocused();
        const state = await layout(page);
        expect(state.ring).toBe(FOCUS_RING);
        expect(state.focusTop - state.ring).toBeGreaterThanOrEqual(state.bandBottom);
        expect(state.focusBottom + state.ring).toBeLessThanOrEqual(state.bodyBottom);
      });
    }
  });
}

for (const size of NON_STICKY_SIZES) {
  test(`at ${size.width} × ${size.height}, with the band scrolling with the body, has no top scroll padding and shows the focused switch`, async ({ page }) => {
    const dialog = await openDialog(page, size);
    expect((await layout(page)).bandPosition).toBe('static');
    expect((await layout(page)).scrollPaddingTop).toBe('auto');

    // Shift+Tab back to the switch from the bottom of the body: in view, with its ring, as before
    const glyphHue = dialog.getByRole('group', { name: 'Glyph colour' }).getByRole('slider', { name: 'Hue' });
    await page.evaluate(() => {
      const body = document.querySelector<HTMLElement>('[data-material-dialog-body]')!;
      body.scrollTop = body.scrollHeight;
    });
    await glyphHue.evaluate((element) => (element as HTMLElement).focus({ preventScroll: true }));
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('switch', { name: 'Adjust to meet contrast' })).toBeFocused();
    const state = await layout(page);
    expect(state.focusTop - state.ring).toBeGreaterThanOrEqual(state.bodyTop);
    expect(state.focusBottom + state.ring).toBeLessThanOrEqual(state.bodyBottom);
  });
}

test('follows the band’s height and sticky state as the screen is resized', async ({ page }) => {
  await openDialog(page, { width: 1280, height: 720 });
  const paddingMatchesBand = async () => {
    const state = await layout(page);
    return Math.abs(parseFloat(state.scrollPaddingTop) - (state.bandHeight + 8)) < 0.5;
  };
  const heightAt720 = (await layout(page)).bandHeight;
  expect(await paddingMatchesBand()).toBe(true);

  // Taller: the preview, and so the band, grows; the padding follows
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(async () => (await layout(page)).bandHeight).toBeGreaterThan(heightAt720);
  await expect.poll(paddingMatchesBand).toBe(true);

  // Under 32rem: no longer sticky, and no padding
  await page.setViewportSize({ width: 1280, height: 500 });
  await expect.poll(async () => (await layout(page)).bandPosition).toBe('static');
  expect((await layout(page)).scrollPaddingTop).toBe('auto');

  // Sticky again, at the band's height there
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(async () => (await layout(page)).bandPosition).toBe('sticky');
  await expect.poll(paddingMatchesBand).toBe(true);
});

/*
 * The dialog's hints (UI-15 S7-CP2 corrections): placed by the shared middleware, above their
 * anchors or below when there is no room above, never beside them, and kept clear of the focused
 * control's focus ring, at four widths, in light, dark and forced colours, where the tooltip is
 * opaque, with a system-colour border, surface and text.
 */
test.describe('Custom Material dialog hints: placement (UI-15 S7-CP2 corrections)', () => {
  type Box = { left: number; top: number; right: number; bottom: number };
  const intersects = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const MODES = [
    { name: 'light', colorScheme: 'light', forcedColors: 'none' },
    { name: 'dark', colorScheme: 'dark', forcedColors: 'none' },
    { name: 'forced colours', colorScheme: 'light', forcedColors: 'active' },
  ] as const;
  const SIZES: readonly Size[] = [
    { width: 320, height: 640 },
    { width: 375, height: 667 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ];

  for (const mode of MODES) {
    for (const size of SIZES) {
      test(`keeps every dialog hint above or below its control, clear of its focus ring: ${size.width} px, ${mode.name}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: mode.colorScheme, forcedColors: mode.forcedColors });
        const dialog = await openDialog(page, size);
        // Keyboard use first, so a script's focus is shown (`:focus-visible`)
        await page.keyboard.press('Tab');
        const system = await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.style.cssText = 'background: Canvas; color: CanvasText; position: fixed;';
          document.body.append(probe);
          const colours = { background: getComputedStyle(probe).backgroundColor, text: getComputedStyle(probe).color };
          probe.remove();
          return colours;
        });
        const controls = [
          ['Random colours', dialog.getByRole('button', { name: 'Random colours' })],
          ['Adjust to meet contrast', dialog.getByRole('switch', { name: 'Adjust to meet contrast' })],
          ...(['Glyph colour', 'Background colour'] as const).flatMap((group) =>
            (['Hue', 'Saturation', 'Brightness'] as const).map(
              (channel) => [`${group} ${channel}`, dialog.getByRole('group', { name: group }).getByRole('slider', { name: channel })] as const
            )
          ),
        ] as const;
        const failures: string[] = [];
        for (const [name, control] of controls) {
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
          await control.focus();
          await expect
            .poll(() =>
              page.evaluate(() =>
                [...document.querySelectorAll('[role="tooltip"].react-tooltip__show')].some(
                  (t) => getComputedStyle(t).visibility === 'visible' && ['0.9', '1'].includes(getComputedStyle(t).opacity)
                )
              ), name)
            .toBe(true);
          const m = await page.evaluate(() => {
            const box = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
            const tooltip = [...document.querySelectorAll<HTMLElement>('[role="tooltip"].react-tooltip__show')].find(
              (t) => getComputedStyle(t).visibility === 'visible'
            )!;
            const active = document.activeElement as HTMLElement;
            const style = getComputedStyle(active);
            const grow = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
            const r = active.getBoundingClientRect();
            const t = getComputedStyle(tooltip);
            return {
              place: tooltip.className.match(/react-tooltip__place-(\w+)/)![1],
              tooltip: box(tooltip.getBoundingClientRect()),
              arrow: box(tooltip.querySelector('.react-tooltip-arrow')!.getBoundingClientRect()),
              ring: { left: r.left - grow, top: r.top - grow, right: r.right + grow, bottom: r.bottom + grow },
              outline: { style: style.outlineStyle, width: parseFloat(style.outlineWidth), focusVisible: active.matches(':focus-visible') },
              opacity: t.opacity,
              border: { style: t.borderTopStyle, width: parseFloat(t.borderTopWidth) },
              colours: { background: t.backgroundColor, text: t.color },
              screen: { width: innerWidth, height: innerHeight },
            };
          });
          const boxes = JSON.stringify({ tooltip: m.tooltip, arrow: m.arrow, ring: m.ring });
          if (!['top', 'bottom'].includes(m.place)) failures.push(`${name}: placed ${m.place}`);
          if (intersects(m.tooltip, m.ring)) failures.push(`${name}: tooltip over the focus ring ${boxes}`);
          if (intersects(m.arrow, m.ring)) failures.push(`${name}: arrow over the focus ring ${boxes}`);
          if (m.tooltip.left < 0 || m.tooltip.right > m.screen.width || m.tooltip.top < 0 || m.tooltip.bottom > m.screen.height) {
            failures.push(`${name}: off screen ${JSON.stringify(m.tooltip)}`);
          }
          expect(m.outline, name).toEqual({ style: 'solid', width: 2, focusVisible: true });
          if (mode.forcedColors === 'active') {
            expect(m.opacity, name).toBe('1');
            expect(m.border.style, name).toBe('solid');
            expect(m.border.width, name).toBeGreaterThanOrEqual(1);
            expect(m.colours, name).toEqual(system);
          }
        }
        expect(failures).toEqual([]);
      });
    }
  }
});

import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

/**
 * Regression guard for the bug where opening any dialog only dimmed the screen.
 *
 * `.glass-edge { position: relative }` lived in Tailwind's utilities layer, so
 * it was emitted after `.fixed` at equal specificity and won -- every dialog
 * pane fell out of its overlay into the page flow, below the fold, under a
 * fixed backdrop and a scroll lock. jsdom has no cascade, so only a real
 * browser can catch this. No Supabase needed: the app's stylesheet is all we
 * are testing, so this runs even when the E2E stack is unavailable.
 */
const source = readFileSync(new URL('../src/components/ui/dialog.tsx', import.meta.url), 'utf8')

/** Class list of a JSX element in dialog.tsx, so the test follows the component. */
function classesOf(tag: string, end: string): string {
  const slice = source.slice(source.indexOf(tag), source.indexOf(end, source.indexOf(tag)))
  const found = [...slice.matchAll(/'([^']+)'/g)].map((m) => m[1])
  expect(found.length, `no class strings found for ${tag}`).toBeGreaterThan(0)
  return found.join(' ')
}

const OVERLAY = /const OVERLAY = '([^']+)'/.exec(source)?.[1] ?? ''
const PANES = {
  DialogContent: classesOf('<DialogPrimitive.Content', '{...props}'),
  ConfirmDialog: classesOf('<AlertDialogPrimitive.Content', '>'),
}

for (const [width, height, label] of [
  [390, 844, 'phone'],
  [1280, 800, 'desktop'],
] as const) {
  for (const [name, paneClasses] of Object.entries(PANES)) {
    test(`${name} pane is visible above its overlay on ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')

      const box = await page.evaluate(
        ([overlayClasses, classes]) => {
          const portal = document.createElement('div')
          portal.innerHTML =
            `<div class="${overlayClasses}"></div>` +
            `<div id="pane" role="dialog" class="${classes}">` +
            '<p style="padding:2rem">New account</p></div>'
          document.body.append(portal)
          const pane = document.getElementById('pane')!
          const rect = pane.getBoundingClientRect()
          const cx = rect.left + rect.width / 2
          const cy = rect.top + rect.height / 2
          return {
            position: getComputedStyle(pane).position,
            rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
            topmost: pane.contains(document.elementFromPoint(cx, cy)),
            viewport: { w: window.innerWidth, h: window.innerHeight },
          }
        },
        [OVERLAY, paneClasses] as const,
      )

      expect(box.position).toBe('fixed')
      expect(box.rect.width).toBeGreaterThan(200)
      expect(box.rect.height).toBeGreaterThan(40)
      // Fully inside the viewport: the overlay covers everything outside it.
      expect(box.rect.y).toBeGreaterThanOrEqual(0)
      expect(box.rect.y + box.rect.height).toBeLessThanOrEqual(box.viewport.h + 1)
      // Nothing (overlay included) paints over the middle of the pane.
      expect(box.topmost).toBe(true)
    })
  }
}

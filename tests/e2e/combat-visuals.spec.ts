import { expect, test } from '@playwright/test'
import { build } from 'vite'
import type { mountReview } from '../fixtures/combatVisual'

declare global {
  interface Window {
    effectReview: ReturnType<typeof mountReview>
  }
}
let fixture = ''
test.beforeAll(async () => {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'tests/fixtures/combatVisual.ts', formats: ['es'] },
      minify: false,
    },
  })
  if ('on' in result) throw Error('截图夹具不能使用监听构建')
  const outputs = Array.isArray(result) ? result.flatMap((r) => r.output) : result.output
  fixture = outputs
    .filter((output) => output.type === 'chunk')
    .map((output) => output.code)
    .join('\n')
})
test('爆炸材质实际编译、膨胀和消退，支持回看', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('net::')) errors.push(m.text())
  })
  await page.route('**/__test__/combat-review.js', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: fixture }),
  )
  await page.goto('/?view=skirmish&weatherSeed=12')
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await page.evaluate(async () => {
    const path = '/__test__/combat-review.js'
    const { mountReview } = await import(/* @vite-ignore */ path)
    window.effectReview = mountReview()
    window.effectReview.render(1.95)
  })
  const canvas = page.locator('#effect-review')
  await expect(canvas).toHaveAttribute('data-particles', '11')
  await canvas.screenshot({ path: 'test-results/explosion-fireball.png' })
  const first = await canvas.screenshot()
  await page.evaluate(() => window.effectReview.render(2.35))
  expect((await canvas.screenshot()).equals(first)).toBe(false)
  await canvas.screenshot({ path: 'test-results/explosion-dissipating.png' })
  await page.evaluate(() => window.effectReview.render(0))
  await expect(canvas).toHaveAttribute('data-particles', '0')
  await page.evaluate(() => window.effectReview.dispose())
  await expect(canvas).toHaveCount(0)
  expect(errors).toEqual([])
})

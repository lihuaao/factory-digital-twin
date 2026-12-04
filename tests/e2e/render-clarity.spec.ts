import { expect, test } from '@playwright/test'

test.use({ deviceScaleFactor: 2, viewport: { width: 1100, height: 800 } })

test('高像素密度屏幕连续对战、暂停和跟随近景不降低画布清晰度', async ({ page }) => {
  test.slow()
  await page.goto('/?view=skirmish&profile')
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  const canvas = page.getByTestId('skirmish-scene').locator('canvas').first()
  async function expectClear() {
    await expect
      .poll(() =>
        canvas.evaluate((c: HTMLCanvasElement) => {
          const rect = c.getBoundingClientRect()
          return c.width === Math.floor(rect.width * 2) && c.height === Math.floor(rect.height * 2)
        }),
      )
      .toBe(true)
    expect(
      await canvas.evaluate(
        (c: HTMLCanvasElement) => c.getContext('webgl2')!.getContextAttributes()!.antialias,
      ),
    ).toBe(true)
  }
  await expectClear()
  await page.getByRole('button', { name: '全军出击', exact: true }).click()
  // 覆盖旧自适应逻辑的两个采样周期，按实际绘制帧数等待。
  // 远景保留完整模型后，软件 WebGL 的 2× 像素绘制需要更长时间；仍检查全部 50 帧。
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByName('harbor-frame').length), {
      timeout: 120000,
    })
    .toBeGreaterThanOrEqual(50)
  await expectClear()
  await page.getByRole('button', { name: '暂停对战', exact: true }).click()
  await page.getByRole('button', { name: 'B-07 防空雷达分队', exact: true }).click()
  await page.getByRole('button', { name: '跟随', exact: true }).click()
  await expectClear()
  await page.setViewportSize({ width: 1200, height: 850 })
  await expectClear()
})

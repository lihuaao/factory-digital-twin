import { expect, test } from '@playwright/test'

test('密集对战远近景保留装备模型，基地整地后可跟随、缩放和回看', async ({ page }) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?view=skirmish')
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  const terrain = page.locator('.map-renderer')
  await expect(terrain).toHaveAttribute('data-foundation-count', '15')
  const time = page.getByRole('slider', { name: '对战时间' })
  await time.fill('150')
  const unit = page.locator('.atlas-label[data-formation="B-07"]')
  await page.getByRole('button', { name: 'B-07 防空雷达分队', exact: true }).click()
  await page.getByRole('button', { name: '跟随', exact: true }).click()
  await expect(unit).toHaveAttribute('data-render-mode', 'detailed-model')
  await page.screenshot({ path: 'test-results/terrain-base-close.png', fullPage: true })
  await page.getByRole('button', { name: '战场总览', exact: true }).click()
  await expect(unit).toHaveAttribute('data-render-mode', 'instanced-model')
  await page.screenshot({ path: 'test-results/terrain-overview.png', fullPage: true })
  await page.getByRole('button', { name: '跟随', exact: true }).click()
  await expect(unit).toHaveAttribute('data-render-mode', 'detailed-model')
  await time.fill('0')
  await expect(terrain).toHaveAttribute('data-foundation-count', '15')
  await page.setViewportSize({ width: 1100, height: 800 })
  await expect(unit).toHaveAttribute('data-render-mode', 'detailed-model')
  expect(errors).toEqual([])
})

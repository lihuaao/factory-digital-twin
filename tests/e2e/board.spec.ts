import { expect, test } from '@playwright/test'
test.use({ viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce' })
test('桌面沙盘支持三维放置、地图编排、撤销及交锋回看', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/?view=board')
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 25000,
  })
  await expect(page.getByRole('heading', { name: '雾岬湾 · 联合演习' })).toBeVisible()
  await page.getByRole('button', { name: '跳至下一次交锋' }).click()
  await expect(page.locator('.board-log')).toContainText('开始交锋')
  await expect(page.locator('.strength')).toContainText('交锋中')
  await page.screenshot({ path: 'test-results/coastal-encounter.png' })
  await page.getByRole('button', { name: '巡航舰队 海' }).click()
  await page.getByRole('button', { name: '放置编队' }).click()
  async function clickMap(x: number, z: number) {
    const point = await page.getByTestId('board-map').evaluate(
      (el, [x, z]) => {
        const m = (el as unknown as SVGSVGElement).getScreenCTM()!
        const p = new DOMPoint(x, z).matrixTransform(m)
        return { x: p.x, y: p.y }
      },
      [x, z] as const,
    )
    await page.mouse.click(point.x, point.y)
  }
  await clickMap(30, 30)
  await expect(page.getByRole('status')).toContainText('海面')
  await page.mouse.click(470, 425)
  await expect(page.getByRole('button', { name: 'B-04 巡航舰队' })).toBeVisible()
  await page.getByRole('button', { name: '绘制路线' }).click()
  await clickMap(-175, 90)
  await clickMap(-191, 120)
  await expect(page.getByRole('status')).toContainText('2 个途经点')
  await page.getByRole('button', { name: '完成路线' }).click()
  await expect(page.getByRole('status')).toContainText('路线已应用')
  await page.getByRole('button', { name: '播放演习' }).click()
  await expect(page.getByRole('button', { name: '暂停演习' })).toBeVisible()
  await page.getByRole('button', { name: '暂停演习' }).click()
  await page.getByRole('button', { name: '撤销编排' }).click()
  await page.getByRole('button', { name: '撤销编排' }).click()
  await expect(page.getByRole('button', { name: 'B-04 巡航舰队' })).toHaveCount(0)
  await page.getByRole('button', { name: '扩展地图' }).click()
  await expect(page.getByTestId('board-map')).toHaveAttribute('viewBox', '-460 -315 920 630')
  await page.getByRole('button', { name: '红方', exact: true }).click()
  await page.getByRole('button', { name: '放置编队' }).click()
  await clickMap(-400, 250)
  await expect(page.getByRole('button', { name: 'R-04 巡航舰队' })).toBeVisible()
  await page.getByRole('button', { name: '绘制路线' }).click()
  await clickMap(-410, 275)
  await page.getByRole('button', { name: '完成路线' }).click()
  await expect(page.getByRole('status')).toContainText('路线已应用')
  await page.getByRole('button', { name: '恢复预设' }).click()
  await expect(page.getByRole('button', { name: 'R-04 巡航舰队' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '扩展地图' })).toBeEnabled()
  await page.getByRole('button', { name: '撤销编排' }).click()
  await expect(page.getByRole('button', { name: '已扩展' })).toBeDisabled()
  // The restored formation was deployed after 00:00, so it appears after seeking forward.
  await page.getByRole('button', { name: '跳至下一次交锋' }).click()
  await page.getByRole('slider', { name: '演习时间' }).fill('90')
  await expect(page.getByRole('button', { name: 'R-04 巡航舰队' })).toBeVisible()
  expect(errors).toEqual([])
})

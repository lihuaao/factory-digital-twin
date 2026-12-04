import { expect, test } from '@playwright/test'

for (const mode of ['skirmish', 'base'] as const) {
  test(`${mode}建筑和队伍可从列表、区域图、三维实体打开实时详情`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`/?view=${mode}`)
    await expect(
      page.getByTestId(mode === 'base' ? 'battle-scene' : 'skirmish-scene'),
    ).toHaveAttribute('data-ready', 'true', { timeout: 30000 })
    const time = page.getByRole('slider', { name: mode === 'base' ? '演习时间' : '对战时间' })
    await time.fill('0')
    const card = page.getByRole('dialog', { name: '对象详情', exact: true })
    await page.locator('.scene-site-directory summary').click()
    await page.getByRole('button', { name: '查看蓝方兵营详情', exact: true }).click()
    await expect(card).toContainText('蓝方兵营')
    await expect(card).toContainText('等待物资')
    await page.keyboard.press('Escape')
    await expect(card).toHaveCount(0)
    await page.getByRole('button', { name: '查看蓝方伐木场详情', exact: true }).click()
    await expect(card).toContainText('5秒后产出')
    await time.fill('1')
    await expect(card).toContainText('4秒后产出')
    await card.getByRole('button', { name: '关闭对象详情' }).click()
    await page.locator('.scene-site-directory summary').click()
    const map = page.getByTestId(mode === 'base' ? 'board-map' : 'combat-map')
    // 确认区域图实体点击不被“点击地面定位”吞掉。
    await map.locator('[data-site="blue-factory"]').click({ force: true })
    await expect(card).toContainText('蓝方战车工厂')
    await card.getByRole('button', { name: '定位对象' }).click()
    await card.getByRole('button', { name: '关闭对象详情' }).click()
    const canvas = page.locator('.map-renderer canvas')
    const box = (await canvas.boundingBox())!
    // 定位后的相机朝向建筑中心；点击真实 WebGL 模型验证父级 siteId 拾取。
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } })
    await expect(card).toContainText('蓝方战车工厂')
    await card.getByRole('button', { name: '关闭对象详情' }).click()
    if (mode === 'skirmish') {
      await page.getByRole('button', { name: 'B-01 装甲突击群', exact: true }).click()
      await expect(card).toContainText('装甲突击群')
      await expect(card).toContainText('可用弹药')
      await card.getByRole('button', { name: '关闭对象详情' }).click()
      await page.getByRole('button', { name: '资源建设', exact: true }).click()
      const resources = page.getByRole('region', { name: '资源与建设' })
      await resources.getByRole('button', { name: '定位蓝方精炼厂', exact: true }).click()
      await expect(card).toContainText('矿车')
    } else {
      await page.locator('.atlas-label[data-formation="B-01"]').click({ force: true })
      await expect(card).toHaveAttribute('data-object', 'B-01')
      await expect(card).toContainText('编队耐久')
    }
    await page.screenshot({ path: `test-results/${mode}-object-details.png`, fullPage: true })
    await card.getByRole('button', { name: '关闭对象详情' }).click()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('.scene-site-directory summary').click()
    await page.getByRole('button', { name: '查看蓝方大本营详情', exact: true }).click()
    await expect(card).toContainText('基地耐久')
    await expect(card.getByRole('button', { name: '关闭对象详情' })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({
      path: `test-results/${mode}-object-details-mobile.png`,
      fullPage: true,
    })
    expect(errors).toEqual([])
  })
}

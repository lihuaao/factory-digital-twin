import { expect, test } from '@playwright/test'

test('首页全军出击、远程火力、选择射程与确定性回看', async ({ page }) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 25000,
  })
  await expect(page.getByRole('heading', { name: '雾岬湾 · 全军出击' })).toBeVisible()
  const weapons = page.getByRole('region', { name: '武器与射程' })
  await expect(weapons).toContainText('108 格')
  await expect(page.getByTestId('ammo-remaining')).toHaveText('90 / 90')
  await expect(page.getByTestId('ammo-spent')).toContainText('0')
  await page.getByRole('button', { name: '全军出击', exact: true }).click()
  await expect(page.getByRole('button', { name: '暂停对战' })).toBeVisible()
  const time = page.getByRole('slider', { name: '对战时间' })
  await expect
    .poll(async () => Number(await time.inputValue()), { timeout: 15000 })
    .toBeGreaterThan(0)
  await time.fill('25')
  await expect(page.getByRole('region', { name: '战场动态' })).toContainText(
    /进入射程|减员|退出|脱离|射击|耐久/,
  )
  await expect(page.getByTestId('ammo-spent')).not.toHaveText('0 份')
  await page.getByText('弹药明细 ·', { exact: false }).click()
  await expect(page.locator('.rts-ammo-detail')).toContainText(/可开火|装填|缺弹|已退出/)
  await page.getByRole('button', { name: '全部事件', exact: true }).click()
  await expect(page.locator('.rts-event-list')).toContainText(/被击中|补弹|退出|射击/)
  await page.getByRole('button', { name: '当前编队', exact: true }).click()
  const status = await page.getByRole('region', { name: '即时战况' }).innerText()
  await page.getByRole('button', { name: 'B-05 自行炮兵营', exact: true }).click()
  await expect(weapons).toContainText('28–170 格')
  await expect(
    page.getByTestId('combat-map').locator('.rts-range-map circle').first(),
  ).toHaveAttribute('r', '170')
  await page.getByRole('button', { name: '射程圈', exact: true }).click()
  await expect(page.getByTestId('combat-map').locator('.rts-range-map')).toHaveCount(0)
  await time.fill('0')
  await expect(weapons).toContainText('耐久 100%')
  await expect(page.getByTestId('ammo-spent')).toContainText('0')
  await expect(page.getByTestId('damage-status')).toHaveText('人员与装备完好')
  await time.fill('25')
  await expect(page.getByRole('region', { name: '即时战况' })).toHaveText(status, {
    useInnerText: true,
  })
  await page.getByRole('button', { name: '射程圈', exact: true }).click()
  await page.getByText('弹药明细 ·', { exact: false }).click()
  await page.screenshot({ path: 'test-results/skirmish-overview.png', fullPage: true })
  await page.getByRole('button', { name: '前线近景', exact: true }).click()
  await page.screenshot({ path: 'test-results/skirmish-frontline.png', fullPage: true })
  await page.getByRole('button', { name: 'B-01 装甲突击群', exact: true }).click()
  await page.getByRole('button', { name: '跟随', exact: true }).click()
  await expect(page.getByTestId('damage-status')).toContainText(/受损|损毁/)
  await page.screenshot({ path: 'test-results/skirmish-damage.png', fullPage: true })
  await page.getByRole('button', { name: 'B-05 自行炮兵营', exact: true }).click()
  await page.getByRole('button', { name: '驻守', exact: true }).click()
  await expect(page.getByRole('button', { name: 'B-05 自行炮兵营', exact: true })).toContainText(
    '原地警戒',
  )
  await page.getByRole('button', { name: '攻击推进', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'B-05 自行炮兵营', exact: true }),
  ).not.toContainText('原地警戒')
  await time.fill('240')
  await expect(page.locator('.rts-result')).toBeVisible()
  await page.getByRole('button', { name: '重新集结', exact: true }).last().click()
  await expect(time).toHaveValue('0')
  await expect(page.locator('.rts-result')).toHaveCount(0)
  await page.getByRole('button', { name: '移动', exact: true }).click()
  const destination = await page.getByTestId('combat-map').evaluate((el) => {
    const p = new DOMPoint(85, 145).matrixTransform(
      (el as unknown as SVGSVGElement).getScreenCTM()!,
    )
    return { x: p.x, y: p.y }
  })
  await page.mouse.click(destination.x, destination.y)
  await time.fill('3')
  await expect(page.getByRole('button', { name: 'B-01 装甲突击群', exact: true })).toContainText(
    '执行移动指令',
  )
  expect(errors).toEqual([])
})

test('资源建设扣费、同类冷却与涨价，采集解锁下一座，重新集结恢复初始库存', async ({ page }) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?view=skirmish')
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await page.getByRole('button', { name: '资源建设', exact: true }).click()
  const resources = page.getByRole('region', { name: '资源与建设' })
  const camp = resources.getByRole('button', { name: '布置兵营', exact: true })
  const map = page.getByTestId('combat-map')
  const time = page.getByRole('slider', { name: '对战时间' })
  async function place(x: number, z = 150) {
    const point = await map.evaluate(
      (el, [x, z]) => {
        const p = new DOMPoint(x, z).matrixTransform(
          (el as unknown as SVGSVGElement).getScreenCTM()!,
        )
        return { x: p.x, y: p.y }
      },
      [x, z],
    )
    await page.mouse.click(point.x, point.y)
  }
  await expect(resources.locator('[data-resource="wood"]')).toHaveText('100')
  await expect(camp).toContainText('50 木材')
  await camp.click()
  await place(230)
  await expect(map.locator('[data-site="site-1"]')).toHaveCount(1)
  await expect(resources.locator('[data-resource="wood"]')).toHaveText('50')
  await expect(camp).toBeDisabled()
  await expect(camp).toContainText('55 木材')
  await expect(camp).toContainText('冷却 15 秒')
  await time.fill('14')
  await expect(camp).toBeDisabled()
  await time.fill('15')
  await expect(camp).toBeEnabled()
  await expect(resources.locator('[data-resource="wood"]')).toHaveText('80')
  await camp.click()
  await place(265)
  await expect(resources.locator('[data-resource="wood"]')).toHaveText('25')
  await expect(camp).toContainText('61 木材')
  const factory = resources.getByRole('button', { name: '布置战车工厂', exact: true })
  await expect(factory).toBeDisabled()
  await expect(factory).toContainText('木材缺 15')
  await time.fill('0')
  await expect(map.locator('[data-site="site-2"]')).toHaveCount(0)
  await expect(resources.locator('[data-resource="wood"]')).toHaveText('50')
  await page.getByRole('button', { name: '重新集结', exact: true }).click()
  await expect(resources.locator('[data-resource="wood"]')).toHaveText('100')
  await expect(camp).toContainText('50 木材')
  await expect(camp).toBeEnabled()
  await resources.getByRole('button', { name: '布置炼钢厂', exact: true }).click()
  await place(210, 110)
  await resources.getByRole('button', { name: '布置化工厂', exact: true }).click()
  await place(250, 110)
  await time.fill('24')
  await resources.getByText('资源场与产出规则', { exact: true }).click()
  await expect(resources).toContainText('蓝方炼钢厂')
  await expect(resources).toContainText('蓝方化工厂')
  await resources.getByRole('button', { name: '定位蓝方炼钢厂 1', exact: true }).click()
  await page.locator('.rts-resource-panel').evaluate((el) => {
    el.scrollTop = 0
  })
  await page.screenshot({ path: 'test-results/skirmish-resources.png', fullPage: true })
  await time.fill('45')
  await page.getByRole('button', { name: '部队指挥', exact: true }).click()
  const recruit = page.getByRole('button', { name: /^B援-.*山地步兵分队$/ }).first()
  await recruit.click()
  await time.fill('0')
  await expect(page.getByRole('region', { name: '武器与射程' })).toContainText('装甲突击群')
  expect(errors).toEqual([])
})

test('现有大地图对战与窄屏指挥操作', async ({ page }) => {
  await page.goto('/?view=skirmish&map=mixed')
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await expect(page.getByRole('heading', { name: '五域合并大地图 · 全军出击' })).toBeVisible()
  await page.getByRole('slider', { name: '对战时间' }).fill('20')
  await expect(page.getByRole('region', { name: '战场动态' })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '全军出击', exact: true }).click()
  await expect(page.getByRole('button', { name: '暂停对战' })).toBeVisible()
  await page.getByRole('button', { name: '暂停对战' }).click()
  await page.getByRole('button', { name: 'B-07 防空雷达分队', exact: true }).click()
  await expect(page.getByRole('region', { name: '武器与射程' })).toContainText('空中')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/skirmish-mobile.png', fullPage: true })
})

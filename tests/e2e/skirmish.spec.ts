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
  await page.getByRole('button', { name: '全军出击', exact: true }).click()
  await expect(page.getByRole('button', { name: '暂停对战' })).toBeVisible()
  const time = page.getByRole('slider', { name: '对战时间' })
  await expect
    .poll(async () => Number(await time.inputValue()), { timeout: 15000 })
    .toBeGreaterThan(0)
  await time.fill('25')
  await expect(page.getByRole('region', { name: '战场动态' })).toContainText(
    /进入射程|减员|退出|脱离/,
  )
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
  await time.fill('25')
  await expect(page.getByRole('region', { name: '即时战况' })).toHaveText(status, {
    useInnerText: true,
  })
  await page.getByRole('button', { name: '射程圈', exact: true }).click()
  await page.screenshot({ path: 'test-results/skirmish-overview.png', fullPage: true })
  await page.getByRole('button', { name: '前线近景', exact: true }).click()
  await page.screenshot({ path: 'test-results/skirmish-frontline.png', fullPage: true })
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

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

test('三维右键拖动转视角，单击才在原处部署并开始画线', async ({ page }) => {
  test.slow() // 软件渲染下，逐步移动指针会等待多次完整三维绘制。
  await page.goto('/?view=board')
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 25000,
  })
  await page.getByRole('button', { name: '红方', exact: true }).click()
  const menu = page.getByRole('group', { name: '快捷部署' })
  await page.mouse.move(470, 425)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(510, 425, { steps: 3 })
  await page.mouse.move(470, 425, { steps: 3 })
  await page.mouse.up({ button: 'right' })
  await expect(menu).toHaveCount(0)
  await page.mouse.click(470, 425, { button: 'right' })
  await expect(menu).toContainText('红方')
  await menu.getByRole('button', { name: /飞行中队/ }).click()
  await expect(page.getByRole('button', { name: 'R-04 飞行中队' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.mouse.click(570, 445)
  await expect(page.getByRole('status')).toContainText('1 个途经点')
  await page.mouse.down()
  await page.mouse.move(620, 460, { steps: 3 })
  await page.mouse.move(640, 490, { steps: 3 })
  await page.mouse.up()
  const draft = page.getByTestId('board-map').locator('polyline')
  const path = await draft.getAttribute('points')
  expect(path!.split(' ').length).toBeGreaterThan(3)
  await page.mouse.click(640, 490, { button: 'right' })
  await expect(page.getByRole('status')).toContainText('路线已应用')
  await expect(menu).toHaveCount(0)
})

test('从港湾进入基地争夺，跨过三分钟仍在运行并可倒看减员', async ({ page }) => {
  await page.goto('/?view=harbor')
  await page.getByRole('link', { name: '基地争夺' }).click()
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 25000,
  })
  const score = page.getByRole('region', { name: '基地战况' })
  const slider = page.getByRole('slider', { name: '演习时间' })
  await expect(score).toContainText('蓝方大本营')
  await slider.fill('40')
  await expect(score).toContainText(/物资 [1-9]/)
  await page.getByRole('button', { name: 'B-02 步行兵团', exact: true }).click()
  await expect(page.locator('.strength')).toContainText(/成员 [1-5]\/6/)
  for (const second of [60, 120, 179]) await slider.fill(String(second))
  await page.getByRole('combobox', { name: '播放速度' }).selectOption('4')
  await page.getByRole('button', { name: '播放演习' }).click()
  await expect
    .poll(async () => Number(await slider.inputValue()), { timeout: 10000 })
    .toBeGreaterThan(181)
  await page.getByRole('button', { name: '暂停演习' }).click()
  await expect(score.getByRole('button', { name: '结束对局' })).toBeEnabled()
  await expect(score).not.toContainText(/胜利|平局/)
  await slider.fill('0')
  await expect(page.locator('.strength')).toContainText('成员 6/6')
  await expect(score).not.toContainText(/胜利|平局/)
})

test('基地争夺布置设施、回放与撤销，选中自动生产的编队', async ({ page }) => {
  await page.goto('/?view=base')
  const slider = page.getByRole('slider', { name: '演习时间' })
  const map = page.getByTestId('board-map')
  const newSite = map.locator('[data-site="site-1"]')
  await slider.fill('8')
  const p = await map.evaluate((el) => {
    const screen = new DOMPoint(215, 105).matrixTransform(
      (el as unknown as SVGSVGElement).getScreenCTM()!,
    )
    return { x: screen.x, y: screen.y }
  })
  await page.mouse.click(p.x, p.y, { button: 'right' })
  await page
    .getByRole('group', { name: '快捷部署' })
    .getByRole('button', { name: '布置战壕' })
    .click()
  await expect(newSite).toHaveCount(1)
  await expect(slider).toHaveValue('8')
  await expect(page.getByRole('button', { name: '播放演习' })).toBeEnabled()
  await slider.fill('7')
  await expect(newSite).toHaveCount(0)
  await slider.fill('35')
  await expect(newSite).toHaveCount(1)
  await expect(page.locator('.training-event')).toContainText('出队')
  await page.getByRole('button', { name: /B援0-1 步行兵团/ }).click()
  await expect(page.locator('.strength')).toContainText(/前往|驻守|争夺/)
  await page.getByRole('button', { name: '撤销编排' }).click()
  await expect(newSite).toHaveCount(0)
})

test('设施选址和右键菜单支持实时布置，回看按确认时刻显示设施', async ({ page }) => {
  test.slow()
  await page.goto('/?view=base')
  const slider = page.getByRole('slider', { name: '演习时间' })
  const map = page.getByTestId('board-map')
  const trench = map.locator('[data-site="site-1"]')
  const mine = map.locator('[data-site="site-2"]')
  async function clickLand(x: number, button: 'left' | 'right') {
    const p = await map.evaluate((el, x) => {
      const p = new DOMPoint(x, 105).matrixTransform(
        (el as unknown as SVGSVGElement).getScreenCTM()!,
      )
      return { x: p.x, y: p.y }
    }, x)
    await page.mouse.click(p.x, p.y, { button })
  }
  async function waitForClock() {
    const before = Math.floor(Number(await slider.inputValue()))
    await expect
      .poll(async () => Math.floor(Number(await slider.inputValue())), { timeout: 10000 })
      .toBeGreaterThan(before)
    return before
  }
  await page.getByRole('button', { name: '播放演习' }).click()
  await page.getByRole('button', { name: '布置战壕' }).click()
  const choosing = await waitForClock()
  await clickLand(215, 'left')
  await expect(trench).toHaveCount(1)
  await clickLand(170, 'right')
  const menu = page.getByRole('group', { name: '快捷部署' })
  await expect(menu).toBeVisible()
  const browsing = await waitForClock()
  await menu.getByRole('button', { name: '布置矿区' }).click()
  await expect(mine).toHaveCount(1)
  await waitForClock()
  await slider.fill(String(browsing))
  await expect(trench).toHaveCount(1)
  await expect(mine).toHaveCount(0)
  await slider.fill(String(choosing))
  await expect(trench).toHaveCount(0)
})

test('主动结束定格当前战况，可回看并开始全新的对局', async ({ page }) => {
  await page.goto('/?view=base')
  const score = page.getByRole('region', { name: '基地战况' }),
    slider = page.getByRole('slider', { name: '演习时间' })
  await slider.fill('35')
  await page.getByRole('button', { name: '结束对局' }).click()
  await expect(score).toContainText('已手动结束 · 00:35')
  await expect(slider).toHaveAttribute('max', '35')
  await expect(page.getByRole('button', { name: '播放演习' })).toBeDisabled()
  await slider.fill('10')
  await expect(page.getByRole('button', { name: '放置编队' })).toBeDisabled()
  await slider.fill('35')
  await score.getByRole('button', { name: '开始新对局' }).click()
  await expect(slider).toHaveValue('0')
  await expect(score.getByRole('button', { name: '结束对局' })).toBeEnabled()
  await expect(score.locator('.base-row').first()).toContainText('物资 0')
})

test('矿车卸货后手动队列开工，出营编队执行集结命令', async ({ page }) => {
  await page.goto('/?view=base')
  const slider = page.getByRole('slider', { name: '演习时间' }),
    line = page.getByRole('group', { name: '蓝方兵营生产线' })
  await line.getByRole('button', { name: '自动续产' }).click()
  await line.getByRole('button', { name: '排产一队' }).click()
  await expect(line).toContainText('待产 1')
  await line.getByRole('button', { name: '设置集结点' }).click()
  const map = page.getByTestId('board-map')
  const p = await map.evaluate((el) => {
    const p = new DOMPoint(70, 80).matrixTransform((el as unknown as SVGSVGElement).getScreenCTM()!)
    return { x: p.x, y: p.y }
  })
  await page.mouse.click(p.x, p.y)
  await expect(map.locator('[data-rally="blue-camp"]')).toHaveCount(1)
  await slider.fill('6')
  await expect(page.getByRole('region', { name: '基地战况' })).toContainText('采矿中')
  await slider.fill('15')
  await expect(line).toContainText('生产中')
  await slider.fill('26')
  await page.getByRole('button', { name: 'B援0-1 步行兵团', exact: true }).click()
  await expect(page.locator('.strength')).toContainText('前往集结点')
  await expect(line).toContainText('等待订单')
  await slider.fill('0')
  await expect(line).toContainText('待产 1')
})

test('从丘陵切换五域大地图，远区可实时布置并回看', async ({ page }) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/?view=base')
  const picker = page.getByRole('combobox', { name: '选择对局地图' })
  await picker.selectOption('hills')
  await page.getByRole('button', { name: '换图开新局' }).click()
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await expect(page.getByRole('heading', { name: '丘陵 · 基地争夺' })).toBeVisible()
  const map = page.getByTestId('board-map')
  await expect(map).toHaveAttribute('viewBox', '-720 -480 1440 960')
  await picker.selectOption('mixed')
  await page.getByRole('button', { name: '换图开新局' }).click()
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await expect(page.getByRole('heading', { name: '五域合并大地图 · 基地争夺' })).toBeVisible()
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true')
  await expect(map).toHaveAttribute('viewBox', '-1200 -800 2400 1600')
  await page.getByRole('button', { name: '冰川', exact: true }).click()
  await page.getByRole('button', { name: '俯视', exact: true }).click()
  await page.screenshot({ path: 'test-results/mixed-field-overview.png' })
  await page.getByRole('slider', { name: '演习时间' }).fill('8')
  await page.getByRole('button', { name: '播放演习' }).click()
  await page.getByRole('button', { name: '布置精炼厂' }).click()
  const p = await map.evaluate((el) => {
    const p = new DOMPoint(1040, 620).matrixTransform(
      (el as unknown as SVGSVGElement).getScreenCTM()!,
    )
    return { x: p.x, y: p.y }
  })
  await page.mouse.click(p.x, p.y)
  await expect(map.locator('[data-site="site-1"]')).toHaveCount(1)
  await expect(map.locator('[data-miner="site-1"]')).toHaveCount(1)
  await expect(page.getByRole('button', { name: '暂停演习' })).toBeEnabled()
  await page.getByRole('slider', { name: '演习时间' }).fill('0')
  await expect(map.locator('[data-site="site-1"]')).toHaveCount(0)
  expect(errors).toEqual([])
})

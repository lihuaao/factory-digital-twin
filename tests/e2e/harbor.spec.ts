import { test, expect, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
async function xy(map: Locator, x: number, z: number) {
  return map.evaluate(
    (el, [xx, zz]) => {
      const p = new DOMPoint(xx, zz).matrixTransform(
        (el as unknown as SVGSVGElement).getScreenCTM()!,
      )
      return { x: p.x, y: p.y }
    },
    [x, z],
  )
}
async function start(page: Page) {
  await page.goto('/?view=harbor')
  await expect(page.getByTestId('harbor-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 25000,
  })
}
test.use({ viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce' })
test('从交接复制、手工改线使胜负翻转，存档导出后可在新的浏览器重现', async ({ page, browser }) => {
  test.setTimeout(110000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await start(page)
  await page.screenshot({ path: 'test-results/harbor-desktop.png' })
  await page.getByRole('button', { name: '复盘', exact: true }).click()
  await expect(page.locator('.result-banner')).toContainText('蓝方获胜')
  await page.getByRole('button', { name: /从 .*B-01 接走信标 复制/ }).click()
  await page.getByRole('button', { name: '编辑路线', exact: true }).click()
  await page.getByRole('button', { name: '展开地图' }).click()
  const map = page.getByRole('dialog').locator('svg.harbor-map')
  const p = await xy(map, 0, 100)
  await page.mouse.click(p.x, p.y)
  await page.getByRole('button', { name: '完成地图路线' }).click()
  await page.getByRole('button', { name: '关闭窗口' }).click()
  await page.getByRole('button', { name: '看结算' }).click()
  await expect(page.locator('.result-banner')).toContainText('红方获胜')
  await expect(page.locator('.comparison tbody tr').first()).toContainText('0 ∶ 2')
  await expect(page.locator('.comparison tbody tr').last()).toContainText('2 ∶ 1')
  await expect(page.getByText(/两局首次事件分歧/)).toBeVisible()
  await page.screenshot({ path: 'test-results/harbor-comparison.png' })
  await page.getByRole('button', { name: '关闭窗口' }).click()
  await page.getByRole('button', { name: '剧本库', exact: true }).click()
  await page.getByRole('textbox', { name: '存档名称' }).fill('外湾支线')
  await page.getByRole('button', { name: '保存当前剧本' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON' }).click()
  const raw = await readFile((await (await download).path())!)
  await page.reload()
  await expect(page.getByRole('heading', { name: '外湾支线' })).toBeVisible()
  await page.getByRole('button', { name: '复盘', exact: true }).click()
  await expect(page.locator('.comparison tbody tr')).toHaveCount(2)
  const other = await browser.newContext()
  try {
    const fresh = await other.newPage()
    await fresh.goto(page.url())
    await fresh.getByRole('button', { name: '剧本库', exact: true }).click()
    await fresh
      .getByLabel('导入剧本文件')
      .setInputFiles({ name: 'relay.json', mimeType: 'application/json', buffer: raw })
    await expect(fresh.getByRole('heading', { name: '外湾支线' })).toBeVisible()
    await fresh.getByRole('button', { name: '看结算' }).click()
    await expect(fresh.locator('.comparison')).toContainText('0 ∶ 2')
  } finally {
    await other.close()
  }
  expect(errors).toEqual([])
})
test('拖动已有路线节点、成组部署和撤销重做，定位后返回镜头', async ({ page }) => {
  test.setTimeout(90000)
  await start(page)
  await page.getByRole('button', { name: /B-02.*巡航舰队/ }).click()
  await page.getByRole('button', { name: '编辑路线', exact: true }).click()
  await page.getByRole('button', { name: '展开地图' }).click()
  const map = page.getByRole('dialog').locator('svg.harbor-map')
  const node = await map.locator('[data-node]').first().boundingBox()
  expect(node).toBeTruthy()
  const q = await xy(map, -140, -85)
  await page.mouse.move(node!.x + node!.width / 2, node!.y + node!.height / 2)
  await page.mouse.down()
  await page.mouse.move(q.x, q.y, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('button', { name: '完成地图路线' }).click()
  const a = await xy(map, -207, -100),
    b = await xy(map, -175, -72)
  await page.keyboard.down('Shift')
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 3 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await page.getByRole('button', { name: '记为编队模板' }).click()
  await page.getByRole('button', { name: '放置模板' }).click()
  const w = await xy(map, -210, 18)
  await page.mouse.click(w.x, w.y)
  await page.getByRole('button', { name: '关闭窗口' }).click()
  await expect(page.getByRole('button', { name: /B-05.*巡航舰队/ })).toBeVisible()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByRole('button', { name: /B-05.*巡航舰队/ })).toHaveCount(0)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(page.getByRole('button', { name: /B-05.*巡航舰队/ })).toBeVisible()
  await page.getByRole('button', { name: '定位下一事件' }).click()
  await page.getByRole('button', { name: '返回镜头' }).click()
  await page.getByRole('button', { name: '扩展地图', exact: true }).click()
  await expect(page.getByRole('button', { name: /外湾补给港/ })).toBeVisible()
})

test('区域图快捷部署后可在大地图继续画线、右键收笔并撤销重做', async ({ page }) => {
  await start(page)
  const mini = page.locator('.harbor-map')
  const menu = page.getByRole('group', { name: '快捷部署' })
  const startAt = await xy(mini, -205, 100)
  await page.mouse.click(startAt.x, startAt.y, { button: 'right' })
  await expect(menu.getByRole('button', { name: /山地车队/ })).toBeDisabled()
  await menu.getByRole('button', { name: /巡航舰队/ }).click()
  await expect(page.getByRole('button', { name: /B-05.*巡航舰队/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('button', { name: '完成路线', exact: true })).toBeDisabled()

  await page.getByRole('button', { name: '展开地图' }).click()
  const dialog = page.getByRole('dialog', { name: '大地图' })
  const map = dialog.locator('.harbor-map')
  for (const [x, z] of [
    [-180, 115],
    [-160, 125],
  ]) {
    const p = await xy(map, x, z)
    await page.mouse.click(p.x, p.y)
  }
  await expect(map.locator('[data-node]')).toHaveCount(2)
  const end = await xy(map, -150, 135)
  await page.mouse.click(end.x, end.y, { button: 'right' })
  await expect(dialog.getByRole('status')).toHaveText('已应用新路线')
  await expect(map.locator('[data-node]')).toHaveCount(0)
  const order = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('twinworks.harbor.draft.v1')!).script.formations.at(-1)
        .orders[0],
  )
  expect(order.points).toHaveLength(3)
  for (const [i, expected] of [
    [-205, 100],
    [-180, 115],
    [-160, 125],
  ].entries()) {
    expect(
      Math.hypot(order.points[i][0] - expected[0], order.points[i][1] - expected[1]),
    ).toBeLessThan(5)
  }
  // 大地图里的菜单先接收 Esc，只关闭菜单。
  await page.mouse.click(end.x, end.y, { button: 'right' })
  await expect(dialog.getByRole('group', { name: '快捷部署' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await page.getByRole('button', { name: '关闭窗口' }).click()
  const undo = page.getByRole('button', { name: '撤销', exact: true })
  await undo.click()
  await undo.click()
  await expect(page.getByRole('button', { name: /B-05.*巡航舰队/ })).toHaveCount(0)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(page.getByRole('button', { name: /B-05.*巡航舰队/ })).toBeVisible()
})

test('大地图一笔拖出弯线，松手后可继续编辑并保存路线', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: '展开地图' }).click()
  const dlg = page.getByRole('dialog'),
    map = dlg.locator('.harbor-map')
  const startAt = await xy(map, 115, 60)
  await page.mouse.click(startAt.x, startAt.y, { button: 'right' })
  await dlg.getByRole('button', { name: /山地车队/ }).click()
  await page.mouse.move(startAt.x, startAt.y)
  await page.mouse.down()
  for (const [x, z] of [
    [150, 75],
    [165, 110],
    [195, 120],
  ]) {
    const p = await xy(map, x, z)
    await page.mouse.move(p.x, p.y, { steps: 3 })
  }
  await page.mouse.up()
  expect(await map.locator('[data-node]').count()).toBeGreaterThanOrEqual(3)
  await dlg.getByRole('button', { name: '完成地图路线' }).click()
  await expect(dlg.getByRole('status')).toHaveText('已应用新路线')
})

import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { galleryModels, galleryFormations } from '../../src/domain/modelGallery'

test.use({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' })
async function clickMap(page: Page, map: Locator, x: number, z: number, right = false) {
  const p = await map.evaluate(
    (el, [x, z]) => {
      const p = new DOMPoint(x, z).matrixTransform((el as unknown as SVGSVGElement).getScreenCTM()!)
      return { x: p.x, y: p.y }
    },
    [x, z],
  )
  await page.mouse.click(p.x, p.y, { button: right ? 'right' : 'left' })
}
test('混合编队可搜索部署、查看原创模型、保存导出并重新载入', async ({ page }) => {
  test.setTimeout(120000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?view=harbor')
  await expect(page.getByTestId('harbor-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 25000,
  })
  await page.getByRole('searchbox', { name: '搜索编队' }).fill('机械化')
  await page.getByRole('button', { name: '机械化步兵连 陆', exact: true }).click()
  await page.getByRole('button', { name: '预览模型与编成' }).click()
  const gallery = page.getByRole('dialog', { name: '原创模型图鉴' })
  await expect(gallery.getByLabel('原创军用模型预览')).toBeVisible()
  await gallery.getByRole('button', { name: '当前编队 · 机械化步兵连' }).click()
  await expect(gallery).toContainText('步兵战车 ×2')
  await gallery.getByRole('button', { name: '步兵战车', exact: true }).click()
  await page.screenshot({ path: 'test-results/model-ifv.png' })
  await gallery.getByRole('button', { name: '步兵', exact: true }).click()
  await gallery.getByRole('button', { name: '完整编队' }).click()
  await page.screenshot({ path: 'test-results/model-mechanized.png' })
  await gallery.getByRole('button', { name: '关闭模型图鉴' }).click()
  await expect(page.locator('.model-gallery')).toHaveCount(0)
  await page.getByRole('button', { name: '放置机械化步兵连', exact: true }).click()
  const map = page.locator('svg.harbor-map')
  await clickMap(page, map, 150, 130)
  await expect(page.getByLabel('编队编成')).toContainText('补给卡车 ×1')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByLabel('编队编成')).toHaveCount(0)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  // 重做恢复编队，重新从列表选中。
  await page.locator('.harbor-roster button').filter({ hasText: '机械化步兵连' }).click()
  await expect(page.getByLabel('编队编成')).toContainText('机械化步兵连')
  await page.getByRole('searchbox', { name: '搜索编队' }).fill('航母')
  await page.getByRole('button', { name: '航母编队 海', exact: true }).click()
  await page.getByRole('button', { name: '预览模型与编成' }).click()
  await gallery.getByRole('button', { name: '当前编队 · 航母编队' }).click()
  await gallery.getByRole('button', { name: '航空母舰', exact: true }).click()
  await page.screenshot({ path: 'test-results/model-carrier.png' })
  await gallery.getByRole('button', { name: '关闭模型图鉴' }).click()
  await page.getByRole('button', { name: '放置航母编队', exact: true }).click()
  await clickMap(page, map, 150, 100)
  await expect(page.getByRole('status')).toContainText('不在可通行区域')
  await clickMap(page, map, -240, 130)
  await expect(page.getByLabel('编队编成')).toContainText('潜艇 ×1')
  await page.getByRole('button', { name: '剧本库', exact: true }).click()
  await page.getByRole('textbox', { name: '存档名称' }).fill('混合编队验证')
  await page.getByRole('button', { name: '保存当前剧本' }).click()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON' }).click()
  const raw = JSON.parse(await readFile((await (await downloaded).path())!, 'utf8'))
  expect(raw.formations.slice(-2).map((u: { profile: string }) => u.profile)).toEqual([
    'mechanized',
    'carrier',
  ])
  await page.reload()
  await expect(page.locator('.harbor-roster')).toContainText('机械化步兵连')
  await expect(page.locator('.harbor-roster')).toContainText('航母编队')
  expect(errors).toEqual([])
})

test('快捷菜单支持新军种，Cesium复用模型并在切换后保留选择', async ({ page }) => {
  test.setTimeout(120000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('net::')) errors.push(m.text())
  })
  await page.route(/^https:\/\/(?:[^/]*arcgisonline\.com|elevation3d\.arcgis\.com)\//, (r) =>
    r.abort(),
  )
  await page.goto('/?view=board')
  await page.getByRole('slider', { name: '演习时间' }).fill('0')
  const map = page.getByTestId('board-map')
  await clickMap(page, map, 140, 100, true)
  const menu = page.getByRole('group', { name: '快捷部署' })
  await menu.getByRole('button', { name: '火箭军', exact: true }).click()
  await menu.getByRole('button', { name: '火箭军机动群 陆' }).click()
  await expect(page.getByRole('button', { name: 'B-04 火箭军机动群', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await clickMap(page, map, -180, 100, true)
  await menu.getByRole('button', { name: '空军', exact: true }).click()
  await menu.getByRole('button', { name: '轰炸机编队 空' }).click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByLabel('编队编成')).toContainText('轰炸机 ×2')
  await page.getByRole('button', { name: '全球影像', exact: true }).click()
  await expect(page.locator('.board-world')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await expect
    .poll(
      async () => Number(await page.locator('.map-renderer').getAttribute('data-model-count')),
      { timeout: 30000 },
    )
    .toBe(29)
  await page.screenshot({ path: 'test-results/cesium-formations.png' })
  await page.getByRole('button', { name: '程序沙盘', exact: true }).click()
  await expect(page.getByRole('button', { name: 'B-05 轰炸机编队', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.cesium-viewer')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('模型总览集中展示全部装备与建筑，筛选放大后保留位置并可浏览全部编队', async ({ page }) => {
  test.setTimeout(180000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?view=harbor')
  await page.getByRole('button', { name: '预览模型与编成' }).click()
  const gallery = page.getByRole('dialog', { name: '原创模型图鉴' })
  const cards = gallery.locator('.gallery-card')
  await expect(cards).toHaveCount(galleryModels.length)
  await expect(gallery.locator('[data-preview-id="model-infantry"]')).toHaveAttribute(
    'data-ready',
    'true',
  )
  await expect(gallery.locator('canvas')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/models-overview.png' })
  await gallery
    .getByRole('button', { name: '放大查看大本营', exact: true })
    .scrollIntoViewIfNeeded()
  const before = await gallery.locator('.gallery-scroll').evaluate((el) => el.scrollTop)
  await expect(gallery.locator('[data-preview-id="site-hq"]')).toHaveAttribute('data-ready', 'true')
  await gallery.getByRole('button', { name: '放大查看大本营', exact: true }).click()
  await expect(gallery.getByRole('heading', { name: '大本营', exact: true })).toBeVisible()
  await expect(gallery.locator('.gallery-detail-view')).toHaveAttribute('data-ready', 'true')
  await page.screenshot({ path: 'test-results/models-headquarters.png' })
  await gallery.getByRole('button', { name: '← 返回总览', exact: true }).click()
  await expect
    .poll(() => gallery.locator('.gallery-scroll').evaluate((el) => el.scrollTop))
    .toBe(before)
  await gallery.getByRole('button', { name: '基地建筑', exact: true }).click()
  await expect(cards).toHaveCount(9)
  await gallery.getByRole('searchbox', { name: '搜索模型' }).fill('精炼')
  await expect(cards).toHaveCount(1)
  await gallery.getByRole('button', { name: '放大查看精炼厂', exact: true }).click()
  await expect(gallery.locator('.gallery-detail-view')).toHaveAttribute('data-ready', 'true')
  await gallery.getByRole('button', { name: '← 返回总览', exact: true }).click()
  await expect(gallery.getByRole('searchbox', { name: '搜索模型' })).toHaveValue('精炼')
  await expect(cards).toHaveCount(1)
  await gallery.getByRole('searchbox', { name: '搜索模型' }).fill('不存在的装备')
  await expect(gallery.getByRole('status')).toContainText('没有匹配的模型')
  await gallery.getByRole('button', { name: '全部编队', exact: true }).click()
  await expect(cards).toHaveCount(galleryFormations.length)
  await gallery.getByRole('searchbox', { name: '搜索模型' }).fill('预警')
  await gallery.getByRole('button', { name: '放大查看空中预警编队', exact: true }).click()
  await expect(gallery).toContainText('预警机 ×1')
  await expect(gallery).toContainText('战斗机 ×2')
  await expect(gallery.locator('.gallery-detail-view')).toHaveAttribute('data-ready', 'true')
  await gallery.getByRole('button', { name: '全部模型', exact: true }).click()
  await gallery.getByRole('searchbox', { name: '搜索模型' }).fill('坦克')
  await gallery.getByRole('button', { name: '放大查看坦克', exact: true }).click()
  await expect(gallery.locator('.gallery-detail-view')).toHaveAttribute('data-ready', 'true')
  await page.screenshot({ path: 'test-results/models-tank.png' })
  await gallery.getByRole('button', { name: '关闭模型图鉴' }).click()
  await expect(gallery).toHaveCount(0)
  await expect(page.locator('.model-gallery canvas')).toHaveCount(0)
  await page.getByRole('button', { name: '预览模型与编成' }).click()
  await expect(gallery.locator('.gallery-card')).toHaveCount(galleryModels.length)
  await expect(gallery.locator('[data-preview-id="model-infantry"]')).toHaveAttribute(
    'data-ready',
    'true',
  )
  await page.keyboard.press('Escape')
  await expect(gallery).toHaveCount(0)
  expect(errors).toEqual([])
})

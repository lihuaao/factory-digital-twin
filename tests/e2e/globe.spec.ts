import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ viewport: { width: 1600, height: 900 }, reducedMotion: 'reduce' })

async function openGlobe(page: Page, view = 'board') {
  await page.goto(`/?view=${view}`)
  await page.getByRole('button', { name: '全球影像', exact: true }).click()
  const scene = page.locator('.board-world')
  await expect(scene).toHaveAttribute('data-engine', 'cesium')
  await expect(scene).toHaveAttribute('data-ready', 'true', { timeout: 30000 })
  return scene.locator('.map-renderer')
}
async function drag(page: Page, button: 'left' | 'right', dx: number, dy: number) {
  await page.mouse.move(740, 430)
  await page.mouse.down({ button })
  await page.mouse.move(740 + dx, 430 + dy, { steps: 5 })
  await page.mouse.up({ button })
}

test('沙盘左拖平移、右拖旋转、滚轮调整视高，拖动不误触部署', async ({ page }) => {
  test.slow() // 软件 WebGL 下多次拖动会等待完整绘制与 GPU 资源回收。
  await page.goto('/?view=board')
  const renderer = page.locator('.map-renderer')
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  const direction = await renderer.getAttribute('data-camera-direction')
  const target = await renderer.getAttribute('data-camera-target')
  await drag(page, 'left', 90, 30)
  await expect(renderer).not.toHaveAttribute('data-camera-target', target!)
  const afterPan = (await renderer.getAttribute('data-camera-direction'))!.split(',').map(Number)
  direction!
    .split(',')
    .map(Number)
    .forEach((n, i) => expect(afterPan[i]).toBeCloseTo(n, 4))
  await page.getByRole('button', { name: '全景', exact: true }).click()
  const beforeTurn = await renderer.getAttribute('data-camera-direction')
  await drag(page, 'right', 80, 40)
  await expect(renderer).not.toHaveAttribute('data-camera-direction', beforeTurn!)
  await expect(page.getByRole('group', { name: '快捷部署' })).toHaveCount(0)
  const beforeZoom = await renderer.getAttribute('data-camera-position')
  await page.mouse.wheel(0, -400)
  await expect(renderer).not.toHaveAttribute('data-camera-position', beforeZoom!)
})

test('离线仍可浏览地球、三种手势有效，切回沙盘保留时间和列表选择', async ({ page }) => {
  test.slow() // 同一流程包含地球瓦片、模型加载及两种引擎切换。
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/^https:\/\/(?:[^/]*arcgisonline\.com|elevation3d\.arcgis\.com)\//, (route) =>
    route.abort(),
  )
  const renderer = await openGlobe(page)
  const sources = page.locator('.map-source-state')
  await expect(sources).toHaveAttribute('data-imagery', 'fallback')
  await expect(sources).toHaveAttribute('data-terrain', 'fallback')
  await expect(sources).toContainText('本地低清底图')
  await expect(sources).toContainText('椭球表面')
  const longitude = await renderer.getAttribute('data-camera-longitude')
  await drag(page, 'left', 80, 0)
  await expect(renderer).not.toHaveAttribute('data-camera-longitude', longitude!)
  const pitch = await renderer.getAttribute('data-camera-pitch')
  await drag(page, 'right', 70, 50)
  await expect(renderer).not.toHaveAttribute('data-camera-pitch', pitch!)
  await expect(page.getByRole('group', { name: '快捷部署' })).toHaveCount(0)
  const height = Number(await renderer.getAttribute('data-camera-height'))
  await page.mouse.wheel(0, -400)
  await expect
    .poll(async () => Number(await renderer.getAttribute('data-camera-height')))
    .toBeLessThan(height)
  await page.getByRole('button', { name: '全球总览', exact: true }).click()
  await expect
    .poll(async () => Number(await renderer.getAttribute('data-camera-height')))
    .toBeGreaterThan(10_000_000)
  await page.screenshot({ path: 'test-results/cesium-globe-offline.png' })
  await page.getByRole('button', { name: '返回演习区', exact: true }).click()
  await expect
    .poll(async () => Number(await renderer.getAttribute('data-camera-height')))
    .toBeLessThan(100_000)
  await page.getByRole('slider', { name: '演习时间' }).fill('25')
  const selected = page.getByRole('button', { name: 'R-03 飞行中队', exact: true })
  await selected.click()
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: '程序沙盘', exact: true }).click()
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-engine', 'three')
  await expect(page.getByRole('slider', { name: '演习时间' })).toHaveValue('25')
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.board-world canvas')).toHaveCount(1)
  await expect(page.locator('.cesium-viewer')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('全球视图右键部署后左键画线，保存路线并回到沙盘', async ({ page }) => {
  test.slow() // 多次绘线和切换 WebGL 引擎，在软件渲染下需要完整资源回收。
  await page.route(/^https:\/\/(?:[^/]*arcgisonline\.com|elevation3d\.arcgis\.com)\//, (route) =>
    route.abort(),
  )
  await openGlobe(page)
  await page.mouse.click(740, 430, { button: 'right' })
  const menu = page.getByRole('group', { name: '快捷部署' })
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: /飞行中队/ }).click()
  await expect(page.getByRole('button', { name: 'B-04 飞行中队', exact: true })).toBeVisible()
  const renderer = page.locator('.map-renderer')
  const longitude = await renderer.getAttribute('data-camera-longitude')
  await drag(page, 'left', 50, 30)
  await expect(page.getByRole('status')).toContainText('途经点')
  const points = await page.getByTestId('board-map').locator('polyline').getAttribute('points')
  expect(points!.split(' ').length).toBeGreaterThan(2)
  await expect(renderer).toHaveAttribute('data-camera-longitude', longitude!)
  await page.mouse.click(790, 460, { button: 'right' })
  await expect(page.getByRole('status')).toContainText('路线已应用')
  await page.getByRole('button', { name: '程序沙盘', exact: true }).click()
  await expect(page.getByRole('button', { name: 'B-04 飞行中队', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: '撤销编排' }).click()
  await page.getByRole('button', { name: '撤销编排' }).click()
  await expect(page.getByRole('button', { name: 'B-04 飞行中队', exact: true })).toHaveCount(0)
})

test('重试可恢复影像，地形失败单独降级，港湾与基地均支持反复切换', async ({ page }) => {
  test.slow()
  let available = false,
    tiles = 0
  const tile = await readFile(
    'node_modules/cesium/Build/Cesium/Assets/Textures/NaturalEarthII/0/0/0.jpg',
  )
  await page.route(
    /^https:\/\/(?:[^/]*arcgisonline\.com|elevation3d\.arcgis\.com)\//,
    async (route) => {
      const url = route.request().url()
      if (!available || !url.includes('World_Imagery')) return route.abort()
      if (url.includes('/tile/')) {
        tiles++
        return route.fulfill({ contentType: 'image/jpeg', body: tile })
      }
      // 仅用于测试的低清影像服务，验证真实 provider/瓦片请求链路。
      return route.fulfill({
        json: {
          tileInfo: {
            rows: 256,
            cols: 256,
            spatialReference: { wkid: 4326 },
            lods: [{ level: 0 }],
          },
          copyrightText: '测试影像',
        },
      })
    },
  )
  await openGlobe(page, 'harbor')
  await expect(page.locator('.map-source-state')).toHaveAttribute('data-imagery', 'fallback')
  available = true
  await page.getByRole('button', { name: '重试连接', exact: true }).click()
  await expect(page.locator('.map-source-state')).toHaveAttribute('data-imagery', 'ready')
  await expect.poll(() => tiles).toBeGreaterThan(0)
  await expect(page.locator('.map-source-state')).toHaveAttribute('data-terrain', 'fallback')
  for (const mode of ['程序沙盘', '全球影像', '程序沙盘']) {
    await page.getByRole('button', { name: mode, exact: true }).click()
    await expect(page.getByTestId('harbor-scene')).toHaveAttribute('data-ready', 'true', {
      timeout: 30000,
    })
    await expect(page.locator('.board-world canvas')).toHaveCount(1)
  }
  await page.goto('/?view=base')
  await page.getByRole('slider', { name: '演习时间' }).fill('15')
  const score = await page.getByRole('region', { name: '基地战况' }).innerText()
  await page.getByRole('button', { name: '全球影像', exact: true }).click()
  await expect(page.getByTestId('battle-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  expect(await page.getByRole('region', { name: '基地战况' }).innerText()).toBe(score)
  await page.getByRole('button', { name: '程序沙盘', exact: true }).click()
  await expect(page.getByRole('slider', { name: '演习时间' })).toHaveValue('15')
})

test('单张影像瓦片失败会重试，局部失败保留已加载的卫星影像', async ({ page }) => {
  test.slow()
  let failures = 0,
    loaded = 0
  const tile = await readFile(
    'node_modules/cesium/Build/Cesium/Assets/Textures/NaturalEarthII/0/0/0.jpg',
  )
  await page.route(
    /^https:\/\/(?:[^/]*arcgisonline\.com|elevation3d\.arcgis\.com)\//,
    async (route) => {
      const url = route.request().url()
      if (!url.includes('World_Imagery')) return route.abort()
      if (url.includes('/tile/')) {
        if (/\/tile\/0\/0\/0/.test(url)) {
          failures++
          return route.abort()
        }
        loaded++
        return route.fulfill({ contentType: 'image/jpeg', body: tile })
      }
      return route.fulfill({
        json: {
          tileInfo: {
            rows: 256,
            cols: 256,
            spatialReference: { wkid: 4326 },
            lods: [{ level: 0 }],
          },
          copyrightText: '回归测试影像',
        },
      })
    },
  )
  await openGlobe(page)
  await page.getByRole('button', { name: '全球总览', exact: true }).click()
  await expect.poll(() => loaded).toBeGreaterThan(0)
  await expect.poll(() => failures, { timeout: 30000 }).toBeGreaterThanOrEqual(3)
  await expect(page.locator('.map-source-state')).toHaveAttribute('data-imagery', 'ready')
  await expect(page.locator('.map-source-detail')).toContainText('部分影像瓦片未加载')
  await expect(page.locator('.map-renderer')).toHaveAttribute('data-imagery-visible', 'true')
})

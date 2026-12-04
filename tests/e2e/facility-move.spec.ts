import { expect, test } from '@playwright/test'

for (const mode of ['skirmish', 'base'] as const) {
  test(`${mode}已建设施可手动搬移、取消、拒绝重叠并回看原位置`, async ({ page }) => {
    test.slow()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`/?view=${mode}`)
    await expect(
      page.getByTestId(mode === 'base' ? 'battle-scene' : 'skirmish-scene'),
    ).toHaveAttribute('data-ready', 'true', { timeout: 30000 })
    if (mode === 'skirmish')
      await page.getByRole('button', { name: '资源建设', exact: true }).click()
    const resources = page.getByRole('region', { name: '资源与建设' })
    const time = page.getByRole('slider', { name: mode === 'base' ? '演习时间' : '对战时间' })
    const map = page.getByTestId(mode === 'base' ? 'board-map' : 'combat-map')
    async function point(x: number, z = 150) {
      await map.scrollIntoViewIfNeeded()
      const p = await map.evaluate(
        (el, [x, z]) => {
          const p = new DOMPoint(x, z).matrixTransform(
            (el as unknown as SVGSVGElement).getScreenCTM()!,
          )
          return { x: p.x, y: p.y }
        },
        [x, z],
      )
      await page.mouse.click(p.x, p.y)
    }
    const item = resources.locator('[data-facility="site-1"]')
    const marker = map.locator('[data-site="site-1"]')
    const coordinates = item.locator('small')
    async function expectPosition(x: number, z: number) {
      // 区域图一像素覆盖数格，真实鼠标事件坐标会取整。
      await expect
        .poll(async () => {
          const [px, pz] = (await coordinates.innerText()).split(',').map(Number)
          return Math.hypot(px! - x, pz! - z)
        })
        .toBeLessThan(3)
    }
    await time.fill('0')
    await resources.getByRole('button', { name: '布置兵营', exact: true }).click()
    await point(220)
    await expectPosition(220, 150)
    const terrain = page.locator('.map-renderer')
    await expect(terrain).toHaveAttribute('data-foundation-count', '16')
    const builtRevision = Number(await terrain.getAttribute('data-terrain-revision'))
    const original = await coordinates.innerText()
    await expect(resources.locator('[data-resource="wood"]')).toHaveText('50')
    await time.fill('10')
    const wood = await resources.locator('[data-resource="wood"]').textContent()
    const move = item.getByRole('button', { name: '移动蓝方兵营 1', exact: true })
    await move.click()
    await expect(move).toHaveAttribute('aria-pressed', 'true')
    await expect(resources.getByRole('status')).toContainText('点击三维地图或区域图')
    await point(-250, 0)
    await expect(coordinates).toHaveText(original)
    await expect(move).toHaveAttribute('aria-pressed', 'true')
    await point(12, 72)
    await expect(coordinates).toHaveText(original)
    await point(260)
    await expectPosition(260, 150)
    await expect
      .poll(async () => Number(await terrain.getAttribute('data-terrain-revision')))
      .toBeGreaterThan(builtRevision)
    const movedRevision = Number(await terrain.getAttribute('data-terrain-revision'))
    const relocated = await coordinates.innerText()
    await expect(move).toHaveAttribute('aria-pressed', 'false')
    await expect(resources.locator('[data-resource="wood"]')).toHaveText(wood!)
    await expect(resources.getByRole('button', { name: '布置兵营', exact: true })).toContainText(
      '55 木材',
    )
    const markerX =
      mode === 'skirmish'
        ? Number(await marker.getAttribute('x')) + 4
        : Number((await marker.getAttribute('transform'))!.match(/translate\(([-\d.]+)/)![1])
    expect(Math.abs(markerX - 260)).toBeLessThan(3)
    await move.click()
    await page.keyboard.press('Escape')
    await expect(move).toHaveAttribute('aria-pressed', 'false')
    await move.click()
    await resources.getByRole('button', { name: '取消搬移', exact: true }).click()
    await expect(coordinates).toHaveText(relocated)
    await time.fill('9')
    await expect(coordinates).toHaveText(original)
    await expect
      .poll(async () => Number(await terrain.getAttribute('data-terrain-revision')))
      .toBeGreaterThan(movedRevision)
    await time.fill('10')
    await expect(coordinates).toHaveText(relocated)
    if (mode === 'base') {
      await page.getByRole('button', { name: '撤销编排', exact: true }).click()
      await expect(coordinates).toHaveText(original)
    } else {
      // 回看后接管会替换未来搬移；同一秒继续搬移也按操作顺序执行。
      await time.fill('9')
      await move.click()
      await point(280, 125)
      await time.fill('10')
      await expectPosition(280, 125)
      await page.setViewportSize({ width: 390, height: 844 })
      await move.click()
      await point(260, 150)
      await expectPosition(260, 150)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      // 三维画布与区域图共用搬移规则，实际点击地面也能确认新址。
      await page.setViewportSize({ width: 1440, height: 1100 })
      await item.getByRole('button', { name: '定位蓝方兵营 1', exact: true }).click()
      const previous = await coordinates.innerText()
      await move.click()
      await page.mouse.click(720, 430)
      await expect(move).toHaveAttribute('aria-pressed', 'false')
      await expect(coordinates).not.toHaveText(previous)
    }
    expect(errors).toEqual([])
    await page.screenshot({ path: `test-results/${mode}-facility-move.png`, fullPage: true })
  })
}

import { expect, test } from '@playwright/test'

test('三维场景启动，设备选择、故障告警、确认与恢复形成闭环', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.install({ time: new Date('2026-12-01T08:00:00+08:00') })
  await page.goto('/?view=factory')
  await expect(page.getByRole('heading', { name: '产线运行总览' })).toBeVisible()
  await expect(page.getByTestId('factory-scene')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('factory-scene').locator('canvas')).toBeVisible()
  // Hold simulated time while browser actions run, including on slower software renderers.
  await page.clock.pauseAt(new Date('2026-12-01T09:00:00+08:00'))
  await page
    .getByRole('button', { name: /搬运机械臂 R-301/ })
    .first()
    .click()
  await expect(
    page
      .getByRole('complementary', { name: '选中设备详情' })
      .getByRole('heading', { name: '搬运机械臂' }),
  ).toBeVisible()
  await page.getByLabel('设备负载').fill('80')
  await page.getByLabel('散热故障', { exact: true }).check()
  await page.clock.fastForward(1000)
  await expect(page.locator('.detail-panel .status-badge')).toContainText('异常告警', {
    timeout: 5000,
  })
  await expect(page.locator('.alarm-list')).toContainText('振动')
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await expect(page.locator('.alarm-list')).toContainText('已确认')
  await expect(page.locator('.alarm-list')).toContainText('告警持续中')
  // Continue the fault until temperature also exceeds its threshold.
  for (let step = 0; step < 4; step++) await page.clock.fastForward(5000)
  await expect(page.locator('.alarm-list')).toContainText('温度')
  await page.getByLabel('散热故障', { exact: true }).uncheck()
  await page.clock.fastForward(1000)
  await expect(page.locator('.detail-panel .status-badge')).toContainText('异常告警')
  // Clearing the cause does not instantly remove residual heat.
  for (let step = 0; step < 4; step++) await page.clock.fastForward(5000)
  await expect(page.locator('.detail-panel .status-badge')).toContainText('运行中', {
    timeout: 5000,
  })
  await expect(page.locator('.alarm-list')).toContainText('已恢复')
  await page.getByRole('button', { name: '停止设备', exact: true }).click()
  await page.clock.fastForward(1000)
  await expect(page.locator('.detail-panel .status-badge')).toContainText('已停机', {
    timeout: 5000,
  })
  expect(errors).toEqual([])
})

test('暂停演示冻结数据，学习手册可关闭，移动端无横向溢出', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T08:00:00+08:00') })
  await page.goto('/?view=factory')
  await page.clock.pauseAt(new Date('2026-12-01T09:00:00+08:00'))
  await page.getByRole('button', { name: '暂停演示', exact: true }).click()
  const reading = await page.locator('.device-telemetry').textContent()
  await expect(page.getByRole('button', { name: '继续演示', exact: true })).toBeVisible()
  await expect(page.getByLabel('设备负载')).toBeDisabled()
  await page.clock.fastForward(3000)
  expect(await page.locator('.device-telemetry').textContent()).toBe(reading)
  await page.getByRole('button', { name: '打开学习手册' }).click()
  await expect(page.getByRole('heading', { name: '你的第一条数字产线' })).toBeVisible()
  await page.getByRole('button', { name: '关闭学习手册' }).click()
  await expect(page.getByRole('heading', { name: '你的第一条数字产线' })).not.toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('heading', { name: '产线运行总览' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

test('场景铺满视口，隐藏面板保留场景操作，恢复后仍可选设备', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T08:00:00+08:00') })
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/?view=factory')
  const scene = page.getByTestId('factory-scene')
  await expect(scene).toHaveAttribute('data-ready', 'true')
  await page.clock.pauseAt(new Date('2026-12-01T09:00:00+08:00'))
  expect(await scene.boundingBox()).toEqual({ x: 0, y: 0, width: 1600, height: 900 })
  await page.getByRole('button', { name: '隐藏面板', exact: true }).click()
  await expect(page.getByRole('complementary', { name: '选中设备详情' })).toBeHidden()
  await page.getByRole('button', { name: '俯视', exact: true }).click()
  await page.getByRole('button', { name: '总览', exact: true }).click()
  await page.getByRole('button', { name: '显示面板', exact: true }).click()
  await page.getByRole('button', { name: /数控加工中心 CNC-201/ }).click()
  await expect(page.locator('.device-title h2')).toHaveText('数控加工中心')
  await page.clock.runFor(32)
  await page.screenshot({ path: 'test-results/factory-large-screen.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.runFor(32)
  await page.screenshot({ path: 'test-results/factory-mobile.png', fullPage: true })
})

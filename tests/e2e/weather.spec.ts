import { expect, test } from '@playwright/test'
import { sampleWeather, weatherLabels } from '../../src/domain/weather'

test('随机天气自动叠加、暂停、回看，固定种子可复现且只影响画面', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const seed = Array.from({ length: 300 }, (_, i) => i).find((seed) => {
    const w = sampleWeather(seed, 0)
    return w.rain > 0.9 && w.wind > 0.9 && w.fog > 0.7
  })!
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/?view=skirmish&weatherSeed=${seed}`)
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  const weather = page.getByRole('region', { name: '自动模拟天气' })
  const renderer = page.locator('.map-renderer')
  const time = page.getByRole('slider', { name: '对战时间' })
  const animation = page.getByRole('checkbox', { name: '天气动画' })
  await expect(weather).toContainText('狂风')
  await expect(weather).toContainText('暴雨')
  await expect(weather).toContainText('大雾')
  await expect(weather).toContainText('仅视觉模拟')
  await expect(page.getByRole('combobox', { name: '模拟天气', exact: true })).toHaveCount(0)
  await expect(animation).not.toBeChecked()
  const original = await renderer.getAttribute('data-weather')
  const wind = await renderer.getAttribute('data-wind')
  await time.fill('92')
  await expect(renderer).toHaveAttribute(
    'data-weather',
    weatherLabels(sampleWeather(seed, 92)).join('+'),
  )
  await expect(renderer).toHaveAttribute('data-weather-time', '0')
  await animation.check()
  await expect(renderer).toHaveAttribute('data-weather-time', '92')
  await time.fill('0')
  await expect(renderer).toHaveAttribute('data-weather', original!)
  await expect(renderer).toHaveAttribute('data-wind', wind!)
  await page.screenshot({ path: 'test-results/weather-storm.png' })
  await time.fill('24')
  const battle = await page.getByRole('region', { name: '即时战况' }).innerText()
  await page.goto(`/?view=skirmish&weatherSeed=${seed + 1}`)
  await expect(page.getByTestId('skirmish-scene')).toHaveAttribute('data-ready', 'true', {
    timeout: 30000,
  })
  await time.fill('24')
  await expect(page.getByRole('region', { name: '即时战况' })).toHaveText(battle, {
    useInnerText: true,
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(weather).toBeInViewport()
  await animation.check()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})

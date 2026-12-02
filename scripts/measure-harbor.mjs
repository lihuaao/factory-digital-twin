import { chromium } from 'playwright'
import { performance } from 'node:perf_hooks'
import { env } from 'node:process'
const browser = await chromium.launch({
  headless: true,
  args: env.HARBOR_GPU === 'd3d11' ? ['--enable-gpu', '--use-angle=d3d11'] : [],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  })
  const url = new URL(env.HARBOR_URL || 'http://127.0.0.1:5173/')
  url.searchParams.set('profile', '1')
  // Sixteen independent pairs. Only two pairs overlap; the rest remain separated.
  const formations = Array.from({ length: 32 }, (_, i) => {
    const pair = Math.floor(i / 2),
      blue = i % 2 === 0,
      x = -240 + (pair % 4) * 120,
      z = -138 + Math.floor(pair / 4) * 78
    return {
      id: `${blue ? 'B' : 'R'}-${String(pair + 1).padStart(2, '0')}`,
      team: blue ? 'blue' : 'red',
      kind: 'wing',
      orders: [
        {
          at: 0,
          points: [
            [x + (blue ? 0 : pair < 2 ? 6 : 42), z],
            [x + (blue ? 0 : pair < 2 ? 6 : 42), z + 60],
          ],
        },
      ],
    }
  })
  const script = {
    version: 1,
    name: '32 支编队画面采样',
    map: 'harbor',
    expanded: false,
    formations,
  }
  await page.addInitScript(
    (s) =>
      localStorage.setItem('twinworks.harbor.draft.v1', JSON.stringify({ script: s, time: 1 })),
    script,
  )
  const start = performance.now()
  await page.goto(url.href)
  await page.locator('[data-testid="harbor-scene"][data-ready=true]').waitFor()
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  const initialMs = Math.round(performance.now() - start)
  const renderer = await page.evaluate(() => {
    const gl = document.querySelector('.board-world canvas').getContext('webgl2')
    return gl?.getParameter(
      gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || gl.RENDERER,
    )
  })
  await page.getByRole('button', { name: '编辑路线', exact: true }).click()
  const map = page.locator('.harbor-map')
  const target = await map.evaluate((el) => {
    const p = new DOMPoint(-220, -56).matrixTransform(el.getScreenCTM())
    return { x: p.x, y: p.y }
  })
  await page.mouse.click(target.x, target.y)
  const edit = performance.now()
  await page.getByRole('button', { name: '完成路线', exact: true }).click()
  await page.getByText('已应用新路线', { exact: false }).first().waitFor()
  const editMs = Math.round(performance.now() - edit)
  await page.getByRole('button', { name: '播放剧本' }).click()
  await page.evaluate(() => performance.clearMeasures('harbor-frame'))
  await page.waitForFunction(
    () =>
      performance.getEntriesByName('harbor-frame').length >= 300 ||
      Number(document.querySelector('input[type=range]').value) >= 17,
    {},
    { timeout: 65000 },
  )
  const buffer = await page.locator('.board-world canvas').evaluate((c) => `${c.width}×${c.height}`)
  const frames = await page.evaluate(() =>
    performance
      .getEntriesByName('harbor-frame')
      .map((x) => x.duration)
      .sort((a, b) => a - b),
  )
  if (!frames.length) throw Error('未采样到渲染帧')
  const p95 = frames[Math.ceil(frames.length * 0.95) - 1]
  console.log(
    JSON.stringify(
      {
        chromium: browser.version(),
        renderer,
        viewport: '1920×1080',
        formations: 32,
        initialContactPairs: 2,
        samples: frames.length,
        buffer,
        initialMs,
        editMs,
        p95Ms: Number(p95.toFixed(1)),
        targetMs: 33,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}

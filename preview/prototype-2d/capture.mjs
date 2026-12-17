// Captures the 2D.1 prototype screenshots.
// Usage (from the repo root): node preview/prototype-2d/capture.mjs [outDir]
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const require = createRequire(resolve(root, 'apps/web/package.json'))
const { chromium } = require('@playwright/test')

const out = resolve(
  process.argv[2] || resolve(root, 'docs/recruitment/design-2d/screenshots')
)
mkdirSync(out, { recursive: true })
const page0 = pathToFileURL(resolve(here, 'index.html')).href

const devices = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  }
}
const features = {
  today: 'v=today',
  pipeline: 'v=pipeline&s=new',
  profile: 'v=pipeline&p=a1'
}
const shots = []
for (const lang of ['ar', 'en'])
  for (const theme of ['light', 'dark'])
    for (const device of Object.keys(devices))
      for (const [feature, hash] of Object.entries(features))
        shots.push([
          `${feature}-${lang}-${theme}-${device}`,
          device,
          `${hash}&l=${lang}&th=${theme}`
        ])
shots.push(
  [
    'profile-interviewer-ar-light-desktop',
    'desktop',
    'v=pipeline&p=a1&r=interviewer&t=evaluations&l=ar'
  ],
  [
    'profile-interviewer-en-dark-mobile',
    'mobile',
    'v=pipeline&p=a1&r=interviewer&l=en&th=dark'
  ],
  ['profile-expanded-en-light-desktop', 'desktop', 'v=pipeline&p=a1&x=1&l=en'],
  [
    'profile-expanded-ar-dark-desktop',
    'desktop',
    'v=pipeline&p=a3&x=1&t=offers&th=dark'
  ],
  ['today-interviewer-en-light-desktop', 'desktop', 'v=today&r=interviewer&l=en'],
  ['today-approvals-ar-light-mobile-full', 'mobile', 'v=today&nt=approvals'],
  ['pipeline-list-ar-light-desktop', 'desktop', 'v=pipeline&m=list'],
  ['pipeline-gaps-en-light-desktop', 'desktop', 'v=pipeline&g=1&l=en'],
  ['today-cairo-ar-light-desktop', 'desktop', 'v=today&c=cai'],
  [
    'pipeline-cairo-en-dark-mobile',
    'mobile',
    'v=pipeline&c=cai&s=interview&l=en&th=dark'
  ]
)

const browser = await chromium.launch()
for (const [name, device, hash] of shots) {
  const context = await browser.newContext(devices[device])
  const page = await context.newPage()
  await page.goto(`${page0}#${hash}`)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(350)
  await page.screenshot({
    path: resolve(out, `${name}.png`),
    fullPage: name.includes('approvals')
  })
  await context.close()
  console.log('saved', name)
}
await browser.close()
console.log(shots.length, 'screenshots in', out)

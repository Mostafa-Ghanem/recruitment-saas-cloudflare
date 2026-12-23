// oxlint-disable-next-line effect/noNodeBuiltinImport -- the guard reads index.css and the component sources off disk; a colocated test runs in Node, not in a Worker
import { readdirSync, readFileSync } from 'node:fs'
// oxlint-disable-next-line effect/noNodeBuiltinImport -- same: resolving source paths is a Node-side job, and the test never ships to the Worker
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { accentPreferences } from './ui-preferences'

/**
 * WCAG AA contrast for every token pair the interface draws, in both schemes.
 * Ways the palette has failed or could fail, each caught below:
 * 1. A token edit drops a text pair under 4.5:1 or a control edge or focus
 *    ring under 3:1 in either scheme.
 * 2. A status hue passes on its soft fill but not on the translucent tint the
 *    badge actually paints (`bg-status-ok/10`, `/20` on hover,
 *    `bg-destructive/20`): the 2D.2 table missed these.
 * 3. A fill token is used as text: `--primary` (3.65:1 in dark) and
 *    `--signal` (3.95:1 in light) only clear 3:1, so text uses the `-ink`
 *    halves.
 * 4. A hardcoded Tailwind palette colour (`text-emerald-400` on white was
 *    1.7:1) bypasses the tokens and their two schemes.
 */

const css = readFileSync(resolve(import.meta.dirname, '../index.css'), 'utf8')
const rootStart = css.indexOf(':root {')
const root = css.slice(rootStart, css.indexOf('\n}', rootStart))
const tokens = new Map<string, readonly [string, string]>(
  [...root.matchAll(/--([\w-]+):\s*light-dark\((#[\da-f]{6}),\s*(#[\da-f]{6})\)/g)].map(
    (match) => [match[1] ?? '', [match[2] ?? '', match[3] ?? '']] as const
  )
)
// A token set once, like `--primary-foreground`, paints the same in both schemes.
for (const match of root.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/g)) {
  tokens.set(match[1] ?? '', [match[2] ?? '', match[2] ?? ''])
}

type Rgb = readonly [number, number, number]

function hex(value: string): Rgb {
  function channel(index: number) {
    return Number.parseInt(value.slice(index, index + 2), 16)
  }
  return [channel(1), channel(3), channel(5)]
}

// The default palette, then each other accent's overrides laid over it.
const accentTokens = new Map<string, typeof tokens>([['violet', tokens]])
for (const [, name = '', body = ''] of css.matchAll(
  /(?::root\[data-accent='\w+'\],\n)?\[data-swatch='(\w+)'\] \{([^}]*)\}/g
)) {
  const merged = new Map(tokens)
  for (const [, token = '', light = '', dark = ''] of body.matchAll(
    /--([\w-]+):\s*light-dark\((#[\da-f]{6}),\s*(#[\da-f]{6})\)/g
  )) {
    merged.set(token, [light, dark])
  }
  // Violet's block only feeds its swatch: it must equal the default.
  if (name === 'violet') {
    accentTokens.set('violet swatch', merged)
  } else {
    accentTokens.set(name, merged)
  }
}

/** `token`, or `token@20>surface` for a 20% tint of token over surface. */
function paint(spec: string, scheme: 0 | 1, palette = tokens): Rgb {
  const [token = '', tint] = spec.split('@')
  // An unknown name paints black, and the 'names real tokens' test fails.
  const value = palette.get(token)?.[scheme]
  const color: Rgb = value ? hex(value) : [0, 0, 0]
  if (!tint) {
    return color
  }
  const [percent = '0', over = ''] = tint.split('>')
  const alpha = Number(percent) / 100
  const base = paint(over, scheme, palette)
  function blend(index: 0 | 1 | 2) {
    return Math.round(color[index] * alpha + base[index] * (1 - alpha))
  }
  return [blend(0), blend(1), blend(2)]
}

function luminance(color: Rgb) {
  const [r = 0, g = 0, b = 0] = color.map((channel) => {
    const value = channel / 255
    return value <= 4.045e-2 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(
  foreground: string,
  background: string,
  scheme: 0 | 1,
  palette: typeof tokens
) {
  const one = luminance(paint(foreground, scheme, palette))
  const two = luminance(paint(background, scheme, palette))
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
}

const text = 4.5
const control = 3
/** Every pair DESIGN.md lists, with the minimum it must clear. */
const pairs: Array<readonly [string, string, number]> = [
  ...['background', 'card', 'surface-2', 'surface-3', 'sidebar'].flatMap(
    (surface) =>
      [
        ['foreground', surface, text],
        ['muted-foreground', surface, text]
      ] as const
  ),
  ['text-secondary', 'background', text],
  ['text-secondary', 'card', text],
  ['text-secondary', 'surface-2', text],
  ['primary-foreground', 'primary', text],
  ['primary-foreground', 'primary-hover', text],
  ['primary-ink', 'primary-soft', text],
  ['primary-ink', 'card', text],
  ['primary-ink', 'background', text],
  ['primary-ink', 'surface-2', text],
  ['primary-ink', 'primary@10>card', text],
  ['primary-ink', 'primary@10>background', text],
  ['primary', 'card', control],
  ['primary', 'background', control],
  ['destructive', 'card', text],
  ['destructive', 'background', text],
  ['destructive', 'status-danger-soft', text],
  ['destructive', 'destructive@10>card', text],
  ['destructive', 'destructive@20>card', text],
  ['destructive-foreground', 'destructive', text],
  ...(['status-ok', 'status-warn', 'status-info'] as const).flatMap(
    (status) =>
      [
        [status, `${status}-soft`, text],
        [status, 'card', text],
        [status, 'background', text],
        [status, `${status}@10>card`, text],
        [status, `${status}@20>card`, text]
      ] as const
  ),
  ['stage-screening', 'card', text],
  ['stage-screening', 'background', text],
  ['stage-offer', 'card', text],
  ['stage-offer', 'background', text],
  ['signal', 'background', control],
  ['signal-ink', 'background', text],
  ['signal-ink', 'card', text],
  ['input', 'background', control],
  ['input', 'card', control],
  ['input', 'surface-2', control],
  ['ring', 'background', control],
  ['ring', 'card', control]
]

describe('design token contrast', () => {
  it('names real tokens', () => {
    const names = pairs.flatMap(([fg, bg]) =>
      [fg, bg].flatMap((spec) =>
        spec.split(/[@>]/).filter((part) => !/^\d+$/.test(part))
      )
    )
    expect(names.filter((name) => !tokens.has(name))).toEqual([])
  })

  it('covers every accent the picker offers', () => {
    expect([...accentTokens.keys()].filter((name) => !name.includes(' '))).toEqual([
      ...accentPreferences
    ])
    expect(accentTokens.get('violet swatch')).toEqual(tokens)
  })

  const cases = [...accentTokens].flatMap(([accent, palette]) =>
    pairs.map(([fg, bg, minimum]) => [accent, fg, bg, minimum, palette] as const)
  )

  it.each(cases)(
    '%s accent: %s on %s clears %s:1 in light and dark',
    (_accent, fg, bg, minimum, palette) => {
      const ratios = {
        light: Number(contrast(fg, bg, 0, palette).toFixed(2)),
        dark: Number(contrast(fg, bg, 1, palette).toFixed(2))
      }
      expect(ratios.light, `light ${JSON.stringify(ratios)}`).toBeGreaterThanOrEqual(
        minimum
      )
      expect(ratios.dark, `dark ${JSON.stringify(ratios)}`).toBeGreaterThanOrEqual(
        minimum
      )
    }
  )
})

function sources(folder: string): Array<string> {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) {
      return sources(path)
    }
    return /\.tsx?$/.test(entry.name) && !entry.name.includes('.test.') ? [path] : []
  })
}

describe('colour classes', () => {
  const files = sources(resolve(import.meta.dirname, '..')).map(
    (path) => [path, readFileSync(path, 'utf8')] as const
  )
  const palette =
    /\b(?:text|bg|border|ring|fill|stroke|from|to|via|outline|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b/g

  it('uses tokens, never a hardcoded palette colour', () => {
    const found = files.flatMap(([path, source]) =>
      [...source.matchAll(palette)].map((match) => `${path}: ${match[0]}`)
    )
    expect(found).toEqual([])
  })

  it('writes text in the -ink halves of the fill tokens', () => {
    const found = files.flatMap(([path, source]) =>
      [...source.matchAll(/text-(?:primary|signal)(?![-\w])/g)].map(
        (match) => `${path}: ${match[0]}`
      )
    )
    expect(found).toEqual([])
  })
})

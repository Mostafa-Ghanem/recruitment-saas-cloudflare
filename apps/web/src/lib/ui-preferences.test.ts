import { describe, expect, it } from 'vite-plus/test'
import { readUiPreferences } from './ui-preferences'

describe('readUiPreferences', () => {
  it('defaults to the light, comfortable, expanded shell', () => {
    expect(readUiPreferences('')).toEqual({
      theme: 'light',
      density: 'comfortable',
      sidebar: 'expanded'
    })
  })

  it('reads the saved choices among other cookies', () => {
    expect(
      readUiPreferences(
        'starter_locale=ar; hireflow_theme=dark; hireflow_density=compact; hireflow_sidebar=collapsed'
      )
    ).toEqual({ theme: 'dark', density: 'compact', sidebar: 'collapsed' })
    expect(readUiPreferences('hireflow_theme=system').theme).toBe('system')
  })

  it('ignores values it does not know instead of painting them', () => {
    expect(
      readUiPreferences(
        'hireflow_theme=%22%3E; hireflow_density=tiny; hireflow_sidebar='
      )
    ).toEqual({ theme: 'light', density: 'comfortable', sidebar: 'expanded' })
  })
})

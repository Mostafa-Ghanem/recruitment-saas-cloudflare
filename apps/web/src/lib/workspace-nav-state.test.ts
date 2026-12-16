import { describe, expect, it } from 'vite-plus/test'
import { workspaceNav, type WorkspaceNavRow } from './workspace-nav'
import { isCurrentRow, visibleWorkspaceRows } from './workspace-nav-state'

function row(key: string): WorkspaceNavRow {
  const found = workspaceNav().find((candidate) => candidate.key === key)
  if (found === undefined) {
    return expect.unreachable(`the nav table has no ${key} row`)
  }
  return found
}

const recruitment = '/workspaces/acme/recruitment'

describe('workspace navigation state', () => {
  it('marks exactly one recruitment view as current', () => {
    const views = ['my-day', 'jobs', 'candidates', 'pipeline', 'approvals'].map(row)
    function current(search: Record<string, string>) {
      return views
        .filter((view) =>
          isCurrentRow(view, { pathname: recruitment, search }, 'acme', false)
        )
        .map((view) => view.key)
    }
    expect(current({})).toEqual(['my-day'])
    expect(current({ tab: 'jobs' })).toEqual(['jobs'])
    expect(current({ tab: 'candidates' })).toEqual(['candidates'])
    expect(current({ tab: 'candidates', view: 'board' })).toEqual(['pipeline'])
    expect(current({ action: 'hires' })).toEqual(['approvals'])
  })

  it('matches subpages for section rows and only the root for the overview', () => {
    const location = { pathname: '/workspaces/acme/members/invite', search: {} }
    expect(isCurrentRow(row('members'), location, 'acme', false)).toBe(true)
    expect(isCurrentRow(row('overview'), location, 'acme', false)).toBe(false)
  })

  it('offers each role only the rows it can use', () => {
    function keys(
      role: 'owner' | 'member',
      access: Parameters<typeof visibleWorkspaceRows>[1]
    ) {
      return visibleWorkspaceRows({ role }, access).map((visible) => visible.key)
    }
    expect(keys('owner', 'admin')).toContain('api-tokens')
    // Owners and admins reach the roster through Settings & team.
    expect(keys('owner', 'admin')).toContain('settings')
    expect(keys('owner', 'admin')).not.toContain('members')
    expect(keys('member', 'recruiter')).toEqual([
      'my-day',
      'jobs',
      'candidates',
      'pipeline',
      'overview',
      'assistant',
      'members'
    ])
    expect(keys('member', 'interviewer')).toEqual([
      'my-day',
      'overview',
      'assistant',
      'members'
    ])
    expect(keys('member', 'none')).toEqual(['overview', 'assistant', 'members'])
    expect(keys('member', null)).toEqual(['overview', 'assistant', 'members'])
  })
})

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AgentList } from '../src/AgentList'
import { STYLES } from '../src/styles'
import { rows } from './sample'

describe('AgentList', () => {
  it('marks a dormant agent, a running one, and one with no definition', () => {
    render(<AgentList rows={rows} problems={[]} project="" selected={null} onSelect={() => undefined} />)
    expect(screen.getByTestId('agent-state-my-helper').textContent).toBe('休眠')
    expect(screen.getByTestId('agent-state-kirocrew').textContent).toBe('動作中')
    expect(screen.getByTestId('agent-state-ghost-agent').textContent).toBe('定義なし')
    expect(screen.getByTestId('agent-state-notes').textContent).toBe('休眠') // never ran
    expect(screen.getByTestId('agent-table').querySelectorAll('tbody tr')).toHaveLength(5)
  })

  it('narrows by tag and by origin', () => {
    render(<AgentList rows={rows} problems={[]} project="" selected={null} onSelect={() => undefined} />)
    fireEvent.change(screen.getByTestId('agent-filter-tag'), { target: { value: 'chores' } })
    expect(screen.getByTestId('agent-table').querySelectorAll('tbody tr')).toHaveLength(1)
    expect(screen.getByTestId('agent-row-my-helper')).toBeTruthy()
    fireEvent.change(screen.getByTestId('agent-filter-tag'), { target: { value: '' } })
    fireEvent.change(screen.getByTestId('agent-filter-origin'), { target: { value: 'kit' } })
    expect(screen.getByTestId('agent-table').querySelectorAll('tbody tr')).toHaveLength(1)
    expect(screen.getByTestId('agent-row-ahk-developer')).toBeTruthy()
  })

  it('opens a row from its button and lists the files it could not read', () => {
    const onSelect = vi.fn()
    render(<AgentList rows={rows} problems={[{ name: 'broken.json', reason: 'not valid JSON' }]} project="" selected={null} onSelect={onSelect} />)
    fireEvent.click(screen.getByTestId('agent-open-my-helper'))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'my-helper' }))
    expect(screen.getByText(/broken\.json/).textContent).toContain('not valid JSON')
  })

  it('gives the model a column that a short name fits in on one line', () => {
    render(<AgentList rows={rows} problems={[]} project="" selected={null} onSelect={() => undefined} />)
    render(<style>{STYLES}</style>)
    for (const row of screen.getByTestId('agent-table').querySelectorAll('tbody tr')) {
      expect(parseFloat(getComputedStyle(row.children[3]).minWidth)).toBeGreaterThan(0) // a long name still breaks, or it would push the table out of its frame
    }
  })

  it('says when there is nothing to list', () => {
    render(<AgentList rows={[]} problems={[]} project="/tmp/project-b" selected={null} onSelect={() => undefined} />)
    expect(screen.getByText('このプロジェクトで動いたエージェントはまだありません。')).toBeTruthy()
  })
})

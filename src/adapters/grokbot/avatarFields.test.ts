import { describe, expect, it } from 'vitest'
import { extractAgents } from './GrokBotAdapter'

describe('extractAgents avatar fields', () => {
  it('reads avatar_shape/avatar_color/avatar_version/avatar_url from a hand-made agent row', () => {
    const [agent] = extractAgents({
      agents: [
        {
          id: 'agent-1',
          name: 'Grok Bot',
          avatar_shape: 'blob',
          avatar_color: 'orange',
          avatar_version: 'v3',
          avatar_url: 'https://avatars.example.com/a.png'
        }
      ]
    })
    expect(agent).toMatchObject({
      avatarShape: 'blob',
      avatarColor: 'orange',
      avatarUrl: 'https://avatars.example.com/a.png',
      avatarVersion: 'v3'
    })
  })

  it('reads camelCase avatarUrl/avatarVersion fields', () => {
    const [agent] = extractAgents({
      agents: [
        {
          id: 'agent-1',
          name: 'Grok Bot',
          avatarUrl: 'https://avatars.example.com/a.png',
          avatarVersion: 'v4'
        }
      ]
    })
    expect(agent).toMatchObject({
      avatarUrl: 'https://avatars.example.com/a.png',
      avatarVersion: 'v4'
    })
  })

  it('leaves avatarUrl/avatarVersion unset when the row has no image', () => {
    const [agent] = extractAgents({
      agents: [{ id: 'agent-1', name: 'Grok Bot', avatarShape: 'blob', avatarColor: 'blue' }]
    })
    expect(agent?.avatarUrl).toBeUndefined()
    expect(agent?.avatarVersion).toBeUndefined()
    expect(agent?.avatarShape).toBe('blob')
    expect(agent?.avatarColor).toBe('blue')
  })
})

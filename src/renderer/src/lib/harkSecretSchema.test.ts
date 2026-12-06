import { describe, expect, it, vi } from 'vitest'
import { inputIdFromScreen, secretFieldFromSchema } from './harkSecretSchema'

const screen = { components: [{ type: 'instructions', text: 'x' }, { id: 'value', type: 'text_input', secret: true }] }

describe('harkSecretSchema', () => {
  it('reads the input id from a screen, wrapped or bare', () => {
    expect(inputIdFromScreen(screen)).toBe('value')
    expect(inputIdFromScreen({ screen })).toBe('value')
    expect(inputIdFromScreen({})).toBeUndefined()
  })
  it('asks /secrets/screen with type and scope, falls back to value', async () => {
    const rpc = vi.fn().mockResolvedValue({ ok: true, data: { screen: { components: [{ id: 'token', type: 'text_input' }] } } })
    expect(await secretFieldFromSchema(rpc, 'a', 'api_key', 'sctapi.ftqq.com')).toBe('token')
    expect(rpc.mock.calls[0][0].path).toBe('/secrets/screen?type=api_key&scope=sctapi.ftqq.com')
    expect(await secretFieldFromSchema(vi.fn().mockResolvedValue({ ok: false }), 'a', 'api_key')).toBe('value')
    expect(await secretFieldFromSchema(vi.fn().mockRejectedValue(new Error('x')), 'a', 'api_key')).toBe('value')
  })
})

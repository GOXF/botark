import { describe, expect, it, vi } from 'vitest'

vi.mock('../goxfPortable', () => ({ PORTABLE_DATA_DIR: '' }))
import { redactAsks } from './harkFrameLog'

describe('GOXF: redactAsks', () => {
  it('keeps the form shape and drops anything typed', () => {
    const ask = { op: 'entry_add', entry: 'ask', value: { prompt: 'k', response: { apiKey: 'x' }, request: { screen: { secret: { type: 'api_key' }, components: [{ type: 'input', id: 'apiKey', label: 'API Key' }] } } } }
    expect(redactAsks(ask)).toEqual({ op: 'entry_add', entry: 'ask', value: { prompt: 'k', response: '[redacted]', request: { screen: { secret: { type: 'api_key' }, components: [{ type: 'input', id: 'apiKey', label: 'API Key' }] } } } })
  })
})

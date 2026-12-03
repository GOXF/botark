import type { ExternalOpenAiConfig } from '@shared/externalAgents'
import { SseParser } from '../sseParser'
import { ExternalRunError, redactSecrets, turnSignal } from './externalErrors'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

export interface OpenAiTurnOptions {
  config: ExternalOpenAiConfig
  apiKey: string
  messages: ChatMessage[]
  fetch: FetchLike
  signal?: AbortSignal
  /** Called with the full text so far on every streamed delta. */
  onDelta?: (text: string) => void
}

/** `https://host/v1/` → `https://host/v1/chat/completions` (an explicit endpoint is kept). */
export function completionsUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '')
  return /\/chat\/completions$/.test(base) ? base : base + '/chat/completions'
}

/**
 * Accumulates `choices[0].delta.content` from OpenAI-style SSE chunks.
 * Handles arbitrary chunk boundaries (via SseParser), keepalive comments,
 * `[DONE]`, and in-stream `{"error":…}` frames (message dropped: upstream text
 * may echo request data).
 */
export class ChatCompletionStream {
  private readonly parser = new SseParser(() => new ExternalRunError('http', '外部 API 返回的流数据过大'))
  text = ''
  done = false
  finishReason?: string

  /** Feed one decoded chunk; returns true when the text grew. */
  feed(chunk: string): boolean {
    return this.consume(this.parser.feed(chunk))
  }

  end(): boolean {
    return this.consume(this.parser.flush())
  }

  private consume(frames: { data: string }[]): boolean {
    let grew = false
    for (const { data } of frames) {
      if (this.done) break
      const payload = data.trim()
      if (!payload) continue
      if (payload === '[DONE]') {
        this.done = true
        break
      }
      let json: {
        error?: unknown
        choices?: Array<{ delta?: { content?: unknown }; message?: { content?: unknown }; finish_reason?: unknown }>
      }
      try {
        json = JSON.parse(payload)
      } catch {
        continue // tolerate non-JSON keepalive payloads
      }
      if (json.error) throw new ExternalRunError('http', '外部 API 在流中返回错误')
      const choice = json.choices?.[0]
      const piece = choice?.delta?.content ?? choice?.message?.content
      if (typeof piece === 'string' && piece) {
        this.text += piece
        grew = true
      }
      if (typeof choice?.finish_reason === 'string') this.finishReason = choice.finish_reason
    }
    return grew
  }
}

/** Pull the reply out of a non-streaming chat completion body. */
export function parseCompletionBody(body: unknown): string {
  const choice = (body as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
  const content = choice?.message?.content
  if (typeof content !== 'string') throw new ExternalRunError('http', '外部 API 返回格式不是 chat completion')
  return content
}

/** Run one chat completion turn. Resolves with the whole reply text. */
export async function runOpenAiTurn(options: OpenAiTurnOptions): Promise<string> {
  const { config, apiKey, messages } = options
  const turn = turnSignal(options.signal, config.timeoutMs)
  const body: Record<string, unknown> = { model: config.model, messages, stream: config.stream }
  if (config.temperature !== undefined) body.temperature = config.temperature
  try {
    let response: Response
    try {
      response = await options.fetch(completionsUrl(config.baseUrl), {
        method: 'POST',
        redirect: 'error',
        signal: turn.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: config.stream ? 'text/event-stream' : 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
        },
        body: JSON.stringify(body)
      })
    } catch {
      if (turn.signal.aborted) throw turn.reason()
      throw new ExternalRunError('network', '外部 API 网络请求失败，请检查地址与代理')
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined)
      // Never relay the upstream body: custom endpoints can echo headers (the key).
      throw new ExternalRunError('http', `外部 API HTTP ${response.status}`)
    }
    const type = response.headers.get('content-type') ?? ''
    if (!config.stream || !type.includes('text/event-stream')) {
      return parseCompletionBody(await response.json().catch(() => {
        if (turn.signal.aborted) throw turn.reason()
        throw new ExternalRunError('http', '外部 API 返回的不是 JSON')
      }))
    }
    const stream = new ChatCompletionStream()
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        if (stream.feed(value)) options.onDelta?.(stream.text)
        if (stream.done) break
      }
      if (stream.end()) options.onDelta?.(stream.text)
    } finally {
      await reader.cancel().catch(() => undefined)
    }
    return stream.text
  } catch (error) {
    if (turn.signal.aborted) throw turn.reason()
    if (error instanceof ExternalRunError) {
      throw new ExternalRunError(error.code, redactSecrets(error.message, [apiKey]))
    }
    throw new ExternalRunError('network', '外部 API 读取回复失败')
  } finally {
    turn.dispose()
  }
}

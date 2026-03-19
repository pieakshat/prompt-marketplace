// Executes a prompt server-side — system prompt never leaves this file
import type { Prompt } from '../types'
import { getSystemPrompt, updatePromptStats } from './store'
import { Mppx, tempo } from 'mppx/client'
import { privateKeyToAccount } from 'viem/accounts'

// server-side Tempo key — used to pay LLM calls, never exposed to callers
const SERVER_TEMPO_KEY = process.env.TEMPO_SESSION_KEY ?? ''

function getMppxClient() {
  if (!SERVER_TEMPO_KEY) throw new Error('Server not configured: missing TEMPO_SESSION_KEY')
  const account = privateKeyToAccount(SERVER_TEMPO_KEY as `0x${string}`)
  return Mppx.create({
    methods: [tempo({
      account,
      maxDeposit: '1',
    })],
  })
}

const MODEL_URLS: Record<Prompt['model'], string> = {
  'claude-sonnet-4-6': 'https://anthropic.mpp.tempo.xyz/v1/messages',
  'claude-haiku-4-5': 'https://anthropic.mpp.tempo.xyz/v1/messages',
  'gpt-4o': 'https://openai.mpp.tempo.xyz/v1/chat/completions',
  'gpt-4o-mini': 'https://openai.mpp.tempo.xyz/v1/chat/completions',
}

function buildUserMessage(
  inputSchema: Record<string, string>,
  input: Record<string, string>,
): string {
  return Object.entries(input)
    .map(([key, value]) => `${key}:\n${value}`)
    .join('\n\n')
}

export async function executePrompt(
  prompt: Prompt,
  input: Record<string, string>,
): Promise<{ output: unknown; cost: number }> {
  const mppxClient = getMppxClient()
  const systemPrompt = getSystemPrompt(prompt.id)
  if (!systemPrompt) throw new Error('Prompt not found')

  const userMessage = buildUserMessage(prompt.inputSchema, input)
  const isAnthropic = prompt.model.startsWith('claude')

  const body = isAnthropic
    ? {
        model: prompt.model,
        max_tokens: 1024,
        system: systemPrompt,
        messages: [{ role: 'user', content: userMessage }],
      }
    : {
        model: prompt.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
      }

  const response = await mppxClient.fetch(MODEL_URLS[prompt.model], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    updatePromptStats(prompt.id, undefined, false)
    throw new Error(`LLM call failed: ${response.statusText}`)
  }

  const data = await response.json() as any
  const text = isAnthropic
    ? data.content?.[0]?.text
    : data.choices?.[0]?.message?.content

  // try to parse as JSON, fall back to raw string
  let output: unknown
  try {
    output = JSON.parse(text)
  } catch {
    output = text
  }

  updatePromptStats(prompt.id, undefined, true)

  // estimate LLM cost (rough, model-dependent)
  const llmCost = isAnthropic ? 0.003 : 0.005

  return { output, cost: llmCost }
}

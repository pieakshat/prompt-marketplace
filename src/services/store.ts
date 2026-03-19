// In-memory store for V1 — swap for a real DB in V2
import type { Prompt } from '../types'

interface PromptStore {
  prompts: Map<string, Prompt>
  // encrypted system prompts stored separately, never returned via API
  systemPrompts: Map<string, string>
}

const store: PromptStore = {
  prompts: new Map(),
  systemPrompts: new Map(),
}

export function savePrompt(prompt: Prompt, systemPrompt: string) {
  store.prompts.set(prompt.id, prompt)
  store.systemPrompts.set(prompt.id, systemPrompt)
}

export function getPrompt(id: string): Prompt | undefined {
  return store.prompts.get(id)
}

export function getSystemPrompt(id: string): string | undefined {
  return store.systemPrompts.get(id)
}

export function getAllPrompts(): Prompt[] {
  return Array.from(store.prompts.values())
}

export function updatePromptStats(
  id: string,
  rating?: number,
  success?: boolean,
) {
  const prompt = store.prompts.get(id)
  if (!prompt) return

  if (success !== undefined) {
    const total = prompt.stats.totalCalls + 1
    const prevSuccesses = prompt.stats.successRate * prompt.stats.totalCalls
    prompt.stats.successRate = (prevSuccesses + (success ? 1 : 0)) / total
    prompt.stats.totalCalls = total
  }

  if (rating !== undefined) {
    const prevTotal = prompt.stats.avgRating * prompt.stats.ratingCount
    prompt.stats.ratingCount += 1
    prompt.stats.avgRating = (prevTotal + rating) / prompt.stats.ratingCount
  }

  prompt.updatedAt = new Date().toISOString()
  store.prompts.set(id, prompt)
}

import type { Prompt, SearchQuery, SearchResult } from '../types'
import { getAllPrompts } from './store'
import { embed, cosineSimilarity } from './embeddings'

// Fallback when no embeddings available or no tempo key provided
function keywordScore(prompt: Prompt, query: string): number {
  const text = `${prompt.name} ${prompt.description}`.toLowerCase()
  const words = query.toLowerCase().split(/\s+/).filter(w => w.length > 2)
  if (words.length === 0) return 0.5
  const matches = words.filter(w => text.includes(w)).length
  return matches / words.length
}

function rankingScore(prompt: Prompt, semanticScore: number): number {
  const ratingScore = prompt.stats.ratingCount > 0
    ? prompt.stats.avgRating / 5
    : 0.5 // neutral for new prompts with no ratings yet

  return (
    semanticScore                              * 0.45 +
    ratingScore                                * 0.25 +
    prompt.stats.successRate                   * 0.15 +
    Math.min(prompt.stats.totalCalls / 100, 1) * 0.10 +
    (prompt.stats.ratingCount > 5 ? 0.05 : 0) * 0.05  // small boost for proven prompts
  )
}

function applyFilters(prompts: Prompt[], query: SearchQuery): Prompt[] {
  return prompts.filter(p => {
    if (query.category  && p.category           !== query.category)  return false
    if (query.maxPrice  && p.price               > query.maxPrice)   return false
    if (query.minRating && p.stats.avgRating     < query.minRating)  return false
    if (query.model     && p.model               !== query.model)    return false
    return true
  })
}

// Semantic search using real embeddings
export async function searchPromptsWithEmbeddings(
  query: SearchQuery,
): Promise<SearchResult[]> {
  const prompts = applyFilters(getAllPrompts(), query)

  if (prompts.length === 0) return []

  const withEmbeddings    = prompts.filter(p => p.embedding && p.embedding.length > 0)
  const withoutEmbeddings = prompts.filter(p => !p.embedding || p.embedding.length === 0)

  let results: SearchResult[] = []

  if (query.q && withEmbeddings.length > 0) {
    const queryEmbedding = await embed(query.q)

    results = withEmbeddings.map(prompt => {
      const similarity  = cosineSimilarity(queryEmbedding, prompt.embedding!)
      const score       = rankingScore(prompt, similarity)
      const { embedding, ...safePrompt } = prompt
      return { prompt: safePrompt, score, similarity }
    })
  }

  // fall back to keyword scoring for prompts without embeddings
  const keywordResults: SearchResult[] = withoutEmbeddings.map(prompt => {
    const similarity  = query.q ? keywordScore(prompt, query.q) : 0.5
    const score       = rankingScore(prompt, similarity)
    const { embedding, ...safePrompt } = prompt
    return { prompt: safePrompt, score, similarity }
  })

  return [...results, ...keywordResults]
    .sort((a, b) => b.score - a.score)
}

// Synchronous fallback — used when no tempo key is available (e.g. listing without search)
export function searchPrompts(query: SearchQuery): SearchResult[] {
  const prompts = applyFilters(getAllPrompts(), query)

  return prompts
    .map(prompt => {
      const similarity = query.q ? keywordScore(prompt, query.q) : 0.5
      const score      = rankingScore(prompt, similarity)
      const { embedding, ...safePrompt } = prompt
      return { prompt: safePrompt, score, similarity }
    })
    .sort((a, b) => b.score - a.score)
}

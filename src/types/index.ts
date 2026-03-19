export type PromptCategory =
  | 'legal'
  | 'coding'
  | 'marketing'
  | 'data-extraction'
  | 'research'
  | 'writing'
  | 'finance'
  | 'other'

export interface Prompt {
  id: string
  name: string
  description: string
  category: PromptCategory
  model: 'claude-sonnet-4-6' | 'claude-haiku-4-5' | 'gpt-4o' | 'gpt-4o-mini'
  price: number // in USDC
  authorWallet: string
  inputSchema: Record<string, string> // field -> type description
  outputSchema: Record<string, string>
  exampleInput: Record<string, string>
  exampleOutput: Record<string, unknown>
  version: number
  embedding?: number[] // for semantic search
  stats: {
    totalCalls: number
    avgRating: number
    successRate: number
    ratingCount: number
  }
  createdAt: string
  updatedAt: string
}

export interface PublishPromptBody {
  name: string
  description: string
  category: PromptCategory
  model: Prompt['model']
  price: number
  authorWallet: string
  systemPrompt: string // this gets encrypted, never returned
  inputSchema: Record<string, string>
  outputSchema: Record<string, string>
  exampleInput: Record<string, string>
  exampleOutput: Record<string, unknown>
}

export interface ExecutePromptBody {
  input: Record<string, string>
  buyerWallet?: string
}

export interface SearchQuery {
  q?: string
  category?: PromptCategory
  maxPrice?: number
  minRating?: number
  model?: string
}

export interface RatingBody {
  rating: number // 1-5
  buyerWallet?: string
  comment?: string
}

export interface SearchResult {
  prompt: Omit<Prompt, 'embedding'>
  score: number      // final blended ranking score 0-1
  similarity?: number // raw semantic similarity 0-1 (present when embeddings used)
}

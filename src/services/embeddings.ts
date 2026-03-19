// Generates embeddings via OpenAI text-embedding-3-small through Tempo MPP
// ~$0.00002 per call — essentially free

const EMBEDDING_MODEL = 'text-embedding-3-small'
const OPENAI_MPP_URL = 'https://openai.mpp.tempo.xyz/v1/embeddings'
const SERVER_TEMPO_KEY = process.env.TEMPO_SESSION_KEY ?? ''

// Build a rich text representation of a prompt for embedding
// The more descriptive, the better the semantic matching
export function buildEmbeddingText(fields: {
  name: string
  description: string
  exampleInput: Record<string, string>
  exampleOutput: Record<string, unknown>
  inputSchema: Record<string, string>
}): string {
  const exampleInputText = Object.entries(fields.exampleInput)
    .map(([k, v]) => `${k}: ${v}`)
    .join('. ')

  const exampleOutputText = JSON.stringify(fields.exampleOutput)

  const schemaText = Object.entries(fields.inputSchema)
    .map(([k, v]) => `${k} (${v})`)
    .join(', ')

  return [
    fields.name,
    fields.description,
    `Inputs: ${schemaText}`,
    `Example input: ${exampleInputText}`,
    `Example output: ${exampleOutputText}`,
  ].join(' | ')
}

export async function embed(text: string, _tempoKey?: string): Promise<number[]> {
  const key = SERVER_TEMPO_KEY
  if (!key) throw new Error('Server not configured: missing TEMPO_SESSION_KEY')

  const res = await fetch(OPENAI_MPP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: text,
    }),
  })

  if (!res.ok) {
    throw new Error(`Embedding failed: ${res.status} ${res.statusText}`)
  }

  const data = await res.json() as {
    data: { embedding: number[] }[]
  }

  return data.data[0].embedding
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0
  let dot = 0, magA = 0, magB = 0
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i]
    magA += a[i] * a[i]
    magB += b[i] * b[i]
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB))
}

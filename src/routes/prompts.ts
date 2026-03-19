import { Hono } from 'hono'
import { savePrompt, getPrompt, updatePromptStats } from '../services/store'
import { searchPrompts, searchPromptsWithEmbeddings } from '../services/search'
import { executePrompt } from '../services/executor'
import { embed, buildEmbeddingText } from '../services/embeddings'
import { chargePromptPrice } from '../middleware/mpp'
import type { PublishPromptBody, ExecutePromptBody, SearchQuery, RatingBody } from '../types'

const prompts = new Hono()

// GET /prompts — list / search all prompts
// Uses semantic embeddings if query present, keyword fallback otherwise
prompts.get('/', async (c) => {
  const query: SearchQuery = {
    q: c.req.query('q'),
    category: c.req.query('category') as any,
    maxPrice: c.req.query('maxPrice') ? Number(c.req.query('maxPrice')) : undefined,
    minRating: c.req.query('minRating') ? Number(c.req.query('minRating')) : undefined,
    model: c.req.query('model'),
  }

  const results = query.q
    ? await searchPromptsWithEmbeddings(query)
    : searchPrompts(query)

  return c.json({
    results,
    searchMode: query.q ? 'semantic' : 'listing',
  })
})

// POST /prompts — publish a new prompt
prompts.post('/', async (c) => {
  const body = await c.req.json<PublishPromptBody>()
  const { systemPrompt, ...meta } = body

  if (!systemPrompt) {
    return c.json({ error: 'systemPrompt is required' }, 400)
  }

  const id = crypto.randomUUID()
  const now = new Date().toISOString()

  const prompt = {
    ...meta,
    id,
    version: 1,
    stats: { totalCalls: 0, avgRating: 0, successRate: 1, ratingCount: 0 },
    createdAt: now,
    updatedAt: now,
  }

  savePrompt(prompt, systemPrompt)

  // generate embedding async — doesn't block response
  const embeddingText = buildEmbeddingText({
    name: meta.name,
    description: meta.description,
    exampleInput: meta.exampleInput,
    exampleOutput: meta.exampleOutput,
    inputSchema: meta.inputSchema,
  })

  embed(embeddingText)
    .then(embedding => {
      const existing = getPrompt(id)
      if (existing) savePrompt({ ...existing, embedding }, systemPrompt)
    })
    .catch(err => console.error(`[embedding] failed for ${id}:`, err))

  return c.json({ id, message: 'Prompt published successfully' }, 201)
})

// GET /prompts/:id — get prompt metadata (never returns systemPrompt)
prompts.get('/:id', (c) => {
  const prompt = getPrompt(c.req.param('id'))
  if (!prompt) return c.json({ error: 'Prompt not found' }, 404)
  const { embedding, ...safePrompt } = prompt
  return c.json(safePrompt)
})

// POST /prompts/:id/execute — MPP-gated: caller pays prompt price to marketplace wallet
// chargePromptPrice middleware handles the 402 challenge/credential flow
prompts.post('/:id/execute', chargePromptPrice, async (c) => {
  const prompt = getPrompt(c.req.param('id'))
  if (!prompt) return c.json({ error: 'Prompt not found' }, 404)

  const body = await c.req.json<ExecutePromptBody>()
  if (!body.input) return c.json({ error: 'input is required' }, 400)

  const missingKeys = Object.keys(prompt.inputSchema).filter(k => !(k in body.input))
  if (missingKeys.length > 0) {
    return c.json({ error: `Missing input fields: ${missingKeys.join(', ')}` }, 400)
  }

  try {
    const { output, cost } = await executePrompt(prompt, body.input)
    return c.json({
      output,
      meta: {
        promptId: prompt.id,
        promptName: prompt.name,
        model: prompt.model,
        pricePaid: prompt.price,
        llmCost: cost,
        margin: Number((prompt.price - cost).toFixed(6)),
        authorWallet: prompt.authorWallet,
      },
    })
  } catch (err: any) {
    return c.json({ error: err.message }, 500)
  }
})

// POST /prompts/:id/rate — rate a prompt after execution
prompts.post('/:id/rate', async (c) => {
  const prompt = getPrompt(c.req.param('id'))
  if (!prompt) return c.json({ error: 'Prompt not found' }, 404)

  const body = await c.req.json<RatingBody>()
  if (!body.rating || body.rating < 1 || body.rating > 5) {
    return c.json({ error: 'rating must be between 1 and 5' }, 400)
  }

  updatePromptStats(prompt.id, body.rating)
  return c.json({ message: 'Rating submitted', newAvg: getPrompt(prompt.id)?.stats.avgRating })
})

export default prompts

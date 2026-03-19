// One-shot endpoint: describe task → auto-select best prompt → execute
import { Hono } from 'hono'
import { searchPromptsWithEmbeddings, searchPrompts } from '../services/search'
import { getPrompt } from '../services/store'
import { executePrompt } from '../services/executor'

const CONFIDENCE_THRESHOLD = 0.55 // below this, surface candidates instead of auto-executing

const run = new Hono()

run.post('/', async (c) => {
  const body = await c.req.json<{
    task: string
    input: Record<string, string>
    maxPrice?: number
    minRating?: number
    confidenceThreshold?: number
    autoExecute?: boolean // default true
  }>()

  if (!body.task || !body.input) {
    return c.json({ error: 'task and input are required' }, 400)
  }

  const threshold = body.confidenceThreshold ?? CONFIDENCE_THRESHOLD
  const autoExecute = body.autoExecute ?? true

  const results = await searchPromptsWithEmbeddings({
    q: body.task,
    maxPrice: body.maxPrice,
    minRating: body.minRating,
  })

  if (results.length === 0) {
    return c.json({ error: 'No matching prompts found' }, 404)
  }

  const best = results[0]

  // if confidence too low or autoExecute disabled, return candidates for manual selection
  if (!autoExecute || best.score < threshold) {
    return c.json({
      status: 'candidates',
      reason: best.score < threshold
        ? `Best match score (${best.score.toFixed(2)}) below threshold (${threshold})`
        : 'autoExecute disabled',
      candidates: results.slice(0, 5).map(r => ({
        id: r.prompt.id,
        name: r.prompt.name,
        description: r.prompt.description,
        price: r.prompt.price,
        score: Number(r.score.toFixed(3)),
        similarity: r.similarity ? Number(r.similarity.toFixed(3)) : undefined,
        stats: r.prompt.stats,
      })),
      hint: 'Call POST /prompts/:id/execute with your chosen prompt id',
    })
  }

  if (results.length === 0) {
    return c.json({ error: 'No matching prompts found' }, 404)
  }

  const prompt = getPrompt(best.prompt.id)
  if (!prompt) return c.json({ error: 'Prompt not found' }, 404)

  try {
    const { output, cost } = await executePrompt(prompt, body.input)

    return c.json({
      status: 'executed',
      output,
      meta: {
        searchMode: 'semantic',
        selectedPrompt: {
          id: prompt.id,
          name: prompt.name,
          score: Number(best.score.toFixed(3)),
          similarity: best.similarity ? Number(best.similarity.toFixed(3)) : undefined,
          price: prompt.price,
        },
        cost,
        alternatives: results.slice(1, 3).map(r => ({
          id: r.prompt.id,
          name: r.prompt.name,
          score: Number(r.score.toFixed(3)),
        })),
      },
    })
  } catch (err: any) {
    return c.json({ error: err.message }, 500)
  }
})

export default run

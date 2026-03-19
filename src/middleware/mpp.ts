import { Mppx, tempo } from 'mppx/hono'
import type { Context, Next } from 'hono'
import { getPrompt } from '../services/store'

const MARKETPLACE_WALLET = process.env.MARKETPLACE_WALLET ?? '0xaec3d9f6e91bb8eef904ece2c5f7d852bced86a4'
const USDC_ON_TEMPO = '0x20C000000000000000000000b9537d11c60E8b50'

export const mppx = Mppx.create({
  methods: [
    tempo({
      currency: USDC_ON_TEMPO,
      recipient: MARKETPLACE_WALLET,
    }),
  ],
})

// Middleware that charges the prompt's price dynamically
// reads :id from the route param, looks up price, creates charge
export async function chargePromptPrice(c: Context, next: Next) {
  const promptId = c.req.param('id')
  const prompt = getPrompt(promptId)

  if (!prompt) {
    return c.json({ error: 'Prompt not found' }, 404)
  }

  const amount = prompt.price.toFixed(6)
  return mppx.charge({ amount })(c, next)
}

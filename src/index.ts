import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import prompts from './routes/prompts'
import run from './routes/run'

const app = new Hono()

app.use('*', logger())
app.use('*', cors())

// health check
app.get('/', (c) => c.json({
  name: 'Prompt Marketplace',
  version: '0.1.0',
  endpoints: {
    'GET  /prompts':              'Search & list prompts',
    'POST /prompts':              'Publish a new prompt',
    'GET  /prompts/:id':          'Get prompt metadata',
    'POST /prompts/:id/execute':  'Execute a prompt (paid)',
    'POST /prompts/:id/rate':     'Rate a prompt',
    'POST /run':                  'Auto-select + execute best matching prompt',
  },
}))

app.route('/prompts', prompts)
app.route('/run', run)

const port = Number(process.env.PORT ?? 3000)
console.log(`Prompt Marketplace running on http://localhost:${port}`)

export default { port, fetch: app.fetch }

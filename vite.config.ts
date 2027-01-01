import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

function shipfinderDevSeedPlugin(): Plugin {
  return {
    name: 'shipfinder-dev-seed-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__shipfinder/save-seed', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end('Method Not Allowed')
          return
        }
        let body = ''
        req.on('data', (chunk) => {
          body += String(chunk)
          if (body.length > 512 * 1024) {
            res.statusCode = 413
            res.end('Payload Too Large')
            req.destroy()
          }
        })
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body) as { vessels?: unknown[] }
            if (!parsed || !Array.isArray(parsed.vessels)) {
              res.statusCode = 400
              res.end('Invalid snapshot payload')
              return
            }
            const seedPath = path.resolve(process.cwd(), 'src/data/shipfinderSeed.json')
            fs.writeFileSync(seedPath, JSON.stringify(parsed, null, 2) + '\n', 'utf-8')
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true, path: 'src/data/shipfinderSeed.json' }))
          } catch {
            res.statusCode = 400
            res.end('Invalid JSON')
          }
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), shipfinderDevSeedPlugin()],
  server: {
    watch: {
      ignored: ['**/backend/**', '**/data/**', '**/*.json', '**/src/data/shipfinderSeed.json'],
    },
  },
})

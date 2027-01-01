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

function getDropInAssetsManifest(): string[] {
  const results: string[] = [];
  const checkDirs: { dir: string; prefix: string; exts: string[] }[] = [
    { dir: path.resolve(process.cwd(), 'public/assets/models'), prefix: '/assets/models', exts: ['.glb', '.gltf'] },
    { dir: path.resolve(process.cwd(), 'public/assets/hdri'), prefix: '/assets/hdri', exts: ['.hdr', '.exr'] },
  ];
  for (const item of checkDirs) {
    if (!fs.existsSync(item.dir)) continue;
    for (const entry of fs.readdirSync(item.dir)) {
      const lower = entry.toLowerCase();
      if (item.exts.some((ext) => lower.endsWith(ext))) {
        results.push(`${item.prefix}/${entry}`);
      }
    }
  }
  return results;
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), shipfinderDevSeedPlugin()],
  define: {
    __AVAILABLE_DROPIN_ASSETS__: JSON.stringify(getDropInAssetsManifest()),
  },
  server: {
    watch: {
      ignored: ['**/backend/**', '**/data/**', '**/*.json', '**/src/data/shipfinderSeed.json'],
    },
  },
  build: {
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-core',
              test: /node_modules[\\/]three[\\/]/,
              priority: 30,
            },
            {
              name: 'three-ecosystem',
              test: /node_modules[\\/](@react-three|postprocessing|three-stdlib|maath|troika|suspend-react)/,
              priority: 20,
            },
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler|zustand|lucide-react)/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
})

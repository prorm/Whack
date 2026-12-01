import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const mediaDirectories = ['learn', 'flux', 'sfx', 'motion', 'labs', 'tradelab']
const publicExtensions = new Set(['.m4a', '.mp3', '.ogg', '.wav', '.mp4', '.webm', '.vtt', '.json', '.woff2', '.woff', '.ttf', '.webp', '.png', '.jpg', '.svg'])

/** Only public learning assets and emitted build files belong in the offline pack. */
function offlinePrecache(): Plugin {
  let publicDir: string
  return {
    name: 'capable-offline-precache',
    apply: 'build',
    configResolved(config) {
      publicDir = config.build.copyPublicDir ? config.publicDir : ''
    },
    generateBundle: {
      order: 'post',
      handler(_opts, bundle) {
        const template = readFileSync(join(import.meta.dirname, 'sw-template.js'), 'utf8')
        const assets = new Map<string, string | Uint8Array>()
        const collect = (directory: string) => {
          const absolute = join(publicDir, directory)
          if (!existsSync(absolute)) return
          for (const entry of readdirSync(absolute, { withFileTypes: true })) {
            if (entry.name.startsWith('.')) continue
            const path = `${directory}/${entry.name}`
            if (entry.isDirectory()) collect(path)
            else if (entry.isFile() && publicExtensions.has(extname(entry.name).toLowerCase())) {
              assets.set(path, readFileSync(join(publicDir, path)))
            }
          }
        }
        if (publicDir) {
          for (const directory of mediaDirectories) collect(`media/${directory}`)
          collect('fonts')
          const favicon = readdirSync(publicDir, { withFileTypes: true }).find((entry) => entry.name === 'favicon.svg' && entry.isFile())
          if (favicon) assets.set(favicon.name, readFileSync(join(publicDir, favicon.name)))
        }
        for (const [path, output] of Object.entries(bundle)) {
          if (!path.endsWith('.map')) assets.set(path, output.type === 'chunk' ? output.code : output.source)
        }
        if (!assets.has('index.html')) this.error('The offline pack requires the emitted index.html.')

        const hash = createHash('sha256').update(template)
        const paths = [...assets.keys()].sort()
        for (const path of paths) {
          const bytes = assets.get(path)!
          hash.update(path).update('\0').update(createHash('sha256').update(bytes).digest())
        }
        const version = hash.digest('hex').slice(0, 16)
        const urls = ['/precache-manifest.json', ...paths.map((path) => '/' + path.split('/').map(encodeURIComponent).join('/'))].sort()
        this.emitFile({ type: 'asset', fileName: 'precache-manifest.json', source: JSON.stringify({ version, urls }, null, 2) })
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace('__VERSION__', version).replace('__URLS__', JSON.stringify(urls)) })
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), offlinePrecache()],
  resolve: {
    // The interactive lesson player renders the same trusted Remotion scene components as the MP4 renderer.
    // One copy of React and Remotion is shared between the app and those components.
    alias: { '@motion': join(import.meta.dirname, '../remotion/src/motion'), '@viral': join(import.meta.dirname, '../remotion/src/viral-reels') },
    // The viral reel engine (remotion/src/viral-reels) shares the app's three.js and react-three-fiber at runtime.
    dedupe: ['react', 'react-dom', 'remotion', 'three', '@react-three/fiber'],
  },
  server: { fs: { allow: [join(import.meta.dirname, '..')] } },
})


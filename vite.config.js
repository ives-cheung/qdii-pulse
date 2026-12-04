import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const serviceWorker = {
  name: 'pulse-service-worker',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
    const shellAssets = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'dorki-sectors.webp', 'dorki-funds.webp', 'dorki-macro.webp', 'dorki-live.webp', 'dorki-market-b.webp', 'dorki-sectors-b.webp', 'dorki-funds-b.webp', 'dorki-macro-b.webp']
    const hash = createHash('sha256').update(source).update(Object.keys(bundle).sort().join('|'))
    for (const asset of shellAssets) hash.update(readFileSync(new URL('./public/' + asset, import.meta.url)))
    const version = hash.digest('hex').slice(0, 12)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('pulse-shell-v1', 'pulse-shell-' + version) })
  },
}

export default defineConfig({
  plugins: [vue(), serviceWorker],
  server: { proxy: { '/api': 'http://127.0.0.1:8765' } },
})

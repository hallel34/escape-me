import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import sharp from 'sharp'

/**
 * The single-file build inlines every CSS url() as a base64 data URI, once per use:
 * tex-desk / tex-paper end up embedded ~10 times. After vite-plugin-singlefile has
 * produced the HTML, hoist every data URI that occurs more than once inside
 * CSS `url(...)` into one custom property on :root and reference it with var().
 */
function dedupeCssDataUris(): Plugin {
  return {
    name: 'dedupe-css-data-uris',
    enforce: 'post',
    generateBundle: { order: 'post', handler(_o, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.html')) continue
        let html = String(file.source)
        const re = /url\((["']?)(data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2000,})\1\)/g
        const counts = new Map<string, number>()
        for (const m of html.matchAll(re)) counts.set(m[2], (counts.get(m[2]) ?? 0) + 1)
        const dups = [...counts].filter(([, n]) => n > 1)
        if (!dups.length) continue
        let decl = ''
        dups.forEach(([uri], i) => {
          decl += `--dd${i}:url(${uri});`
          html = html.split(`url("${uri}")`).join(`var(--dd${i})`).split(`url('${uri}')`).join(`var(--dd${i})`).split(`url(${uri})`).join(`var(--dd${i})`)
        })
        // the declarations themselves must live in a rule that is not itself rewritten
        html = html.replace('</head>', `<style>:root{${decl}}</style></head>`)
        file.source = html
      }
    } },
  }
}


/**
 * Single-file only: re-encode embedded JPEG data URIs (>= 60 KB) as WebP (max width 1280, q82; the
 * baked 2048px lightmap is not resized and uses q92) and keep the result only if it is >= 10 % smaller.
 * Source files stay .jpg, so CSS/JS references and the baked lightmap pipeline are untouched; every
 * current phone browser decodes WebP, and GL textures are decoded the same way as JPEG ones.
 * Runs before the dedupe pass so identical images stay identical.
 */
function webpifyJpegDataUris(): Plugin {
  return {
    name: 'webpify-jpeg-data-uris',
    enforce: 'post',
    generateBundle: { order: 'post', async handler(_o, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.html')) continue
        let html = String(file.source)
        const uris = new Set<string>()
        for (const m of html.matchAll(/data:image\/jpeg;base64,[A-Za-z0-9+/=]{80000,}/g)) uris.add(m[0])
        for (const uri of uris) {
          const buf = Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')
          const img = sharp(buf)
          const meta = await img.metadata()
          const lightmap = (meta.width ?? 0) >= 2000 // baked UV1 lightmap: never resize, higher quality
          const out = await (lightmap ? img : img.resize({ width: 1280, withoutEnlargement: true })).webp({ quality: lightmap ? 92 : 82, effort: 6 }).toBuffer()
          if (out.length < buf.length * 0.9) html = html.split(uri).join('data:image/webp;base64,' + out.toString('base64'))
        }
        file.source = html
      }
    } },
  }
}

export default defineConfig({
  plugins: [react(), viteSingleFile(), webpifyJpegDataUris(), dedupeCssDataUris()],
  build: {
    outDir: 'dist-single',
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 5000,
  },
})

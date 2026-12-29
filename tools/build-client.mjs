import { build, context } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// File URLs cannot load a separate worker script. Bundle the referee and its
// dependencies into the client so that opening index.html offline still works.
export const fileReferee = {
  name: 'file-referee',
  setup(builder) {
    builder.onLoad({ filter: /[\\/]src[\\/]file-duel\.js$/ }, async ({ path }) => {
      const worker = await build({
        entryPoints: ['src/file-referee.js'],
        bundle: true,
        minify: true,
        write: false,
        metafile: true,
      })
      return {
        contents:
          'const refereeSource = ' +
          JSON.stringify(worker.outputFiles[0].text) +
          '\n' +
          (await readFile(path, 'utf8')),
        watchFiles: Object.keys(worker.metafile.inputs).map((file) => resolve(file)),
      }
    })
  },
}

async function buildClient(dev) {
  const options = {
    entryPoints: ['src/entry.js'],
    bundle: true,
    loader: { '.glb': 'binary' },
    plugins: [fileReferee],
    minify: !dev,
    outfile: 'rally.js',
    logLevel: 'info',
  }
  if (!dev) return build(options)
  const ctx = await context(options)
  await ctx.serve({ host: '127.0.0.1', port: 5173, servedir: '.' })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await buildClient(process.argv.includes('--dev'))

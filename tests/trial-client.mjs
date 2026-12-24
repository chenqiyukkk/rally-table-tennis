import { build } from 'esbuild'

export async function trialClient() {
  const { outputFiles } = await build({
    stdin: { contents: "import './tests/trial-profile.js'; import './src/entry.js'", resolveDir: process.cwd() },
    bundle: true, write: false, loader: { '.glb': 'binary' },
  })
  return outputFiles[0].text
}

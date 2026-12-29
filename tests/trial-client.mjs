import { build } from 'esbuild'
import { fileReferee } from '../tools/build-client.mjs'

export async function trialClient() {
  const { outputFiles } = await build({
    stdin: { contents: "import './tests/trial-profile.js'; import './src/entry.js'", resolveDir: process.cwd() },
    bundle: true, write: false, loader: { '.glb': 'binary' }, plugins:[fileReferee],
  })
  return outputFiles[0].text
}

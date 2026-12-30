import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { previewHost } from './preview-host.mjs'

const legacy = process.argv.includes('--legacy')
const isolated = process.argv.includes('--isolated')
let url = 'http://127.0.0.1:18764/'
async function running() {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500), redirect: 'error' })
    if (!response.ok) return false
    const html = await response.text()
    return html.includes('rally-release') && html.includes('name="rally-desktop-preview"') !== legacy
  } catch {
    return false
  }
}

if (isolated) {
  if (!process.env.RALLY_TEST_STATE) throw Error('缺少测试存档目录')
  url = await previewHost({ state: process.env.RALLY_TEST_STATE })
} else if (!legacy && !(await running())) {
  try {
    url = await previewHost({ port: 18764 })
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
    throw Error('18764 端口已被占用，请先关闭旧的预览窗口，或直接打开项目里的 index.html。')
  }
} else if (legacy && !(await running())) {
  const dir = fileURLToPath(new URL('../.deploy/preview-rank/', import.meta.url))
  mkdirSync(dir, { recursive: true })
  process.env.STATE_DIRECTORY = dir
  process.env.RALLY_ORIGIN = new URL(url).origin
  process.env.RALLY_PORT = new URL(url).port
  process.env.RALLY_ADMIN_KEY = randomBytes(36).toString('base64url')
  await import('../.deploy/guangzhou/rally-cn/rally.cjs')
  if (!(await running())) throw Error('Local RALLY server failed to start')
}
console.log(url)
if (!isolated && process.env.RALLY_OPEN_BROWSER === '1') execFile('explorer.exe', [url])

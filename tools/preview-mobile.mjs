// Started manually on a trusted LAN. Serve only the public game assets, with
// a separate local leaderboard and the same WebSocket protocol as the site.
import { previewHost } from './preview-host.mjs'
import { networkInterfaces } from 'node:os'
import { createInterface } from 'node:readline/promises'

const local = process.argv.includes('--loopback')
const choices = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
  addresses.filter(a => a.family === 'IPv4' && !a.internal && a.cidr &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a => ({ ...a, name })))
if (!local && !choices.length) {
  console.error('未找到局域网 IPv4 地址，请先连接与手机相同的 Wi-Fi。')
  process.exit(1)
}
let index = 0
if (!local && choices.length > 1) {
  choices.forEach(({ name, address }, i) => console.log(i + 1, name, address))
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  index = Number(await prompt.question('请选择与手机同网的网卡编号：')) - 1
  prompt.close()
  if (!choices[index]) process.exit(1)
}
const { address, cidr } = local ? { address: '127.0.0.1', cidr: '127.0.0.1/32' } : choices[index]
const url = await previewHost({
  address, cidr, phone:true, port: local ? 0 : 18765,
  state: local ? process.env.RALLY_TEST_STATE : undefined,
})
console.log('同一局域网的手机浏览器打开下方地址，推荐横屏。')
console.log(url)
console.log('仅供局域网试玩，昵称和成绩保存在这台电脑上。按 Ctrl+C 停止。')

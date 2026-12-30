const styles = document.getElementById('gameStyles')
// A failed request can still leave an empty CSSStyleSheet on the link.
// Reading a variable also works on file: where cssRules may be inaccessible.
const missingStyles = styles && !getComputedStyle(document.documentElement).getPropertyValue('--lime').trim()
const page = missingStyles
  ? Promise.reject(new Error('style.css unavailable'))
  : document.getElementById('comparison')
    ? import('./compare.js')
    : import('./main.js')
page.catch((error) => {
  document.getElementById('bootScreen')?.remove()
  const graphics = /webgl|graphics context/i.test(error?.message ?? '')
  const panel = document.createElement('dialog')
  panel.id = 'startupFailure'
  panel.setAttribute('aria-labelledby', 'startupTitle')
  const title = document.createElement('h1')
  title.id = 'startupTitle'
  title.textContent = missingStyles ? '界面样式没有载入' : graphics ? '球馆画面无法启动' : '游戏未能加载'
  const detail = document.createElement('p')
  detail.textContent = missingStyles
    ? '请检查网络，或完整解压游戏文件夹，确认 style.css 和 index.html 放在一起。'
    : graphics
      ? '需要 WebGL 2。请在系统浏览器中打开游戏，确认硬件加速已开启，关闭占用显存的页面后重试。'
      : '请确认游戏文件已完整解压，或刷新页面重新加载。'
  const button = document.createElement('button')
  button.textContent = '重新加载'
  button.onclick = () => location.reload()
  panel.append(title, detail, button)
  if (missingStyles) {
    // Keep the recovery UI legible without any external stylesheet.
    document.body.replaceChildren()
    document.body.style.background = '#061224'
    panel.style.cssText =
      'background:#0e263e;color:#f2f7ff;border:0;border-top:4px solid #d6ff45;border-radius:7px;padding:22px;max-width:min(360px,73vw);font:16px/1.7 system-ui,sans-serif'
    title.style.cssText = 'font-size:22px;margin:0'
    button.style.cssText =
      'background:#d6ff45;color:#071629;border:0;border-radius:4px;padding:12px 20px;font:bold 16px system-ui;cursor:pointer'
  }
  document.body.append(panel)
  panel.showModal()
  console.error('RALLY startup', error)
})

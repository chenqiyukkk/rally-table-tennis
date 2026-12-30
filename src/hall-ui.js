const mode = match => match.coop != null ? '合作双打' : match.doubles ? '四人双打' : match.rated ? '排位赛' : match.random ? '随机匹配' : '好友约战'
const teamName = (match, team) => match.doubles
  ? match.players[team] + ' / ' + match.players[team + 2]
  : match.players[team]
const seatLabel = seat => (seat < 4 ? '左' : '右') + (seat % 4 + 1)
const local = location.protocol === 'file:'

// Only static artwork and labels go through innerHTML. Player names and
// messages, including replayed history, are always inserted as plain text.
const hallMarkup = `
  <div class="hall-bar">
    <div class="hall-brand"><span>RALLY　/　${local ? 'LOCAL' : 'LOBBY'}</span><h1 id="hallTitle">${local ? '本机大厅' : '游戏大厅'}</h1></div>
    <span id="hallOnline"></span>
    <div class="hall-account"><b id="hallName"></b><button id="hallLogout">退出账号</button></div>
    <button id="hallPlay">联机对战 <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg></button>
    <button id="hallBack" aria-label="返回主菜单" title="返回主菜单" autofocus>×</button>
  </div>
  <div class="hall-columns">
    <section class="hall-live" aria-labelledby="hallLiveTitle">
      <h2 id="hallLiveTitle"><svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3.25"/>
      </svg>正在比赛 <span id="hallCount"></span></h2>
      <div id="hallMatches"></div>
      <div class="hall-empty" id="hallIdle">
        <svg viewBox="0 0 176 101" aria-hidden="true">
          <path d="M45 50v29m73-15v30M158 45v28M23 57v10" stroke="#426284" stroke-width="5"/>
          <path d="M10 50 74 34l92 10-45 24L10 53Z" fill="#12356c" stroke="#3c739d"/>
          <path d="M10 49 74 33l92 10-45 21Z" fill="#184e9b" stroke="#70ace2"/>
          <path d="m46 40 98 12M61 56l59-18" stroke="#b4dbff" stroke-width="1.3"/>
          <path d="m61 56 59-18V25L61 40Z" stroke="#719dca" fill="#0b1d36"/>
          <path d="m61 40 59-15" stroke="#c8e3ff"/>
          <path d="M41 42Q79-25 132 44" stroke="#d2fc47" stroke-dasharray="2 6"/>
          <circle cx="94" cy="11" r="5" fill="#d2fc47" stroke="none"/>
        </svg>
        <b id="hallIdleTitle">正在同步球台…</b><span id="hallIdleTip"></span>
      </div>
    </section>
    <section class="hall-talk" aria-labelledby="hallChatTitle">
      <h2 id="hallChatTitle"><svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 3h16q2 0 2 2v11q0 2-2 2H9l-6 4V5Q3 3 4 3ZM8 9h9m-9 4h5"/>
      </svg>公共聊天 <span>${local ? '仅限本机窗口' : '大厅内所有人可见'}</span></h2>
      <div id="hallChat" role="log" tabindex="0" aria-label="公共聊天记录"></div>
      <div class="hall-empty" id="hallQuiet"><b>还没有消息</b><span>和球友打个招呼吧</span></div>
      <button id="hallNew" hidden>新消息 ↓</button>
      <form id="hallForm">
        <input id="hallText" aria-label="公共聊天消息" placeholder="发消息，最多 100 字" autocomplete="off" enterkeyhint="send" />
        <button id="hallSend" type="submit" disabled>发送</button>
      </form>
    </section>
  </div>
  <div id="hallNotice" role="status"></div>`

const watchMarkup = `
  <div class="watch-strip"><b id="watchFirst"></b><strong id="watchScore"></strong><b id="watchSecond"></b></div>
  <div id="watchStatus"></div>
  <div id="watchPlayers" aria-hidden="true"></div>
  <div class="watch-dock">
    <div id="watchNotice" role="status"></div>
    <div id="seatMap" role="group" aria-label="观众席" hidden>
      <div class="seat-key"><b>选择座位</b><span>从远到近　·　灰色已入座</span></div>
      <div id="seatGrid"></div>
    </div>
    <div class="watch-tools">
      <span id="watchCount"></span>
      <b id="watchView"></b>
      <button id="watchSeats" aria-controls="seatMap" aria-expanded="false"></button>
      <button id="leaveSeat" hidden>离席</button>
      <button id="exitWatch" title="退出观战，返回大厅">回大厅</button>
    </div>
  </div>`

function element(tag, text) {
  const el = document.createElement(tag)
  if (text != null) el.textContent = text
  return el
}
function label(el, value) {
  el.title = el.textContent = value
}

export function createHallUI({ send, close, play, logout }) {
  const dialog = element('dialog')
  dialog.id = 'hallDialog'
  dialog.setAttribute('aria-labelledby', 'hallTitle')
  dialog.innerHTML = hallMarkup
  const panel = element('section')
  panel.id = 'watchPanel'
  panel.hidden = true
  panel.setAttribute('aria-label', '观战')
  panel.innerHTML = watchMarkup
  document.body.append(dialog, panel)
  const $ = id => document.getElementById(id)
  const chat = $('hallChat'), input = $('hallText'), matches = $('hallMatches')
  const seats = $('seatMap'), toggle = $('watchSeats'), tags = $('watchPlayers')
  let profile, watching = null, seat = null, noticeTimer, draft = ''

  // iOS and Android can shrink only the visual viewport for the software
  // keyboard. Keep the message field and the last few messages in sight.
  function fitKeyboard() {
    if (!window.visualViewport || !dialog.open) return
    const { height, offsetTop } = window.visualViewport
    const editing = height < window.innerHeight - 100 &&
      (document.activeElement === input || dialog.classList.contains('hall-typing'))
    dialog.classList.toggle('hall-typing', editing)
    if (editing) {
      dialog.style.setProperty('--keyboard-height', height + 'px')
      dialog.style.setProperty('--keyboard-top', offsetTop + 'px')
    }
  }
  window.visualViewport?.addEventListener('resize', fitKeyboard)
  window.visualViewport?.addEventListener('scroll', fitKeyboard)
  input.onfocus = fitKeyboard

  function notify(text = '') {
    clearTimeout(noticeTimer)
    const el = $(watching ? 'watchNotice' : 'hallNotice')
    el.textContent = text
    if (text) noticeTimer = setTimeout(() => { el.textContent = '' }, 4500)
  }
  function renderMatches(rows) {
    $('hallCount').textContent = rows.length + ' 场'
    $('hallIdle').hidden = !!rows.length
    $('hallIdleTitle').textContent = '还没有开打的对局'
    $('hallIdleTip').textContent = local ? '其他窗口开始联机比赛后会显示在这里' : '比赛开始后会自动出现在这里'
    // Preserve scroll, focus and click targets when only the score changes.
    const existing = new Map([...matches.children].map(el => [el.dataset.watch, el]))
    for (const row of rows) {
      let item = existing.get(row.id)
      existing.delete(row.id)
      if (!item) {
        item = element('button')
        item.dataset.watch = row.id
        item.innerHTML = `<span class="hall-type"></span><span class="hall-viewers"></span>
          <b></b><strong></strong><b></b><strong></strong>
          <span class="hall-enter">观战 <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span>`
        item.onclick = () => send('watch', row.id)
        item.querySelectorAll('b').forEach((el, i) => label(el, teamName(row, i)))
        matches.append(item)
      }
      item.querySelector('.hall-type').textContent = mode(row) + (row.paused ? ' · 暂停' : '')
      item.querySelector('.hall-viewers').textContent = row.viewers + ' 人观战'
      item.querySelectorAll('strong').forEach((el, i) => { el.textContent = row.score[i] })
    }
    for (const item of existing.values()) item.remove()
  }

  function bottom() {
    chat.scrollTop = chat.scrollHeight
    $('hallNew').hidden = true
  }
  const atBottom = () => chat.scrollHeight - chat.clientHeight - chat.scrollTop < 32
  chat.onscroll = () => { if (atBottom()) $('hallNew').hidden = true }
  $('hallNew').onclick = bottom
  function appendMessage({ name, text, at }) {
    const mine = name === profile.name
    const row = element('div')
    const avatar = element('span', String.fromCodePoint(name.codePointAt(0)))
    avatar.style.setProperty('--hue', name.codePointAt(0) % 360)
    if (mine) row.className = 'hall-mine'
    row.append(avatar, element('b', name), element('time', new Date(at).toTimeString().slice(0, 5)), element('p', text))
    chat.append(row)
    while (chat.childElementCount > 100) chat.firstElementChild.remove()
    $('hallQuiet').hidden = true
  }
  input.oninput = () => { $('hallSend').disabled = !input.value.trim() }
  $('hallForm').onsubmit = e => {
    e.preventDefault()
    const text = input.value.trim()
    if (!text) return
    if ([...text].length > 100) return notify('每条消息最多 100 字。')
    draft = text
    input.value = ''
    input.oninput()
    input.focus()
    send('chat', text)
  }

  function seatPicker(open) {
    seats.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    toggle.textContent = open ? '收起' : seat == null ? '选座入座' : '换座'
  }
  toggle.onclick = () => seatPicker(seats.hidden)
  $('leaveSeat').onclick = () => send('seat', null)
  $('exitWatch').onclick = () => send('unwatch')
  const chairs = Array.from({ length: 8 }, (_, i) => {
    const button = element('button')
    button.dataset.seat = i
    button.onclick = () => send('seat', i)
    $('seatGrid').append(button)
    return button
  })
  function audience(names, viewers) {
    const next = names.indexOf(profile.name)
    const old = seat
    seat = next < 0 ? null : next
    $('watchCount').textContent = viewers + ' 人观战'
    $('watchView').textContent = seat == null ? '全景' : seatLabel(seat) + ' 座'
    $('leaveSeat').hidden = seat == null
    chairs.forEach((el, i) => {
      const name = names[i]
      el.disabled = !!name
      el.setAttribute('aria-pressed', String(i === seat))
      el.textContent = seatLabel(i) + (name ? i === seat ? ' · 我' : ' · 满' : '')
      el.title = seatLabel(i) + ' 座' + (name ? ' · ' + name : ' · 点击入座')
      el.setAttribute('aria-label', el.title)
    })
    if (old !== seat) toggle.focus({ preventScroll: true })
    seatPicker(old === seat && !seats.hidden)
  }
  window.addEventListener('keydown', e => {
    if (!watching || e.key !== 'Escape' || e.repeat) return
    e.preventDefault()
    if (seats.hidden) send('unwatch')
    else seatPicker(false)
  })
  function score(game) {
    if (!watching) return
    const value = game.score.join(' ∶ ')
    const serving = (game.phase === 'ready' || game.phase === 'toss') && !game.timeout && !game.review
    let status = game.timeout ? '暂停中' : game.review ? '鹰眼回放' : game.phase === 'over' ? '比赛结束'
      : game.phase === 'play' ? mode(watching) + ' · 第 ' + game.rally + ' 拍' : mode(watching)
    if (game.doubles && (serving || (game.phase === 'play' && !game.timeout && !game.review)))
      status += ' · ' + watching.players[game.doubles.active] + (serving ? ' 发球' : ' 接球')
    const team = game.doubles ? game.doubles.server % 2 : game.server === 1 ? 0 : 1
    $('watchFirst').classList.toggle('serving', serving && team === 0)
    $('watchSecond').classList.toggle('serving', serving && team === 1)
    tags.hidden = !(game.phase === 'ready' && !game.review && !game.timeout)
    if ($('watchScore').textContent !== value) $('watchScore').textContent = value
    if ($('watchStatus').textContent !== status) $('watchStatus').textContent = status
  }
  function stopWatching() {
    notify()
    panel.hidden = true
    document.body.classList.remove('watching')
    watching = seat = null
    seatPicker(false)
  }
  function update(data) {
    if (!profile) return
    if (data.watching) {
      dialog.close()
      notify()
      watching = data.watching
      document.body.classList.add('watching')
      panel.hidden = false
      label($('watchFirst'), teamName(watching, 0))
      label($('watchSecond'), teamName(watching, 1))
      tags.replaceChildren(...watching.players.map(name => element('span', name)))
      score({ score: watching.score, timeout: watching.paused })
      audience(Array(8).fill(null), watching.viewers)
      toggle.focus({ preventScroll: true })
    }
    if (data.audience && watching?.id === data.audience.id) audience(data.audience.seats, data.audience.viewers)
    if ('watchEnded' in data && watching) {
      stopWatching()
      dialog.showModal()
      notify(data.watchEnded)
    }
    if (data.hall) {
      const { online, matches, history } = data.hall
      $('hallOnline').textContent = online + ' 人在线'
      renderMatches(matches)
      if (history) {
        chat.replaceChildren()
        $('hallQuiet').hidden = !!history.length
        history.forEach(appendMessage)
        bottom()
      }
    }
    if (data.chat) {
      const follow = atBottom() || data.chat.name === profile.name
      if (data.chat.name === profile.name && data.chat.text === draft.replace(/\s+/gu, ' ')) draft = ''
      appendMessage(data.chat)
      if (follow) bottom()
      else $('hallNew').hidden = false
    }
    if (data.hallError) {
      if (draft && !input.value) {
        input.value = draft
        input.oninput()
      }
      draft = ''
      notify(data.hallError)
    }
  }
  function hide() {
    stopWatching()
    dialog.close()
    notify()
    profile = null
    matches.replaceChildren()
    chat.replaceChildren()
    input.value = draft = ''
    dialog.classList.remove('hall-typing')
    input.oninput()
    $('hallNew').hidden = true
    $('hallQuiet').hidden = $('hallIdle').hidden = false
  }
  function open(me) {
    profile = me
    label($('hallName'), me.name)
    $('hallOnline').textContent = $('hallCount').textContent = $('hallIdleTip').textContent = ''
    $('hallIdleTitle').textContent = '正在同步球台…'
    if (!dialog.open) dialog.showModal()
  }
  $('hallPlay').onclick = play
  $('hallLogout').onclick = logout
  $('hallBack').onclick = close
  dialog.oncancel = e => { e.preventDefault(); close() }
  return {
    open, hide, update, score,
    get active() { return !!profile },
    get watching() { return watching },
    get seat() { return seat },
  }
}

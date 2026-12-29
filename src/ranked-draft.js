import { athletes, playableId } from './characters.js'

const $ = (id) => document.getElementById(id)
const roster = Object.values(athletes).filter((p) => playableId(p.id) === p.id)

export function setupRankedDraft(send) {
  let selected, draft, pending, until, order
  const confirm = $('bpConfirm')
  const grid = $('bpGrid')
  const clock = document.createElement('div')
  clock.className = 'bp-clock'
  clock.innerHTML = '<b></b><small>秒后自动选择</small>'

  const cards = new Map(
    roster.map((p) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.bpId = p.id
      button.style.setProperty('--player', p.color)
      const portrait = document.createElement('img')
      portrait.alt = ''
      portrait.src = 'assets/' + p.id + '.webp'
      const name = document.createElement('b')
      name.textContent = p.name
      const badge = document.createElement('span')
      button.append(portrait, name, badge)
      button.onclick = () => {
        if (pending || !draft?.mine) return
        if (order && selected && selected !== p) {
          const i = order.indexOf(selected.id),
            j = order.indexOf(p.id)
          order[i] = p.id
          order[j] = selected.id
          selected = null
          layout()
          button.focus({ preventScroll: true })
          send('arrange', order)
        } else selected = selected === p ? null : p
        paint()
      }
      return [p.id, { button, badge, p }]
    }),
  )

  function layout() {
    const ids = order ?? [...cards.keys()]
    grid.replaceChildren(...ids.map((id) => cards.get(id).button), clock)
    grid.style.setProperty('--slots', ids.length + 1)
    grid.setAttribute('aria-label', order ? '我方出场顺序' : '禁选角色')
    $('bpOpposition').hidden = !order
    if (order)
      $('bpOpposition').textContent = '对手已选　' + draft.picks[1].map((id) => athletes[id].name).join(' · ')
  }
  function tick() {
    const left = Math.max(0, Math.ceil((until - performance.now()) / 1000))
    clock.firstChild.textContent = left
    clock.classList.toggle('urgent', left <= 5)
  }
  function markFor(id) {
    const { bans, picks } = draft
    if (order) return '第 ' + (order.indexOf(id) + 1) + ' 局'
    if (bans.includes(id)) return bans[0] === bans[1] ? '双方禁用' : bans[0] === id ? '我方禁用' : '对手禁用'
    if (picks[0].includes(id)) return picks[1].includes(id) ? '双方已选' : '我方已选'
    if (picks[1].includes(id)) return draft.crossPick && draft.mine ? '可复选' : '对手已选'
    return ''
  }
  function paint() {
    const { stage, mine, picks, size, rivalReady } = draft
    const picking = stage === 'pick'
    $('bpDraft').dataset.stage = stage
    for (const { button, badge, p } of cards.values()) {
      if (order && !order.includes(p.id)) continue
      const mark = markFor(p.id)
      badge.textContent = mark
      button.dataset.state = mark
      button.disabled = !mine || pending || (picking && !draft.available.includes(p.id))
      button.setAttribute('aria-pressed', String(p === selected))
      button.title = p.name + ' · ' + (mark || p.style)
    }
    const count = (seat) => (picking ? '  ' + picks[seat].length + '/' + size : '')
    $('bpMe').textContent = '我方 · ' + draft.myName + count(0)
    $('bpRival').textContent = draft.rivalName + count(1) + ' · 对手'
    $('bpScore').textContent = picking ? '第 ' + (Math.floor(draft.turn / 2) + 1) + ' 轮' : 'VS'
    clock.lastChild.textContent = order ? '秒后锁定顺序' : '秒后自动选择'
    let title, info, label
    if (order) {
      title = !mine
        ? '出场顺序已锁定'
        : selected
          ? '选择与' + selected.name + '交换的角色'
          : '调整我方出场顺序'
      info = rivalReady ? '对手已排好阵容。' : '倒计时结束时锁定当前顺序。'
      label = '锁定顺序'
    } else if (picking) {
      title = mine ? '轮到我方选人' : '等待对手选人'
      info = draft.crossPick
        ? '可选对手已选角色，禁用和己方已选仍不可选。'
        : '每方选 ' + size + ' 人，选齐后各自排阵。'
      label = '确认选人'
    } else {
      title = !mine ? '已锁定，等待对手' : '请选择禁用角色'
      info = '双方确认后同时公开禁用结果。'
      label = '确认禁用'
    }
    if (!order && selected && mine) {
      title += ' · ' + selected.name
      info = selected.style
    }
    $('bpTurn').textContent = title
    $('bpInfo').textContent = info
    confirm.textContent = pending ? '提交中…' : mine ? label : picking ? '对手回合' : '已锁定 ✓'
    confirm.disabled = !mine || pending || (!order && !selected)
  }
  confirm.onclick = () => {
    if (confirm.disabled) return
    pending = true
    paint()
    // Submit the visible selection in one packet, independent of any earlier change.
    send(draft.stage, order ?? selected.id)
  }
  function update(bp) {
    // A rival's lock acknowledgement can cross our last private swap in flight.
    const rivalLocked = bp.stage === 'order' && bp.mine && bp.rivalReady && !draft.rivalReady
    if (bp.stage === 'order' && !bp.mine) {
      order = bp.order.slice()
      layout()
    }
    draft = { ...bp, myName: draft.myName, rivalName: draft.rivalName }
    if (!rivalLocked) {
      selected = null
      pending = false
    }
    until = performance.now() + bp.seconds * 1000
    tick()
    paint()
  }
  return {
    update,
    open(pair) {
      draft = { ...pair.bp, myName: pair.me.name, rivalName: pair.rival.name }
      order = pair.bp.order?.slice()
      layout()
      update(pair.bp)
      grid.querySelector('button:enabled')?.focus({ preventScroll: true })
      return setInterval(tick, 250)
    },
    retry() {
      pending = false
      paint()
    },
  }
}

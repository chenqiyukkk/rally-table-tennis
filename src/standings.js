const $ = id => document.getElementById(id)

export function setupStandings(profile, load) {
  const dialog = $('standings')
  const rows = $('standingsRows')
  const scroll = dialog.querySelector('.standings-scroll')
  let page = 1, request = 0
  async function show(target) {
    const me = profile()
    if (!me) return
    const id = ++request
    if (!dialog.open) dialog.showModal()
    $('myRating').textContent = me.rating ?? 1500
    $('myRank').textContent = '—'
    $('standingsStatus').textContent = '正在读取排名…'
    $('standingsPage').textContent = '—'
    for (const button of ['prevStandings', 'nextStandings', 'locateRank', 'refreshStandings'])
      $(button).disabled = true
    rows.replaceChildren()
    try {
      const board = await load(target, me.name)
      if (id !== request) return
      page = board.page
      $('myRank').textContent = board.mine ? '#' + board.mine : '未上榜'
      $('locateRank').disabled = !board.mine
      $('prevStandings').disabled = page <= 1
      $('nextStandings').disabled = page >= board.pages
      $('standingsPage').textContent = page + ' / ' + board.pages
      $('standingsStatus').textContent = board.total
        ? board.total + ' 位球员 · 同分时胜场多者在前'
        : '暂无排名，完成第一场排位即可上榜。'
      for (const player of board.rows) {
        const row = rows.insertRow()
        if (player.rank === board.mine) row.setAttribute('aria-current', 'true')
        const rank = document.createElement('b')
        rank.textContent = player.rank
        if (player.rank <= 3) rank.dataset.place = player.rank
        row.insertCell().append(rank)
        row.insertCell().textContent = player.name
        row.insertCell().textContent = player.wins + ' · ' + player.losses
        row.insertCell().textContent = player.rating
      }
      scroll.scrollTop = 0
      if (target === 'me') rows.querySelector('[aria-current]')?.scrollIntoView({block:'center'})
    } catch {
      if (id === request) $('standingsStatus').textContent = '暂时无法读取积分榜，请刷新重试。'
    } finally {
      if (id === request) $('refreshStandings').disabled = false
    }
  }
  $('pvpBoard').onclick = $('resultBoard').onclick = () => show(1)
  $('closeStandings').onclick = () => dialog.close()
  $('refreshStandings').onclick = () => show(page)
  $('prevStandings').onclick = () => show(page - 1)
  $('nextStandings').onclick = () => show(page + 1)
  $('locateRank').onclick = () => show('me')
  dialog.onclose = () => { request++ }
}

import { endgames, completedEndgames } from './endgame.js'
import { levelNames } from './difficulty.js'
import { Series } from './series.js'

export function nextEndgame(g) {
  return g.winner === 1 ? endgames[endgames.indexOf(g.endgame) + 1] : null
}

export function setupEndgames(start) {
  const list = document.getElementById('endgameList')
  const progress = document.getElementById('endgameProgress')
  const series = new Series(1)
  let current
  const buttons = endgames.map(({ id, score, label }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.endgame = id
    const title = document.createElement('span')
    title.textContent = label
    const value = document.createElement('b')
    value.textContent = score.join(':')
    const note = document.createElement('small')
    note.textContent = series.serverAt(score) === 1 ? '先发' : '接发'
    button.append(title, value, note)
    button.onclick = () => start(id, current)
    list.append(button)
    return button
  })
  return (level) => {
    current = level
    const done = completedEndgames(level)
    progress.textContent = levelNames[level] + ' · 已过 ' + done.length + ' / ' + endgames.length
    for (const button of buttons) {
      const completed = done.includes(button.dataset.endgame)
      button.dataset.cleared = String(completed)
      button.setAttribute(
        'aria-label',
        [...Array.from(button.children, (c) => c.textContent), completed ? '已通关' : '未通关'].join('，'),
      )
    }
  }
}

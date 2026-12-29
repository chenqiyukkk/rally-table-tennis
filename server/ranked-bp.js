import { athletes, playableId } from '../src/characters.js'
import { Series } from '../src/series.js'

const pool = Object.keys(athletes).filter((id) => playableId(id) === id)
const orient = (values, seat) => [values[seat], values[1 - seat]]

// Public pick history never doubles as a player's private running order.
export class RankedBP {
  constructor(bestOf, firstPick, randomInt) {
    this.series = new Series(bestOf)
    this.size = bestOf
    this.randomInt = randomInt
    this.next = firstPick
    this.turn = 0
    this.bans = [null, null]
    this.picks = [[], []]
    this.orders = [null, null]
    this.confirmed = [false, false]
    this.spent = [0, 0]
    this.started = false
    this.stage = 'ban'
    this.seconds = 20
  }
  get crossPick() {
    return this.size === 5 && this.turn >= 8
  }
  available(seat = this.next) {
    if (this.stage === 'ban') return pool.slice()
    return pool.filter(
      (id) =>
        !this.bans.includes(id) &&
        !this.picks[seat].includes(id) &&
        (this.crossPick || !this.picks[1 - seat].includes(id)),
    )
  }
  waiting(seat) {
    if (this.stage === 'ban') return !this.bans[seat]
    if (this.stage === 'pick') return this.next === seat
    if (this.stage === 'order') return !this.confirmed[seat]
    return false
  }
  fallback(seat) {
    if (this.stage === 'order') return this.orders[seat]
    const ids = this.available(seat)
    return ids[this.randomInt(ids.length)]
  }
  initialOrder(team) {
    const ids = team.slice()
    for (let end = ids.length - 1; end > 0; end--) {
      const i = this.randomInt(end + 1)
      const tmp = ids[end]
      ids[end] = ids[i]
      ids[i] = tmp
    }
    return ids
  }
  arrange(seat, ids) {
    if (
      this.stage !== 'order' ||
      this.confirmed[seat] ||
      !Array.isArray(ids) ||
      ids.length !== this.size ||
      new Set(ids).size !== this.size ||
      !ids.every((id) => this.picks[seat].includes(id))
    )
      return false
    this.orders[seat] = ids.slice()
    return true
  }
  choose(seat, stage, value, turn) {
    if (this.stage !== stage || !this.waiting(seat)) return false
    if (stage === 'order') {
      if (!this.arrange(seat, value)) return false
      this.confirmed[seat] = true
      if (this.confirmed.every(Boolean)) this.stage = 'equipment'
    } else {
      if (!this.available(seat).includes(value)) return false
      if (stage === 'ban') {
        this.bans[seat] = value
        if (this.bans.every(Boolean)) this.stage = 'pick'
      } else {
        if (turn !== this.turn) return false
        this.picks[seat].push(value)
        this.next = 1 - seat
        if (++this.turn === 2 * this.size) {
          this.stage = 'order'
          this.orders = this.picks.map((team) => this.initialOrder(team))
        }
      }
    }
    if (stage !== this.stage || stage === 'pick')
      this.seconds = ['order', 'equipment'].includes(this.stage) ? 45 : 20
    return true
  }
  lineup() {
    return this.orders.map((team) => team[this.series.scores.length])
  }
  startGame(game) {
    this.started = true
    this.stage = 'playing'
    // Changing the opponent changes the allowance, never the player's prior spend.
    this.remaining = game.games.map((g, i) => Math.max(0, g.credits[0] - this.spent[i]))
    game.games.forEach((g, i) => {
      g.credits = orient(this.remaining, i)
    })
  }
  record(game) {
    if (!this.series.record(game.score)) return
    game.games.forEach((g, i) => {
      this.spent[i] += this.remaining[i] - g.credits[0]
    })
  }
  summary(seat) {
    const { bestOf, target, wins, scores, finished } = this.series
    return { bestOf, target, wins: orient(wins, seat), scores: scores.map((s) => orient(s, seat)), finished }
  }
  draft(seat) {
    const view = { ...this.summary(seat), stage: this.stage, seconds: this.seconds, mine: this.waiting(seat) }
    if (this.stage === 'equipment') return { ...view, selected: this.lineup()[seat] }
    view.size = this.size
    view.bans = [this.bans[seat], this.stage === 'ban' ? null : this.bans[1 - seat]]
    view.picks = orient(this.picks, seat).map((team) => team.slice())
    view.turn = this.turn
    if (this.stage === 'pick') {
      view.available = this.available(seat)
      view.crossPick = this.crossPick
    }
    if (this.stage === 'order') {
      view.order = this.orders[seat].slice()
      view.rivalReady = this.confirmed[1 - seat]
    }
    return view
  }
}

// Only completed games enter the series. The opener alternates regardless
// of the previous score or who served the last rally in deuce.
export class Series {
  constructor(bestOf = 1) {
    this.bestOf = [1, 3, 5, 7].includes(bestOf) ? bestOf : 1
    this.target = (this.bestOf + 1) / 2
    this.wins = [0, 0]
    this.scores = []
  }
  get opener() {
    return this.scores.length % 2 ? -1 : 1
  }
  serverAt([me, them]) {
    const total = me + them
    const turns = total >= 20 ? total : Math.floor(total / 2)
    return this.opener * (turns % 2 ? -1 : 1)
  }
  get finished() {
    return Math.max(...this.wins) >= this.target
  }
  record(score) {
    if (this.finished || Math.max(...score) < 11 || Math.abs(score[0] - score[1]) < 2) return false
    this.scores.push([...score])
    this.wins[score[0] > score[1] ? 0 : 1]++
    return true
  }
}

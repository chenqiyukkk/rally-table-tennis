import { grow, initialBuild, restoreBuild } from './career-growth.js'
import { ADVANCED_LEVEL } from './difficulty.js'

// The bracket only knows draw slots and scores. Court characters never affect
// the draw, qualification, simulator or the season reports.
export const leagues = ['地区挑战赛', '城市联赛', '省级公开赛', '全国锦标赛', '国际巡回赛', '世界总决赛']
const clubs = [
  '南港',
  '北辰',
  '临江',
  '东湖',
  '青屿',
  '西岭',
  '星沙',
  '鹭湾',
  '云川',
  '新桥',
  '平湖',
  '海棠',
  '松山',
  '长洲',
  '江城',
  '青浦',
  '白鹭',
  '银杉',
  '朝阳',
  '远帆',
]
const roster = ['ma', 'fan', 'captain', 'waixie', 'heart', 'xiaozhan', 'gibbon', 'liuge']
const rubbers = ['inverted', 'inverted', 'short', 'medium', 'long']
const groupOf = (id) => Math.floor(id / 6)
export const groupName = (id) => (groupOf(id) ? 'B' : 'A')
const fixture = (week, a, b, title, place = 0) => ({ week, a, b, title, place, scores: null })
const plays = (m, id) => m.a === id || m.b === id
export const other = (m, id) => (m.a === id ? m.b : m.a)
export const myMatches = (s) => s.matches.filter((m) => plays(m, s.me))
export const currentMatch = (s) => myMatches(s).find((m) => !m.scores && m.week === s.week)
export const matchId = (s) =>
  [s.seed, s.season, s.week, s.qualifiers.length, currentMatch(s)?.kind ?? 'league'].join('-')
export const scoreline = (scores) => {
  const a = scores.filter(([p, q]) => p > q).length
  return [a, scores.length - a]
}
export function winner(m) {
  const [a, b] = scoreline(m.scores)
  return a > b ? m.a : m.b
}
const loser = (m) => other(m, winner(m))
export const myScores = (s, m) => (m.a === s.me ? m.scores : m.scores.map(([a, b]) => [b, a]))
export const seasonRecord = (s) => {
  const played = myMatches(s).filter((m) => m.scores && m.kind !== 'practice')
  const wins = played.filter((m) => winner(m) === s.me).length
  return [wins, played.length - wins]
}

// Only completed games (including deuce) can be saved. Reject additional games
// after a deciding win so a repeated result event cannot consume another week.
export function validScores(scores, complete) {
  if (!Array.isArray(scores) || !scores.length || scores.length > 3) return false
  const wins = [0, 0]
  for (const row of scores) {
    if (!Array.isArray(row) || row.length !== 2 || !row.every((n) => Number.isSafeInteger(n) && n >= 0))
      return false
    const [a, b] = row
    if (wins.includes(2) || Math.max(a, b) !== Math.max(11, Math.min(a, b) + 2)) return false
    wins[a > b ? 0 : 1]++
  }
  return wins.includes(2) === complete
}

// The local generator is independent of match physics. Reloading or taking
// longer over a point never changes the results on other courts.
function random(s) {
  s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0
  return s.rng / 4294967296
}
function shuffled(s, values) {
  const copy = [...values]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
function draw(s) {
  s.week = 1
  // Seeded entries always go into opposite groups, never a better tie-break slot.
  const pool = shuffled(
    s,
    Array.from({ length: 12 }, (_, i) => i),
  )
  if (s.seeded) {
    const partner = pool.find((id) => groupOf(id) !== groupOf(s.me))
    s.players[s.me].seeded = s.players[partner].seeded = true
  } else {
    for (const g of [0, 1]) s.players[pool.find((id) => groupOf(id) === g && id !== s.me)].seeded = true
  }
  for (const offset of [0, 6]) {
    const order = shuffled(
      s,
      [0, 1, 2, 3, 4, 5].map((i) => i + offset),
    )
    for (let w = 1; w <= 5; w++) {
      for (let i = 0; i < 3; i++)
        s.matches.push(fixture(w, order[i], order[5 - i], '小组赛 · 第 ' + w + ' 轮'))
      order.splice(1, 0, order.pop())
    }
  }
  s.matches.sort((a, b) => a.week - b.week)
}
export function nextEntry(s) {
  const { tier, rank } = s
  const top = leagues.length - 1
  if (!rank) throw Error('赛季尚未结束')
  if (rank <= 2 || (tier === top && rank <= 4))
    return { tier: Math.min(top, tier + 1), rounds: 0, seeded: rank === 1 }
  if (rank <= 4) return { tier: tier + 1, rounds: rank - 2, seeded: false }
  if (rank <= 8 || tier === 0) return { tier, rounds: 0, seeded: rank <= 6 }
  return { tier, rounds: rank <= 10 ? 1 : 2, seeded: false }
}
export function entryName({ tier, rounds, seeded }) {
  return (
    leagues[tier] +
    ' · ' +
    (rounds ? (rounds === 1 ? '资格赛末轮' : '资格赛首轮') : seeded ? '种子席位' : '正赛')
  )
}
function addQualifier(s) {
  if (s.opening) {
    const selection = s.qualifiers.length > 0
    s.matches.push({
      ...fixture(0, s.me, selection ? 13 : 12, selection ? '出征选拔赛' : '队内训练赛'),
      kind: selection ? 'selection' : 'training',
    })
    return
  }
  s.matches.push(fixture(0, s.me, 12 + s.qualifiers.length, s.remaining === 1 ? '资格赛末轮' : '资格赛首轮'))
}

// Use a separate slot for the practice squad. Its appearance and playing
// style must never consume a draw or simulation random number.
export function togglePractice(s) {
  if (s.week !== 6 || s.checkpoint) return false
  const match = currentMatch(s)
  if (match) {
    if (match.kind !== 'practice') return false
    s.matches.splice(s.matches.indexOf(match), 1)
    s.players.pop()
  } else {
    const slot = s.players.push({ ...s.players[13], name: '陪练组' }) - 1
    s.matches.push({ ...fixture(6, s.me, slot, '队内训练赛'), kind: 'practice' })
  }
  return true
}

export function newSeason(previous = null, seed = Math.floor(Math.random() * 4294967296)) {
  const s = drawSeason(previous ? [...previous.history, summary(previous)] : [], seed, !previous)
  if (previous)
    s.build = { ...previous.build, ratings: [...previous.build.ratings], floor: [...previous.build.floor] }
  return s
}
function drawSeason(history, seed, opening) {
  const entry = history.length ? nextEntry(history.at(-1)) : { tier: 1, rounds: 0, seeded: false }
  const s = {
    schema: 3,
    opening,
    seed,
    rng: seed,
    season: history.length + 1,
    tier: entry.tier,
    seeded: entry.seeded,
    level: ADVANCED_LEVEL,
    build: initialBuild(history),
    week: 0,
    remaining: entry.rounds,
    qualifiers: [],
    matches: [],
    rank: null,
    checkpoint: null,
    history,
    report: history.length
      ? '上季' +
        leagues[history.at(-1).tier] +
        '第 ' +
        history.at(-1).rank +
        ' 名，本季' +
        (entry.seeded ? '以种子身份出战。' : '进入' + leagues[entry.tier] + '正赛。')
      : '城市联赛揭幕，12 支队伍争夺两个直通省级公开赛的名额。',
  }
  s.me = Math.floor(random(s) * 12)
  const names = shuffled(s, clubs)
  const kits = [...shuffled(s, roster), ...shuffled(s, roster)]
  s.players = kits.slice(0, 14).map((id, i) => ({
    name: i === s.me ? '我方' : names[i],
    id,
    strength: random(s),
    rubber: rubbers[Math.floor(random(s) * rubbers.length)],
  }))
  if (opening) {
    s.players[12].name = '蓝队'
    s.players[13].name = '红队'
    addQualifier(s)
    s.report = '季前集训开始。两场比赛决定首季去向和种子资格。'
  } else if (s.remaining) {
    addQualifier(s)
    s.report =
      '赛季开幕前还需赢下 ' + s.remaining + ' 场资格赛。失利将转入' + leagues[s.tier - 1] + '，赛季继续。'
  } else draw(s)
  return s
}
export function summary(s) {
  const [wins, losses] = seasonRecord(s)
  const practice = s.matches.find((m) => m.kind === 'practice')
  return {
    season: s.season,
    tier: s.tier,
    rank: s.rank,
    wins,
    losses,
    qualifiers: s.qualifiers.map((m) => winner(m) === s.me),
    ...(practice && { practice: winner(practice) === s.me }),
  }
}
function collect(ids, games) {
  const rows = new Map(ids.map((id) => [id, { id, w: 0, l: 0, sets: 0, points: 0 }]))
  for (const m of games) {
    const a = rows.get(m.a),
      b = rows.get(m.b)
    if (!m.scores || !a || !b) continue
    rows.get(winner(m)).w++
    rows.get(loser(m)).l++
    for (const [p, q] of m.scores) {
      a.points += p - q
      b.points += q - p
      a.sets += Math.sign(p - q)
      b.sets += Math.sign(q - p)
    }
  }
  return [...rows.values()]
}
export function standings(s, group = groupOf(s.me)) {
  const games = s.matches.filter((m) => m.week >= 1 && m.week <= 5 && m.scores && groupOf(m.a) === group)
  const rows = collect(
    Array.from({ length: 6 }, (_, i) => group * 6 + i),
    games,
  )
  for (const w of new Set(rows.map((row) => row.w))) {
    const tied = rows.filter((row) => row.w === w)
    const mini = collect(
      tied.map((row) => row.id),
      games,
    )
    tied.forEach((row, i) => {
      row.mini = mini[i]
    })
  }
  return rows.sort(
    (a, b) =>
      b.w - a.w ||
      b.mini.w - a.mini.w ||
      b.mini.sets - a.mini.sets ||
      b.mini.points - a.mini.points ||
      b.sets - a.sets ||
      b.points - a.points ||
      a.id - b.id,
  )
}
export const groupPosition = (s) => standings(s).findIndex((row) => row.id === s.me) + 1

// Consider all last-round W/L combinations. Bound uncertain tie-breaks on
// head-to-head wins, rather than claiming qualification on an unknown margin.
export function runIn(s) {
  const rows = standings(s)
  const pending = s.matches.filter((m) => m.week === 5 && groupOf(m.a) === groupOf(s.me))
  const ranges = [
    { best: 6, worst: 1 },
    { best: 6, worst: 1 },
  ]
  for (let mask = 0; mask < 8; mask++) {
    const projected = {
      ...s,
      matches: s.matches.map((m) => {
        const i = pending.indexOf(m)
        return i < 0
          ? m
          : {
              ...m,
              scores:
                mask & (1 << i)
                  ? [
                      [11, 0],
                      [11, 0],
                    ]
                  : [
                      [0, 11],
                      [0, 11],
                    ],
            }
      }),
    }
    const table = standings(projected)
    const mine = table.find((row) => row.id === s.me)
    const won = mine.w > rows.find((row) => row.id === s.me).w
    const diff = (row) => row.w - mine.w || row.mini.w - mine.mini.w
    const range = ranges[+won]
    range.best = Math.min(range.best, 1 + table.filter((r) => diff(r) > 0).length)
    range.worst = Math.max(range.worst, 6 - table.filter((r) => diff(r) < 0).length)
  }
  return ranges
}
function semiDraw(s) {
  const [a, b] = [standings(s, 0), standings(s, 1)]
  const extra = s.matches.filter((m) => m.week === 6 && m.kind !== 'practice')
  const pools = [
    [a[0].id, winner(extra[0]), b[0].id, winner(extra[1])],
    [a[3].id, loser(extra[1]), b[3].id, loser(extra[0])],
    [a[4].id, b[5].id, b[4].id, a[5].id],
  ]
  pools.forEach((ids, i) => {
    const place = i * 4 + 1
    const title = i === 0 ? '半决赛' : '第 ' + place + '–' + (place + 3) + ' 名排位赛'
    for (const j of [0, 2]) s.matches.push(fixture(7, ids[j], ids[j + 1], title, place))
  })
}
function schedule(s) {
  if (s.week === 6) {
    const [a, b] = [standings(s, 0), standings(s, 1)]
    s.matches.push(fixture(6, a[1].id, b[2].id, '交叉附加赛'), fixture(6, b[1].id, a[2].id, '交叉附加赛'))
  }
  if (s.week === 7) semiDraw(s)
  if (s.week === 8) {
    const semis = s.matches.filter((m) => m.week === 7)
    for (let i = 0; i < semis.length; i += 2) {
      const a = semis[i],
        b = semis[i + 1]
      const place = a.place
      s.matches.push(
        fixture(8, winner(a), winner(b), place === 1 ? '冠军决赛' : '第 ' + place + ' 名争夺战', place),
        fixture(8, loser(a), loser(b), place === 1 ? '季军赛' : '第 ' + (place + 2) + ' 名争夺战', place + 2),
      )
    }
  }
}
function simulate(s, m) {
  const chance = 0.5 + 0.32 * (s.players[m.a].strength - s.players[m.b].strength)
  const scores = []
  do {
    const low = Math.floor(random(s) * 8) + 3
    const high = Math.max(11, low + 2)
    scores.push(random(s) < chance ? [high, low] : [low, high])
  } while (!scoreline(scores).includes(2))
  return scores
}
export function outlook(s) {
  const kind = currentMatch(s)?.kind
  if (kind === 'training') return '季前两场都赢，就能拿到城市联赛的种子席位。'
  if (kind === 'selection')
    return (
      '赢球进入城市联赛' +
      (winner(s.qualifiers[0]) === s.me ? '，并获得种子席位' : '') +
      '。失利则从地区挑战赛起步。'
    )
  if (kind === 'practice') return '利用轮空周加练一次。正常获得成长点，不计入正赛战绩。'
  if (!s.week) return '还需 ' + s.remaining + ' 胜进入正赛，失利转入' + leagues[s.tier - 1] + '。'
  if (s.week === 5) {
    const [loss, win] = runIn(s)
    if (Math.max(loss.worst, win.worst) === 1) return '已锁定小组第一，附加赛轮空。'
    if (Math.max(loss.worst, win.worst) <= 3)
      return Math.min(loss.best, win.best) > 1
        ? '已锁定附加赛席位。第二名将对阵另一组第三名。'
        : '已确保小组前三，争取第一直通四强。'
    if (Math.min(loss.best, win.best) > 3) return '已无缘前三，争取更高排位。'
    if (win.worst === 1) return '末轮取胜即可锁定小组第一。'
    if (win.worst <= 3) return '末轮赢球即可确保前三。'
    return '出线还要看同组赛果与同分排名，力争多赢一局。'
  }
  if (s.week === 6) {
    const p = groupPosition(s)
    return p === 1
      ? '小组第一直进四强，本周轮空。'
      : p <= 3
        ? '赢球进四强，失利转入第 5–8 名排位赛。'
        : '等待附加赛结束，下周继续争夺最终名次。'
  }
  if (s.week === 7) {
    const { place } = currentMatch(s)
    return place === 1
      ? '胜者晋级决赛，负者参加季军赛。'
      : '胜者争夺第 ' + place + ' 名，负者争夺第 ' + (place + 2) + ' 名。'
  }
  if (s.week === 8) {
    const { place } = currentMatch(s)
    const won = entryName(nextEntry({ ...s, rank: place }))
    const lost = entryName(nextEntry({ ...s, rank: place + 1 }))
    if (won !== lost) return '胜　' + won + '。负　' + lost + '。'
    return '胜得第 ' + place + ' 名，负得第 ' + (place + 1) + ' 名。下季进入' + won + '。'
  }
  if (s.rank) return '下季进入' + entryName(nextEntry(s)) + '。'
  const opponent = other(currentMatch(s), s.me)
  const table = standings(s)
  const rival = table.find((row) => row.id === opponent)
  if (s.week === 1)
    return (
      '五轮单循环，每局 11 分。' +
      (s.players[opponent].seeded ? '首轮迎战本组种子队。' : '拿下揭幕战，争取开门红。')
    )
  const diff = table.find((row) => row.id === s.me).w - rival.w
  return (
    '对手暂列第 ' +
    (table.indexOf(rival) + 1) +
    ' 名，' +
    (diff === 0
      ? '双方胜场相同，本轮直接交锋。'
      : (diff > 0 ? '我方领先 ' : '我方落后 ') + Math.abs(diff) + ' 个胜场。')
  )
}
function seasonReport(s, match, oldPosition) {
  const w = s.week - 1
  const won = match && winner(match) === s.me
  if (!match) return '附加赛结束，' + currentMatch(s).title + '的对阵已确定。'
  if (w === 8) {
    const [wins, losses] = seasonRecord(s)
    const previous = s.history.filter((a) => a.tier === s.tier)
    const best = Math.min(...previous.map((a) => a.rank))
    const note =
      s.rank === 1
        ? s.history.at(-1)?.tier === s.tier && s.history.at(-1).rank === 1
          ? '成功卫冕！'
          : groupPosition(s) > 1
            ? '从附加赛一路夺冠！'
            : '小组第一出线，最终夺冠！'
        : s.rank < best && previous.length
          ? '刷新本级赛事最佳名次。'
          : won
            ? '最后一战取胜。'
            : '赛季收官。'
    return note + '正赛 ' + wins + ' 胜 ' + losses + ' 负，最终第 ' + s.rank + ' 名。'
  }
  if (w === 7)
    return won
      ? '赢下' + match.title + '，晋级' + currentMatch(s).title + '。'
      : '本轮失利，最后一战将参加' + currentMatch(s).title + '。'
  if (w === 6) return won ? '附加赛突围，拿到四强席位！' : '附加赛止步，转入第 5–8 名排位赛。'
  const pos = groupPosition(s)
  if (w === 5) {
    const title =
      pos === 1
        ? '直通四强'
        : pos <= 3
          ? '拿到附加赛席位'
          : pos === 4
            ? '进入第 5–8 名排位赛'
            : '进入第 9–12 名排位赛'
    const table = standings(s)
    const tied = pos === 4 && table[2].w === table[3].w
    return (
      (tied
        ? '同胜场比较后排在第四，'
        : pos <= 3 && oldPosition > 3
          ? '末轮逆袭至小组第 ' + pos + '，'
          : '小组第 ' + pos + '，') +
      title +
      '。'
    )
  }
  if (w === 1) return won ? '揭幕战告捷，收获赛季首胜。' : '揭幕战失利，小组赛还有四轮。'
  const history = myMatches(s)
    .filter((m) => m.scores)
    .reverse()
  const end = history.findIndex((m) => (winner(m) === s.me) !== won)
  const streak = end < 0 ? history.length : end
  const change =
    pos <= 3 && oldPosition > 3
      ? '升入小组前三'
      : pos > 3 && oldPosition <= 3
        ? '暂时跌出前三'
        : '暂列小组第 ' + pos
  return (
    (streak > 1 ? streak + (won ? ' 连胜' : ' 连败') : won ? '本轮取胜' : '本轮失利') + '，' + change + '。'
  )
}
// Advance exactly one fixture, or clear a sixth-week bye. No simulation
// ever substitutes for a scheduled player match.
export function advanceSeason(s, scores = null) {
  const m = currentMatch(s)
  if (s.rank || (m ? !validScores(scores, true) : s.week !== 6 || scores !== null)) return false
  const oldPosition = groupPosition(s)
  s.checkpoint = null
  if (m) {
    m.scores = m.a === s.me ? scores.map((row) => [...row]) : scores.map(([a, b]) => [b, a])
    grow(s.build, winner(m) === s.me)
  }
  if (s.week === 0) {
    const won = winner(m) === s.me
    s.qualifiers.push(s.matches.pop())
    if (m.kind === 'training') {
      addQualifier(s)
      s.report = won
        ? '队内训练赛告捷。再赢一场，就能拿到城市联赛种子席位。'
        : '训练赛落败。选拔赛的城市联赛名额仍然开放。'
      return true
    }
    if (m.kind === 'selection') {
      s.tier = won ? 1 : 0
      s.seeded = won && winner(s.qualifiers[0]) === s.me
      draw(s)
      s.report = s.seeded
        ? '两战全胜，以种子身份入围城市联赛！'
        : won
          ? '选拔赛过关，拿到城市联赛参赛证！'
          : '选拔赛失利，转战地区挑战赛。打进决赛仍可升级。'
      return true
    }
    s.remaining = won ? s.remaining - 1 : 0
    if (!won) s.tier--
    if (s.remaining) addQualifier(s)
    else draw(s)
    s.report = won
      ? s.remaining
        ? '资格赛首轮过关，距离正赛还差一胜。'
        : '资格赛突围，进入' + leagues[s.tier] + '正赛。'
      : '资格赛失利，转入同季' + leagues[s.tier] + '。'
    return true
  }
  for (const game of s.matches) if (game.week === s.week && !game.scores) game.scores = simulate(s, game)
  if (s.week === 8) s.rank = m.place + Number(winner(m) !== s.me)
  s.week++
  schedule(s)
  s.report =
    m?.kind === 'practice'
      ? (winner(m) === s.me ? '队内训练赛取胜。' : '队内训练赛落败。') +
        '下场将参加' +
        currentMatch(s).title +
        '。'
      : seasonReport(s, m, oldPosition)
  return true
}
export function recordGame(s, token, scores, pick) {
  if (token !== matchId(s) || !currentMatch(s) || !Array.isArray(scores)) return false
  const previous = s.checkpoint?.scores ?? []
  if (
    scores.length !== previous.length + 1 ||
    !previous.every(([a, b], i) => scores[i]?.[0] === a && scores[i]?.[1] === b)
  )
    return false
  if (validScores(scores, true)) return advanceSeason(s, scores)
  if (!validScores(scores, false)) return false
  s.build.configured = true
  s.checkpoint = {
    scores: scores.map((row) => [...row]),
    athleteId: pick.career?.athleteId ?? pick.athleteId,
    equipment: pick.equipment,
    credits: [...(pick.credits ?? [2, 2])],
  }
  return true
}

// Rebuild the bracket from the draw seed and the player's results. Never
// trust persisted opponent names, precomputed standings or fixture pairings.
export function encodeSeason(s) {
  const results = s.qualifiers.map((m) => myScores(s, m))
  for (let w = 1; w < s.week; w++) {
    const match = myMatches(s).find((m) => m.week === w)
    results.push(match ? myScores(s, match) : null)
  }
  const { schema, history, level, seed, checkpoint, build, opening } = s
  const practice = s.matches.some((m) => m.kind === 'practice')
  return JSON.stringify({ schema, history, level, seed, results, checkpoint, build, opening, practice })
}
export function decodeSeason(raw) {
  const { schema, history, level, seed, results, checkpoint, build, opening, practice } = JSON.parse(raw)
  if (
    ![1, 2, 3].includes(schema) ||
    !Array.isArray(history) ||
    (schema === 3 &&
      (typeof opening !== 'boolean' || (opening && history.length) || typeof practice !== 'boolean')) ||
    !Array.isArray(results) ||
    results.length > 10 ||
    (schema === 1 ? ![0, 1, 2].includes(level) : level !== ADVANCED_LEVEL) ||
    seed !== seed >>> 0 ||
    !history.every(
      (a, i) =>
        a.season === i + 1 &&
        Number.isInteger(a.tier) &&
        leagues[a.tier] &&
        Number.isInteger(a.rank) &&
        a.rank >= 1 &&
        a.rank <= 12 &&
        Number.isInteger(a.wins) &&
        Number.isInteger(a.losses) &&
        [7, 8].includes(a.wins + a.losses) &&
        (a.practice === undefined || (typeof a.practice === 'boolean' && a.wins + a.losses === 7)) &&
        a.wins >= a.rank % 2 &&
        a.losses >= 1 - (a.rank % 2) &&
        (a.qualifiers === undefined ||
          (Array.isArray(a.qualifiers) &&
            a.qualifiers.length <= 2 &&
            a.qualifiers.every((won) => typeof won === 'boolean'))),
    )
  )
    throw Error('无效的生涯存档')
  // Existing draws and in-progress BO3s keep their original fixture. Only
  // untouched first-season saves receive the new two-match opening.
  const intro = schema === 3 ? opening : !history.length && !results.length && !checkpoint
  const s = drawSeason(history, seed, intro)
  for (const games of results) {
    if (schema === 3 && practice && s.week === 6 && !togglePractice(s)) throw Error('无法安排队内训练赛')
    if (!advanceSeason(s, games)) throw Error('赛程与比分不一致')
  }
  if (schema === 3 && practice && (s.week < 6 || (s.week === 6 && !togglePractice(s))))
    throw Error('无效的训练赛记录')
  if (checkpoint) {
    if (
      !currentMatch(s) ||
      !validScores(checkpoint.scores, false) ||
      !Array.isArray(checkpoint.credits) ||
      checkpoint.credits.length !== 2 ||
      !checkpoint.credits.every((v) => [0, 1, 2].includes(v))
    )
      throw Error('无效的局间记录')
    s.checkpoint = checkpoint
    s.build.configured = true
  }
  if (schema >= 2) restoreBuild(s, build)
  return s
}

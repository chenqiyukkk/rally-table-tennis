// Numeric IDs are also storage keys in rankings.json. Never reuse a retired board's ID.
export const levelNames = ['初级', '中级', '高级', '地狱']
export const ADVANCED_LEVEL = 2
export const HELL_LEVEL = 3
export const rankedLevels = [2, HELL_LEVEL]
export const isRankedLevel = level => rankedLevels.includes(level)

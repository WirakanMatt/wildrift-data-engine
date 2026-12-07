import type { Champion, CounterPickSuggestion, Matchups } from './types'

function fallbackReason(counter: Champion, enemy: Champion) {
  if (enemy.subclass === 'Diver' && counter.subclass === 'Warden')
    return 'Hold crowd control until the diver commits to the engage.'
  if (enemy.subclass === 'Juggernaut' && (counter.isRanged || counter.subclass === 'Artillery'))
    return 'Trade from range and kite back before the juggernaut can extend the fight.'
  if (enemy.subclass === 'Vanguard' && counter.subclass === 'Skirmisher')
    return 'Sidestep the tank’s engage and extend the duel while its control is on cooldown.'
}

export function getBaronCounters(enemyLanerId: string, champions: Champion[], matchupsWr: Matchups): CounterPickSuggestion[] {
  const solo = matchupsWr.roles.Solo ?? matchupsWr.roles.Top ?? {}
  const enemy = champions.find(c => c.id === enemyLanerId)
  if (!enemy) throw new Error('Unknown enemy laner: ' + enemyLanerId)
  const playable = champions.filter(c => c.id !== enemy.id && Object.hasOwn(solo, c.id))
  const result = new Map<string, CounterPickSuggestion>()
  // Deltas are reported from the enemy laner's perspective (most negative first).
  for (const entry of [...(solo[enemy.id]?.hardCounters ?? [])].sort((a, b) => a.winRateDelta - b.winRateDelta)) {
    if (playable.some(c => c.id === entry.championId) && !result.has(entry.championId))
      result.set(entry.championId, entry)
    if (result.size === 3) break
  }
  const remaining = playable.filter(c => !result.has(c.id)).sort((a, b) =>
    Number(Boolean(fallbackReason(b, enemy))) - Number(Boolean(fallbackReason(a, enemy))) || a.id.localeCompare(b.id))
  for (const c of remaining) {
    if (result.size === 3) break
    const reason = fallbackReason(c, enemy) ?? 'Trade after the opposing laner spends their primary damage spell.'
    result.set(c.id, { championId: c.id, name: c.name, subclass: c.subclass, winRateDelta: 0,
      reason: reason + ' Subclass estimate, matchup delta unavailable.' })
  }
  return [...result.values()]
}

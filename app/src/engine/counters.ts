import type { Champion, CounterPickSuggestion, Matchups, Role } from './types'

const BANNED_COUNTER_IDS = new Set(['teemo'])

function counterReason(c: Champion, enemy: Champion) {
  if (c.id === 'kennen') return 'Flank ' + enemy.name + ' with Slicing Maelstrom to stun the backline.'
  if (c.id === 'olaf') return 'Slow ' + enemy.name + ' with Undertow, then use Ragnarok to run through peel.'
  if (c.id === 'ambessa') return 'Use the dash after each cast to follow ' + enemy.name + ' through their escape.'
  const tactics: Record<string, string> = {
    Diver: 'close the gap after their escape is spent',
    Warden: 'hold crowd control to peel their engage',
    Juggernaut: 'force a prolonged trade at melee range',
    Skirmisher: 'dodge the opening spell and extend the duel',
    Vanguard: 'start the fight when allies can follow your crowd control',
    Artillery: 'poke from outside their engage range',
    Battlemage: 'hold ground and cycle spells through the extended trade',
    Assassin: 'wait for a key defensive cooldown before committing to burst',
    Burst: 'save the spell combo for a clean opening',
  }
  return 'Against ' + enemy.name + ', ' + (tactics[c.subclass] ?? 'trade around your passive and disengage between windows') + '.'
}

function fallbackReason(counter: Champion, enemy: Champion) {
  if (enemy.subclass === 'Diver' && counter.subclass === 'Warden')
    return 'Hold crowd control until the diver commits to the engage.'
  if (enemy.subclass === 'Juggernaut' && (counter.isRanged || counter.subclass === 'Artillery'))
    return 'Trade from range and kite back before the juggernaut can extend the fight.'
  if (enemy.subclass === 'Vanguard' && counter.subclass === 'Skirmisher')
    return 'Sidestep the tank’s engage and extend the duel while its control is on cooldown.'
}

export function getCountersForRole(role: Role, enemyId: string, champions: Champion[], matchupsWr: Matchups): CounterPickSuggestion[] {
  const solo = (role === 'Solo' ? matchupsWr.roles.Solo ?? matchupsWr.roles.Top : matchupsWr.roles[role]) ?? {}
  const enemy = champions.find(c => c.id === enemyId)
  if (!enemy) throw new Error('Unknown enemy laner: ' + enemyId)
  const playable = champions.filter(c => c.id !== enemy.id && Object.hasOwn(solo, c.id) &&
    !BANNED_COUNTER_IDS.has(c.id) && (role !== 'Solo' || (c.subclass !== 'Marksman' && c.id !== 'akshan')))
  const result = new Map<string, CounterPickSuggestion>()
  // Deltas are reported from the enemy laner's perspective (most negative first).
  for (const entry of [...(solo[enemy.id]?.hardCounters ?? [])].sort((a, b) => a.winRateDelta - b.winRateDelta)) {
    const counter = playable.find(c => c.id === entry.championId)
    if (counter && !result.has(counter.id))
      result.set(counter.id, { ...entry, subclass: counter.subclass, reason: counterReason(counter, enemy) })
    if (result.size === 3) break
  }
  const remaining = playable.filter(c => !result.has(c.id)).sort((a, b) =>
    Number(Boolean(fallbackReason(b, enemy))) - Number(Boolean(fallbackReason(a, enemy))) || a.id.localeCompare(b.id))
  for (const c of remaining) {
    if (result.size === 3) break
    const reason = c.id === 'kennen' ? counterReason(c, enemy) : fallbackReason(c, enemy) ?? counterReason(c, enemy)
    result.set(c.id, { championId: c.id, name: c.name, subclass: c.subclass, winRateDelta: 0,
      reason: reason + ' Subclass estimate, matchup delta unavailable.' })
  }
  return [...result.values()]
}

export function getBaronCounters(enemyLanerId: string, champions: Champion[], matchupsWr: Matchups): CounterPickSuggestion[] {
  return getCountersForRole('Solo', enemyLanerId, champions, matchupsWr)
}

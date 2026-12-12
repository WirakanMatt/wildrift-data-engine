import type { Champion, CounterPickSuggestion, Matchups, Role } from './types'

const BANNED_COUNTER_IDS = new Set(['teemo'])
const COUNTER_LIMIT = 6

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
    Marksman: 'space at max attack range and punish every missed cooldown',
    Enchanter: 'shield the opening trade and out-scale through heal and peel utility',
    Catcher: 'fish for picks from fog and lock down priority targets before they reset',
    Specialist: 'control choke points and force fights around your zone setup',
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

export function getCountersForRole(
  role: Role,
  enemyId: string,
  champions: Champion[],
  matchupsWr: Matchups,
  excludedIds?: ReadonlySet<string>,
): CounterPickSuggestion[] {
  const solo = (role === 'Solo' ? matchupsWr.roles.Solo ?? matchupsWr.roles.Top : matchupsWr.roles[role]) ?? {}
  const enemy = champions.find(c => c.id === enemyId)
  if (!enemy) throw new Error('Unknown enemy laner: ' + enemyId)
  const playable = champions.filter(c => c.id !== enemy.id && Object.hasOwn(solo, c.id) &&
    !BANNED_COUNTER_IDS.has(c.id) && (!excludedIds || !excludedIds.has(c.id)) &&
    (role !== 'Solo' || (c.subclass !== 'Marksman' && c.id !== 'akshan')))
  const result = new Map<string, CounterPickSuggestion>()
  // Deltas are reported from the enemy laner's perspective (most negative first).
  for (const entry of [...(solo[enemy.id]?.hardCounters ?? [])].sort((a, b) => a.winRateDelta - b.winRateDelta)) {
    const counter = playable.find(c => c.id === entry.championId)
    if (counter && !result.has(counter.id)) {
      const customReason = entry.reason?.trim()
      result.set(counter.id, {
        ...entry,
        name: entry.name || counter.name,
        subclass: counter.subclass,
        reason: customReason || counterReason(counter, enemy),
      })
    }
    if (result.size === COUNTER_LIMIT) break
  }
  const remaining = playable.filter(c => !result.has(c.id)).sort((a, b) =>
    Number(Boolean(fallbackReason(b, enemy))) - Number(Boolean(fallbackReason(a, enemy))) || a.id.localeCompare(b.id))
  for (const c of remaining) {
    if (result.size === COUNTER_LIMIT) break
    const reason = c.id === 'kennen' ? counterReason(c, enemy) : fallbackReason(c, enemy) ?? counterReason(c, enemy)
    result.set(c.id, { championId: c.id, name: c.name, subclass: c.subclass, winRateDelta: 0,
      reason: reason + ' Subclass estimate, matchup delta unavailable.' })
  }
  return [...result.values()]
}

export function getMatchupsForChampion(
  role: Role,
  championId: string,
  champions: Champion[],
  matchupsWr: Matchups,
  excludedIds?: ReadonlySet<string>,
): { beats: CounterPickSuggestion[]; counteredBy: CounterPickSuggestion[] } {
  const roleMap = (role === 'Solo' ? matchupsWr.roles.Solo ?? matchupsWr.roles.Top : matchupsWr.roles[role]) ?? {}
  const me = champions.find(c => c.id === championId)
  if (!me) throw new Error('Unknown champion: ' + championId)

  const playable = champions.filter(c => c.id !== me.id && Object.hasOwn(roleMap, c.id) &&
    !BANNED_COUNTER_IDS.has(c.id) && (!excludedIds || !excludedIds.has(c.id)) &&
    (role !== 'Solo' || (c.subclass !== 'Marksman' && c.id !== 'akshan')))

  const counteredBy = getCountersForRole(role, championId, champions, matchupsWr, excludedIds)

  const beatMap = new Map<string, CounterPickSuggestion>()
  const scoredBeats: CounterPickSuggestion[] = []
  for (const enemy of playable) {
    const entry = (roleMap[enemy.id]?.hardCounters ?? []).find(x => x.championId === me.id && x.winRateDelta < 0)
    if (!entry) continue
    const customReason = entry.reason?.trim()
    scoredBeats.push({
      championId: enemy.id,
      name: enemy.name,
      subclass: enemy.subclass,
      winRateDelta: -entry.winRateDelta,
      reason: customReason || counterReason(me, enemy),
    })
  }
  scoredBeats.sort((a, b) => b.winRateDelta - a.winRateDelta || a.championId.localeCompare(b.championId))
  for (const b of scoredBeats.slice(0, COUNTER_LIMIT)) beatMap.set(b.championId, b)

  if (beatMap.size < COUNTER_LIMIT) {
    const remaining = playable.filter(c => !beatMap.has(c.id)).sort((a, b) =>
      Number(Boolean(fallbackReason(me, b))) - Number(Boolean(fallbackReason(me, a))) || a.id.localeCompare(b.id))
    for (const enemy of remaining) {
      if (beatMap.size === COUNTER_LIMIT) break
      const reason = fallbackReason(me, enemy) ?? counterReason(me, enemy)
      beatMap.set(enemy.id, {
        championId: enemy.id,
        name: enemy.name,
        subclass: enemy.subclass,
        winRateDelta: 0,
        reason: reason + ' Subclass estimate, matchup delta unavailable.',
      })
    }
  }

  return { beats: [...beatMap.values()], counteredBy }
}

export function getBaronCounters(enemyLanerId: string, champions: Champion[], matchupsWr: Matchups): CounterPickSuggestion[] {
  return getCountersForRole('Solo', enemyLanerId, champions, matchupsWr)
}

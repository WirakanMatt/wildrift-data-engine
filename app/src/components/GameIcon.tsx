import { useState } from 'react'

export type IconVariant = 'champion' | 'item' | 'rune'
export type IconSize = 'xs' | 'sm' | 'md' | 'lg'

const MISSING_LOCAL_ITEM_ICONS = new Set(['talisman_of_ascension'])

const COMPONENT_ICON_SLUGS: Record<string, string> = {
  'Long Sword': 'long_sword',
  'Amplifying Tome': 'amplifying_tome',
  'Ruby Crystal': 'ruby_crystal',
  'Null-Magic Mantle': 'null_magic_mantle',
  'Cloth Armor': 'cloth_armor',
  Dagger: 'dagger',
  'Negatron Cloak': 'negatron_cloak',
  'Chain Vest': 'chain_vest',
  'Bramble Vest': 'bramble_vest',
  Sheen: 'sheen',
  Phage: 'phage',
  'Serrated Dirk': 'serrated_dirk',
  "Jaurim's Fist": 'jaurims_fist',
  "Caulfield's Warhammer": 'caulfields_warhammer',
  'Last Whisper': 'last_whisper',
  'Vampiric Scepter': 'vampiric_scepter',
  Pickaxe: 'pickaxe',
  'Tear of the Goddess': 'tear_of_the_goddess',
  "Giant's Belt": 'giants_belt',
  "Bami's Cinder": 'bamis_cinder',
  'Blasting Wand': 'blasting_wand',
  'Haunting Guise': 'haunting_guise',
  'Needlessly Large Rod': 'needlessly_large_rod',
  'Fiendish Codex': 'fiendish_codex',
  'Hextech Alternator': 'hextech_alternator',
  'Void Amethyst': 'void_amethyst',
}

export function getChampionIconSrc(championId: string): string {
  return `${import.meta.env.BASE_URL}icons/champions/${championId}.png`
}

export function getItemIconSrc(itemId: string, remoteFallback?: string): string | undefined {
  if (MISSING_LOCAL_ITEM_ICONS.has(itemId)) {
    return remoteFallback
  }
  return `${import.meta.env.BASE_URL}icons/items/${itemId}.png`
}

export function getRuneIconSrc(runeId?: string, remoteFallback?: string): string | undefined {
  if (!runeId || runeId === 'none') {
    return remoteFallback
  }
  return `${import.meta.env.BASE_URL}icons/runes/${runeId}.png`
}

export function getComponentIconSrc(name: string): string | undefined {
  const slug = COMPONENT_ICON_SLUGS[name]
  return slug ? `${import.meta.env.BASE_URL}icons/components/${slug}.png` : undefined
}

function getMonogram(label: string): string {
  const words = label
    .replace(/['’.]/g, '')
    .split(/[\s-]+/)
    .filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

interface InnerImageProps {
  primary?: string
  fallback?: string
  variant: IconVariant
  size: IconSize
  label: string
  className?: string
}

function InnerGameIcon({
  primary,
  fallback,
  variant,
  size,
  label,
  className = '',
}: InnerImageProps) {
  const [stage, setStage] = useState<'primary' | 'fallback' | 'monogram'>(() =>
    primary ? 'primary' : fallback ? 'fallback' : 'monogram',
  )

  const activeSrc =
    stage === 'primary' ? primary : stage === 'fallback' ? fallback : undefined

  const frameClass = `game-icon game-icon--${variant} game-icon--${size}${
    className ? ` ${className}` : ''
  }`

  if (!activeSrc || stage === 'monogram') {
    return (
      <span className={`${frameClass} is-monogram`} aria-hidden="true">
        {getMonogram(label)}
      </span>
    )
  }

  return (
    <span className={frameClass} aria-hidden="true">
      <img
        src={activeSrc}
        alt=""
        loading="eager"
        decoding="async"
        className="game-icon__img"
        onError={() => {
          if (stage === 'primary' && fallback && fallback !== primary) {
            setStage('fallback')
          } else {
            setStage('monogram')
          }
        }}
      />
    </span>
  )
}

export interface GameIconProps {
  src?: string
  fallbackSrc?: string
  variant: IconVariant
  size?: IconSize
  label: string
  className?: string
}

export function GameIcon({
  src,
  fallbackSrc,
  variant,
  size = 'md',
  label,
  className,
}: GameIconProps) {
  const resetKey = `${src ?? ''}|${fallbackSrc ?? ''}|${label}`
  return (
    <InnerGameIcon
      key={resetKey}
      primary={src}
      fallback={fallbackSrc}
      variant={variant}
      size={size}
      label={label}
      className={className}
    />
  )
}

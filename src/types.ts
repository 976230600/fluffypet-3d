export type Lang = 'zh' | 'en'

export type PoseId = 'stand' | 'sit' | 'sleep' | 'walk' | 'dance'
export type SleepStyle = 'sphinx' | 'loaf' | 'supine'

export type DanceId = 'bop' | 'disco' | 'waltz' | 'hiphop' | 'samba' | 'lofi'

export type MusicId = 'kawaii' | 'disco' | 'waltz' | 'hiphop' | 'samba' | 'lofi'

export type RoomThemeId = 'sunroom' | 'sunset' | 'cozyNight' | 'mintStudio'

export type EarStyle = 'cat' | 'folded' | 'shiba' | 'floppy' | 'bunny'

export interface PetMorphology {
  sleepStyle?: SleepStyle
  coatStyle?: 'ruirui' | 'chestnut'
  frame?: 'adult' | 'kitten'
  photoProjection?: 'side' | 'front'
  earStyle: EarStyle
  earScale: number       // 0.75..1.45
  muzzleLength: number   // 0.85..1.55 (1.0 = cat, 1.35 = pup)
  chonkiness: number     // 0.82..1.32
  legLength: number      // 0.78..1.18 (0.82 = corgi/munchkin, 1.0 = normal)
  tailLength: number     // 0.6..1.25
  tailFluff: number      // 0.7..1.65
  furLength: number      // 0.65..1.85 (1.0 = shorthair/medium, 1.65 = fluffy ragdoll)
  furSoftness: number    // 0.7..1.4
  eyeColor: string       // hex iris color
  eyeColorRight?: string // optional heterochromia
  noseColor: string      // hex nose leather
  pawPadColor: string    // hex paw pads
  innerEarColor: string  // hex inner ear tint
  whiskerColor: string   // hex whisker color
}

export interface PetProfile {
  id: string
  nameZh: string
  nameEn: string
  species: 'cat' | 'dog' | 'bunny'
  badgeZh: string
  badgeEn: string
  morph: PetMorphology
  coatDataUrl?: string      // data URL for custom uploaded coat texture
  thumbnailUrl?: string     // preview thumbnail
  presetPattern?: 'dango' | 'chestnut' | 'calico' | 'ragdoll' | 'tabby' | 'british' | 'tuxedo' | 'shiba'
  isCustom?: boolean
}

export interface BrushPoint {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  strength: number
  age: number
}

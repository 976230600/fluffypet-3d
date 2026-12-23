import * as THREE from 'three'
import type { PetProfile } from '../types'

export const PRESET_PETS: PetProfile[] = [
  {
    id: 'ruirui', nameZh: '睿睿', nameEn: 'Ruirui',
    badgeZh: '美短经典银虎斑', badgeEn: 'American Shorthair · Classic Silver Tabby',
    species: 'cat', presetPattern: 'dango',
    morph: {
      sleepStyle: 'sphinx',
      coatStyle: 'ruirui', frame: 'adult', earStyle: 'cat', earScale: 1, muzzleLength: 1,
      chonkiness: 1.08, legLength: 1, tailLength: 1, tailFluff: 1.24,
      furLength: 1.075, furSoftness: 1.21, eyeColor: '#9ab06b', noseColor: '#b8634a',
      pawPadColor: '#332d2d', innerEarColor: '#8a898f', whiskerColor: '#ffffff'
    }
  },
  {
    id: 'chestnut',
    nameZh: '栗子',
    nameEn: 'Chestnut',
    badgeZh: '长尾三花猫',
    badgeEn: 'Calico',
    species: 'cat',
    presetPattern: 'chestnut',
    morph: {
      sleepStyle: 'loaf',
      coatStyle: 'chestnut', frame: 'adult', earStyle: 'cat', earScale: 1, muzzleLength: 1,
      chonkiness: 1.08, legLength: 1, tailLength: 1.20, tailFluff: 1.45,
      furLength: 1.23, furSoftness: 1.1, eyeColor: '#a6b476',
      noseColor: '#a35a50', pawPadColor: '#cb8d80',
      innerEarColor: '#cb9484', whiskerColor: '#fff2d8'
    }
  },
  {
    id: 'niannian-calico',
    nameZh: '黏黏',
    nameEn: 'Niannian',
    species: 'cat',
    badgeZh: '经典三花猫',
    badgeEn: 'Calico Cat',
    presetPattern: 'calico',
    morph: {
      sleepStyle: 'supine',
      earStyle: 'cat',
      earScale: 1.02,
      muzzleLength: 1.0,
      chonkiness: 1.04,
      legLength: 1.0,
      tailLength: 1.0,
      tailFluff: 1.08,
      furLength: 1.05,
      furSoftness: 1.15,
      eyeColor: '#8eb35a',
      noseColor: '#d7847a',
      pawPadColor: '#e2a197',
      innerEarColor: '#e3b2a6',
      whiskerColor: '#fff9ed'
    }
  },
  {
    id: 'mochi-ragdoll',
    nameZh: '糯米',
    nameEn: 'Mochi',
    species: 'cat',
    badgeZh: '蓬松布偶猫',
    badgeEn: 'Fluffy Ragdoll',
    presetPattern: 'ragdoll',
    morph: {
      sleepStyle: 'sphinx',
      earStyle: 'cat',
      earScale: 0.98,
      muzzleLength: 0.98,
      chonkiness: 1.12,
      legLength: 0.98,
      tailLength: 1.08,
      tailFluff: 1.55,
      furLength: 1.62,
      furSoftness: 1.35,
      eyeColor: '#69a8e6',
      noseColor: '#d99aa0',
      pawPadColor: '#eab4b8',
      innerEarColor: '#e8c4be',
      whiskerColor: '#ffffff'
    }
  },
  {
    id: 'marmalade-tabby',
    nameZh: '橘宝',
    nameEn: 'Marmalade',
    species: 'cat',
    badgeZh: '大橘虎斑',
    badgeEn: 'Orange Tabby',
    presetPattern: 'tabby',
    morph: {
      sleepStyle: 'supine',
      earStyle: 'cat',
      earScale: 0.96,
      muzzleLength: 0.98,
      chonkiness: 1.2,
      legLength: 0.95,
      tailLength: 1.0,
      tailFluff: 1.12,
      furLength: 1.08,
      furSoftness: 1.15,
      eyeColor: '#d99438',
      noseColor: '#de8778',
      pawPadColor: '#e5a395',
      innerEarColor: '#ebb9a7',
      whiskerColor: '#fff5e4'
    }
  },
  {
    id: 'earl-british',
    nameZh: '灰灰',
    nameEn: 'Earl',
    species: 'cat',
    badgeZh: '圆脸英短蓝猫',
    badgeEn: 'British Shorthair',
    presetPattern: 'british',
    morph: {
      sleepStyle: 'loaf',
      earStyle: 'cat',
      earScale: 0.95,
      muzzleLength: 0.95,
      chonkiness: 1.12,
      legLength: 0.98,
      tailLength: 1.0,
      tailFluff: 1.18,
      furLength: 1.02,
      furSoftness: 1.25,
      eyeColor: '#df9d36',
      noseColor: '#5c5b63',
      pawPadColor: '#66636c',
      innerEarColor: '#b9adb4',
      whiskerColor: '#eef1f6'
    }
  },
  {
    id: 'oreo-tuxedo',
    nameZh: '奥利奥',
    nameEn: 'Oreo',
    species: 'cat',
    badgeZh: '奶牛礼服猫',
    badgeEn: 'Tuxedo Cat',
    presetPattern: 'tuxedo',
    morph: {
      sleepStyle: 'sphinx',
      earStyle: 'cat',
      earScale: 1.04,
      muzzleLength: 1.0,
      chonkiness: 0.96,
      legLength: 1.04,
      tailLength: 1.05,
      tailFluff: 0.98,
      furLength: 0.92,
      furSoftness: 1.1,
      eyeColor: '#e3b842',
      noseColor: '#3a3438',
      pawPadColor: '#4c4247',
      innerEarColor: '#c9a3a1',
      whiskerColor: '#faf6f0'
    }
  },
  {
    id: 'yuzu-shiba',
    nameZh: '柚子',
    nameEn: 'Yuzu',
    species: 'dog',
    badgeZh: '元气柴犬',
    badgeEn: 'Shiba Pup',
    presetPattern: 'shiba',
    morph: {
      sleepStyle: 'loaf',
      earStyle: 'shiba',
      earScale: 1.08,
      muzzleLength: 1.38,
      chonkiness: 1.08,
      legLength: 0.96,
      tailLength: 0.85,
      tailFluff: 1.35,
      furLength: 1.18,
      furSoftness: 1.2,
      eyeColor: '#69442a',
      noseColor: '#252122',
      pawPadColor: '#4b3e3b',
      innerEarColor: '#e5be9e',
      whiskerColor: '#f6e7d3'
    }
  }
]

// Deterministic value noise for organic fur pigment & tabby striping
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy)
  const b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1)
  const d = hash2(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm(x: number, y: number): number {
  return (
    noise2(x, y) * 0.55 +
    noise2(x * 2.1 + 7.3, y * 2.1 - 3.1) * 0.3 +
    noise2(x * 4.3 - 1.9, y * 4.3 + 5.7) * 0.15
  )
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function mixRGB(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, t))
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k
  ]
}

/**
 * Generates a seamless 512x512 anatomical coat canvas for preset pets.
 * UV Convention (shared with sdfMesh.ts & photoTo3d.ts):
 *   u in [0..1]: longitudinal axis from tail tip (0.0) -> rump (0.28) -> waist (0.46) -> chest (0.64) -> head (0.80) -> nose (0.96)
 *   v in [0..1] (RepeatWrapping): circumferential angle around body centerline
 *     v = 0.50 -> top dorsal midline (spine, forehead, crown, top of tail)
 *     v = 0.75 -> left flank / left cheek / left legs
 *     v = 0.25 -> right flank / right cheek / right legs
 *     v = 0.00 or 1.00 -> ventral midline (belly, white chest bib, chin, paws)
 */
export function buildPresetCoatCanvas(pattern: NonNullable<PetProfile['presetPattern']>): HTMLCanvasElement {
  const W = 512
  const H = 512
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  const d = img.data

  for (let py = 0; py < H; py++) {
    // Three.js CanvasTexture has flipY = true by default -> row 0 is v = 1, row H-1 is v = 0
    const v = 1 - (py + 0.5) / H
    const theta = (v - 0.5) * Math.PI * 2 // 0 = back/top, +-PI/2 = sides, +-PI = belly/paws
    const dorsal = Math.cos(theta)        // +1 at spine/top, 0 at sides, -1 at belly/chest/paws
    const side = Math.sin(theta)          // +1 left, -1 right

    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W
      const idx = (py * W + px) * 4

      // Periodic noise coordinates along V so v=0 and v=1 match seamlessly
      const nx = u * 9.0
      const ny = Math.cos(theta) * 3.0 + 4.0
      const nz = Math.sin(theta) * 3.0 + 4.0
      const n1 = fbm(nx + ny * 0.4, nz * 1.1 + u * 3.5)
      const n2 = fbm(nx * 2.1 - 3.2, ny * 1.6 + nz * 0.7)
      const micro = (hash2(px * 0.7, py * 0.7) - 0.5) * 0.045

      let rgb: [number, number, number] = [245, 240, 232]

      if (pattern === 'calico' || pattern === 'chestnut') {
        // Warm Niannian calico: snowy cream chest/belly/paws/muzzle, rich ginger patches, espresso-black patches & ringed tabby tail!
        const cream: [number, number, number] = [249, 244, 235]
        const ginger: [number, number, number] = [212, 118, 56]
        const gingerLight: [number, number, number] = [235, 158, 92]
        const charcoal: [number, number, number] = [56, 46, 40]
        const espresso: [number, number, number] = [88, 69, 54]

        rgb = [...cream]

        // Ginger saddle & flanks (rich organic blobs)
        const gingerField =
          Math.exp(-(((u - 0.45) / 0.22) ** 2 + ((dorsal - 0.45) / 0.85) ** 2)) * 1.15 +
          Math.exp(-(((u - 0.79) / 0.11) ** 2 + ((dorsal - 0.65) / 0.72) ** 2)) * 1.15 +
          Math.exp(-(((u - 0.34) / 0.14) ** 2 + ((side - 0.65) / 0.55) ** 2)) * 0.8 +
          (n1 - 0.48) * 0.72

        const gingerMask = smoothstep(0.42, 0.56, gingerField)
        // Subtle tabby mackerel striping inside the ginger patches!
        const stripe = 0.5 + 0.5 * Math.sin(u * 68 + n2 * 5.2 + dorsal * 3.0)
        const gingerCol = mixRGB(ginger, gingerLight, stripe * 0.45 + n2 * 0.2)
        rgb = mixRGB(rgb, gingerCol, gingerMask)

        // Deep chocolate-black calico patches (asymmetric left/right like a real calico!)
        const darkField =
          Math.exp(-(((u - 0.34) / 0.12) ** 2 + ((dorsal - 0.68) / 0.52) ** 2 + ((side + 0.35) / 0.75) ** 2)) * 1.18 +
          Math.exp(-(((u - 0.56) / 0.11) ** 2 + ((dorsal - 0.8) / 0.45) ** 2 + ((side - 0.48) / 0.65) ** 2)) * 1.05 +
          Math.exp(-(((u - 0.80) / 0.085) ** 2 + ((dorsal - 0.88) / 0.42) ** 2 + ((side + 0.2) / 0.8) ** 2)) * 1.1 +
          (n2 - 0.5) * 0.55

        const darkMask = smoothstep(0.56, 0.7, darkField)
        const darkCol = mixRGB(charcoal, espresso, n1 * 0.6)
        rgb = mixRGB(rgb, darkCol, darkMask)

        // Ringed brown-black tabby tail (u < 0.27) with cute white tip!
        const isTail = smoothstep(0.28, 0.21, u)
        if (isTail > 0.001) {
          const ring = 0.5 + 0.5 * Math.sin(u * 105 + n1 * 2.5)
          const tailCol = mixRGB([54, 43, 36], [135, 97, 68], ring * 0.65)
          const whiteTip = smoothstep(0.055, 0.018, u)
          const finalTail = mixRGB(tailCol, cream, whiteTip)
          rgb = mixRGB(rgb, finalTail, isTail)
        }

        // Snowy white chest bib, belly, lower muzzle & cute white blaze between eyes!
        const whiteBib = smoothstep(-0.18, -0.58, dorsal) * smoothstep(0.22, 0.36, u)
        const whiteMuzzle = smoothstep(0.84, 0.91, u) * smoothstep(0.52, -0.05, dorsal)
        const whiteBlaze =
          Math.exp(-(((u - 0.855) / 0.055) ** 2 + (side / 0.22) ** 2)) *
          smoothstep(0.15, 0.6, dorsal) *
          0.92
        rgb = mixRGB(rgb, cream, Math.min(1, whiteBib * 0.96 + whiteMuzzle * 0.95 + whiteBlaze))
      } else if (pattern === 'ragdoll') {
        // Fluffy cream-white Ragdoll with soft seal-point ears, face mask, paws & plush dark tail
        const ivory: [number, number, number] = [251, 247, 240]
        const warmCream: [number, number, number] = [237, 226, 212]
        const seal: [number, number, number] = [104, 86, 75]
        const sealDark: [number, number, number] = [74, 59, 51]

        rgb = mixRGB(ivory, warmCream, smoothstep(-0.2, 0.85, dorsal) * 0.55 + n1 * 0.18)

        // Soft seal saddle along back
        const saddle = smoothstep(0.32, 0.82, dorsal) * smoothstep(0.24, 0.42, u) * smoothstep(0.72, 0.54, u)
        rgb = mixRGB(rgb, [196, 178, 162], saddle * 0.45)

        // Seal-point mask around eyes/cheeks with cute inverted white V blaze!
        const faceMask =
          Math.exp(-(((u - 0.83) / 0.095) ** 2 + ((dorsal - 0.42) / 0.68) ** 2)) *
          smoothstep(0.1, 0.36, Math.abs(side))
        rgb = mixRGB(rgb, mixRGB(seal, sealDark, n2 * 0.4), Math.min(0.95, faceMask * 1.15))

        // Seal-point ears/crown
        const crown = smoothstep(0.74, 0.80, u) * smoothstep(0.88, 0.82, u) * smoothstep(0.68, 0.94, dorsal)
        rgb = mixRGB(rgb, sealDark, crown * 0.85)

        // Plush seal tail
        const tail = smoothstep(0.28, 0.17, u)
        rgb = mixRGB(rgb, mixRGB(seal, sealDark, smoothstep(0.18, 0.04, u)), tail * 0.92)
      } else if (pattern === 'tabby') {
        // Warm golden-orange mackerel tabby with soft stripes, dorsal line, cream belly & white mittens
        const gingerBase: [number, number, number] = [232, 146, 72]
        const gingerRich: [number, number, number] = [194, 98, 38]
        const cream: [number, number, number] = [250, 236, 214]

        const stripeWave = 0.5 + 0.5 * Math.sin(u * 82 + n1 * 4.5 + Math.abs(side) * 2.2)
        const stripeMask = smoothstep(0.32, 0.78, stripeWave)
        rgb = mixRGB(gingerBase, gingerRich, stripeMask * 0.75)

        // Dark dorsal stripe along spine
        const dorsalLine = smoothstep(0.82, 0.98, dorsal) * smoothstep(0.05, 0.25, u) * smoothstep(0.9, 0.78, u)
        rgb = mixRGB(rgb, [168, 76, 28], dorsalLine * 0.65)

        // Forehead tabby M markings
        const headStripe = smoothstep(0.74, 0.86, u) * smoothstep(0.45, 0.85, dorsal)
        const mMark = 0.5 + 0.5 * Math.sin(side * 22 + u * 25)
        rgb = mixRGB(rgb, gingerRich, headStripe * mMark * 0.45)

        // Cream belly, chest bib & chin
        const belly = smoothstep(-0.22, -0.72, dorsal)
        const muzzle = smoothstep(0.85, 0.93, u) * smoothstep(0.35, -0.2, dorsal)
        rgb = mixRGB(rgb, cream, Math.min(1, belly * 0.92 + muzzle * 0.9))
      } else if (pattern === 'tuxedo') {
        // Velvety obsidian-charcoal tuxedo with crisp white tuxedo bib, chin, whiskers & white socks
        const obsidian: [number, number, number] = [44, 42, 46]
        const slate: [number, number, number] = [66, 62, 68]
        const snow: [number, number, number] = [250, 249, 246]

        rgb = mixRGB(obsidian, slate, n1 * 0.45 + smoothstep(0.2, 0.9, dorsal) * 0.15)

        // Crisp white tuxedo bib & belly
        const bib = smoothstep(-0.28, -0.52, dorsal + (n2 - 0.5) * 0.16) * smoothstep(0.24, 0.34, u)
        const chinMuzzle = smoothstep(0.84, 0.91, u) * smoothstep(0.22, -0.05, dorsal)
        const noseBlaze = Math.exp(-(((u - 0.87) / 0.045) ** 2 + (side / 0.18) ** 2)) * smoothstep(0.1, 0.45, dorsal)
        rgb = mixRGB(rgb, snow, Math.min(1, bib * 0.98 + chinMuzzle * 0.96 + noseBlaze * 0.9))
      } else if (pattern === 'shiba') {
        // Classic Red Shiba Inu with plush cream urajiro (cheeks, chest, belly, inner tail)
        const shibaRed: [number, number, number] = [218, 134, 62]
        const shibaDeep: [number, number, number] = [184, 102, 42]
        const urajiro: [number, number, number] = [250, 242, 226]

        rgb = mixRGB(shibaRed, shibaDeep, smoothstep(0.25, 0.95, dorsal) * 0.6 + n1 * 0.22)
        // Iconic Shiba cream urajiro markings (cheeks, muzzle sides, chest, belly, underside of tail)
        const bellyUrajiro = smoothstep(-0.08, -0.45, dorsal + (n2 - 0.5) * 0.12)
        const cheekUrajiro =
          Math.exp(-(((u - 0.83) / 0.09) ** 2 + ((dorsal - 0.05) / 0.42) ** 2)) * 0.95
        const eyebrowDots =
          Math.exp(-(((u - 0.825) / 0.025) ** 2 + ((Math.abs(side) - 0.36) / 0.14) ** 2 + ((dorsal - 0.72) / 0.18) ** 2))
        rgb = mixRGB(rgb, urajiro, Math.min(1, bellyUrajiro * 0.96 + cheekUrajiro + eyebrowDots * 0.85))
      }

      // Subtle natural fur pigment micro-variation
      d[idx] = Math.max(0, Math.min(255, Math.round(rgb[0] * (1 + micro))))
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(rgb[1] * (1 + micro))))
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(rgb[2] * (1 + micro))))
      d[idx + 3] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
  return canvas
}

export function createCoatTextureFromCanvas(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping // Seamless across belly/ventral midline!
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

export function createPresetThumbnail(pet: PetProfile): string {
  const c = document.createElement('canvas')
  c.width = 96
  c.height = 96
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(38, 30, 8, 48, 48, 52)
  grad.addColorStop(0, '#fff4df')
  grad.addColorStop(1, '#e7c196')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 96, 96)

  // Draw cute stylized pet head emblem matching the preset's colors
  const palette: Record<string, { main: string; patch1: string; patch2: string; ear: string }> = {
    dango: { main: '#d9dde0', patch1: '#343439', patch2: '#474649', ear: '#b3a297' },
    calico: { main: '#faf4ea', patch1: '#d47638', patch2: '#3f342d', ear: '#e3b2a6' },
    ragdoll: { main: '#fbf7f0', patch1: '#6e5b4f', patch2: '#8a7466', ear: '#e8c4be' },
    tabby: { main: '#e89248', patch1: '#c26226', patch2: '#faecd6', ear: '#ebb9a7' },
    british: { main: '#828b9b', patch1: '#646d7d', patch2: '#a4adb9', ear: '#b9adb4' },
    tuxedo: { main: '#323036', patch1: '#faf9f6', patch2: '#4a464e', ear: '#c9a3a1' },
    shiba: { main: '#da863e', patch1: '#faf2e2', patch2: '#b8662a', ear: '#e5be9e' }
  }
  const calico = pet.presetPattern === 'dango' || pet.presetPattern === 'chestnut' || pet.presetPattern === 'calico'
  const p = palette[pet.presetPattern === 'chestnut' ? 'calico' : pet.presetPattern ?? 'tabby']

  // Ears
  ctx.fillStyle = calico ? p.patch1 : p.main
  ctx.beginPath()
  ctx.moveTo(22, 46); ctx.lineTo(18, 16); ctx.lineTo(42, 30); ctx.closePath(); ctx.fill()
  ctx.fillStyle = calico ? p.patch2 : p.main
  ctx.beginPath()
  ctx.moveTo(74, 46); ctx.lineTo(78, 16); ctx.lineTo(54, 30); ctx.closePath(); ctx.fill()

  ctx.fillStyle = p.ear
  ctx.beginPath()
  ctx.moveTo(25, 42); ctx.lineTo(23, 24); ctx.lineTo(37, 33); ctx.closePath(); ctx.fill()
  ctx.beginPath()
  ctx.moveTo(71, 42); ctx.lineTo(73, 24); ctx.lineTo(59, 33); ctx.closePath(); ctx.fill()

  // Head
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(48, 54, 29, 25, 0, 0, Math.PI * 2)
  ctx.fillStyle = p.main
  ctx.fill()
  ctx.clip()

  if (pet.id === 'ruirui') {
    ctx.fillStyle = p.patch1
    for (const x of [34,41,48,55,62]) {
      ctx.beginPath(); ctx.moveTo(x-3,28); ctx.lineTo(x+3,28)
      ctx.lineTo(48+(x-48)*.72,x===48 ? 47 : 42); ctx.fill()
    }
    for (const side of [-1,1]) for(const y of [49,56]) {
      ctx.beginPath(); ctx.moveTo(48+side*33,y-4); ctx.lineTo(48+side*33,y+4)
      ctx.lineTo(48+side*15,y+2); ctx.fill()
    }
    ctx.fillStyle = '#fff'
    ctx.beginPath(); ctx.ellipse(48,65,14,8,0,0,Math.PI*2); ctx.fill()
  } else if (calico) {
    ctx.fillStyle = p.patch1
    ctx.beginPath(); ctx.ellipse(26, 40, 20, 18, -0.3, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = p.patch2
    ctx.beginPath(); ctx.ellipse(68, 38, 18, 15, 0.2, 0, Math.PI * 2); ctx.fill()
  } else if (pet.presetPattern === 'ragdoll') {
    ctx.fillStyle = p.patch1
    ctx.beginPath(); ctx.ellipse(32, 50, 13, 12, 0, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.ellipse(64, 50, 13, 12, 0, 0, Math.PI * 2); ctx.fill()
  } else if (pet.presetPattern === 'tuxedo') {
    ctx.fillStyle = p.patch1
    ctx.beginPath(); ctx.ellipse(48, 66, 20, 16, 0, 0, Math.PI * 2); ctx.fill()
  } else if (pet.presetPattern === 'shiba') {
    ctx.fillStyle = p.patch1
    ctx.beginPath(); ctx.ellipse(48, 65, 22, 16, 0, 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()

  // Eyes
  for (const ex of [37, 59]) {
    ctx.fillStyle = pet.morph.eyeColor
    ctx.beginPath(); ctx.ellipse(ex, 52, 5.2, 5.6, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#1b1614'
    ctx.beginPath(); ctx.ellipse(ex, 52, 2.1, 4.2, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.beginPath(); ctx.arc(ex - 1.5, 49.8, 1.5, 0, Math.PI * 2); ctx.fill()
  }
  // Nose & mouth
  ctx.fillStyle = pet.morph.noseColor
  ctx.beginPath(); ctx.moveTo(45, 59); ctx.lineTo(51, 59); ctx.lineTo(48, 63); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = '#5a4334'
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(48, 63); ctx.quadraticCurveTo(44, 67, 41, 64)
  ctx.moveTo(48, 63); ctx.quadraticCurveTo(52, 67, 55, 64)
  ctx.stroke()

  return c.toDataURL('image/png')
}

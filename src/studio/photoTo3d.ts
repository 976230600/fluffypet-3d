import type { EarStyle, PetMorphology, PetProfile } from '../types'

export type PhotoFacing = 'right' | 'left' | 'front'

export interface ExtractedPhotoResult {
  width: number
  height: number
  rgba: Uint8ClampedArray
  mask: Uint8Array          // 0 = background, 255 = pet foreground
  bbox: { minX: number; minY: number; maxX: number; maxY: number }
  previewCanvas: HTMLCanvasElement
  suggestedFacing: PhotoFacing
  suggestedChonk: number
  suggestedFluff: number
  suggestedEarStyle: EarStyle
  suggestedEyeColor: string
  suggestedNoseColor: string
  dominantColor: [number, number, number]
}

const STORAGE_KEY = 'fluffypet.customPets.v1'

export function loadSavedCustomPets(): PetProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveCustomPets(pets: PetProfile[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pets.slice(0, 8)))
  } catch {
    // Quota exceeded: trim oldest custom pet and retry
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pets.slice(0, 3)))
    } catch { /* ignore */ }
  }
}

/**
 * Generates a realistic illustrated full-body sample pet photo (cute silver-tabby & white Scottish-style cat
 * standing on a clean sunlit background) so users can test the Photo-to-3D pipeline with 1 click!
 */
export function createSamplePetPhotoCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 480
  c.height = 360
  const ctx = c.getContext('2d')!

  // Soft pastel studio backdrop (easy to segment cleanly)
  const bg = ctx.createLinearGradient(0, 0, 0, 360)
  bg.addColorStop(0, '#d8eef2')
  bg.addColorStop(1, '#c3dfe6')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 480, 360)

  // Draw an adorable full-body side-profile Russian-Blue / Bicolor British Shorthair cat facing RIGHT!
  // Plush curled tail
  ctx.strokeStyle = '#6c7c92'
  ctx.lineWidth = 28
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(125, 195)
  ctx.bezierCurveTo(60, 175, 58, 108, 100, 92)
  ctx.stroke()

  // Dark tabby tail rings
  ctx.strokeStyle = '#425064'
  ctx.lineWidth = 9
  for (const [x, y] of [[78, 165], [68, 134], [82, 104]]) {
    ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke()
  }

  // Legs (blue-grey upper, cute snowy white socks!)
  const legs = [
    { x: 150, w: 32 },
    { x: 185, w: 30 },
    { x: 282, w: 28 },
    { x: 314, w: 28 }
  ]
  for (const leg of legs) {
    ctx.fillStyle = '#79899e'
    ctx.beginPath(); ctx.roundRect(leg.x, 215, leg.w, 65, 14); ctx.fill()
    ctx.fillStyle = '#f8f5ef'
    ctx.beginPath(); ctx.roundRect(leg.x - 1, 266, leg.w + 8, 34, 14); ctx.fill()
  }

  // Torso (silvery blue-grey back + mackerel stripes + snowy cream belly!)
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(234, 196, 114, 62, -0.04, 0, Math.PI * 2)
  ctx.fillStyle = '#7a8ba0'
  ctx.fill()
  ctx.clip()

  // Darker silver tabby stripes along back
  ctx.fillStyle = '#4e5c70'
  for (let sx = 148; sx <= 310; sx += 26) {
    ctx.beginPath(); ctx.ellipse(sx, 155, 8, 42, 0.25, 0, Math.PI * 2); ctx.fill()
  }
  // Snowy white belly & proud chest bib
  ctx.fillStyle = '#faf7f2'
  ctx.beginPath(); ctx.ellipse(242, 244, 105, 36, 0, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.ellipse(332, 205, 42, 48, 0.2, 0, Math.PI * 2); ctx.fill()
  ctx.restore()

  // Head & Neck
  ctx.fillStyle = '#7a8ba0'
  ctx.beginPath(); ctx.arc(348, 134, 52, 0, Math.PI * 2); ctx.fill()
  // Cute white muzzle & chin
  ctx.fillStyle = '#faf7f2'
  ctx.beginPath(); ctx.ellipse(384, 150, 26, 20, -0.1, 0, Math.PI * 2); ctx.fill()
  // Ears
  ctx.fillStyle = '#5c6b80'
  ctx.beginPath(); ctx.moveTo(318, 98); ctx.lineTo(314, 52); ctx.lineTo(348, 86); ctx.closePath(); ctx.fill()
  ctx.beginPath(); ctx.moveTo(348, 90); ctx.lineTo(364, 50); ctx.lineTo(378, 96); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#e8b6b0'
  ctx.beginPath(); ctx.moveTo(324, 92); ctx.lineTo(322, 65); ctx.lineTo(342, 86); ctx.closePath(); ctx.fill()

  // Bright amber cat eye & pink nose
  ctx.fillStyle = '#e8a838'
  ctx.beginPath(); ctx.ellipse(374, 128, 10, 11, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#181410'
  ctx.beginPath(); ctx.ellipse(376, 128, 4, 8, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.beginPath(); ctx.arc(372, 124, 3, 0, Math.PI * 2); ctx.fill()

  ctx.fillStyle = '#e28f8b'
  ctx.beginPath(); ctx.arc(402, 142, 6, 0, Math.PI * 2); ctx.fill()

  return c
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

/**
 * Smart border-flood foreground segmentation + anatomical silhouette & coat color analysis.
 */
export function analyzePetPhoto(
  source: HTMLImageElement | HTMLCanvasElement,
  bgSensitivity = 0.45
): ExtractedPhotoResult {
  const maxDim = 256
  const sw = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const sh = source instanceof HTMLImageElement ? source.naturalHeight : source.height
  const scale = Math.min(1, maxDim / Math.max(sw, sh))
  const W = Math.max(32, Math.round(sw * scale))
  const H = Math.max(32, Math.round(sh * scale))

  const work = document.createElement('canvas')
  work.width = W
  work.height = H
  const ctx = work.getContext('2d')!
  ctx.drawImage(source, 0, 0, W, H)
  const imgData = ctx.getImageData(0, 0, W, H)
  const rgba = imgData.data

  // 1. Sample 8 border/corner background color prototypes
  const bgSeeds: [number, number, number][] = []
  const samplePoints: [number, number][] = [
    [2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3],
    [W >> 1, 2], [W >> 1, H - 3], [2, H >> 1], [W - 3, H >> 1]
  ]
  for (const [sx, sy] of samplePoints) {
    const i = (sy * W + sx) * 4
    bgSeeds.push([rgba[i], rgba[i + 1], rgba[i + 2]])
  }

  // Color distance to nearest border prototype (luma + amplified chroma separation so cream/white fur never merges with pastel/grey walls!)
  const minBgDist = (r: number, g: number, b: number) => {
    let best = 1e9
    for (const [br, bg, bb] of bgSeeds) {
      const dr = r - br, dg = g - bg, db = b - bb
      const lumaD = Math.sqrt(dr * dr * 0.30 + dg * dg * 0.59 + db * db * 0.11)
      const chromaD = (Math.abs((r - g) - (br - bg)) + Math.abs((g - b) - (bg - bb))) * 0.95
      const d = lumaD + chromaD
      if (d < best) best = d
    }
    return best
  }

  // 2. Border BFS flood-fill to peel off background cleanly without cutting holes inside white fur!
  const mask = new Uint8Array(W * H)
  mask.fill(255)
  const visited = new Uint8Array(W * H)
  const queue = new Int32Array(W * H)
  let qHead = 0, qTail = 0

  // Map bgSensitivity (0.1..0.9) to chroma-aware color distance threshold
  const thresh = 10 + bgSensitivity * 66
  const edgeStepThresh = 12 + bgSensitivity * 34

  const trySeed = (x: number, y: number) => {
    const id = y * W + x
    if (visited[id]) return
    const i = id * 4
    if (rgba[i + 3] < 40 || minBgDist(rgba[i], rgba[i + 1], rgba[i + 2]) < thresh * 1.15) {
      visited[id] = 1
      mask[id] = 0
      queue[qTail++] = id
    }
  }

  for (let x = 0; x < W; x++) { trySeed(x, 0); trySeed(x, H - 1) }
  for (let y = 0; y < H; y++) { trySeed(0, y); trySeed(W - 1, y) }

  const dirs = [-1, 1, -W, W]
  while (qHead < qTail) {
    const cur = queue[qHead++]
    const cx = cur % W
    const cy = (cur / W) | 0
    const ci = cur * 4
    const cr = rgba[ci], cg = rgba[ci + 1], cb = rgba[ci + 2]

    for (const d of dirs) {
      const nxt = cur + d
      if (nxt < 0 || nxt >= W * H || visited[nxt]) continue
      const nx = nxt % W
      if (Math.abs(nx - cx) > 1) continue
      const ny = (nxt / W) | 0
      if (Math.abs(ny - cy) > 1) continue

      const ni = nxt * 4
      const nr = rgba[ni], ng = rgba[ni + 1], nb = rgba[ni + 2]
      const transparent = rgba[ni + 3] < 40
      const dProto = minBgDist(nr, ng, nb)
      const dLocal = Math.sqrt((nr - cr) ** 2 * 0.30 + (ng - cg) ** 2 * 0.59 + (nb - cb) ** 2 * 0.11)

      if (transparent || (dProto < thresh && dLocal < edgeStepThresh)) {
        visited[nxt] = 1
        mask[nxt] = 0
        queue[qTail++] = nxt
      }
    }
  }

  // Fallback if sensitivity was so high it erased almost everything -> soft central oval mask
  let fgCount = 0
  for (let i = 0; i < mask.length; i++) if (mask[i] > 128) fgCount++
  if (fgCount < W * H * 0.04) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = (x / W - 0.5) / 0.38
        const dy = (y / H - 0.5) / 0.38
        mask[y * W + x] = dx * dx + dy * dy <= 1 ? 255 : 0
      }
    }
  }

  // 3. Bounding box & anatomical feature inference
  let minX = W, minY = H, maxX = 0, maxY = 0
  let sumR = 0, sumG = 0, sumB = 0, cnt = 0
  let leftUpperMass = 0, rightUpperMass = 0

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const id = y * W + x
      if (mask[id] < 128) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      const i = id * 4
      sumR += rgba[i]; sumG += rgba[i + 1]; sumB += rgba[i + 2]; cnt++
    }
  }
  const bw = Math.max(8, maxX - minX + 1)
  const bh = Math.max(8, maxY - minY + 1)

  for (let y = minY; y < minY + bh * 0.42; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (mask[y * W + x] < 128) continue
      if (x < minX + bw * 0.5) leftUpperMass++
      else rightUpperMass++
    }
  }

  // Aspect ratio & head-mass balance infer facing direction
  const aspect = bw / bh
  let suggestedFacing: PhotoFacing = 'right'
  if (aspect < 0.88) {
    suggestedFacing = 'front'
  } else {
    suggestedFacing = rightUpperMass >= leftUpperMass ? 'right' : 'left'
  }

  // Estimate chonkiness from mid-torso vertical fill
  const midFill = cnt / (bw * bh)
  const suggestedChonk = Math.max(0.88, Math.min(1.26, 0.72 + midFill * 0.72))

  // Estimate fluffiness from color variance along foreground interior
  let varianceSum = 0, varCnt = 0
  for (let y = minY + 1; y < maxY - 1; y += 2) {
    for (let x = minX + 1; x < maxX - 1; x += 2) {
      const id = y * W + x
      if (mask[id] < 128 || mask[id + 1] < 128) continue
      const i0 = id * 4, i1 = (id + 1) * 4
      varianceSum += Math.abs(rgba[i0] - rgba[i1]) + Math.abs(rgba[i0 + 1] - rgba[i1 + 1])
      varCnt++
    }
  }
  const avgDiff = varCnt > 0 ? varianceSum / varCnt : 12
  const suggestedFluff = Math.max(0.85, Math.min(1.65, 0.88 + (avgDiff / 36) * 0.65))

  const domR = cnt ? sumR / cnt : 190
  const domG = cnt ? sumG / cnt : 165
  const domB = cnt ? sumB / cnt : 140
  const lum = (domR * 0.299 + domG * 0.587 + domB * 0.114) / 255

  // Choose natural nose & eye color pairing based on coat tone
  const suggestedNoseColor = lum < 0.36 ? '#3a3235' : '#dd8982'
  const suggestedEyeColor = lum < 0.38 ? '#e3b546' : domR > domB + 25 ? '#96b85a' : '#d89b3c'

  // Build crisp preview canvas showing extracted pet over soft warm studio ring
  const previewCanvas = document.createElement('canvas')
  previewCanvas.width = W
  previewCanvas.height = H
  const pCtx = previewCanvas.getContext('2d')!
  const pImg = pCtx.createImageData(W, H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const id = y * W + x
      const i = id * 4
      if (mask[id] >= 128) {
        pImg.data[i] = rgba[i]
        pImg.data[i + 1] = rgba[i + 1]
        pImg.data[i + 2] = rgba[i + 2]
        pImg.data[i + 3] = 255
      } else {
        // Subtle warm checkerboard indicating cleanly removed background
        const ck = ((x >> 3) + (y >> 3)) & 1
        pImg.data[i] = ck ? 248 : 236
        pImg.data[i + 1] = ck ? 241 : 226
        pImg.data[i + 2] = ck ? 228 : 210
        pImg.data[i + 3] = 255
      }
    }
  }
  pCtx.putImageData(pImg, 0, 0)

  return {
    width: W,
    height: H,
    rgba,
    mask,
    bbox: { minX, minY, maxX, maxY },
    previewCanvas,
    suggestedFacing,
    suggestedChonk,
    suggestedFluff,
    suggestedEarStyle: 'cat',
    suggestedEyeColor,
    suggestedNoseColor,
    dominantColor: [domR, domG, domB]
  }
}

/**
 * Projects the segmented real pet photo directly onto our seamless 512x512 anatomical coat UV atlas!
 * Uses smart nearest-foreground spiral sampling so 0% background leaks onto the 3D fur!
 */
export function buildCoatCanvasFromPhoto(
  extracted: ExtractedPhotoResult,
  facing: PhotoFacing
): HTMLCanvasElement {
  const { width: W, height: H, rgba, mask, bbox, dominantColor } = extracted
  const bw = Math.max(4, bbox.maxX - bbox.minX)
  const bh = Math.max(4, bbox.maxY - bbox.minY)

  // Fast foreground sample helper with spiral fallback to nearest foreground pixel
  const samplePetPixel = (nx: number, ny: number): [number, number, number] => {
    const px = Math.max(bbox.minX, Math.min(bbox.maxX, Math.round(bbox.minX + nx * bw)))
    const py = Math.max(bbox.minY, Math.min(bbox.maxY, Math.round(bbox.minY + ny * bh)))
    const id0 = py * W + px
    if (mask[id0] >= 128) {
      const i = id0 * 4
      return [rgba[i], rgba[i + 1], rgba[i + 2]]
    }
    // Expanding ring search for nearest real fur pixel (eliminates any background bleeding!)
    for (let rad = 2; rad <= 46; rad += 3) {
      const steps = Math.max(8, rad * 2)
      for (let s = 0; s < steps; s++) {
        const a = (s / steps) * Math.PI * 2
        const sx = Math.max(0, Math.min(W - 1, Math.round(px + Math.cos(a) * rad)))
        const sy = Math.max(0, Math.min(H - 1, Math.round(py + Math.sin(a) * rad)))
        const id = sy * W + sx
        if (mask[id] >= 128) {
          const i = id * 4
          return [rgba[i], rgba[i + 1], rgba[i + 2]]
        }
      }
    }
    return dominantColor
  }

  // First synthesize at 256x256 for speed, then softly upscale to 512x512 with silky fur grain!
  const TW = 256, TH = 256
  const small = document.createElement('canvas')
  small.width = TW
  small.height = TH
  const sCtx = small.getContext('2d')!
  const outImg = sCtx.createImageData(TW, TH)
  const out = outImg.data

  for (let ty = 0; ty < TH; ty++) {
    const v = 1 - (ty + 0.5) / TH // matches Three.js flipY=true
    const theta = (v - 0.5) * Math.PI * 2
    const dorsal = Math.cos(theta) // +1 back/crown, 0 flank, -1 belly/chest/paws
    const side = Math.sin(theta)   // +1 left, -1 right

    for (let tx = 0; tx < TW; tx++) {
      const u = (tx + 0.5) / TW // 0 = tail tip .. 1 = nose tip
      let sx = 0.5
      let sy = 0.5

      if (facing === 'front') {
        // Front-facing sitting/standing photo:
        // Upper center = head/face/ears, mid center = chest bib, lower = paws, outer flanks = back/sides
        if (u > 0.72) {
          // Head & face
          const headT = (u - 0.72) / 0.28
          sx = 0.5 + side * 0.24 * (1 - headT * 0.45)
          sy = 0.24 - dorsal * 0.16 + headT * 0.08
        } else if (dorsal < -0.15) {
          // Front chest & belly & paws
          sx = 0.5 + side * 0.22
          sy = 0.45 + (1 - u / 0.72) * 0.42
        } else {
          // Back & flanks sampled from pet's upper shoulders & outer coat tones
          sx = 0.5 + side * 0.34
          sy = 0.36 + (1 - dorsal) * 0.18
        }
      } else {
        // Project the visible flank onto the template in profile. Match
        // the centre of the back and sample inside the outline at the feet.
        sx = facing === 'right' ? u : 1 - u
        sy = 0.025 + (1 - v) * 0.95
      }

      // Sample a slightly wider area on the face to avoid reproducing
      // isolated eye highlights or nose leather as coloured fur.
      const domLum = dominantColor[0] * 0.3 + dominantColor[1] * 0.59 + dominantColor[2] * 0.11
      const samples = [
        samplePetPixel(sx, sy),
        samplePetPixel(sx + 0.018, sy + 0.014),
        samplePetPixel(sx - 0.018, sy - 0.014),
        samplePetPixel(sx + 0.028, sy - 0.022),
        samplePetPixel(sx - 0.028, sy + 0.022)
      ]
      const onHead = u > 0.72 && sy < 0.48
      if (onHead) {
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4
          samples.push(samplePetPixel(sx + 0.045 * Math.cos(a), sy + 0.073 * Math.sin(a)))
        }
      }
      let r = 0, g = 0, b = 0, wSum = 0
      for (let k = 0; k < samples.length; k++) {
        const s = samples[k]
        const sLum = s[0] * 0.3 + s[1] * 0.59 + s[2] * 0.11
        // Reject isolated dark eye/nose specks on medium/light faces (the 3D mesh already has real glossy 3D eyes & nose!)
        if (u > 0.74 && domLum > 105 && sLum < 78) continue
        if (onHead && s[0] - s[2] > 1.4 * Math.max(60, dominantColor[0] - dominantColor[2])) continue
        const w = onHead ? 0.10 : k === 0 ? 0.45 : 0.14
        r += s[0] * w; g += s[1] * w; b += s[2] * w; wSum += w
      }
      if (wSum > 0.001) {
        r /= wSum; g /= wSum; b /= wSum
      } else {
        r = dominantColor[0]; g = dominantColor[1]; b = dominantColor[2]
      }

      // Slight warm natural fur vibrancy lift (photos taken indoors are often slightly dark/muddy)
      const lift = 1.07
      const idx = (ty * TW + tx) * 4
      out[idx] = Math.min(255, Math.round(r * lift))
      out[idx + 1] = Math.min(255, Math.round(g * lift))
      out[idx + 2] = Math.min(255, Math.round(b * lift))
      out[idx + 3] = 255
    }
  }
  sCtx.putImageData(outImg, 0, 0)

  // Upscale smoothly to 512x512 final coat texture
  const finalCanvas = document.createElement('canvas')
  finalCanvas.width = 512
  finalCanvas.height = 512
  const fCtx = finalCanvas.getContext('2d')!
  fCtx.imageSmoothingEnabled = true
  fCtx.imageSmoothingQuality = 'high'
  fCtx.drawImage(small, 0, 0, 512, 512)
  return finalCanvas
}

export function createThumbnailFromPreview(previewCanvas: HTMLCanvasElement): string {
  const c = document.createElement('canvas')
  c.width = 96
  c.height = 96
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(40, 32, 8, 48, 48, 54)
  grad.addColorStop(0, '#fff5e2')
  grad.addColorStop(1, '#e6c198')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 96, 96)

  const scale = Math.min(82 / previewCanvas.width, 82 / previewCanvas.height)
  const dw = previewCanvas.width * scale
  const dh = previewCanvas.height * scale
  ctx.drawImage(previewCanvas, (96 - dw) / 2, (96 - dh) / 2, dw, dh)
  return c.toDataURL('image/jpeg', 0.85)
}

export function buildCustomPetProfile(opts: {
  name: string
  earStyle: EarStyle
  sleepStyle?: PetMorphology['sleepStyle']
  facing: PhotoFacing
  furLength: number
  chonkiness: number
  legLength: number
  eyeColor: string
  noseColor: string
  extracted: ExtractedPhotoResult
}): { profile: PetProfile; coatCanvas: HTMLCanvasElement } {
  const coatCanvas = buildCoatCanvasFromPhoto(opts.extracted, opts.facing)
  const isDog = opts.earStyle === 'shiba' || opts.earStyle === 'floppy'
  const isBunny = opts.earStyle === 'bunny'

  const morph: PetMorphology = {
    frame: opts.earStyle === 'cat' ? 'adult' : 'kitten',
    sleepStyle: opts.sleepStyle ?? 'sphinx',
    photoProjection: opts.facing === 'front' ? 'front' : 'side',
    earStyle: opts.earStyle,
    earScale: isBunny ? 1.08 : 1.02,
    muzzleLength: isDog ? 1.32 : isBunny ? 0.92 : 1.0,
    chonkiness: opts.chonkiness,
    legLength: opts.legLength,
    tailLength: isBunny ? 0.55 : isDog ? 0.85 : 1.0,
    tailFluff: isBunny ? 1.45 : Math.min(1.6, opts.furLength * 1.08),
    furLength: opts.furLength,
    furSoftness: 1.2,
    eyeColor: opts.eyeColor,
    noseColor: opts.noseColor,
    pawPadColor: opts.noseColor === '#3a3235' ? '#4d4346' : '#e2a298',
    innerEarColor: '#e6b6aa',
    whiskerColor: '#fff9ee'
  }

  const cleanName = opts.name.trim() || 'Mochi'
  const profile: PetProfile = {
    id: 'custom-' + Date.now(),
    nameZh: cleanName,
    nameEn: cleanName,
    species: isDog ? 'dog' : isBunny ? 'bunny' : 'cat',
    badgeZh: '照片生成',
    badgeEn: 'From Photo',
    morph,
    coatDataUrl: coatCanvas.toDataURL('image/jpeg', 0.86),
    thumbnailUrl: createThumbnailFromPreview(opts.extracted.previewCanvas),
    isCustom: true
  }

  return { profile, coatCanvas }
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = err => {
      URL.revokeObjectURL(url)
      reject(err)
    }
    img.src = url
  })
}

export function loadCoatCanvasFromDataUrl(dataUrl: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = 512
      c.height = 512
      const ctx = c.getContext('2d')!
      ctx.drawImage(img, 0, 0, 512, 512)
      resolve(c)
    }
    img.onerror = reject
    img.src = dataUrl
  })
}

export type ShotStyle = 'clean' | 'polaroid'

export interface CapturedPhoto {
  cleanCanvas: HTMLCanvasElement
  polaroidCanvas: HTMLCanvasElement
  petName: string
}

/**
 * Captures the live WebGL stage canvas cleanly and composes both a raw HD render
 * AND an adorable warm Polaroid Postcard version with pet name, date & paw stamp!
 */
export function captureStagePhoto(sourceCanvas: HTMLCanvasElement, petName: string): CapturedPhoto {
  const w = sourceCanvas.width
  const h = sourceCanvas.height

  // 1. Clean raw HD capture
  const cleanCanvas = document.createElement('canvas')
  cleanCanvas.width = w
  cleanCanvas.height = h
  const cCtx = cleanCanvas.getContext('2d')!
  cCtx.drawImage(sourceCanvas, 0, 0, w, h)

  // 2. Warm Polaroid / Postcard version (keeps crisp framing regardless of aspect ratio!)
  const pad = Math.round(Math.min(w, h) * 0.055)
  const footerH = Math.round(Math.min(w, h) * 0.165)
  const pw = w + pad * 2
  const ph = h + pad + footerH

  const polaroidCanvas = document.createElement('canvas')
  polaroidCanvas.width = pw
  polaroidCanvas.height = ph
  const pCtx = polaroidCanvas.getContext('2d')!

  // Soft warm cream paper card
  pCtx.fillStyle = '#fffbf3'
  pCtx.fillRect(0, 0, pw, ph)

  // Subtle paper border inner shadow
  pCtx.strokeStyle = 'rgba(120, 82, 48, 0.14)'
  pCtx.lineWidth = Math.max(2, Math.round(pad * 0.06))
  pCtx.strokeRect(pad - 1, pad - 1, w + 2, h + 2)

  // Draw crisp 3D pet render
  pCtx.drawImage(sourceCanvas, pad, pad, w, h)

  // Cute warm typography in bottom Polaroid margin
  const now = new Date()
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`
  const titleSize = Math.max(22, Math.round(footerH * 0.36))
  const subSize = Math.max(14, Math.round(footerH * 0.21))
  const textY = pad + h + footerH * 0.56

  pCtx.fillStyle = '#4a3425'
  pCtx.font = `700 ${titleSize}px ui-rounded, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`
  pCtx.textAlign = 'left'
  pCtx.textBaseline = 'middle'
  pCtx.fillText(`🐾 ${petName}`, pad + Math.round(pad * 0.15), textY - subSize * 0.15)

  pCtx.fillStyle = '#9a7a5c'
  pCtx.font = `600 ${subSize}px ui-rounded, system-ui, sans-serif`
  pCtx.textAlign = 'right'
  pCtx.fillText(`${dateStr} · FluffyPet 3D`, pw - pad - Math.round(pad * 0.15), textY)

  return { cleanCanvas, polaroidCanvas, petName }
}

export function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) return reject(new Error('Failed to export PNG'))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 15000)
      resolve()
    }, 'image/png')
  })
}

export async function copyCanvasToClipboard(canvas: HTMLCanvasElement): Promise<boolean> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false
  return new Promise(resolve => {
    canvas.toBlob(async blob => {
      if (!blob) return resolve(false)
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        resolve(true)
      } catch {
        resolve(false)
      }
    }, 'image/png')
  })
}

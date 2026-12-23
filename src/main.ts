import './style.css'
import * as THREE from 'three'
import type { DanceId, EarStyle, MusicId, PetProfile, PoseId, RoomThemeId } from './types'
import { I18n, type TextKey } from './i18n'
import {
  PRESET_PETS,
  createCoatTextureFromCanvas,
  createPresetThumbnail
} from './pet/presets'
import { PetSkeleton } from './pet/skeleton'
import {
  getModelKeyForPreset,
  loadGlbPetSurface,
  type GlbPetSurfaceData
} from './pet/glbCatLoader'
import { PetFaceAndPaws } from './pet/faceDetails'
import { DEFAULT_STRANDS, MAX_STRANDS, MIN_STRANDS, PetFurSystem } from './pet/furSystem'
import { PetWalker } from './animation/walker'
import { DANCE_LIST, DanceController } from './animation/dances'
import { PetReactionSystem, pickPetBody } from './animation/reactions'
import { MUSIC_TRACKS, SoundEngine } from './audio/soundEngine'
import { CozySunRoom } from './scene/room'
import { OrbitCameraController } from './scene/cameraController'
import {
  analyzePetPhoto,
  buildCustomPetProfile,
  createSamplePetPhotoCanvas,
  loadCoatCanvasFromDataUrl,
  loadImageFromFile,
  loadSavedCustomPets,
  saveCustomPets,
  type ExtractedPhotoResult,
  type PhotoFacing
} from './studio/photoTo3d'
import {
  captureStagePhoto,
  copyCanvasToClipboard,
  downloadCanvasPng,
  type CapturedPhoto,
  type ShotStyle
} from './studio/screenshot'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

class FluffyPetApp {
  private i18n = new I18n()
  private canvas = $<HTMLCanvasElement>('stage')
  private renderer!: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera!: THREE.PerspectiveCamera

  private room!: CozySunRoom
  private camCtrl = new OrbitCameraController()
  private walker = new PetWalker()
  private dances = new DanceController()
  private reactions = new PetReactionSystem()
  private sound = new SoundEngine()

  // Active 3D Pet assembly
  private petRoot = new THREE.Group()
  private skeleton!: PetSkeleton
  private surface!: GlbPetSurfaceData
  private furSystem!: PetFurSystem
  private faceDetails!: PetFaceAndPaws
  private customCoatTexture: THREE.Texture | null = null
  private loadSeq = 0
  private pawWorldArr = [
    new THREE.Vector4(),
    new THREE.Vector4(),
    new THREE.Vector4(),
    new THREE.Vector4()
  ]

  // Built-in and locally saved pets
  private presets: PetProfile[] = []
  private customPets: PetProfile[] = []
  private activePet!: PetProfile

  // Pose & Animation state
  private activePose: PoseId = 'sit'
  private poseWeights: [number, number, number, number] = [1, 0, 0, 0] // sit, sleep, walk, stand
  private poseVelocity = [0, 0, 0, 0]
  private targetWeights: [number, number, number, number] = [1, 0, 0, 0]
  private activeDance: DanceId = 'bop'
  private activeMusic: MusicId = 'kawaii'
  private roomThemes: RoomThemeId[] = ['sunroom', 'sunset', 'cozyNight', 'mintStudio']
  private roomThemeIdx = 0
  private isRetro = false

  // Interaction state
  private pointers = new Map<number, { x: number; y: number }>()
  private pointerMode: '' | 'pet' | 'orbit' | 'pinch' = ''
  private downPos = { x: 0, y: 0 }
  private dragDist = 0
  private pinchStartZoom = 1
  private pinchStartDist = 1
  private petIntensity = 0
  private petUntil = 0
  private spacePetting = false
  private lookTarget = { x: 0, y: 0 }
  private lookSmooth = { x: 0, y: 0 }
  private lastHeartAt = 0
  private lastNoteAt = 0
  private lastMeowAt = 0
  private lastTime = 0
  private elapsed = 0
  private toastTimer = 0
  private frameSamples = 0
  private frameAccum = 0

  // Photo-to-3D Studio state
  private studioSource: HTMLImageElement | HTMLCanvasElement | null = null
  private studioExtracted: ExtractedPhotoResult | null = null
  private studioEarStyle: EarStyle = 'cat'
  private studioFacing: PhotoFacing = 'right'

  // Screenshot Booth state
  private capturedShot: CapturedPhoto | null = null
  private shotStyle: ShotStyle = 'clean'

  // Reusable math objects
  private raycaster = new THREE.Raycaster()
  private ndc = new THREE.Vector2()
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private tmpVec = new THREE.Vector3()

  constructor() {
    this.initProfiles()
    // Start transfer before the synchronous room and WebGL setup.
    void this.loadPet(this.presets[0], true).catch(()=>this.showLoadError())
    this.initRenderer()
    this.room = new CozySunRoom(this.scene)
    this.scene.add(this.petRoot)

    this.initUI()
    this.initPointerAndKeyboard()
    this.i18n.applyDom()
    this.onResize()
    window.addEventListener('resize', () => this.onResize())

    // Start main render loop
    this.lastTime = performance.now() * 0.001
    requestAnimationFrame(ms => this.loop(ms))
  }

  private initProfiles() {
    this.presets = PRESET_PETS.map(p => ({
      ...p,
      thumbnailUrl: createPresetThumbnail(p)
    }))
    this.customPets = loadSavedCustomPets()
  }

  private initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.06

    this.camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.05, 30)
  }

  private showLoadError(){
    const box=$('boot')
    box.textContent=this.i18n.lang==='zh'?'加载失败，点此重试':'Could not load. Tap to retry'
    box.onclick=()=>location.reload()
  }

  private async loadPet(profile: PetProfile, silent = false) {
    const seq = ++this.loadSeq
    const modelKey = profile.isCustom && profile.morph.earStyle === 'cat' ? 'dango' :
      getModelKeyForPreset(profile.presetPattern, profile.morph.earStyle)
    const boot=$('boot')
    const progress=(fraction:number)=>{
      if(seq===this.loadSeq && !boot.hidden){
        boot.style.setProperty('--progress',String(fraction))
        boot.setAttribute('aria-valuenow',String(Math.round(fraction*100)))
      }
    }
    progress(.04)
    const [surface, customCanvas] = await Promise.all([
      loadGlbPetSurface(modelKey, profile.morph, value=>progress(.08+.77*value)),
      profile.coatDataUrl ? loadCoatCanvasFromDataUrl(profile.coatDataUrl) : Promise.resolve(null)
    ])
    // Guard against rapid clicks in pet gallery
    if (seq !== this.loadSeq) return
    progress(.90)
    this.activePet = profile

    if (this.customCoatTexture) {
      this.customCoatTexture.dispose()
      this.customCoatTexture = null
    }
    if (customCanvas) {
      this.customCoatTexture = createCoatTextureFromCanvas(customCanvas)
    }

    this.reactions.endStroke()
    this.reactions.brushTrail.length = 0
    this.surface = surface
    if (!this.skeleton) {
      this.skeleton = new PetSkeleton(surface.rig, surface.isCurledBackTail)
    } else {
      this.skeleton.setBindRig(surface.rig, surface.isCurledBackTail)
    }

    this.skeleton.setContactSurface(surface)

    if (!this.furSystem) {
      this.furSystem = new PetFurSystem(surface, this.customCoatTexture, profile.morph)
      this.petRoot.add(this.furSystem.group)
    } else {
      this.furSystem.build(surface, this.customCoatTexture, profile.morph)
    }

    const isDog = profile.species === 'dog' || modelKey === 'shiba-inu-dog'
    if (!this.faceDetails) {
      this.faceDetails = new PetFaceAndPaws(profile.morph, surface.face, isDog)
      this.petRoot.add(this.faceDetails.group)
    } else {
      this.faceDetails.rebuild(profile.morph, surface.face, isDog)
    }

    // Re-apply current room lighting & retro mode to fresh fur shader
    this.syncLightingToFur()
    this.furSystem.setRetro(this.isRetro)

    if(!boot.hidden)requestAnimationFrame(()=>requestAnimationFrame(()=>{
      progress(1)
      boot.classList.add('ready')
      window.setTimeout(()=>{boot.hidden=true},250)
    }))
    // Update HUD pet title
    this.updatePetHeaderName()
    this.renderGalleryGrid()
    if (!silent) {
      this.showToast(this.i18n.lang === 'zh' ? `${profile.nameZh} 来啦！` : `${profile.nameEn} is here!`)
    } else {
      this.showToast(this.i18n.t('ready'), 1600)
    }
  }

  private syncLightingToFur() {
    if (!this.furSystem) return
    const cfg = this.room.applyTheme(this.roomThemes[this.roomThemeIdx], this.scene)
    this.furSystem.setLighting(
      new THREE.Vector3(...cfg.sunDir).normalize(),
      new THREE.Color(cfg.sunColor),
      new THREE.Color(cfg.skyColor),
      new THREE.Color(cfg.groundColor)
    )
  }

  private updatePetHeaderName() {
    if (!this.activePet) return
    $('pet-name').textContent = this.i18n.lang === 'zh' ? this.activePet.nameZh : this.activePet.nameEn
  }

  private showToast(msg: string, duration = 1800) {
    const el = $('status-toast')
    el.textContent = msg
    el.classList.add('show')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), duration)
  }

  private onResize() {
    const w = window.innerWidth
    const h = window.innerHeight
    const dpr = this.isRetro ? Math.min(0.45, 320 / Math.max(w, 320)) : Math.min(matchMedia("(pointer: coarse)").matches || Math.min(w,h)<540 ? 1.5:1.75, window.devicePixelRatio || 1)
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  // ==================== UI WIRING ====================
  private initUI() {
    this.i18n.onChange(() => {
      this.updatePetHeaderName()
      this.renderDanceChips()
      this.renderGalleryGrid()
      this.syncTipText()
    })

    // Pose Dock Buttons
    document.querySelectorAll<HTMLButtonElement>('.pose-nav button[data-pose]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pose = btn.dataset.pose as PoseId
        this.setPose(pose)
      })
    })

    // Header Actions
    $('btn-lang').addEventListener('click', () => this.i18n.toggle())
    $('btn-retro').addEventListener('click', () => this.toggleRetro())
    $('btn-theme').addEventListener('click', () => this.cycleTheme())
    $('btn-camera').addEventListener('click', () => this.openScreenshotBooth())
    $('btn-gallery').addEventListener('click', () => this.openModal('modal-gallery'))
    $('pet-badge-btn').addEventListener('click', () => this.openModal('modal-gallery'))
    $('btn-upload').addEventListener('click', () => this.openModal('modal-studio'))
    $('gallery-open-upload').addEventListener('click', () => {
      this.closeModal('modal-gallery')
      this.openModal('modal-studio')
    })

    // Fullscreen
    const expandBtn = $('btn-expand')
    if (!document.fullscreenEnabled) expandBtn.hidden = true
    expandBtn.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch { /* ignore */ }
    })
    document.addEventListener('fullscreenchange', () => {
      document.body.classList.toggle('expanded', !!document.fullscreenElement)
    })

    // Right Rail Controls
    $('btn-plus').addEventListener('click', () => this.camCtrl.zoomBy(1.22))
    $('btn-minus').addEventListener('click', () => this.camCtrl.zoomBy(1 / 1.22))
    $('btn-reset').addEventListener('click', () => {
      this.camCtrl.reset()
      this.walker.resetToCenter()
    })
    $('btn-dance-options').addEventListener('click', () => {
      const panel = $('dance-bar')
      panel.hidden = !panel.hidden
      $('btn-dance-options').setAttribute('aria-expanded', String(!panel.hidden))
    })
    $('btn-music').addEventListener('click', () => {
      const on = !this.sound.musicEnabled
      this.sound.setMusicEnabled(on)
      $('btn-music').setAttribute('aria-pressed', String(on))
    })
    $('btn-sfx').addEventListener('click', () => {
      const on = !this.sound.sfxEnabled
      this.sound.setSfxEnabled(on)
      $('btn-sfx').setAttribute('aria-pressed', String(on))
    })

    // Dance Stage Cam Toggle
    $('btn-stage-cam').addEventListener('click', () => {
      this.camCtrl.stageCam = !this.camCtrl.stageCam
      $('btn-stage-cam').setAttribute('aria-pressed', String(this.camCtrl.stageCam))
    })

    // Modal close buttons & backdrop clicks
    document.querySelectorAll<HTMLElement>('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.closeModal!))
    })
    document.querySelectorAll<HTMLElement>('.modal-backdrop').forEach(bd => {
      bd.addEventListener('click', e => {
        if (e.target === bd) bd.hidden = true
      })
    })

    this.renderDanceChips()
    this.initPhotoStudioUI()
    this.initScreenshotBoothUI()
  }

  private renderDanceChips() {
    const danceWrap = $('dance-chips')
    const musicWrap = $('music-chips')
    danceWrap.innerHTML = ''
    musicWrap.innerHTML = ''

    for (const d of DANCE_LIST) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'chip-btn'
      btn.setAttribute('aria-pressed', String(d.id === this.activeDance))
      btn.textContent = this.i18n.t(`dance_${d.id}` as TextKey)
      btn.addEventListener('click', () => {
        this.activeDance = d.id
        this.dances.setStyle(d.id)
        // Auto-pair matching signature track when user switches dance style!
        this.activeMusic = d.defaultMusic
        this.sound.switchTrack(this.activeMusic)
        this.renderDanceChips()
      })
      danceWrap.appendChild(btn)
    }

    const musicIds: MusicId[] = ['kawaii', 'disco', 'waltz', 'hiphop', 'samba', 'lofi']
    for (const mid of musicIds) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'chip-btn'
      btn.setAttribute('aria-pressed', String(mid === this.activeMusic))
      btn.textContent = this.i18n.t(`music_${mid}` as TextKey)
      btn.addEventListener('click', () => {
        this.activeMusic = mid
        this.sound.switchTrack(mid)
        if (!this.sound.musicEnabled) {
          this.sound.setMusicEnabled(true)
          $('btn-music').setAttribute('aria-pressed', 'true')
        }
        this.renderDanceChips()
      })
      musicWrap.appendChild(btn)
    }
  }

  private renderGalleryGrid() {
    const grid = $('pet-grid')
    grid.innerHTML = ''
    const all = [...this.presets, ...this.customPets]
    for (const pet of all) {
      const card = document.createElement('div')
      card.className = 'pet-card' + (this.activePet?.id === pet.id ? ' active' : '')
      const name = this.i18n.lang === 'zh' ? pet.nameZh : pet.nameEn
      const badge = this.i18n.lang === 'zh' ? pet.badgeZh : pet.badgeEn
      const photo = new Image()
      photo.src = pet.thumbnailUrl ?? './paw.svg'
      photo.alt = name
      const title = document.createElement('strong')
      title.textContent = name
      const subtitle = document.createElement('span')
      subtitle.textContent = badge
      card.append(photo, title, subtitle)
      card.addEventListener('click', () => {
        void this.loadPet(pet)
        this.closeModal('modal-gallery')
      })

      if (pet.isCustom) {
        const del = document.createElement('button')
        del.type = 'button'
        del.className = 'pet-del-btn'
        del.textContent = '×'
        del.title = this.i18n.t('deletePet')
        del.addEventListener('click', e => {
          e.stopPropagation()
          this.customPets = this.customPets.filter(p => p.id !== pet.id)
          saveCustomPets(this.customPets)
          if (this.activePet.id === pet.id) {
            void this.loadPet(this.presets[0])
          } else {
            this.renderGalleryGrid()
          }
        })
        card.appendChild(del)
      }
      grid.appendChild(card)
    }
  }

  private initPhotoStudioUI() {
    const fileInput = $<HTMLInputElement>('photo-file-input')
    const dropZone = $('drop-zone')
    const bgSlider = $<HTMLInputElement>('slider-bg')
    const fluffSlider = $<HTMLInputElement>('slider-fluff')
    const chonkSlider = $<HTMLInputElement>('slider-chonk')
    const legSlider = $<HTMLInputElement>('slider-leg')
    const eyeInput = $<HTMLInputElement>('input-eye-color')
    const noseInput = $<HTMLInputElement>('input-nose-color')
    const nameInput = $<HTMLInputElement>('input-pet-name')

    const runPreviewAnalysis = (autoPopulate = false) => {
      if (!this.studioSource) return
      const res = analyzePetPhoto(this.studioSource, parseFloat(bgSlider.value))
      this.studioExtracted = res

      $('drop-empty').hidden = true
      $('drop-preview-wrap').hidden = false
      const pCanvas = $<HTMLCanvasElement>('studio-preview-canvas')
      pCanvas.width = res.previewCanvas.width
      pCanvas.height = res.previewCanvas.height
      pCanvas.getContext('2d')!.drawImage(res.previewCanvas, 0, 0)

      if (autoPopulate) {
        this.studioFacing = res.suggestedFacing
        this.syncStudioSegButtons('facing-group', 'facing', this.studioFacing)
        fluffSlider.value = res.suggestedFluff.toFixed(2)
        chonkSlider.value = res.suggestedChonk.toFixed(2)
        eyeInput.value = res.suggestedEyeColor
        noseInput.value = res.suggestedNoseColor
      }
    }

    const handleFile = async (file: File) => {
      try {
        const img = await loadImageFromFile(file)
        this.studioSource = img
        if (!nameInput.value.trim()) {
          nameInput.value = file.name.replace(/\.[^.]+$/, '').slice(0, 12)
        }
        runPreviewAnalysis(true)
      } catch {
        this.showToast('Image load failed')
      }
    }

    fileInput.addEventListener('change', () => {
      const f = fileInput.files?.[0]
      if (f) void handleFile(f)
    })

    dropZone.addEventListener('dragover', e => {
      e.preventDefault()
      dropZone.classList.add('drag-over')
    })
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'))
    dropZone.addEventListener('drop', e => {
      e.preventDefault()
      dropZone.classList.remove('drag-over')
      const f = e.dataTransfer?.files?.[0]
      if (f) void handleFile(f)
    })

    $('btn-sample-photo').addEventListener('click', () => {
      this.studioSource = createSamplePetPhotoCanvas()
      if (!nameInput.value.trim()) {
        nameInput.value = this.i18n.lang === 'zh' ? '布丁' : 'Pudding'
      }
      runPreviewAnalysis(true)
    })

    bgSlider.addEventListener('input', () => runPreviewAnalysis(false))

    document.querySelectorAll<HTMLButtonElement>('#sleep-style-group button').forEach(b => {
      b.addEventListener('click', () => this.syncStudioSegButtons('sleep-style-group', 'sleep', b.dataset.sleep!))
    })

    document.querySelectorAll<HTMLButtonElement>('#ear-style-group button').forEach(b => {
      b.addEventListener('click', () => {
        this.studioEarStyle = b.dataset.ear as EarStyle
        this.syncStudioSegButtons('ear-style-group', 'ear', this.studioEarStyle)
      })
    })

    document.querySelectorAll<HTMLButtonElement>('#facing-group button').forEach(b => {
      b.addEventListener('click', () => {
        this.studioFacing = b.dataset.facing as PhotoFacing
        this.syncStudioSegButtons('facing-group', 'facing', this.studioFacing)
      })
    })

    $('btn-generate-3d').addEventListener('click', async () => {
      if (!this.studioExtracted) {
        this.showToast(this.i18n.t('uploadFirst'), 2200)
        return
      }
      const prog = $('gen-progress')
      const fill = $('gen-bar-fill')
      const txt = $('gen-step-text')
      const btn = $<HTMLButtonElement>('btn-generate-3d')
      btn.disabled = true
      prog.hidden = false

      const progress = async (key: TextKey, percent: number) => {
        txt.textContent = this.i18n.t(key)
        fill.style.width = `${percent}%`
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      }
      const extracted = this.studioExtracted
      try {
        await progress('genStep2', 35)
        const { profile } = buildCustomPetProfile({
          name: nameInput.value.trim() || (this.i18n.lang === 'zh' ? '小乖' : 'Buddy'),
          earStyle: this.studioEarStyle,
          sleepStyle: document.querySelector<HTMLButtonElement>('#sleep-style-group [aria-pressed=true]')?.dataset.sleep as PetProfile['morph']['sleepStyle'],
          facing: this.studioFacing,
          furLength: parseFloat(fluffSlider.value),
          chonkiness: parseFloat(chonkSlider.value),
          legLength: parseFloat(legSlider.value),
          eyeColor: eyeInput.value,
          noseColor: noseInput.value,
          extracted
        })
        await progress('genStep3', 65)
        this.setPose('sit')
        this.walker.resetToCenter()
        this.camCtrl.reset()
        await this.loadPet(profile, true)
        if (this.activePet !== profile) return
        this.customPets.unshift(profile)
        saveCustomPets(this.customPets)
        fill.style.width = '100%'
        this.closeModal('modal-studio')
        this.sound.playMeow(1.1)
        this.showToast(this.i18n.t('genSuccess'), 2600)
      } catch {
        this.showToast(this.i18n.lang === 'zh' ? '生成失败，请换一张全身照试试' : 'Could not build the pet. Try another full-body photo.')
      } finally {
        prog.hidden = true
        fill.style.width = '0%'
        btn.disabled = false
      }
    })
  }

  private syncStudioSegButtons(groupId: string, attr: string, val: string) {
    document.querySelectorAll<HTMLButtonElement>(`#${groupId} button`).forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset[attr] === val))
    })
  }

  private initScreenshotBoothUI() {
    const updatePreview = () => {
      if (!this.capturedShot) return
      const canvas = this.shotStyle === 'clean' ? this.capturedShot.cleanCanvas : this.capturedShot.polaroidCanvas
      $<HTMLImageElement>('shot-preview-img').src = canvas.toDataURL('image/png')
      $('shot-tab-clean').setAttribute('aria-pressed', String(this.shotStyle === 'clean'))
      $('shot-tab-polaroid').setAttribute('aria-pressed', String(this.shotStyle === 'polaroid'))
    }

    $('shot-tab-clean').addEventListener('click', () => { this.shotStyle = 'clean'; updatePreview() })
    $('shot-tab-polaroid').addEventListener('click', () => { this.shotStyle = 'polaroid'; updatePreview() })

    $('btn-shot-download').addEventListener('click', async () => {
      if (!this.capturedShot) return
      const canvas = this.shotStyle === 'clean' ? this.capturedShot.cleanCanvas : this.capturedShot.polaroidCanvas
      const name = `${this.capturedShot.petName}-${this.shotStyle}-${Date.now()}.png`
      await downloadCanvasPng(canvas, name)
      this.showToast(this.i18n.t('photoSaved'))
    })

    $('btn-shot-copy').addEventListener('click', async () => {
      if (!this.capturedShot) return
      const canvas = this.shotStyle === 'clean' ? this.capturedShot.cleanCanvas : this.capturedShot.polaroidCanvas
      const ok = await copyCanvasToClipboard(canvas)
      this.showToast(ok ? this.i18n.t('photoCopied') : this.i18n.t('photoSaved'))
      if (!ok) await downloadCanvasPng(canvas, `${this.capturedShot.petName}-${Date.now()}.png`)
    })

    $('btn-shot-retake').addEventListener('click', () => {
      this.closeModal('modal-shot')
    })

    ;(this as unknown as { updateShotPreview: () => void }).updateShotPreview = updatePreview
  }

  private openScreenshotBooth() {
    this.sound.playShutter()
    const flash = $('shutter-flash')
    flash.classList.add('flash')
    requestAnimationFrame(() => requestAnimationFrame(() => flash.classList.remove('flash')))

    // Boost fur count to maximum 208k strands for razor-sharp HD snapshot!
    const prevStrands = this.furSystem.getStrandCount()
    if (!this.isRetro) this.furSystem.setStrandCount(MAX_STRANDS)
    this.renderer.render(this.scene, this.camera)

    const petName = this.i18n.lang === 'zh' ? this.activePet.nameZh : this.activePet.nameEn
    this.capturedShot = captureStagePhoto(this.canvas, petName)

    if (!this.isRetro) this.furSystem.setStrandCount(prevStrands)
    ;(this as unknown as { updateShotPreview: () => void }).updateShotPreview()
    this.openModal('modal-shot')
  }

  private openModal(id: string) {
    $(id).hidden = false
  }
  private closeModal(id: string) {
    $(id).hidden = true
  }

  // ==================== POSE / MODE CONTROLS ====================
  private setPose(pose: PoseId) {
    const wasWalking = this.activePose === 'walk'
    if (pose === 'dance') {
      const turnOn = this.activePose !== 'dance'
      if (turnOn) {
        this.activePose = 'dance'
        this.targetWeights = [1, 0, 0, 0]
        this.walker.faceToward(this.camera.position.x, this.camera.position.z, 0.36)
        this.reactions.state.roll.wake()
        this.dances.setStyle(this.activeDance)
        this.dances.setActive(true)
        this.sound.startMusic(this.activeMusic)
        this.sound.playMeow(1.06)
      } else {
        this.setPose('sit')
        return
      }
    } else {
      this.activePose = pose
      this.dances.setActive(false)
      this.sound.stopMusic()
      this.reactions.state.roll.wake()
      const map: Record<'sit' | 'sleep' | 'walk' | 'stand', [number, number, number, number]> = {
        sit: [1, 0, 0, 0],
        sleep: [0, 1, 0, 0],
        walk: [0, 0, 1, 0],
        stand: [0, 0, 0, 1]
      }
      this.targetWeights = map[pose]
      if (pose === 'walk') {
        this.walker.pickNextRoamTarget()
      } else if (wasWalking) {
        this.walker.faceToward(this.camera.position.x, this.camera.position.z, 0.48)
      }
    }

    document.querySelectorAll<HTMLButtonElement>('.pose-nav button[data-pose]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.pose === this.activePose))
    })
    const dancing = this.activePose === 'dance'
    document.body.classList.toggle('dancing', dancing)
    $('dance-bar').hidden = true
    $('btn-dance-options').hidden = !dancing
    $('btn-dance-options').setAttribute('aria-expanded', 'false')
    $('btn-music').hidden = !dancing
    this.syncTipText()
  }

  private syncTipText() {
    const el = $('tip-primary')
    let key: TextKey = 'tipPet'
    if (this.activePose === 'dance') key = 'tipDance'
    else if (this.activePose === 'walk') key = 'tipWalk'
    else if (this.reactions.state.roll.bellyUp) key = 'tipBelly'
    el.dataset.i18n = key
    el.textContent = this.i18n.t(key)
  }

  private toggleRetro() {
    this.isRetro = !this.isRetro
    document.body.classList.toggle('retro', this.isRetro)
    $('btn-retro').setAttribute('aria-pressed', String(this.isRetro))
    this.furSystem.setRetro(this.isRetro)
    this.room.setRetro(this.isRetro)
    this.onResize()
  }

  private cycleTheme() {
    this.roomThemeIdx = (this.roomThemeIdx + 1) % this.roomThemes.length
    this.syncLightingToFur()
    const keys: TextKey[] = ['themeSunroom', 'themeSunset', 'themeCozyNight', 'themeMintStudio']
    this.showToast(this.i18n.t(keys[this.roomThemeIdx]), 1200)
  }

  // ==================== POINTER & KEYBOARD ====================
  private rayFromClient(clientX: number, clientY: number): THREE.Ray {
    const rect = this.canvas.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.camera)
    return this.raycaster.ray
  }

  private pickPet(clientX: number, clientY: number) {
    if (!this.skeleton || !this.surface) return null
    const ray = this.rayFromClient(clientX, clientY)
    this.petRoot.updateMatrixWorld()
    return pickPetBody(ray, this.petRoot.matrixWorld, this.skeleton.matrices, this.surface)
  }

  private initPointerAndKeyboard() {
    const c = this.canvas

    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.downPos = { x: e.clientX, y: e.clientY }
      this.dragDist = 0

      if (this.pointers.size >= 2) {
        this.pointerMode = 'pinch'
        const [a, b] = Array.from(this.pointers.values())
        this.pinchStartDist = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y))
        this.pinchStartZoom = this.camCtrl.targetZoom
        this.reactions.endStroke()
        return
      }

      const hit = e.button === 0 && !e.shiftKey ? this.pickPet(e.clientX, e.clientY) : null
      if (hit) {
        this.pointerMode = 'pet'
        c.className = 'petting'
        this.handlePetContact(hit, e.clientX, e.clientY, true)
      } else {
        this.pointerMode = 'orbit'
        c.className = 'dragging'
      }
    })

    let hoverAt=-Infinity
    c.addEventListener('pointermove', e => {
      const prev = this.pointers.get(e.pointerId)
      if (!prev) {
        if (e.pointerType === 'mouse' && this.pointers.size === 0 && e.timeStamp-hoverAt>=1000/15) {
          hoverAt=e.timeStamp
          c.classList.toggle('pettable', !!this.pickPet(e.clientX, e.clientY))
        }
        return
      }

      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      this.dragDist += Math.hypot(dx, dy)
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

      if (this.pointers.size >= 2) {
        const [a, b] = Array.from(this.pointers.values())
        const dist = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y))
        this.camCtrl.setZoom(this.pinchStartZoom * (dist / this.pinchStartDist))
        return
      }

      if (this.pointerMode === 'orbit') {
        const scale = Math.min(window.innerWidth, window.innerHeight)
        this.camCtrl.orbit((dx * 5.0) / scale, (dy * 3.0) / window.innerHeight)
      } else if (this.pointerMode === 'pet') {
        const hit = this.pickPet(e.clientX, e.clientY)
        if (hit) {
          this.handlePetContact(hit, e.clientX, e.clientY, false)
        } else {
          this.reactions.endStroke()
        }
      }
    })

    const onRelease = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return
      // Short click on empty wooden floor in Walk mode -> call the cat right over to that spot!
      if (this.pointerMode === 'orbit' && this.dragDist < 8 && this.activePose === 'walk') {
        const ray = this.rayFromClient(e.clientX, e.clientY)
        if (ray.intersectPlane(this.floorPlane, this.tmpVec)) {
          if (Math.hypot(this.tmpVec.x, this.tmpVec.z) < 2.2) {
            this.walker.setUserTarget(this.tmpVec.x, this.tmpVec.z)
            this.room.triggerFloorRipple(this.tmpVec.x, this.tmpVec.z)
            this.sound.playMeow(1.18)
            this.reactions.triggerMeow()
            this.showToast(this.i18n.t('walkHere'), 1100)
          }
        }
      }
      if (this.pointers.size === 0) {
        this.pointerMode = ''
        this.reactions.endStroke()
        c.className = ''
      }
    }
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      c.addEventListener(ev, onRelease)
    }

    c.addEventListener('contextmenu', e => e.preventDefault())
    c.addEventListener('dblclick', e => {
      if (!this.pickPet(e.clientX, e.clientY)) this.camCtrl.reset()
    })

    window.addEventListener(
      'wheel',
      e => {
        // Don't hijack scroll inside modals
        if ((e.target as HTMLElement)?.closest('.modal-card, .dance-bar')) return
        e.preventDefault()
        const factor = Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016))
        this.camCtrl.zoomBy(factor)
      },
      { passive: false }
    )

    // Keyboard shortcuts matching & extending Niannian
    window.addEventListener('keydown', e => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '1') this.setPose('stand')
      else if (e.key === '2') this.setPose('sit')
      else if (e.key === '3') this.setPose('sleep')
      else if (e.key === '4') this.setPose('walk')
      else if (e.key === '5') this.setPose('dance')
      else if (e.key === 'ArrowLeft') this.camCtrl.orbit(-0.18, 0)
      else if (e.key === 'ArrowRight') this.camCtrl.orbit(0.18, 0)
      else if (e.key === 'ArrowUp') this.camCtrl.orbit(0, 0.12)
      else if (e.key === 'ArrowDown') this.camCtrl.orbit(0, -0.12)
      else if (e.key === '+' || e.key === '=') this.camCtrl.zoomBy(1.15)
      else if (e.key === '-') this.camCtrl.zoomBy(1 / 1.15)
      else if (e.key === '0' || e.key.toLowerCase() === 'r') {
        this.camCtrl.reset()
        this.walker.resetToCenter()
      } else if (e.key.toLowerCase() === 'p') {
        this.toggleRetro()
      } else if (e.key === ' ') {
        e.preventDefault()
        this.spacePetting = true
        this.petUntil = this.elapsed + 1.0
        this.spawnHeart(window.innerWidth * 0.5, window.innerHeight * 0.38)
      } else if (e.key === 'Escape') {
        this.closeModal('modal-gallery')
        this.closeModal('modal-studio')
        this.closeModal('modal-shot')
      }
    })
    window.addEventListener('keyup', e => {
      if (e.key === ' ') this.spacePetting = false
    })
  }

  private handlePetContact(
    hit: NonNullable<ReturnType<typeof pickPetBody>>,
    clientX: number,
    clientY: number,
    isTap: boolean
  ) {
    this.petUntil = this.elapsed + 0.72

    this.reactions.addBrushStroke(hit.bindPoint, this.elapsed)

    // Gaze gently toward user's petting hand
    const nx = clientX / window.innerWidth - 0.5
    const ny = 0.42 - clientY / window.innerHeight
    this.lookTarget.x = Math.max(-1, Math.min(1, -nx * 1.4))
    this.lookTarget.y = Math.max(-1, Math.min(1, ny * 1.1))

    // Specific delightful anatomical reactions!
    if (isTap && hit.region.startsWith('paw')) {
      const legIdx = parseInt(hit.region.slice(3), 10)
      this.reactions.triggerPawReflex(legIdx)
      this.sound.playPawBoop()
      this.showToast(this.i18n.t('pawTap'), 1000)
    } else if (hit.region === 'earL') {
      this.reactions.triggerEarFlick(0)
    } else if (hit.region === 'earR') {
      this.reactions.triggerEarFlick(1)
    } else if (hit.region === 'tail') {
      this.reactions.triggerTailSwish()
    } else if ((hit.region === 'chin' || hit.region === 'head') && this.elapsed - this.lastMeowAt > 3.2) {
      this.lastMeowAt = this.elapsed
      this.reactions.triggerMeow()
      this.sound.playMeow(0.95 + Math.random() * 0.2)
    }

    this.spawnHeart(clientX, clientY)
  }

  private spawnHeart(x: number, y: number) {
    if (this.elapsed - this.lastHeartAt < 0.26) return
    this.lastHeartAt = this.elapsed
    const el = document.createElement('div')
    el.className = 'float-heart'
    el.style.left = `${x}px`
    el.style.top = `${y - 16}px`
    el.style.setProperty('--drift', `${Math.random() * 68 - 34}px`)
    el.style.setProperty('--angle', `${Math.random() * 44 - 22}deg`)
    el.innerHTML = '<svg viewBox="0 0 26 24"><path d="M13 22C-11 7 6-5 13 5C21-5 37 7 13 22Z"/></svg>'
    $('fx-layer').appendChild(el)
    el.addEventListener('animationend', () => el.remove())
  }

  private spawnDanceNote() {
    if (this.elapsed - this.lastNoteAt < 0.29) return
    this.lastNoteAt = this.elapsed
    // Project pet head world position to screen for cute rising music notes!
    const p = new THREE.Vector3(...this.surface.rig.head).applyMatrix4(this.skeleton.matrices[4])
    p.y += .087
    p.applyMatrix4(this.petRoot.matrixWorld).project(this.camera)
    const sx = (p.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 110
    const sy = (-p.y * 0.5 + 0.5) * window.innerHeight
    const glyphs = ['♪', '♫', '✦', '♬']
    const el = document.createElement('div')
    el.className = 'float-note'
    el.textContent = glyphs[Math.floor(Math.random() * glyphs.length)]
    el.style.left = `${sx}px`
    el.style.top = `${sy}px`
    el.style.setProperty('--drift', `${Math.random() * 80 - 40}px`)
    el.style.setProperty('--angle', `${Math.random() * 34 - 17}deg`)
    $('fx-layer').appendChild(el)
    el.addEventListener('animationend', () => el.remove())
  }

  // ==================== MAIN ANIMATION LOOP ====================
  private loop(ms: number) {
    requestAnimationFrame(next => this.loop(next))

    const nowSec = ms * 0.001
    const dt = Math.min(0.06, Math.max(0.001, nowSec - this.lastTime))
    this.lastTime = nowSec
    this.elapsed += dt

    if (!this.skeleton || !this.furSystem) return

    // Preserve velocity across interrupted pose changes. The exact critically
    // damped solution eases into a new pose without kicking the tail on frame one.
    const onBack = this.activePet.morph.sleepStyle === 'supine'
    const returning = this.reactions.state.roll.stepBackSleep(dt, onBack && this.activePose==='sleep', this.poseWeights[1])
    const rate = 4.95
    const decay = Math.exp(-rate * dt)
    for (let i = 0; i < 4; i++) {
      const goal = returning && onBack ? Number(i===1) : this.targetWeights[i]
      const delta = this.poseWeights[i] - goal
      const velocity = this.poseVelocity[i]
      const slope = velocity + rate * delta
      this.poseWeights[i] = goal + (delta + slope * dt) * decay
      this.poseVelocity[i] = (velocity - rate * slope * dt) * decay
    }

    // 2. Petting & Reaction updates
    const touching = (this.pointerMode === 'pet' && this.reactions.inContact) || this.spacePetting
    const isPetting = touching || this.elapsed < this.petUntil
    this.petIntensity += ((isPetting ? 1 : 0) - this.petIntensity) * (1 - Math.exp(-(isPetting ? 8 : 3.5) * dt))

    if (!touching) {
      this.lookTarget.x *= Math.exp(-3 * dt)
      this.lookTarget.y *= Math.exp(-3 * dt)
    }
    this.lookSmooth.x += (this.lookTarget.x - this.lookSmooth.x) * (1 - Math.exp(-6 * dt))
    this.lookSmooth.y += (this.lookTarget.y - this.lookSmooth.y) * (1 - Math.exp(-6 * dt))

    const wasBellyUp = this.reactions.state.roll.bellyUp
    const allowRoll = this.activePose !== 'dance' && this.activePose !== 'walk'
    const { startedRoll } = this.reactions.step(
      dt,
      touching,
      this.petIntensity,
      this.poseWeights[1] > 0.5,
      this.camCtrl.yaw + this.walker.heading,
      allowRoll
    )
    if (startedRoll) {
      this.showToast(this.i18n.t('bellyRoll'), 1700)
      this.sound.playMeow(0.95)
    }
    if (wasBellyUp !== this.reactions.state.roll.bellyUp) {
      this.syncTipText()
    }

    // Update Purr Audio & Affection Counter
    this.sound.setPurrLevel(this.reactions.state.purrLevel)
    $('affection-val').textContent = String(Math.round(this.reactions.state.affection))

    // 3. True Root-Motion Walking across the sunlit room!
    const roll = this.reactions.state.roll
    const ready = 1 - Math.max(roll.gather,this.poseWeights[1])
    const walking = this.activePose === 'walk'
    this.walker.step(dt, walking ? this.poseWeights[2] * ready : 0, this.surface.rig.legScale, touching || roll.active)
    this.petRoot.position.copy(this.walker.pos)
    this.petRoot.rotation.y = this.walker.heading

    // 4. Beat-Synchronized Dance Choreography!
    const trackMeta = MUSIC_TRACKS[this.activeMusic]
    const danceSample = this.dances.step(roll.active || returning ? 0 : dt, trackMeta.bpm)
    const danceMeta = DANCE_LIST.find(d => d.id === this.activeDance) ?? DANCE_LIST[0]
    if (danceSample && danceSample.blend > 0.5 && danceSample.sparkleTrigger) {
      this.spawnDanceNote()
    }

    // 5. Solve 28-Bone Skeleton Rig!
    this.skeleton.update({
      time: this.elapsed,
      weights: this.poseWeights,
      walkPhase: this.walker.walkPhase,
      walkSpeed: this.walker.normalizedSpeed,
      ground: this.walker,
      turnRate: this.walker.turnRate,
      petIntensity: this.petIntensity,
      lookX: this.lookSmooth.x,
      lookY: this.lookSmooth.y,
      transition:this.poseVelocity[1]+.32*this.poseVelocity[0],
      reaction: this.reactions.state,
      dance: danceSample,
      morph: this.activePet.morph
    })

    // Deep sleep closes the eyelids without activating the smile muscles.
    // The lid reopens part way as the cat leans into the petting hand.
    const asleep = THREE.MathUtils.smoothstep(this.poseWeights[1], .27, .97) *
      (1-THREE.MathUtils.smoothstep(roll.phase,.32,1.25))
    // Use one pose for the skin, fur and whiskers.
    this.furSystem.update(
      this.elapsed,
      this.skeleton.matrices,
      this.reactions.brushTrail,
      Math.max(this.reactions.state.blink,asleep),
      this.reactions.state.happySquint,
      danceSample?.blend ?? 0,
      this.reactions.state.glance*(1-this.poseWeights[2])
    )
    this.faceDetails.update(this.skeleton.matrices)

    // Compute exact live world XZ positions + ground proximity for all 4 paws -> crisp grounded paw contact shadows!
    this.petRoot.updateMatrixWorld()
    const rig = this.surface.rig
    const pawDefs: Array<[number, [number, number, number]]> = [
      [16, rig.fl[3]],
      [19, rig.fr[3]],
      [22, rig.hl[3]],
      [25, rig.hr[3]]
    ]
    for (let i = 0; i < 4; i++) {
      const [bIdx, p0] = pawDefs[i]
      this.tmpVec.set(p0[0], p0[1], p0[2]).applyMatrix4(this.skeleton.matrices[bIdx]).applyMatrix4(this.petRoot.matrixWorld)
      const contact = Math.max(0, Math.min(1, 1 - (this.tmpVec.y - 0.015) / 0.065))
      this.pawWorldArr[i].set(this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, contact)
    }

    const shade = (slot: number, bone: number, point: [number, number, number], radius: number) => {
      this.tmpVec.fromArray(point).applyMatrix4(this.skeleton.matrices[bone]).applyMatrix4(this.petRoot.matrixWorld)
      this.room.setBodyShadow(slot, this.tmpVec, radius)
    }
    shade(0, 0, rig.pelvis, rig.modelKey === 'dango' ? .094 : .082)
    shade(1, 1, rig.spine, rig.modelKey === 'dango' ? .092 : .08)
    shade(2, 2, rig.chest, rig.modelKey === 'dango' ? .092 : .082)
    shade(3, 4, rig.head, rig.modelKey === 'dango' ? 0.073 : 0.069)
    // Project the whole tail chain, including the resting tip.
    for (let i=0;i<=6;i++){
      shade(4+i,8+Math.min(i,5),rig.tail[i],rig.modelKey==='dango' ? .024-.00095*i : .027)
    }

    // 7. Update Cozy Sunlit Room (animated dappled leaves, fluttering curtain, dynamic 4-paw contact shadows, dance glow!)
    this.room.update(
      dt,
      this.elapsed,
      this.walker.pos,
      this.walker.heading,
      Math.max(roll.gather, this.poseWeights[0] + this.poseWeights[1]),
      danceSample ? danceSample.blend : 0,
      danceMeta.accentColor,
      danceSample ? danceSample.beatPulse : 0,
      this.pawWorldArr
    )

    // 8. Update 360° Orbit & Soft Walk-Follow Camera
    // The relaxed walking tail reaches well past the rump. Pass its
    // actual position so framing also follows the transition to rest.
    const tailReach = walking && rig.modelKey === 'dango'
      ? -this.tmpVec.fromArray(rig.tail[6]).applyMatrix4(this.skeleton.matrices[13]).x : 0
    this.camCtrl.update(
      this.camera,
      dt,
      this.elapsed,
      this.walker.pos,
      this.walker.heading,
      this.activePose === 'walk',
      Math.max(roll.phase, onBack ? (roll.sleepTurn??0)*1.45 : 0),
      this.activePose === 'dance',
      Math.max(this.poseWeights[1], roll.gather),
      this.tmpVec.fromArray(rig.head).applyMatrix4(this.skeleton.matrices[4]).y,
      !$('dance-bar').hidden,
      this.poseWeights[0] * ready,
      this.tmpVec.applyMatrix4(this.petRoot.matrixWorld),
      tailReach
    )

    // 9. Adaptive Fur LOD to keep silky smooth FPS on any GPU
    if (!this.isRetro && !touching && this.petIntensity < 0.05 && this.elapsed > 1.5 && !document.hidden) {
      this.frameAccum += dt
      if (++this.frameSamples >= 16) {
        const avgMs = (this.frameAccum / this.frameSamples) * 1000
        const cur = this.furSystem.getStrandCount()
        if (avgMs > 20 && cur > MIN_STRANDS) {
          this.furSystem.setStrandCount(Math.max(MIN_STRANDS, cur * .81))
        } else if (avgMs < 17 && cur < Math.min(DEFAULT_STRANDS, this.furSystem.strandLimit)) {
          this.furSystem.setStrandCount(Math.min(DEFAULT_STRANDS, cur + 4500))
        }
        this.frameSamples = 0
        this.frameAccum = 0
      }
    }

    this.renderer.render(this.scene, this.camera)
  }
}

new FluffyPetApp()

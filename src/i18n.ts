import type { Lang } from './types'

export const translations = {
  zh: {
    appTitle: '毛茸茸 3D · 互动宠物乐园',
    subtitle: '3D 软毛宠物互动',
    // Header actions
    myPets: '换宠物',
    uploadPet: '照片生成3D',
    retro: 'PS1 复古',
    theme: '场景光线',
    camera: '拍照截图',
    expand: '全屏',
    collapse: '退出全屏',
    langSwitch: 'EN',
    langTitle: 'Switch to English',
    // Rail
    music: '音乐开关',
    soundFx: '猫咪音效',
    plus: '放大',
    minus: '缩小',
    reset: '重置视角',
    // Poses
    sit: '坐下',
    loaf: '揣手',
    stand: '站立',
    walk: '自由走',
    dance: '跳舞',
    // Tips
    tipPet: '轻抚小猫看软毛起伏 · 长摸会翻肚皮',
    tipBelly: '正在露肚皮！摸摸肚肚或轻戳粉肉垫',
    tipWalk: '小猫正在屋里散步 · 点击地板叫它过来',
    tipDance: '选一种舞姿和音乐一起摇摆 · 可自由旋转视角',
    tipRotate: '拖动空白处 360° 旋转 · 滚轮缩放',
    // Mood / status
    loading: '正在梳理 12 万根柔软猫毛…',
    ready: '可以摸摸它啦',
    purring: '咕噜咕噜好舒服…',
    bellyRoll: '翻肚皮撒娇啦！',
    pawTap: '缩爪爪！好痒~',
    meow: '喵~',
    walkHere: '哒哒哒跑过来啦~',
    photoSaved: '高清照片已保存！',
    photoCopied: '照片已复制到剪贴板！',
    // Room themes
    themeSunroom: '暖阳木屋',
    themeSunset: '落日橘光',
    themeCozyNight: '晚安台灯',
    themeMintStudio: '薄荷影棚',
    // Dances
    danceTitle: '舞蹈种类',
    musicTitle: '背景音乐',
    stageCam: '舞台镜头',
    autoPair: '舞曲同步',
    dance_bop: '萌猫摇摆',
    dance_disco: '复古迪斯科',
    dance_waltz: '优雅华尔兹',
    dance_hiphop: '街头嘻哈',
    dance_samba: '狂欢桑巴',
    dance_lofi: '慵懒踩奶',
    music_kawaii: '甜心电音',
    music_disco: '迪斯科律动',
    music_waltz: '八音盒圆舞曲',
    music_hiphop: 'chill 嘻哈',
    music_samba: '热带桑巴',
    music_lofi: '午后 Lo-Fi',
    // Pet Gallery & Photo-to-3D Studio
    galleryTitle: '宠物之家',
    gallerySubtitle: '选择内置萌宠，或上传自家宠物全身照生成专属 3D 软毛模型',
    customBadge: '照片生成',
    uploadNewBtn: '上传宠物全身照生成 3D',
    deletePet: '删除',
    studioTitle: '照片生成专属 3D 萌宠',
    studioSubtitle: '上传一张清晰的宠物全身照（侧面或 3/4 视角效果最佳），在本地智能提取毛色花纹与体型并生成可抚摸、可走路、可跳舞的 3D 模型',
    dropHint: '拖拽宠物全身照到这里，或点击选择图片',
    dropSubhint: '支持 JPG / PNG / WebP · 全程浏览器本地处理，不上传隐私',
    trySampleBtn: '用示例宠物照体验',
    stepAnalyze: '智能抠图与花纹分析',
    petNameLabel: '宠物昵称',
    petNamePlaceholder: '给宝贝起个名字，如：布丁',
    speciesLabel: '体型与耳朵',
    earCat: '尖耳猫咪',
    earFolded: '折耳猫',
    earShiba: '柴犬/柯基',
    earFloppy: '垂耳狗狗',
    earBunny: '长耳兔兔',
    facingLabel: '照片中宠物朝向',
    facingRight: '朝右 →',
    facingLeft: '← 朝左',
    facingFront: '正面向前',
    bgSensitivity: '背景抠除强度',
    fluffSlider: '毛发蓬松度',
    chonkSlider: '圆润度',
    legSlider: '腿部比例',
    eyeColorLabel: '瞳孔颜色',
    noseColorLabel: '鼻头颜色',
    generateBtn: '生成专属 3D 软毛模型',
    generating: '正在生成 3D 软毛模型…',
    genStep1: '1/4 分离背景与身体轮廓…',
    genStep2: '2/4 投影真实毛色与斑纹…',
    genStep3: '3/4 雕塑 3D 骨骼与软体网格…',
    genStep4: '4/4 生长 12 万根柔软毛发…',
    genSuccess: '专属 3D 宠物生成成功！快来摸摸它',
    uploadFirst: '请先上传一张宠物全身照，或点击「用示例宠物照体验」',
    // Screenshot modal
    shotTitle: '萌宠写真馆',
    shotClean: '纯净高清原图',
    shotPolaroid: '拍立得明信片',
    shotDownload: '保存 PNG',
    shotCopy: '复制图片',
    shotRetake: '重拍',
    close: '关闭',
    // Preset descriptions
    affection: '亲密度'
  },
  en: {
    appTitle: 'FluffyPet 3D · Interactive Pet Studio',
    subtitle: 'Interactive 3D Fluffy Pet',
    myPets: 'Pets',
    uploadPet: 'Photo to 3D',
    retro: 'PS1',
    theme: 'Lighting',
    camera: 'Snapshot',
    expand: 'Fullscreen',
    collapse: 'Exit fullscreen',
    langSwitch: '中文',
    langTitle: '切换到中文',
    music: 'Music',
    soundFx: 'Pet Sounds',
    plus: 'Zoom in',
    minus: 'Zoom out',
    reset: 'Reset view',
    sit: 'Sit',
    loaf: 'Loaf',
    stand: 'Stand',
    walk: 'Walk',
    dance: 'Dance',
    tipPet: 'Stroke her soft fur · Keep petting to see a belly roll',
    tipBelly: 'Belly up! Rub her tummy or tap a pink paw pad',
    tipWalk: 'Exploring the room · Click anywhere on the floor to call her',
    tipDance: 'Pick dance styles & music tracks · Drag freely for 360° view',
    tipRotate: 'Drag background to orbit 360° · Scroll to zoom',
    loading: 'Grooming 120,000 soft fur strands…',
    ready: 'Ready to pet!',
    purring: 'Purring happily…',
    bellyRoll: 'Belly roll unlocked!',
    pawTap: 'Ticklish toe beans!',
    meow: 'Meow~',
    walkHere: 'Trotting right over~',
    photoSaved: 'High-res photo saved!',
    photoCopied: 'Copied photo to clipboard!',
    themeSunroom: 'Sunroom',
    themeSunset: 'Golden Hour',
    themeCozyNight: 'Cozy Lamp',
    themeMintStudio: 'Mint Studio',
    danceTitle: 'Dance Style',
    musicTitle: 'Music Track',
    stageCam: 'Stage Cam',
    autoPair: 'Sync Track',
    dance_bop: 'Kawaii Bop',
    dance_disco: 'Retro Disco',
    dance_waltz: 'Ballet Waltz',
    dance_hiphop: 'Hip-Hop Bounce',
    dance_samba: 'Samba Zoomies',
    dance_lofi: 'Lo-Fi Knead',
    music_kawaii: 'Kawaii Pop',
    music_disco: 'Disco Groove',
    music_waltz: 'Music-Box Waltz',
    music_hiphop: 'Chill Boom-Bap',
    music_samba: 'Sunny Samba',
    music_lofi: 'Afternoon Lo-Fi',
    galleryTitle: 'Pet Home',
    gallerySubtitle: 'Switch between built-in pets or upload a full-body photo of your own pet to build a 3D fluffy model',
    customBadge: 'From Photo',
    uploadNewBtn: 'Upload Pet Photo → 3D Model',
    deletePet: 'Remove',
    studioTitle: 'Turn Your Pet Photo into 3D',
    studioSubtitle: 'Upload a clear full-body photo of your pet (side or 3/4 view works best). Coat colors, markings & proportions are extracted locally in your browser.',
    dropHint: 'Drop your pet full-body photo here, or click to browse',
    dropSubhint: 'JPG / PNG / WebP · 100% local in-browser processing',
    trySampleBtn: 'Try Sample Pet Photo',
    stepAnalyze: 'Smart Mask & Coat Extraction',
    petNameLabel: 'Pet Name',
    petNamePlaceholder: 'e.g. Pudding, Mochi…',
    speciesLabel: 'Build & Ears',
    earCat: 'Cat Ears',
    earFolded: 'Scottish Fold',
    earShiba: 'Shiba / Corgi',
    earFloppy: 'Floppy Pup',
    earBunny: 'Bunny Ears',
    facingLabel: 'Pet Facing in Photo',
    facingRight: 'Right →',
    facingLeft: '← Left',
    facingFront: 'Front Facing',
    bgSensitivity: 'Background Removal',
    fluffSlider: 'Fur Fluffiness',
    chonkSlider: 'Chonkiness',
    legSlider: 'Leg Length',
    eyeColorLabel: 'Eye Color',
    noseColorLabel: 'Nose Color',
    generateBtn: 'Generate 3D Fluffy Pet',
    generating: 'Generating 3D fluffy pet…',
    genStep1: '1/4 Extracting silhouette & mask…',
    genStep2: '2/4 Projecting coat markings & colors…',
    genStep3: '3/4 Sculpting 3D mesh & skeleton…',
    genStep4: '4/4 Growing 120,000 soft fur strands…',
    genSuccess: 'Your 3D fluffy pet is ready! Give them a pet!',
    uploadFirst: 'Please upload a pet photo first, or click "Try Sample Pet Photo"',
    shotTitle: 'Pet Photo Booth',
    shotClean: 'Clean Full-Res',
    shotPolaroid: 'Polaroid Card',
    shotDownload: 'Save PNG',
    shotCopy: 'Copy Image',
    shotRetake: 'Retake',
    close: 'Close',
    affection: 'Affection'
  }
} as const

export type TextKey = keyof typeof translations.zh

export class I18n {
  lang: Lang
  private listeners: Array<() => void> = []

  constructor() {
    const param = new URLSearchParams(location.search).get('lang')
    if (param === 'zh' || param === 'en') {
      this.lang = param
    } else {
      try {
        const saved = localStorage.getItem('fluffypet.lang')
        this.lang = saved === 'en' ? 'en' : 'zh'
      } catch {
        this.lang = 'zh'
      }
    }
  }

  t(key: TextKey): string {
    return translations[this.lang][key]
  }

  toggle() {
    this.lang = this.lang === 'zh' ? 'en' : 'zh'
    try {
      localStorage.setItem('fluffypet.lang', this.lang)
    } catch { /* ignore */ }
    const url = new URL(location.href)
    url.searchParams.set('lang', this.lang)
    history.replaceState(history.state, '', url)
    this.applyDom()
    this.listeners.forEach(fn => fn())
  }

  onChange(fn: () => void) {
    this.listeners.push(fn)
  }

  applyDom() {
    document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en'
    document.title = this.t('appTitle')
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n as TextKey
      if (k && translations[this.lang][k]) el.textContent = this.t(k)
    })
    document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach(el => {
      const k = el.dataset.i18nTitle as TextKey
      if (k && translations[this.lang][k]) {
        el.title = this.t(k)
        el.setAttribute('aria-label', this.t(k))
      }
    })
    document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach(el => {
      const k = el.dataset.i18nPlaceholder as TextKey
      if (k && translations[this.lang][k]) el.placeholder = this.t(k)
    })
  }
}

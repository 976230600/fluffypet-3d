import type { Lang } from './types'

export const translations = {
  zh: {
    appTitle: '毛茸茸 3D · 互动宠物乐园',
    subtitle: '3D 软毛宠物互动',
    // Header actions
    myPets: '换宠物',
    customize: '自定义',
    uploadPet: '用照片自定义宠物',
    retro: 'PS1 复古',
    theme: '换光线',
    camera: '拍照截图',
    expand: '全屏',
    collapse: '退出全屏',
    langSwitch: 'EN',
    langTitle: 'Switch to English',
    // Rail
    view: '视角',
    music: '音乐开关',
    soundFx: '音效',
    plus: '放大',
    minus: '缩小',
    reset: '重置视角',
    // Poses
    poses: '动作',
    sit: '坐姿', sleep: '睡姿',
    favouriteSleep: '最爱睡姿', sphinx: '斯芬克斯卧', loaf: '农民揣', supine: '仰着睡',
    stand: '站立',
    walk: '走路',
    dance: '跳舞',
    // Tips
    tipPet: '多摸一会儿就会翻身',
    tipBelly: '摸摸肚子，碰碰小爪',
    tipWalk: '点地板叫它过来',
    danceOptions: '舞步和音乐',
    tipDance: '点音符选舞曲，再点跳舞停下',
    tipRotate: '拖动背景转视角',
    // Mood / status
    loading: '正在梳毛…',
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
    danceTitle: '舞步',
    musicTitle: '音乐',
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
    customBadge: '照片生成',
    uploadNewBtn: '上传宠物全身照生成 3D',
    deletePet: '删除',
    studioTitle: '自定义宠物',
    studioSubtitle: '选择一张全身照，给 3D 宠物换上照片里的毛色。侧面或斜侧面效果更好。',
    dropHint: '拖拽宠物全身照到这里，或点击选择图片',
    dropSubhint: 'JPG / PNG / WebP · 照片仅在本机处理',
    trySampleBtn: '试用示例照片',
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
    genStep2: '正在提取毛色和斑纹…',
    genStep3: '正在调整体型和毛发…',
    genStep4: '4/4 梳理毛发…',
    genSuccess: '专属 3D 宠物生成成功！快来摸摸它',
    uploadFirst: '请先选择宠物全身照，或点击「试用示例照片」',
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
    myPets: 'Switch pets',
    customize: 'Customize',
    uploadPet: 'Customize a pet from a photo',
    retro: 'PS1',
    theme: 'Lighting',
    camera: 'Snapshot',
    expand: 'Fullscreen',
    collapse: 'Exit fullscreen',
    langSwitch: '中文',
    langTitle: '切换到中文',
    view: 'View',
    music: 'Toggle music',
    soundFx: 'Sounds',
    plus: 'Zoom in',
    minus: 'Zoom out',
    reset: 'Reset view',
    poses: 'Poses',
    sit: 'Sit',
    sleep: 'Sleep', favouriteSleep: 'Favourite sleep pose', sphinx: 'Sphinx', loaf: 'Loaf', supine: 'Belly up',
    stand: 'Stand',
    walk: 'Walk',
    dance: 'Dance',
    tipPet: 'Keep petting for a belly roll',
    tipBelly: 'Rub the belly or tap a paw',
    tipWalk: 'Tap the floor to call your pet',
    danceOptions: 'Dance and music',
    tipDance: 'Tap ♪ for music, Dance to stop',
    tipRotate: 'Drag to rotate',
    loading: 'Brushing the fur…',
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
    danceTitle: 'Dance',
    musicTitle: 'Music',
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
    customBadge: 'From Photo',
    uploadNewBtn: 'Upload Pet Photo → 3D Model',
    deletePet: 'Remove',
    studioTitle: 'Customize your pet',
    studioSubtitle: 'Choose a full-body photo to give a 3D pet the same coat colors. A side or three-quarter view works best.',
    dropHint: 'Drop your pet full-body photo here, or click to browse',
    dropSubhint: 'JPG / PNG / WebP · Processed on this device',
    trySampleBtn: 'Try a sample',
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
    genStep2: 'Sampling coat colors…',
    genStep3: 'Fitting the coat and body…',
    genStep4: '4/4 Brushing the fur…',
    genSuccess: 'Your 3D fluffy pet is ready! Give them a pet!',
    uploadFirst: 'Choose a pet photo or click “Try a sample” first.',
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

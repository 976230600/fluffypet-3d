export type Lang = 'zh' | 'en'
export type RoomThemeId = 'sunroom'
export const actions = ['SitIdle','Loaf','StandIdle','Walk','SleepCurl','Playful'] as const
export type Pose = (typeof actions)[number]
export type Clip = Pose | 'PetRoll' | 'Meow'

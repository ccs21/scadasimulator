import { BASIC } from './courses/basic'
import { ROOM } from './courses/room'
import { PLANT_LESSONS } from './courses/plant'
import type { Lesson } from './courses/kit'
export * from './courses/kit'
export { SMALL } from './courses/steps'
export const LESSONS: Lesson[] = [...BASIC, ...ROOM, ...PLANT_LESSONS]

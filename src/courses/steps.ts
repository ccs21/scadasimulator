// 작은 과정 모음. 큰 과정 번호마다 단품 만들기와 합치기를 차례로 둔다.
import { Lesson } from './kit'
import { S2, S3, S4, S5, S6, S7 } from './steps2'
import { S8 } from './steps8'
export const SMALL: Lesson[] = [...S2, ...S3, ...S4, ...S5, ...S6, ...S7, ...S8]

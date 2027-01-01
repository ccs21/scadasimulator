// 작은 과정 모음. 큰 과정 번호마다 단품 만들기와 합치기를 차례로 둔다.
import { Lesson } from './kit'
import { S2, S3, S4, S5, S6, S7 } from './steps2'
import { S8 } from './steps8'
import { S13, S14, S15 } from './steps13'
import { S10, S11, S12, S9 } from './steps9'
export const SMALL: Lesson[] = [...S2, ...S3, ...S4, ...S5, ...S6, ...S7, ...S8, ...S9, ...S10, ...S11, ...S12, ...S13, ...S14, ...S15]

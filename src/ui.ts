import type { Case, CaseResult } from './engine'
import type { Quiz } from './mutate'
import type { Project } from './model'
export type Change = (f: (p: Project) => Project, t?: string) => void
export type Phase = 'follow' | 'solo' | 'review' | 'quiz' | 'free'
export type Judge = Record<string, 'pass' | 'fail'>
export interface Work { p: Project; past: Project[]; next: Project[]; step: number; judge: Judge; points: Judge; notes: Record<string, string>; memo: string; author: string; submitted: boolean; real?: CaseResult[]; results?: CaseResult[]; hints: number; latched: number[]; quiz?: Quiz }
export const newWork = (p: Project): Work => ({ p, past: [], next: [], step: 0, judge: {}, points: {}, notes: {}, memo: '', author: '', submitted: false, hints: 0, latched: [] })
export const PHASE: Record<Phase, string> = { follow: '따라 만들기', solo: '혼자 만들기', review: '검토와 커미셔닝', quiz: '결함 문제', free: '프리모드' }
export type Cases = Case[]

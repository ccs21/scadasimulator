import { describe, expect, it } from 'vitest'
import { runCase, Sim } from '../src/engine'
import { LESSONS } from '../src/lessons'
import { a16 } from '../src/courses/plant'
import { check } from '../src/checks'
export const run = (nos: number[]) => { for (const l of LESSONS.filter(l => nos.includes(l.no))) describe(`과정 ${l.no}`, () => {
  for (const [k, a, cs] of [...(l.follow ? [['따라', l.follow.answer(), l.follow.cases] as const] : []), ...(l.solo ? [['혼자', l.solo.answer(), l.solo.cases] as const] : [])]) {
    if (k === '따라' || l.no < 3) it(`${k} 정답 통과`, () => { const bad = cs.map(c => [c.name, runCase(a, c)] as const).filter(x => !x[1].ok).map(x => `${x[0]}: ${x[1].detail}`); expect(bad).toEqual([]) }, 60000)
    it(`${k} 정답에 오류 없음`, () => expect(check(a).filter(i => i.level === '오류').map(i => i.msg)).toEqual([]))
  }
  it('업체 로직에 결함 수만큼 불합격', () => { const v = l.review!.vendor(), bad = l.review!.cases.filter(c => !runCase(v, c).ok).map(c => c.name); console.log(l.id, l.review!.defects.length, bad); expect(bad.length).toBeGreaterThanOrEqual(l.review!.defects.length); expect(bad.length).toBeLessThan(l.review!.cases.length) }, 60000)
  if (l.follow) it('따라 만들기 단계가 정답에서 통과', () => { const p = l.follow!.answer(), s = new Sim(p); l.follow!.steps.filter(x => x.screen !== 'result').forEach(x => expect([x.title, x.done(p, s)]).toEqual([x.title, true])) })
})
if (nos.includes(16)) it('과정 16의 고친 로직은 모든 시험을 통과', () => expect(LESSONS[15].review!.cases.map(c => runCase(a16(), c)).filter(r => !r.ok).map(r => r.detail)).toEqual([]), 60000) }

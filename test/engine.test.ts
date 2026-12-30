import { describe, expect, it } from 'vitest'
import { runCase, Sim } from '../src/engine'
import { LESSONS } from '../src/lessons'
import { check } from '../src/checks'
import { BLOCKS, evalBlock, newState } from '../src/blocks'
import { chOf } from '../src/model'
const wave = (type: string, pt: number, f: (t: number) => boolean, end: number) => { const s = newState(), on: number[] = []; for (let t = 0; t <= end; t += 100) if (evalBlock(type, [f(t)], pt, s, 100)) on.push(t); return on.length ? [on[0], on.at(-1), on.length] : [] }
describe('타이머', () => {
  it('TON', () => expect(wave('TON', 1000, t => t >= 500 && t < 3000, 4000)).toEqual([1500, 2900, 15]))
  it('TON 짧은 입력', () => expect(wave('TON', 1000, t => t < 800, 3000)).toEqual([]))
  it('TOF', () => expect(wave('TOF', 1000, t => t >= 500 && t < 1000, 4000)).toEqual([500, 1900, 15]))
  it('TP 긴 입력', () => expect(wave('TP', 1000, t => t >= 500, 4000)).toEqual([500, 1400, 10]))
  it('TP 짧은 입력', () => expect(wave('TP', 1000, t => t === 500, 4000)).toEqual([500, 1400, 10]))
})
describe('TP 재기동', () => it('끝난 뒤 다시 켜면 다시 동작', () => { const s = newState(); let n = 0; for (let t = 0; t < 6000; t += 100) if (evalBlock('TP', [(t >= 100 && t < 3000) || t >= 4000], 1000, s, 100)) n++; expect(n).toBe(20) }))
for (const l of LESSONS) describe(`과정 ${l.no}`, () => {
  for (const [k, a, cs] of [['따라', l.follow.answer(), l.follow.cases], ['혼자', l.solo.answer(), l.solo.cases]] as const) {
    it(`${k} 정답 통과`, () => { for (const c of cs) expect([c.name, runCase(a, c)]).toEqual([c.name, { ok: true, detail: expect.any(String) }]) })
    it(`${k} 정답에 오류 없음`, () => expect(check(a).filter(i => i.level === '오류')).toEqual([]))
  }
  it('업체 로직에 결함 수만큼 불합격', () => { const bad = l.review.cases.filter(c => !runCase(l.review.vendor(), c).ok).map(c => c.name); console.log(l.id, bad); expect(bad.length).toBeGreaterThanOrEqual(l.review.defects.length); expect(bad.length).toBeLessThan(l.review.cases.length) })
  it('따라 만들기 단계가 정답에서 통과', () => { const p = l.follow.answer(), s = new Sim(p); l.follow.steps.filter(x => x.screen !== 'result').forEach(x => expect([x.title, x.done(p, s)]).toEqual([x.title, true])) })
})
describe('설명', () => {
  it('원인 추적과 빈 결선', () => {
    const p = LESSONS[2].follow.answer(), s = new Sim(p); s.op('MF1.nofb', true); s.step(); s.op('PB1.on', true); s.run(500); s.op('PB1.on', false); s.run(16000)
    const e = s.events.filter(e => e.dir === 'DO').map(e => `${e.text}: ${e.cause}`); console.log(e)
    expect(e.some(x => x.startsWith('경보 부저 출력 ON') && x.includes('15초 경과'))).toBe(true)
    delete p.wiring[chOf(p, 'MF1.y')!]; expect(new Sim(p).explain('MF1.y').kids[0].text).toContain('배치되지 않아')
  })
  it('되먹임이 있어도 모든 블록을 한 번씩 실행', () => { const p = LESSONS[2].follow.answer(); expect(new Set(new Sim(p).seq).size).toBe(p.nodes.length) })
})
void BLOCKS

it('과정 3 결과 단계를 안내대로 하면 차례로 완료', () => {
  const l = LESSONS[2], p = l.follow.answer(), s = new Sim(p), r = l.follow.steps.filter(x => x.screen === 'result').map(x => x.done)
  const tap = (k: string) => { s.op(k, true); s.run(500); s.op(k, false); s.run(500) }
  s.step(); tap('PB1.on'); s.run(4000); expect(r.map(f => f(p, s))).toEqual([true, false, false])
  tap('PB2.on'); s.op('MF1.nofb', true); tap('PB1.on'); s.run(16000); expect(s.energized('MF1.y')).toBe(false); s.op('MF1.nofb', false); tap('PB3.on'); expect(r.map(f => f(p, s))).toEqual([true, true, false])
  tap('PB1.on'); s.op('LK1.on', true); s.run(1000); expect(s.energized('MF1.y')).toBe(true); s.op('LK1.on', false); s.run(1000); expect(s.energized('BZ1.y')).toBe(true); tap('PB3.on'); expect(r.map(f => f(p, s))).toEqual([true, true, true])
})
it('따라 만들기 안내가 다른 과정을 가리키지 않음', () => { for (const l of LESSONS) for (const x of l.follow.steps) expect(x.todo.join() + x.why).not.toMatch(/과정 \d/) })

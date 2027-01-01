import { expect, it } from 'vitest'
import { runCase, Sim } from '../src/engine'
import { LESSONS, SMALL } from '../src/lessons'
import { signals } from '../src/model'
import { PATH } from './paths'
const ALL = [...SMALL, ...LESSONS].filter(l => l.follow)
it('결선 안내는 화면에 나오는 모듈의 COM만 요구한다', () => {
  const bad: string[] = []
  for (const l of ALL) { const dirs = new Set(signals(l.follow!.answer()).map(s => s.spec.dir as string)); for (const s of l.follow!.steps) for (const t of s.todo) { const x = typeof t === 'string' ? t : t.t; if (x.includes('입력 모듈의 COM') && !dirs.has('DI') || x.includes('출력 모듈의 COM') && !dirs.has('DO')) bad.push(`${l.id} ${x}`) } }
  expect(bad).toEqual([])
})
it('작은 과정의 확인 단계는 안내대로 조작하면 모두 끝난다', () => {
  const bad: string[] = []
  for (const l of SMALL) {
    const f = l.follow!, A = f.answer(); let rest = f.steps.map((s, i) => [s, i] as const).filter(x => x[0].screen === 'result')
    for (const c of f.cases) { if (!rest.length) break; runCase(A, c, s => { rest = rest.filter(x => !x[0].done(A, s)) }) }
    for (const [st, i] of rest) {
      const w = PATH[`${l.id}|${i}`]; if (!w) { bad.push(`${l.id}|${i} 조작 순서 없음`); continue }
      const m = new Sim(A), end = (Math.max(...w.map(a => a[0])) + 1500) * 1000; let ok = false
      while (!ok && m.t < end) { for (const a of w) if (Math.round(a[0] * 1000) === m.t) m.op(a[1], a[2]); m.step(); ok = st.done(A, m) }
      if (!ok) bad.push(`${l.id}|${i} ${st.title}`)
    }
  }
  expect(bad).toEqual([])
}, 110000)

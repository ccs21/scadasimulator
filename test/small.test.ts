import { describe, expect, it } from 'vitest'
import { inPorts, outPorts } from '../src/blocks'
import { check } from '../src/checks'
import { runCase, Sim } from '../src/engine'
import { parseProgress, progressText } from '../src/files'
import { LNode, Project } from '../src/model'
import { SMALL } from '../src/courses/steps'
const only = process.env.NO ? SMALL.filter(l => l.no === +process.env.NO!) : SMALL
/** 교육생이 만든 것처럼 블록 id와 자리, 게이트 입력 순서를 바꾼 로직 */
export const mine = (p: Project): Project => { const q = structuredClone(p), m = (i: string) => 'u' + [...i].map(c => c.charCodeAt(0).toString(36)).join(''), gate = (i: string) => ['AND', 'OR'].includes(p.nodes.find(n => n.id === i)!.type); q.nodes = q.nodes.map((n): LNode => ({ ...n, id: m(n.id), x: n.x + 30 })).reverse(); q.edges = q.edges.map(e => { const n = p.edges.filter(x => x.to === e.to).length; return { ...e, id: 'e' + e.id, from: m(e.from), to: m(e.to), port: gate(e.to) ? String(n + 1 - +e.port) : e.port } }); return q }
for (const l of only) describe(`${l.no}-${l.sub} ${l.title}`, () => {
  const f = l.follow!, A = f.answer(), real = f.steps.filter(s => s.screen !== 'result')
  it('정답이 모든 시험을 통과하고 오류가 없다', () => { expect(f.cases.map(c => [c.name, runCase(A, c)] as const).filter(x => !x[1].ok).map(x => `${x[0]}: ${x[1].detail}`)).toEqual([]); expect(check(A).filter(i => i.level === '오류').map(i => i.msg)).toEqual([]) }, 60000)
  it('단계가 시작에서는 덜 끝났고 정답에서는 끝난다', () => { const s0 = f.start!(), s = new Sim(A); for (const x of real) expect([x.title, x.done(s0, s), x.done(A, s), x.todo.every(t => typeof t === 'string' || t.ok!(A))]).toEqual([x.title, false, true, true]) })
  it('블록이 겹치지 않는다', () => { const h = (n: LNode) => 34 + 19 * Math.max(2, n.sig ? 2 : Math.max(inPorts(n).length, outPorts(n).length)), bad: string[] = []; for (const a of A.nodes) for (const b of A.nodes) if (a.id < b.id && (a.page ?? 0) === (b.page ?? 0) && Math.abs(a.x - b.x) < 160 && (a.y <= b.y ? a.y + h(a) > b.y : b.y + h(b) > a.y)) bad.push(`${a.id}/${b.id}`); expect(bad).toEqual([]) })
  it('한 단계의 할 일이 많지 않다', () => { for (const x of real) expect([x.title, x.todo.length <= (x.screen === 'wiring' ? 9 : 7)]).toEqual([x.title, true]) })
  it('본인이 만든 단품을 이어받아도 같게 끝난다', () => {
    const own = (id: string) => mine(SMALL.find(x => x.id === id)!.follow!.answer()), a = f.start!(), b = f.start!(own); expect([b.nodes.length, b.edges.length]).toEqual([a.nodes.length, a.edges.length])
    const s = new Sim(a), x = real.map(s0 => s0.todo.map(t => typeof t === 'string' ? 0 : t.ok!(a))), y = real.map(s0 => s0.todo.map(t => typeof t === 'string' ? 0 : t.ok!(b))); expect(y).toEqual(x); void s
  })
})
it('진도 파일로 저장했다가 그대로 불러온다', () => {
  const x = { passed: ['S8-1:follow'], works: Object.fromEntries(only.map(l => [`${l.id}:follow`, { p: l.follow!.answer(), step: 2 }])) }; expect(parseProgress(progressText(x))).toEqual(JSON.parse(JSON.stringify(x)))
  expect(parseProgress('{"project":{}}')).toBeUndefined(); expect(() => parseProgress('{"progress":{"passed":[1],"works":{}}}')).toThrow(); expect(() => parseProgress('{"progress":{"passed":[],"works":{"a":{"p":{}}}}}')).toThrow()
})

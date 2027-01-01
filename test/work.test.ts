// 결함 문제, 묶음 블록, 저장 파일이 실제 과정 크기에서도 맞는지 확인한다.
import { describe, expect, it } from 'vitest'
import { runCase } from '../src/engine'
import { parseProject } from '../src/files'
import { makeMacro, unMacro } from '../src/flat'
import { LESSONS } from '../src/lessons'
import { makeQuiz, mutants, quizBase, stamp } from '../src/mutate'
import table from '../src/quiz-table.json'
import { Project } from '../src/model'

const L = (no: number) => LESSONS[no - 1], roundTrip = (p: Project) => parseProject(JSON.stringify({ project: p }))
describe('결함 문제', () => {
  it('미리 계산한 표가 지금 과정과 맞다(다르면 npm run quiz)', () => { for (const l of LESSONS) { const [a, cs] = quizBase(l); expect([l.id, (table as Record<string, { stamp: number }>)[l.id]?.stamp]).toEqual([l.id, stamp(a, cs, mutants(a))]) } })
  for (const no of LESSONS.map(l => l.no)) it(`과정 ${no}: 문제가 만들어지고 시험에서 드러난다`, async () => {
    const [a, cs] = quizBase(L(no)), q = await makeQuiz(L(no).id, a, cs, 27, 2); expect(q).not.toBeNull()
    const bad = cs.filter(c => !runCase(q!.p, c).ok).length; expect(bad).toBeGreaterThanOrEqual(q!.defects.length); expect(bad).toBeLessThan(cs.length)
  }, 60000)
  it('같은 번호는 같은 문제, 다른 번호는 다른 문제', async () => {
    const [a, cs] = quizBase(L(3)), t = async (n: number) => (await makeQuiz('L3', a, cs, n, 2))!.defects.map(d => d.title).join()
    expect(await t(5)).toBe(await t(5)); expect(new Set([await t(1), await t(2), await t(3), await t(4)]).size).toBeGreaterThan(1)
  }, 60000)
})
describe('묶음 블록', () => {
  it('묶거나 풀어도 동작이 같고 저장했다 열어도 유지된다', () => {
    const f = L(3).follow!, a = f.answer(), sel = a.nodes.filter(n => !['DI', 'DO', 'AI', 'AO', 'HMI', 'HMO', 'CI', 'CO'].includes(n.type)).slice(0, 3).map(n => n.id)
    const m = makeMacro(a, sel, '시험 묶음', 'mm'), u = unMacro(m, m.nodes.find(n => n.type.startsWith('U:'))!.id)
    for (const p of [a, m, roundTrip(m), u]) expect(f.cases.map(c => runCase(p, c)).filter(r => !r.ok).map(r => r.detail)).toEqual([])
  }, 60000)
})
describe('저장 파일', () => {
  it('모든 과정의 정답과 업체 로직을 저장했다 열어도 같다', () => { for (const l of LESSONS) for (const p of [l.review!.vendor(), ...(l.follow ? [l.follow.answer()] : []), ...(l.solo ? [l.solo.answer()] : [])]) expect(roundTrip(p)).toEqual(JSON.parse(JSON.stringify(p))) })
  it('손상된 파일은 열지 않는다', () => {
    const a = L(5).follow!.answer()
    for (const p of [null, {}, { ...a, equipment: [{ id: 'x', type: '없음', label: 'x' }] }, { ...a, nodes: [{ ...a.nodes[0], type: '없음' }] }, { ...a, nodes: [a.nodes[0], a.nodes[0]] }, { ...a, nodes: [{ ...a.nodes[0], type: 'constructor' }] }]) expect(() => roundTrip(p as Project)).toThrow()
  })
})

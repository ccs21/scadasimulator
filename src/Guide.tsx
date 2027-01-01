// 과정 안내: 따라 만들기, 혼자 만들기, 업체 로직 검토, 결함 문제
import { useEffect, useRef, useState } from 'react'
import { Case, CaseResult, runCase, Sim } from './engine'
import { Defect, Lesson, LESSONS, noOf, Screen, SMALL, Step } from './lessons'
import { Project } from './model'
import { makeQuiz, quizBase } from './mutate'
import { pointRows, pointSheet, reviewReport } from './report'
import { signals } from './model'
import { saveText } from './files'
import { Change, Phase, Work } from './ui'
export const SCREENS: [Screen, string][] = [['wiring', '1 결선'], ['logic', '2 로직'], ['result', '3 결과']]
const pause = () => new Promise(r => setTimeout(r))
export async function runAll(p: Project, cs: Case[], tick: (n: number) => void, alive: () => boolean): Promise<CaseResult[] | null> {
  const out: CaseResult[] = []; for (const c of cs) { tick(out.length); await pause(); if (!alive()) return null; out.push(runCase(p, c)) } return out
}
interface P { l: Lesson; ph: Phase; work: Work; setWork: (w: Partial<Work>) => void; sim: Sim; screen: Screen; go: (s: Screen, page?: number, st?: Step) => void; change: Change; replay: (c: Case) => void; markPass: () => void; enter: (l: Lesson, ph: Phase) => void; setMsg: (s: string) => void; openHelp: (t: string) => void; teacher: boolean }
const Seq = ({ l }: { l: string[] }) => <><h3>제어 시퀀스 <small>Sequence of Operations</small></h3><ol className="seq">{l.map(s => <li key={s}>{s}</li>)}</ol></>
function useRunner() {
  const live = useRef(0), [busy, setBusy] = useState(''); useEffect(() => () => { live.current = -1 }, [])
  const run = async (p: Project, cs: Case[], then: (r: CaseResult[]) => void) => { const id = ++live.current; const r = await runAll(p, cs, n => setBusy(`시험하는 중 ${n + 1} / ${cs.length}`), () => live.current === id); if (r && live.current === id) { setBusy(''); then(r) } }
  return { busy, setBusy, run, live }
}
const Results = ({ cs, r, replay }: { cs: Case[]; r?: CaseResult[]; replay: (c: Case) => void }) => r ? <><p className={r.every(r => r.ok) ? 'good' : 'poor'} role="status">{r.filter(r => r.ok).length} / {cs.length}개 통과</p>{cs.map((c, k) => <div key={c.name} className="case"><b className={r[k].ok ? 'good' : 'poor'}>{r[k].ok ? '통과' : '실패'}</b> <b>{c.name}</b><p>{c.make}: {c.expect}</p>{!r[k].ok && <><p>{r[k].detail}</p><button onClick={() => replay(c)}>이 상황 재현</button></>}</div>)}</> : null

export function Guide(x: P) {
  const { l, ph } = x, k = `${l.id}:${ph}`
  return ph === 'follow' ? <Follow key={k} {...x} /> : ph === 'solo' ? <Solo key={k} {...x} /> : ph === 'quiz' ? <Quizzes key={k} {...x} /> : <Review key={k} {...x} cases={l.review!.cases} seq={l.review!.seq} defects={l.review!.defects} vendor={l.review!.vendor} intro={l.review!.intro} />
}
function Follow({ l, work, setWork, sim, screen, go, change, replay, markPass, enter, openHelp, teacher }: P) {
  const f = l.follow!, steps = f.steps, i = work.step, st = steps[i], live = !!st && st.done(work.p, sim), ok = live || work.latched.includes(i)
  useEffect(() => { if (live && st.screen === 'result' && !work.latched.includes(i)) setWork({ latched: [...work.latched, i] }) })
  const next = () => { setWork({ step: i + 1 }); if (i + 1 < steps.length) go(steps[i + 1].screen, steps[i + 1].page ?? (steps[i + 1].screen === 'logic' ? 0 : undefined), steps[i + 1]); else markPass() }
  return <aside className="guide">{i === 0 && <p>{f.intro}</p>}
    <details className="prog" open={steps.length < 9}><summary>단계 {Math.min(i + 1, steps.length)} / {steps.length}</summary><ol>{steps.map((x, k) => <li key={k} className={k === i ? 'cur' : k < i ? 'fin' : ''}><button className="link" disabled={k > i && !teacher} onClick={() => setWork({ step: k })}>{k < i ? '✓ ' : ''}{x.title}</button></li>)}</ol></details>
    {st ? <div className="step"><h3>{st.title}</h3>{screen !== st.screen && <button className="primary" onClick={() => go(st.screen, st.page, st)}>{SCREENS.find(s => s[0] === st.screen)![1]} 화면으로 이동</button>}<ol className="todo">{st.todo.map((t, k) => typeof t === 'string' ? <li key={k}>{t}</li> : <li key={k} className={ok || t.ok?.(work.p) ? 'fin' : ''}>{t.t}</li>)}</ol><h4>왜 하나요?</h4><p>{st.why}</p>{st.help && <button onClick={() => openHelp(st.help!)}>{st.help === 'g:com' ? '그림으로 자세히 보기' : '자세한 설명 보기'}</button>}
      <p className={ok ? 'good' : 'dim'} role="status">{ok ? '확인했습니다. 다음으로 넘어가세요.' : '아직 완료되지 않았습니다. 맞게 하면 자동으로 확인됩니다.'}</p><div className="btns"><button disabled={!i} onClick={() => setWork({ step: i - 1 })}>이전</button><button className="primary" disabled={!ok} onClick={next}>{i + 1 < steps.length ? '다음' : '마치기'}</button>{teacher && !ok && <button onClick={next}>건너뛰기</button>}</div></div>
      : l.sub ? <SmallEnd {...{ l, work, setWork, replay, enter }} /> : <div className="step"><h3>따라 만들기를 마쳤습니다</h3>{l.solo ? <><p>이제 안내 없이 직접 만들어 보세요.</p><button className="primary" onClick={() => enter(l, 'solo')}>혼자 만들기 시작</button></> : <><p>이제 업체가 만든 로직을 시험해 보세요.</p><button className="primary" onClick={() => enter(l, 'review')}>검토와 커미셔닝 시작</button></>}</div>}
    <details><summary>막혔을 때</summary><p>완성된 예제를 불러옵니다. 지금 작업은 되돌리기로 돌아올 수 있습니다.</p><button onClick={() => change(() => f.answer())}>완성된 예제 보기</button></details></aside>
}
function SmallEnd({ l, work, setWork, replay, enter }: Pick<P, 'l' | 'work' | 'setWork' | 'replay' | 'enter'>) {
  const R = useRunner(), f = l.follow!, next = SMALL.find(s => s.no === l.no && s.sub === l.sub! + 1), whole = LESSONS.find(x => x.no === l.no)!
  return <div className="step"><h3>{l.kind === 'join' ? '합치기를 마쳤습니다' : '단품을 완성했습니다'}</h3><p>마지막으로 여러 상황을 자동으로 시험해 봅니다. 통과한 로직은 다음 과정에서 그대로 이어서 씁니다.</p>
    <button disabled={!!R.busy} onClick={() => void R.run(work.p, f.cases, r => setWork({ results: r }))}>자동 시험</button>{R.busy && <p role="status">{R.busy}</p>}<Results cs={f.cases} r={R.busy ? undefined : work.results} replay={replay} />
    {next ? <><h4>다음: {noOf(next)}. {next.title}</h4><p>{next.goal}</p><button className="primary" onClick={() => enter(next, 'follow')}>다음 과정 시작</button></> : <><h4>다음: {whole.title} 전체</h4><p>이제 안내 없이 전체를 직접 만들어 보세요.</p><button className="primary" onClick={() => enter(whole, whole.solo ? 'solo' : 'review')}>{whole.solo ? '혼자 만들기 시작' : '검토 시작'}</button></>}</div>
}
function Solo({ l, work, setWork, change, replay, markPass, enter, teacher }: P) {
  const s = l.solo!, R = useRunner(), n = teacher ? s.hints.length : work.hints
  return <aside className="guide"><Seq l={s.seq} /><p className="dim">{s.start ? '비어 있는 부분을 직접 만든 뒤 채점하세요.' : '결선부터 로직까지 직접 만든 뒤 채점하세요.'}</p>
    <button className="primary" disabled={!!R.busy} onClick={() => void R.run(work.p, s.cases, r => { setWork({ results: r }); if (r.every(x => x.ok)) markPass() })}>채점</button>{R.busy && <p role="status">{R.busy}</p>}<Results cs={s.cases} r={R.busy ? undefined : work.results} replay={replay} />
    {!R.busy && work.results?.every(r => r.ok) && <button className="primary" onClick={() => enter(l, 'review')}>검토와 커미셔닝 시작</button>}
    <h4>힌트</h4>{s.hints.slice(0, n).map(h => <p key={h} className="hint">{h}</p>)}{n < s.hints.length ? <button onClick={() => setWork({ hints: work.hints + 1 })}>힌트 보기 ({work.hints}/{s.hints.length})</button> : <button onClick={() => change(() => s.answer())}>모범 답안 불러오기</button>}</aside>
}
function Quizzes(x: P) {
  const { l, work, setWork } = x, R = useRunner(), [no, setNo] = useState(() => 1 + Math.floor(Math.random() * 999)), [cnt, setCnt] = useState(2), q = work.quiz
  const make = async (no: number) => { const id = ++R.live.current; R.setBusy('문제를 만드는 중입니다'); const [a, cs] = quizBase(l), z = await makeQuiz(l.id, a, cs, no, cnt, () => R.live.current === id); if (R.live.current !== id) return; R.setBusy(''); if (z) { setWork({ quiz: z, p: z.p, past: [], next: [], judge: {}, points: {}, notes: {}, memo: '', submitted: false, real: undefined, results: undefined }); x.sim.update(z.p) } else x.setMsg('이 번호로는 문제를 만들지 못했습니다. 다른 번호를 넣으세요.') }
  const form = <div className="quizf"><label>문제 번호<input type="number" min="1" max="9999" value={no} onChange={e => { const v = e.target.valueAsNumber; if (v >= 1 && v <= 9999) setNo(Math.floor(v)) }} /></label><label>결함 수<select value={cnt} onChange={e => setCnt(+e.target.value)}><option value="1">1개</option><option value="2">2개</option><option value="3">3개</option></select></label><button className="primary" disabled={!!R.busy} onClick={() => void make(no)}>문제 만들기</button>{R.busy && <p role="status">{R.busy}. 큰 과정은 몇 초 걸립니다.</p>}</div>
  if (!q) return <aside className="guide"><h3>결함 문제</h3><p>정답 로직에 결함을 숨겨 새 문제를 만듭니다. 시험으로 결함을 찾아 원인과 수정 요청을 적어 보세요. 과정과 번호, 결함 수가 같으면 언제나 같은 문제가 나오므로, 여러 사람이 같은 문제를 풀 수 있습니다.</p>{form}</aside>
  const [, cs] = quizBase(l)
  return <Review {...x} key={`${q.no}:${q.defects.length}`} cases={cs} seq={(l.solo ?? l.review!).seq} defects={q.defects} vendor={() => q.p} quiz={q.no} intro={`결함 문제 ${q.no}번입니다. 결함이 숨어 있습니다. 시험 항목을 하나씩 재현하며 찾아보세요.`} extra={<details><summary>다른 문제 만들기</summary>{form}</details>} />
}
function Review({ l, work, setWork, sim, change, replay, markPass, setMsg, enter, teacher, cases: cs, seq, defects, vendor, intro, quiz, extra }: P & { cases: Case[]; seq: string[]; defects: Defect[]; vendor: () => Project; intro: string; quiz?: number; extra?: React.ReactNode }) {
  const R = useRunner(), all = cs.every(c => work.judge[c.name]), real = work.real, hit = (k: number) => !!real && (real[k].ok ? 'pass' : 'fail') === work.judge[cs[k].name], right = real ? cs.filter((_, k) => hit(k)).length : 0, [peek, setPeek] = useState(false)
  const submit = () => void R.run(vendor(), cs, r => { setWork({ submitted: true, real: r }); if (cs.every((c, k) => (r[k].ok ? 'pass' : 'fail') === work.judge[c.name])) markPass() })
  const save = (name: string, text: string) => void saveText(name, text).then(v => v && setMsg('저장했습니다.')).catch((e: Error) => setMsg(e.message)), title = `${l.no}. ${l.title}`
  const report = () => save(`시험보고서-${l.title}${quiz ? ` 문제${quiz}` : ''}.html`, reviewReport({ course: title, quiz, author: work.author, p: vendor(), points: work.points, opinion: work.memo, model: defects, tests: cs.map((c, k) => ({ name: c.name, make: c.make, expect: c.expect, actual: real![k].detail, judge: work.judge[c.name] })), findings: cs.filter(c => work.judge[c.name] === 'fail').map(c => ({ title: c.name, body: work.notes[c.name] ?? '' })) }))
  const pts = signals(work.p).filter(s => !['HMI', 'HMO'].includes(s.spec.dir)), rows = new Map(pointRows(work.p).map(r => [r[0], r])), done = pts.filter(s => work.points[s.id]).length
  const Model = () => <>{defects.map(d => <div className="case" key={d.title}><b>{d.title}</b><p>원인: {d.cause}</p><p>수정 요청: {d.fix}</p></div>)}</>
  return <aside className="guide"><p>{intro}</p>{extra}<Seq l={seq} />
    <details className="pts"><summary>포인트 점검표 ({done} / {pts.length})</summary><p>결선 화면의 통전 시험으로 포인트를 하나씩 확인하세요. 현장에서는 기능 시험보다 먼저 합니다.</p>{pts.map(s => <div key={s.id} className="pt"><span>{s.name}<small> {rows.get(s.name)?.[2]}</small></span><span className="seg">{(['pass', 'fail'] as const).map(v => <button key={v} aria-pressed={work.points[s.id] === v} onClick={() => setWork({ points: { ...work.points, [s.id]: v } })}>{v === 'pass' ? '합격' : '불합격'}</button>)}</span></div>)}<button onClick={() => save(`포인트점검표-${l.title}.html`, pointSheet(title, work.p))}>빈 점검표 저장</button></details>
    <h3>시험 항목</h3>{cs.map((c, k) => { const v = work.judge[c.name]
      return <div className="case" key={c.name}><b>{k + 1}. {c.name}</b><p>조작: {c.make}</p><p>기대: {c.expect}</p><div className="btns"><button onClick={() => replay(c)}>재현</button><span className="seg">{(['pass', 'fail'] as const).map(x => <button key={x} disabled={work.submitted} aria-pressed={v === x} onClick={() => setWork({ judge: { ...work.judge, [c.name]: x } })}>{x === 'pass' ? '합격' : '불합격'}</button>)}</span></div>
        {v === 'fail' && <textarea rows={3} aria-label={`${c.name} 원인과 수정 요청`} value={work.notes[c.name] ?? ''} placeholder="원인과 수정 요청을 적으세요." onChange={e => setWork({ notes: { ...work.notes, [c.name]: e.target.value } })} />}
        {real && <p className={hit(k) ? 'good' : 'poor'}>{hit(k) ? '맞게 판정했습니다. ' : '다시 확인하세요. '}{real[k].detail}</p>}</div> })}
    <label>종합 의견<textarea rows={4} value={work.memo} placeholder="인수할 수 있는지, 다시 시험할 항목은 무엇인지 적으세요." onChange={e => setWork({ memo: e.target.value })} /></label><label>작성자<input value={work.author} onChange={e => setWork({ author: e.target.value })} /></label>
    {R.busy && <p role="status">{R.busy}</p>}
    {!work.submitted ? <><button className="primary" disabled={!all || !!R.busy} onClick={submit}>제출</button>{!all && <p className="dim">모든 항목을 판정하면 제출할 수 있습니다.</p>}{teacher && <><button onClick={() => setPeek(!peek)}>{peek ? '정답 숨기기' : '강사용 정답 보기'}</button>{peek && <Model />}</>}</>
      : <><p className={right === cs.length ? 'good' : 'poor'}>{cs.length}개 중 {right}개를 맞게 판정했습니다.</p><h3>모범 답안</h3><Model /><div className="btns"><button onClick={report}>보고서 저장</button><button onClick={() => { const v = vendor(); setWork({ submitted: false, judge: {}, notes: {}, points: {}, real: undefined, results: undefined, p: v, past: [], next: [] }); sim.update(v) }}>다시 풀기</button></div>
        <h3>직접 고쳐 보기</h3><p>이제 로직을 수정할 수 있습니다. 고친 뒤 다시 시험하세요.</p><button className="primary" disabled={!!R.busy} onClick={() => void R.run(work.p, cs, r => setWork({ results: r }))}>수정한 로직 시험</button><Results cs={cs} r={work.results} replay={replay} />
        {!quiz && <><h3>더 연습하기</h3><button onClick={() => enter(l, 'quiz')}>결함 문제 풀기</button></>}</>}</aside>
}

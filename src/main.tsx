import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BLOCKS, PT_DEF } from './blocks'
import { check, Issue } from './checks'
import { Case, clock, Sim } from './engine'
import { host, parseProgress, parseProject, Progress, progressText, saveText } from './files'
import { isMacro, makeMacro, unMacro } from './flat'
import { Flow } from './Flow'
import { Guide, SCREENS } from './Guide'
import { Help } from './Help'
import { Lesson, LESSONS, noOf, Own, Screen, SMALL, Step } from './lessons'
import { emptyProject, isOut, LEdge, LNode, Macro, Project } from './model'
import { Equip, Inspector, Palette } from './Palette'
import { MapSize, Result, View } from './Result'
import { Wiring } from './Wiring'
import { newWork, PHASE, Phase, Work } from './ui'
import './style.css'
import { version } from '../package.json'

const uid = () => 'n' + Math.random().toString(36).slice(2, 9)
const phases = (l: Lesson): Phase[] => [...(l.follow ? ['follow' as const] : []), ...(l.solo ? ['solo' as const] : []), ...(l.review ? ['review' as const, 'quiz' as const] : [])]
const first = (l: Lesson | undefined, ph: Phase, own?: Own): Project => !l ? emptyProject() : ph === 'review' ? l.review!.vendor() : ph === 'solo' ? l.solo!.start?.() ?? emptyProject(l.solo!.eq) : ph === 'quiz' ? emptyProject() : l.follow!.start?.(own) ?? emptyProject(l.eq)
type Snap = { t: number; events: Sim['events']; s: ReturnType<Sim['snapshot']>; rel: Record<string, number>; script: Case['acts'] }

function App() {
  const [at, setAt] = useState<{ l?: Lesson; ph: Phase } | null>(null)
  const works = useRef(new Map<string, Work>()), [, draw] = useReducer((x: number) => x + 1, 0)
  const [last, setLast] = useState<{ l?: Lesson; ph: Phase } | null>(null), [page, setPage] = useState(0), [view, setView] = useState<View>('list'), [map, setMap] = useState<MapSize>('half'), [teacher, setTeacher] = useState(false), [hints, setHints] = useState(true)
  const [screen, setScreen] = useState<Screen>('wiring'), [help, setHelp] = useState<string | null>(null), [sel, setSel] = useState<string[]>([]), [focus, setFocus] = useState<string>()
  const [running, setRunning] = useState(false), [speed, setSpeed] = useState(1), [testing, setTesting] = useState(false), [msg, setMsg] = useState(''), [passed, setPassed] = useState<string[]>([])
  const sim = useRef(new Sim(emptyProject())), rel = useRef<Record<string, number>>({}), down = useRef<Record<string, number>>({}), script = useRef<Case['acts']>([]), tag = useRef(''), dirty = useRef(false), file = useRef<HTMLInputElement>(null)
  const ghost = useRef<{ sim: Sim; at: number }>(undefined), saved = useRef<Snap>(undefined), lib = useRef<Record<string, Macro>>({}), clip = useRef<{ nodes: LNode[]; edges: LEdge[]; macros?: Record<string, Macro> }>(undefined), side = useRef<HTMLDivElement>(null)
  const key = at ? `${at.l?.id ?? 'free'}:${at.ph}` : '', work = works.current.get(key), p = work?.p ?? sim.current.p, s = sim.current
  const locked = (at?.ph === 'review' || at?.ph === 'quiz') && !work?.submitted, pages = p.pages?.length ? p.pages : ['1 페이지'], pg = Math.min(page, pages.length - 1)
  const issues = useMemo(() => check(p), [p])

  const reset = (logic = true, q = p) => { sim.current = new Sim(q, logic); rel.current = {}; script.current = []; ghost.current = undefined; draw() }
  const setWork = (w: Partial<Work>) => { works.current.set(key, { ...works.current.get(key)!, ...w }); draw() }
  const change = (f: (p: Project) => Project, t = '') => {
    const w = works.current.get(key); if (!w || ((at?.ph === 'review' || at?.ph === 'quiz') && !w.submitted)) return
    const q = f(w.p); if (q === w.p) return
    const merge = t && t === tag.current; tag.current = t; setDirty(true)
    sim.current.update(q); setWork({ p: q, past: merge ? w.past : [...w.past.slice(-99), w.p], next: [], results: undefined })
  }
  const undo = (d: 1 | -1) => {
    const w = works.current.get(key); if (!w) return; const from = d < 0 ? w.past : w.next; if (!from.length) return
    const q = from.at(-1)!; tag.current = ''; sim.current.update(q); setWork(d < 0 ? { p: q, past: w.past.slice(0, -1), next: [...w.next, w.p], results: undefined } : { p: q, next: w.next.slice(0, -1), past: [...w.past, w.p], results: undefined })
  }
  const remove = () => { change(p => ({ ...p, nodes: p.nodes.filter(n => !sel.includes(n.id)), edges: p.edges.filter(e => !sel.includes(e.id) && !sel.includes(e.from) && !sel.includes(e.to)) })); setSel([]) }
  const enter = (l: Lesson | undefined, ph: Phase) => {
    const k = `${l?.id ?? 'free'}:${ph}`, fresh = !works.current.has(k); if (fresh) works.current.set(k, newWork(first(l, ph, id => passed.includes(`${id}:follow`) ? works.current.get(`${id}:follow`)?.p : undefined)))
    const w = works.current.get(k)!, st = ph === 'follow' ? l!.follow!.steps[w.step] : undefined
    setAt({ l, ph }); setScreen(st?.screen ?? 'wiring'); setPage(st?.page ?? 0); setSel([]); setRunning(false); setTesting(false); setMsg(''); saved.current = undefined; reset(true, w.p); look(st)
  }
  const look = (st?: Step) => { if (st?.near) setFocus(`@${st.near.join()}#${Date.now()}`) }
  const go = (x: Screen, page?: number, st?: Step) => { look(st); if (testing && x !== 'wiring') { setTesting(false); setRunning(false); reset() } setScreen(x); if (page !== undefined) { setPage(page); setSel([]) } }
  const show = (id: string) => { const n = p.nodes.find(n => n.id === id.split('/')[0]); if (!n) return; setPage(n.page ?? 0); setSel([n.id]); setFocus(`${n.id}#${Date.now()}`) }

  const stepOnce = () => {
    const all = [sim.current, ...(ghost.current ? [ghost.current.sim] : [])], s = all[0]
    for (const a of script.current) if (Math.round(a[0] * 1000) === s.t) all.forEach(x => x.op(a[1], a[2]))
    for (const [k, t] of Object.entries(rel.current)) if (s.t >= t) { all.forEach(x => x.op(k, false)); delete rel.current[k] }
    all.forEach(x => x.step())
  }
  useEffect(() => {
    if (!running) return
    let last = performance.now(), acc = 0
    const id = setInterval(() => { const now = performance.now(); acc += Math.min(now - last, 250) * speed; last = now; let n = 0; while (acc >= 100) { stepOnce(); acc -= 100; n++; if (n % 20 === 0 && performance.now() - now > 120) { acc = 0; break } } if (n) draw() }, 50)
    return () => clearInterval(id)
  }, [running, speed])
  const press = (k: string, v: boolean) => { if (v) { delete rel.current[k]; s.op(k, true); down.current[k] = s.t } else rel.current[k] = Math.max(s.t, (down.current[k] ?? s.t) + 300); draw() }
  const nextEvent = () => { const n = s.events.at(-1)?.n ?? 0, end = s.t + 3600000, stop = performance.now() + 3000; do stepOnce(); while ((s.events.at(-1)?.n ?? 0) === n && s.t < end && performance.now() < stop); if ((s.events.at(-1)?.n ?? 0) === n) setMsg('켜지거나 꺼진 것이 없습니다. 조건이나 스위치를 바꿔 보세요.'); else setMsg(''); draw() }
  const replay = (c: Case) => { setTesting(false); reset(); script.current = c.acts; setScreen('result'); setRunning(true); setMsg(`재현 중: ${c.name}. ${c.make}`) }
  const setGhost = (on: boolean) => { if (on) { const g = new Sim(p); g.restore(s.snapshot()); ghost.current = { sim: g, at: s.t } } else ghost.current = undefined; draw() }
  const snap = (a: 'save' | 'load' | 'clear') => {
    if (a === 'save') saved.current = { t: s.t, events: [...s.events], s: s.snapshot(), rel: { ...rel.current }, script: script.current }
    else if (a === 'clear') saved.current = undefined
    else if (saved.current) { const x = saved.current, now = [...s.events]; setRunning(false); s.restore(x.s); rel.current = { ...x.rel }; script.current = x.script; ghost.current = undefined; saved.current = { ...x, events: now.length > x.events.length ? now : x.events }; setMsg('저장한 시점으로 돌아왔습니다.') }
    draw()
  }
  const openHelp = () => {
    const n = p.nodes.find(n => sel.includes(n.id)); setHelp(!at ? 'home' : screen === 'logic' && n && !isMacro(n.type) ? 'b:' + n.type : 'g:' + ((at.ph === 'review' || at.ph === 'quiz') && screen === 'logic' ? 'review' : screen))
  }
  const copy = () => { const nodes = p.nodes.filter(n => sel.includes(n.id)); if (!nodes.length) return; const k = new Set(nodes.map(n => n.id)); clip.current = { nodes, edges: p.edges.filter(e => k.has(e.from) && k.has(e.to)), macros: p.macros }; setMsg(`블록 ${nodes.length}개를 복사했습니다. Ctrl+V로 붙여 넣으세요.`) }
  const paste = () => {
    const c = clip.current; if (!c || locked) return; const id = new Map(c.nodes.map(n => [n.id, uid()]))
    change(p => ({ ...p, macros: { ...c.macros, ...p.macros }, nodes: [...p.nodes, ...c.nodes.map(n => ({ ...n, id: id.get(n.id)!, page: pg, x: n.x + 40, y: n.y + 40 }))], edges: [...p.edges, ...c.edges.map(e => ({ ...e, id: `${id.get(e.from)}.${e.out ?? ''}-${id.get(e.to)}-${e.port}`, from: id.get(e.from)!, to: id.get(e.to)! }))] })); setSel([...id.values()])
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'F1') { e.preventDefault(); openHelp(); return }
      if (!at || (e.target as HTMLElement).closest?.('input,select,textarea')) return
      const c = (e.ctrlKey || e.metaKey) && e.key.toLowerCase()
      if (e.key === 'Delete' && screen === 'logic' && sel.length) remove()
      if (c === 'z') { e.preventDefault(); undo(e.shiftKey ? 1 : -1) }
      if (c === 'y') { e.preventDefault(); undo(1) }
      if (screen === 'logic' && c === 'c' && !getSelection()?.toString()) copy()
      if (screen === 'logic' && c === 'v') { e.preventDefault(); paste() }
    }
    const up = () => { tag.current = '' }, bye = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    addEventListener('keydown', k); addEventListener('pointerup', up); addEventListener('beforeunload', bye)
    return () => { removeEventListener('keydown', k); removeEventListener('pointerup', up); removeEventListener('beforeunload', bye) }
  })
  const add = (d: string, x?: number, y?: number) => {
    const [t, sig] = d.split('|'), mac = isMacro(t), all = { ...lib.current, ...p.macros }; if (locked || (mac ? !all[t.slice(2)] : !BLOCKS[t])) return
    const here = p.nodes.filter(n => (n.page ?? 0) === pg), id = uid(), inner = here.filter(n => !isOut(n.type)).map(n => n.x), col = sig ? (isOut(t) ? Math.max(440, ...inner.map(x => x + 220)) : 0) : 220
    // 안내를 따라 만들 때는 정답과 같은 자리에 놓아 그림이 가지런하게 한다
    const want = y === undefined && at?.ph === 'follow' ? at.l!.follow!.steps[work!.step]?.put?.find(n => n.type === t && (n.sig ?? '') === (sig ?? '') && (n.page ?? 0) === pg && !here.some(m => Math.abs(m.x - n.x) < 150 && Math.abs(m.y - n.y) < 60)) : undefined
    let py = want?.y ?? y ?? 0; if (y === undefined && !want) while (here.some(n => Math.abs(n.x - col) < 180 && Math.abs(n.y - py) < 90)) py += 100
    change(p => ({ ...p, ...(mac ? { macros: { ...all } } : {}), nodes: [...p.nodes, { id, type: t, x: Math.round((want?.x ?? x ?? col) / 10) * 10, y: Math.round(py / 10) * 10, ...(pg ? { page: pg } : {}), ...(sig ? { sig } : {}), ...(!mac && BLOCKS[t].vary ? { n: BLOCKS[t].vary![2] } : {}), ...(!mac && BLOCKS[t].time ? { pt: PT_DEF[t] ?? 5000 } : {}) }] })); setSel([id]); if (x === undefined && !want) setFocus(`*#${id}`)
  }
  const group = (name: string) => { const ids = p.nodes.filter(n => sel.includes(n.id) && !n.sig && n.type !== 'VW' && n.type !== 'VR').map(n => n.id), id = uid(), has = { ...lib.current, ...p.macros }; let nm = name, i = 2; while (Object.hasOwn(has, nm)) nm = `${name} ${i++}`; const q = makeMacro(p, ids, nm, id); lib.current[nm] = q.macros![nm]; change(() => q); setSel([id]); setMsg(`“${nm}”(으)로 묶었습니다. 왼쪽 목록의 “내 블록”에서 다시 쓸 수 있습니다.`) }
  const setDirty = (v: boolean) => { if (dirty.current !== v) { dirty.current = v; host?.postMessage(JSON.stringify({ Kind: 'dirty', Dirty: v })) } }
  const save = async () => { try { if (await saveText(`교육과제-${at?.l?.title ?? '프리모드'}.json`, JSON.stringify({ app: 'scada-sim', version: 2, project: p }, null, 1))) { setDirty(false); setMsg('저장했습니다.') } } catch (e) { setMsg((e as Error).message) } }
  const load = (q: Project, m: string) => { if (at && !at.l) change(() => q); else { works.current.set('free:free', newWork(q)); enter(undefined, 'free') } setPage(0); setMsg(m) }
  const KEEP = ['follow', 'solo', 'free']
  const saveAll = async () => { try { const w = [...works.current].filter(([k]) => KEEP.includes(k.split(':')[1])).map(([k, w]) => [k, { p: w.p, step: w.step }]); if (await saveText('교육진도.json', progressText({ passed, works: Object.fromEntries(w) }))) { setDirty(false); setMsg('진도를 저장했습니다. 다음에 “진도 불러오기”로 이어서 하세요.') } } catch (e) { setMsg((e as Error).message) } }
  const openAll = (x: Progress) => {
    const all = [...LESSONS, ...SMALL], find = (k: string) => { const [id, ph] = k.split(':'), l = all.find(l => l.id === id); return k === 'free:free' ? {} : l && phases(l).includes(ph as Phase) ? { l } : undefined }
    works.current = new Map(); for (const [k, w] of Object.entries(x.works)) { const a = find(k); if (a && KEEP.includes(k.split(':')[1])) works.current.set(k, { ...newWork(w.p), step: k.endsWith(':follow') ? Math.min(w.step, a.l!.follow!.steps.length) : 0 }) }
    const ok = x.passed.filter(k => find(k)); setPassed(ok); setRunning(false); setTesting(false); setLast(null); setAt(null); setDirty(false); setMsg(`진도를 불러왔습니다. 마친 단계 ${ok.length}개입니다.`)
  }
  const open = async (f?: File) => { if (!f) return; try { const t = await f.text(), g = parseProgress(t); if (g) { if (!dirty.current || confirm('지금 작업 대신 파일의 진도를 불러올까요? 저장하지 않은 작업은 사라집니다.')) openAll(g) } else load(parseProject(t), '파일을 열었습니다.') } catch (e) { setMsg(e instanceof SyntaxError ? '읽을 수 없는 파일입니다. 이 프로그램에서 저장한 .json 파일을 고르세요.' : (e as Error).message) } }
  const markPass = (k: string) => { setDirty(true); setPassed(x => x.includes(k) ? x : [...x, k]) }

  const now = last?.l?.no ?? LESSONS.find(l => !passed.some(k => k.startsWith(`${l.id}:`)))?.no ?? 1
  const helpEl = help !== null && <Help topic={help} setTopic={setHelp} close={() => setHelp(null)} teacher={teacher} setTeacher={setTeacher} />
  const chip = teacher && <span className="chip">강사 모드</span>
  if (!at || !work) return <div className="shell"><header className="top"><h1>데이터센터 자동제어 교육 시뮬레이터 <small>v{version}</small></h1>{chip}<span className="grow" /><button onClick={saveAll}>진도 저장</button><button onClick={() => file.current?.click()}>진도 불러오기</button><input ref={file} type="file" accept=".json" hidden onChange={e => { void open(e.target.files?.[0]); e.target.value = '' }} /><button onClick={() => setHelp('g:teacher')}>강사용</button><button onClick={() => setHelp('g:start')}>도움말 (F1)</button></header>
    <div className="row"><main className="home">
      {last && <div className="back"><button className="primary" autoFocus onClick={() => setAt(last)}>← 돌아가기</button><span>하던 과정: <b>{last.l ? `${noOf(last.l)}. ${last.l.title}${last.l.sub ? '' : `, ${PHASE[last.ph]}`}` : '프리모드'}</b></span></div>}
      {msg && <p className="note" role="status">{msg}</p>}
      <p className="lead">결선하고, 로직을 만들고, 동작을 확인합니다. 처음이면 과정 1부터 시작하세요. 과정마다 작은 단품을 하나씩 만들어 확인하고, 그다음에 이어 붙입니다.</p>
      <div className="extra"><button onClick={() => enter(undefined, 'free')}><b>프리모드</b><span>설비를 골라 로직을 자유롭게 만듭니다.</span></button></div>
      {[...new Set(LESSONS.map(l => l.part))].map(part => <section key={part}><h2 className="part">{part}</h2>{LESSONS.filter(l => l.part === part).map(l => <Course key={l.id} l={l} open={l.no === now} passed={passed} enter={enter} />)}</section>)}
      <p className="dim">이 프로그램은 스스로 파일을 남기지 않습니다. 창을 닫기 전에 위쪽의 “진도 저장”을 누르면, 다음에 마친 단계와 만든 로직을 그대로 불러올 수 있습니다.</p>
    </main>{helpEl}</div></div>

  return <div className="shell">
    <header className="top"><button onClick={() => { setRunning(false); setHelp(null); setMsg(''); if (testing) { setTesting(false); reset() } setLast(at); setAt(null) }}>과정 목록</button><h1>{at.l ? `${noOf(at.l)}. ${at.l.title}` : '프리모드'}</h1>{chip}
      {at.l && !at.l.sub && <nav className="seg" aria-label="학습 단계">{phases(at.l).map(ph => <button key={ph} aria-pressed={at.ph === ph} onClick={() => enter(at.l, ph)}>{PHASE[ph]}</button>)}</nav>}
      <span className="grow" /><button onClick={() => undo(-1)} disabled={!work.past.length} title="Ctrl+Z">되돌리기</button><button onClick={() => undo(1)} disabled={!work.next.length} title="Ctrl+Y">다시 하기</button>
      <button onClick={save}>저장</button><button onClick={() => file.current?.click()}>열기</button><input ref={file} type="file" accept=".json" hidden onChange={e => { void open(e.target.files?.[0]); e.target.value = '' }} /><button onClick={openHelp}>도움말 (F1)</button></header>
    <div className="bar"><nav className="seg big" aria-label="작업 화면">{SCREENS.map(([k, n]) => <button key={k} aria-pressed={screen === k} onClick={() => go(k)}>{n}</button>)}</nav>
      {screen !== 'wiring' && <><button className={running ? 'warn' : 'primary'} onClick={() => { setRunning(!running); setMsg('') }}>{running ? '일시정지' : s.started ? '계속 운전' : '운전'}</button>
        <button disabled={!s.started} onClick={() => { setRunning(false); setMsg(''); saved.current = undefined; reset() }}>초기화</button><button disabled={running} onClick={() => { stepOnce(); draw() }}>한 스캔</button><button disabled={running} onClick={nextEvent}>다음 동작까지</button>
        <span className="seg" role="group" aria-label="속도">{[1, 10, 60].map(v => <button key={v} aria-pressed={speed === v} onClick={() => setSpeed(v)}>{v}배</button>)}</span><output className={running ? 'live' : ''}>{running ? '운전 중' : s.started ? '멈춤' : '운전 전'} {clock(s.t)}</output></>}
      {screen === 'wiring' && <button className={testing ? 'warn' : ''} onClick={() => { const v = !testing; setTesting(v); reset(!v); setRunning(v); setSpeed(1) }}>{testing ? '통전 시험 끝내기' : '통전 시험 시작'}</button>}
      <span className="msg" role="status">{msg}</span></div>
    <div className="row" ref={side}>
      {at.l ? <Guide l={at.l} ph={at.ph} work={work} setWork={setWork} sim={s} screen={screen} go={go} change={change} replay={replay} markPass={() => markPass(key)} enter={enter} setMsg={setMsg} openHelp={setHelp} teacher={teacher} /> : <Equip p={p} change={change} hints={hints} setHints={setHints} />}
      <main className="main">
        {screen === 'wiring' && <Wiring p={p} change={change} locked={locked} sim={s} testing={testing} press={press} draw={draw} why={setHelp} free={!at.l} />}
        {screen === 'logic' && <><Pages p={p} page={pg} setPage={i => { setPage(i); setSel([]) }} change={change} locked={locked} /><div className="logic"><Palette p={p} add={add} locked={locked} lib={lib.current} /><div className="canvas"><Flow key={key + pg} p={p} page={pg} sim={s} live={s.started && s.logicOn} sel={sel} focus={focus} bad={new Set(locked ? [] : issues.filter(i => i.level === '오류' && i.node).map(i => i.node!))} readOnly={locked} onSel={setSel} onChange={change} onDrop={add} />
          {!p.nodes.some(n => (n.page ?? 0) === pg) && <div className="empty">왼쪽 목록에서 블록을 누르거나 끌어다 놓으세요.</div>}</div><Inspector p={p} sel={sel} change={change} remove={remove} locked={locked} openHelp={t => setHelp('b:' + t)} group={group} copy={copy} ungroup={id => { change(p => unMacro(p, id)); setSel([]) }} /></div></>}
        {screen === 'result' && <Result p={p} sim={s} press={press} draw={draw} view={view} setView={setView} map={map} setMap={setMap} ghost={ghost.current} setGhost={setGhost} saved={saved.current} snap={snap} show={id => { show(id); go('logic') }} />}
        {screen !== 'result' && locked && <p className="issues dim">점검 결과는 제출한 뒤에 나옵니다. 먼저 직접 찾아보세요.</p>}{screen !== 'result' && !locked && (hints || at.l) && <Issues quiet={!!at.l?.sub} list={issues.filter(i => i.screen === screen)} pick={i => { setHelp('c:' + i.code); if (i.node) show(i.node) }} />}
      </main>{helpEl}
    </div></div>
}
function Course({ l, open, passed, enter }: { l: Lesson; open: boolean; passed: string[]; enter: (l: Lesson, ph: Phase) => void }) {
  const small = SMALL.filter(s => s.no === l.no), ok = (k: string) => passed.includes(k), done = small.filter(s => ok(`${s.id}:follow`)).length, next = small.find(s => !ok(`${s.id}:follow`))
  const all = <div className="phases">{phases(l).map(ph => <button key={ph} onClick={() => enter(l, ph)}>{ok(`${l.id}:${ph}`) && <b>✓ </b>}{PHASE[ph]}</button>)}</div>
  if (!small.length) return <div className="course"><div className="cn">{l.no}</div><div><h3>{l.title}</h3><p>{l.goal}</p></div>{all}</div>
  return <details className="course multi" open={open}><summary><span className="cn">{l.no}</span><span><b className="ct">{l.title}</b><span className="cg">{l.goal}</span></span><span className="cnt">{done} / {small.length}</span></summary>
    <ol className="small">{small.map(s => <li key={s.id} className={ok(`${s.id}:follow`) ? 'fin' : s === next ? 'cur' : ''}><span className="sn">{noOf(s)}</span><span className={`kind ${s.kind}`}>{s.kind === 'join' ? '합치기' : '단품'}</span><span className="st"><b>{s.title}</b><small>{s.goal}</small></span><button className={s === next ? 'primary' : ''} onClick={() => enter(s, 'follow')}>{ok(`${s.id}:follow`) ? '✓ 다시 보기' : '시작'}</button></li>)}
      <li className="whole"><span className="sn">종합</span><span className="st"><b>{l.title} 전체</b><small>작은 과정을 마친 뒤, 안내 없이 만들고 업체 로직을 검토합니다.</small></span>{all}</li></ol></details>
}
function Pages({ p, page, setPage, change, locked }: { p: Project; page: number; setPage: (i: number) => void; change: (f: (p: Project) => Project, t?: string) => void; locked: boolean }) {
  const l = p.pages?.length ? p.pages : ['1 페이지'], [edit, setEdit] = useState(false); useEffect(() => setEdit(false), [page])
  const del = () => { change(p => { const k = new Set(p.nodes.filter(n => (n.page ?? 0) !== page).map(n => n.id)); return { ...p, pages: l.filter((_, i) => i !== page), nodes: p.nodes.filter(n => k.has(n.id)).map(n => (n.page ?? 0) > page ? { ...n, page: n.page! - 1 } : n), edges: p.edges.filter(e => k.has(e.from) && k.has(e.to)) } }); setPage(Math.max(0, page - 1)) }
  return <div className="pages"><div className="ptabs" role="tablist" aria-label="로직 페이지">{l.map((n, i) => <button key={i} role="tab" aria-selected={i === page} onClick={() => setPage(i)}>{n}</button>)}</div>
    {!locked && <>{edit ? <input autoFocus aria-label="페이지 이름" value={l[page]} onChange={e => { const v = e.target.value; change(p => ({ ...p, pages: l.map((x, i) => i === page ? v : x) }), 'page' + page) }} onBlur={() => setEdit(false)} onKeyDown={e => { if (e.key === 'Enter') setEdit(false) }} /> : <button onClick={() => setEdit(true)}>이름 바꾸기</button>}
      <button onClick={() => { change(p => ({ ...p, pages: [...l, `${l.length + 1} 페이지`] })); setPage(l.length) }}>페이지 추가</button>{l.length > 1 && <button onClick={del}>페이지 삭제</button>}</>}</div>
}
function Issues({ list, pick, quiet }: { quiet: boolean; list: Issue[]; pick: (i: Issue) => void }) {
  const bad = list.filter(i => i.level === '오류').length
  return <details className="issues" open={bad > 0 && !quiet}><summary>점검 결과: 오류 {bad}건, 주의 {list.filter(i => i.level === '주의').length}건, 참고 {list.filter(i => i.level === '참고').length}건</summary><ul>{list.map((i, k) => <li key={k}><button className="link" onClick={() => pick(i)}><b className={'lv ' + (i.level === '오류' ? 'e' : i.level === '주의' ? 'w' : '')}>{i.level}</b> {i.msg}</button></li>)}{!list.length && <li>발견된 문제가 없습니다.</li>}</ul></details>
}
createRoot(document.getElementById('root')!).render(<App />)

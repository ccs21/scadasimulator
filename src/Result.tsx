import { useState } from 'react'
import { clock, Reason, Sim } from './engine'
import { Field, Knobs } from './Field'
import { isOut, Project, signals } from './model'
import { Schematic } from './Schematic'
import { Trend } from './Trend'
export type View = 'list' | 'trend'
export type MapSize = 'half' | 'full' | 'hide'
type Show = (node: string) => void
function Tree({ r, show, deep = 0 }: { r: Reason; show: Show; deep?: number }) {
  const [open, setOpen] = useState(deep < 3)
  return <li><div className="row">{r.kids.length > 0 && <button className="fold" aria-expanded={open} aria-label={open ? '접기' : '펼치기'} onClick={() => setOpen(!open)}>{open ? '−' : '+'}</button>}<button className="link" disabled={!r.node} onClick={() => r.node && show(r.node)}><b className={r.tag ? 'tv nu' : r.v ? 'tv on' : 'tv'}>{r.tag ?? (r.v ? 'ON' : 'OFF')}</b> {r.text}</button></div>{open && r.kids.length > 0 && <ul>{r.kids.map((k, i) => <Tree key={i} r={k} show={show} deep={deep + 1} />)}</ul>}</li>
}
const Table = ({ ev }: { ev: Sim['events'] }) => <table><thead><tr><th>순서</th><th>시간</th><th>동작</th><th>원인</th></tr></thead><tbody>{[...ev].reverse().slice(0, 300).map(e => <tr key={e.n} className={e.dir === 'DO' || e.dir === 'CO' ? 'out' : ''}><td>{e.n}</td><td>{clock(e.t)}</td><td><b className={e.v ? 'tv on' : 'tv'}>{e.dir === 'SYS' ? (e.sig ? '설정' : 'PLC') : e.dir}</b> {e.text}</td><td>{e.cause}</td></tr>)}</tbody></table>
export function Result({ p, sim, press, draw, show, view, setView, map, setMap, ghost, setGhost, saved, snap }: { p: Project; sim: Sim; press: (k: string, v: boolean) => void; draw: () => void; show: (node: string) => void; view: View; setView: (v: View) => void; map: MapSize; setMap: (m: MapSize) => void; ghost?: { sim: Sim; at: number }; setGhost: (on: boolean) => void; saved?: { t: number; events: Sim['events'] }; snap: (a: 'save' | 'load' | 'clear') => void }) {
  const outs = signals(p).filter(s => isOut(s.spec.dir)), [w, setW] = useState(''), [span, setSpan] = useState(30), sig = outs.some(o => o.id === w) ? w : outs[0]?.id, [side, setSide] = useState(false)
  const lanes = signals(p).filter(s => !s.spec.num && sim.placed(s.id)), t0 = Math.max(0, sim.t - span * 1000), X = (t: number) => 170 + (t - t0) / (span * 1000) * 520
  const path = (id: string, y: number) => { const tr = sim.trace[id] ?? []; let i = tr.length - 1; while (i > 0 && tr[i][0] > t0) i--; let d = ''; for (; i >= 0 && i < tr.length; i++) { const x = X(Math.max(t0, tr[i][0])), yy = y + (tr[i][1] ? 3 : 15); d += d ? `H${x} V${yy}` : `M${x} ${yy}` } return d && d + `H${X(sim.t)}` }
  const last = [...sim.events].reverse().find(e => e.dir === 'DO' || e.dir === 'CO')
  const pick = (id: string) => { const o = outs.find(o => o.id.startsWith(id + '.')); if (o) setW(o.id) }
  return <div className={`result m-${map}`}><section className="ops-pane"><Knobs p={p} sim={sim} draw={draw} /><h3>현장 조작</h3><Field p={p} sim={sim} press={press} draw={draw} /></section>
    <section className="mapbox"><div className="lh"><h3>계통도</h3>{last && <span key={last.n} className="now"><b>{clock(last.t)}</b> {last.text}</span>}<span className="seg" role="group" aria-label="계통도 크기">{([['half', '함께 보기'], ['full', '크게'], ['hide', '숨기기']] as const).map(([k, n]) => <button key={k} aria-pressed={map === k} onClick={() => setMap(k)}>{n}</button>)}</span></div>{map !== 'hide' && <Schematic p={p} sim={sim} pick={pick} />}</section>
    {map !== 'full' && <><section className="ev"><div className="lh"><nav className="seg views" aria-label="결과 보기">{([['list', '동작 순서'], ['trend', '추세 그래프']] as const).map(([k, n]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{n}</button>)}</nav>
      <span className="btns">{!saved ? <button disabled={!sim.started} title="이 순간으로 나중에 돌아올 수 있습니다" onClick={() => snap('save')}>시점 저장</button> : <><button onClick={() => snap('load')}>{clock(saved.t)}로 돌아가기</button>{view === 'list' && <button aria-pressed={side} onClick={() => setSide(!side)}>이전 결과와 비교</button>}<button onClick={() => { setSide(false); snap('clear') }}>저장 지우기</button></>}</span></div>
      {view === 'trend' ? <Trend p={p} sim={sim} ghost={ghost} setGhost={setGhost} draw={draw} /> : <><div className={side && saved ? 'twin' : 'one'}><div className="scroll"><Table ev={sim.events} />{!sim.started && <p className="empty2">위쪽의 “운전”을 누르고 현장 조작 버튼을 눌러 보세요. 최신 동작이 맨 위에 쌓입니다.</p>}</div>{side && saved && <div className="scroll"><p className="dim pad">저장해 둔 결과</p><Table ev={saved.events} /></div>}</div>
      <div className="lh"><h3>시간 흐름</h3><span className="seg">{[30, 120, 600, 1800].map(x => <button key={x} aria-pressed={span === x} onClick={() => setSpan(x)}>{x < 60 ? `${x}초` : `${x / 60}분`}</button>)}</span></div>
      <div className="scroll lanes"><svg viewBox={`0 0 700 ${lanes.length * 24 + 18}`}>{lanes.map((l, i) => <g key={l.id}><text x="0" y={i * 24 + 14}>{l.name.length > 17 ? l.name.slice(0, 16) + '…' : l.name}<title>{l.name}</title></text><line x1="170" x2="690" y1={i * 24 + 20} y2={i * 24 + 20} className="gl" /><path d={path(l.id, i * 24)} className={isOut(l.spec.dir) ? 'wq' : 'wi'} /></g>)}{[0, .25, .5, .75, 1].map(f => <text key={f} className="tk" x={170 + f * 520} y={lanes.length * 24 + 14} textAnchor={f === 1 ? 'end' : f ? 'middle' : 'start'}>{Math.round(t0 / 1000 + f * span)}초</text>)}</svg></div></>}</section>
    <section className="why"><h3>왜 이 상태인가</h3>{outs.length ? <select aria-label="출력 고르기" value={sig} onChange={e => setW(e.target.value)}>{outs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select> : null}{sim.started && sig ? <ul className="tree"><Tree key={sig} r={sim.explain(sig)} show={show} /></ul> : <p className="dim">운전을 시작하면 출력이 켜지거나 꺼진 이유를 거슬러 올라가 보여 줍니다.</p>}</section></>}</div>
}

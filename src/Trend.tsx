// 추세 그래프: 신호마다 작은 그래프 하나. 비교 중이면 설정을 바꾸지 않았을 때의 값을 점선으로 겹친다.
import { useState } from 'react'
import { clock, num, Sim } from './engine'
import { Project, signals } from './model'
const X0 = 8, W = 640, H = 74
export function Trend({ p, sim, ghost, setGhost, draw }: { p: Project; sim: Sim; ghost?: { sim: Sim; at: number }; setGhost: (on: boolean) => void; draw: () => void }) {
  const all = signals(p).filter(s => s.spec.num && !(s.spec.dir === 'HMO' && signals(p).some(x => x.spec.num && x.eq.id !== s.eq.id && x.spec.dir === 'AI'))), bools = signals(p).filter(s => !s.spec.num && ['DO', 'CO'].includes(s.spec.dir))
  const pref = all.filter(s => ['AI', 'CI', 'AO', 'CO'].includes(s.spec.dir)).slice(0, 4).map(s => s.id), [pick, setPick] = useState<string[] | null>(null), sel = pick ?? pref, [span, setSpan] = useState(600), [hov, setHov] = useState<number | null>(null)
  const t1 = Math.max(sim.t, span * 1000), t0 = t1 - span * 1000, X = (t: number) => X0 + (t - t0) / (span * 1000) * W
  const vis = (s: Sim, id: string) => { const tr = s.trace[id] ?? []; let i = tr.length - 1; while (i > 0 && tr[i][0] > t0) i--; return tr.slice(i) }
  const at = (tr: [number, number][], t: number) => { let v = tr[0]?.[1]; for (const x of tr) { if (x[0] > t) break; v = x[1] } return v }
  const toggle = (id: string) => setPick(sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id])
  const list = [...all, ...bools].filter(s => sel.includes(s.id)), T = hov === null ? null : t0 + (hov - X0) / W * span * 1000
  return <div className="trend"><div className="tbar"><span className="seg">{[120, 600, 1800, 3600, 7200].map(x => <button key={x} aria-pressed={span === x} onClick={() => setSpan(x)}>{x < 3600 ? `${x / 60}분` : `${x / 3600}시간`}</button>)}</span>
    <button className={ghost ? 'warn' : ''} disabled={!sim.started} onClick={() => { setGhost(!ghost); draw() }}>{ghost ? '비교 끝내기' : '지금부터 비교'}</button>
    <details className="sigs"><summary>신호 고르기 ({sel.length})</summary><div>{[...all, ...bools].map(s => <label key={s.id}><input type="checkbox" checked={sel.includes(s.id)} onChange={() => toggle(s.id)} /> {s.name}</label>)}</div></details></div>
    {ghost && <p className="legend"><i className="l1" /> 지금 <i className="l2" /> 바꾸지 않았다면 <span className="dim">{clock(ghost.at)}부터 비교</span></p>}
    <div className="scroll charts" onPointerLeave={() => setHov(null)}>{list.map(s => {
      const a = vis(sim, s.id), g = ghost ? vis(ghost.sim, s.id).filter(x => x[0] >= ghost.at || true) : [], vs = [...a, ...g].map(x => x[1]), num0 = s.spec.num, step = !num0
      let lo = num0 ? Math.min(...vs) : 0, hi = num0 ? Math.max(...vs) : 1; if (!vs.length) { lo = 0; hi = 1 } const r = (s.spec.hi ?? 100) - (s.spec.lo ?? 0), pad = Math.max((hi - lo) * .1, r * .01); if (num0) { lo -= pad; hi += pad }
      const Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H - 16), path = (tr: [number, number][], from = 0) => { let d = '', last = 0; for (const [t, v] of tr) { const x = X(Math.max(t0, t, from)); d += !d ? `M${x} ${Y(v)}` : step ? `H${x}V${Y(v)}` : `L${x} ${Y(v)}`; last = v } return d && d + `L${X(sim.t)} ${Y(last)}` }
      const v = T !== null && T <= sim.t ? at(a, T) : a.at(-1)?.[1], gv = ghost && T !== null && T <= sim.t ? at(g, T) : g.at(-1)?.[1], f = (x?: number) => x === undefined ? '-' : num0 ? `${num(x)}${s.spec.unit ?? ''}` : x ? 'ON' : 'OFF'
      return <div className="tr" key={s.id}><div className="tn"><b>{s.name}</b><strong>{f(v)}</strong>{ghost && <span>바꾸지 않았다면 {f(gv)}</span>}</div>
        <svg viewBox={`0 0 ${X0 + W + 44} ${H}`} role="img" aria-label={`${s.name} 추세`} onPointerMove={e => { const b = e.currentTarget.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * (X0 + W + 44); setHov(Math.max(X0, Math.min(X0 + W, x))) }}>
          {[hi - pad * +!!num0, lo + pad * +!!num0].map((y, i) => <g key={i}><line x1={X0} x2={X0 + W} y1={Y(y)} y2={Y(y)} className="gl" /><text x={X0 + W + 4} y={Y(y) + 4} className="tk">{num0 ? num(y) : y ? 'ON' : 'OFF'}</text></g>)}
          {ghost && ghost.at > t0 && <line x1={X(ghost.at)} x2={X(ghost.at)} y1="0" y2={H} className="mk" />}{ghost && <path d={path(g)} className="l2" />}<path d={path(a)} className="l1" />{hov !== null && <line x1={hov} x2={hov} y1="0" y2={H} className="hv" />}</svg></div> })}
      {list.length > 0 && <svg viewBox={`0 0 ${X0 + W + 44} 16`} className="axis">{[0, .25, .5, .75, 1].map(f => <text key={f} className="tk" x={X0 + f * W} y="11" textAnchor={f === 1 ? 'end' : f ? 'middle' : 'start'}>{clock(Math.round((t0 + f * span * 1000) / 1000) * 1000).replace(/\.0초/, '초')}</text>)}</svg>}
      {!list.length && <p className="empty2">{all.length ? '“신호 고르기”에서 볼 신호를 고르세요.' : '이 과제에는 연속해서 변하는 값이 없습니다. “신호 고르기”에서 출력을 골라 볼 수 있습니다.'}</p>}</div>
    {T !== null && <p className="dim">표시한 시각: {clock(Math.round(T / 100) * 100)}</p>}</div>
}

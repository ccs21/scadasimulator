import { useState } from 'react'
import notices from '../THIRD-PARTY-NOTICES.txt?raw'
import { BLOCKS, evalBlock, newState } from './blocks'
import { BLOCK_HELP, CODE_HELP, GLOSSARY, GUIDES } from './help'

const inline = (s: string) => s.split(/\*\*(.+?)\*\*/).map((x, i) => i % 2 ? <b key={i}>{x}</b> : x)
export function Md({ text }: { text: string }) {
  const out: React.ReactNode[] = []; let li: string[] = [], ol = false
  const flush = () => { if (li.length) { const c = li.map((x, i) => <li key={i}>{inline(x)}</li>); out.push(ol ? <ol key={out.length}>{c}</ol> : <ul key={out.length}>{c}</ul>); li = [] } }
  for (const l of text.split('\n')) {
    const m = l.match(/^(-|\d+\.) (.*)/)
    if (m) { ol = m[1] !== '-'; li.push(m[2]); continue }
    flush(); if (l.startsWith('## ')) out.push(<h4 key={out.length}>{l.slice(3)}</h4>); else if (l.trim()) out.push(<p key={out.length}>{inline(l)}</p>)
  }
  flush(); return <>{out}</>
}
/** 실제 엔진으로 계산한 타이밍 그림. 6초 동안의 입력과 출력을 그린다. */
const WAVES: Record<string, [string, [number, number][]][]> = {
  two: [['1', [[1, 3.5]]], ['2', [[2, 5]]]], set: [['켜기', [[.6, 1.1], [3.2, 4.2]]], ['끄기', [[2, 2.5], [3.6, 4.6]]]], one: [['IN', [[1, 3.5]]]], time: [['IN', [[.5, 1.2], [2, 4.2]]]],
}
export function Timing({ type }: { type: string }) {
  const s = BLOCKS[type], k = s.time ? 'time' : ['SR', 'RS'].includes(type) ? 'set' : s.ports.length === 2 ? 'two' : 'one'
  const w = WAVES[k], st = newState(), inp = w.map(() => [] as boolean[]), q: boolean[] = []
  for (let t = 0; t < 60; t++) { const v = w.map(([, r]) => r.some(([a, b]) => t >= a * 10 - 1e-9 && t < b * 10 - 1e-9)); v.forEach((x, i) => inp[i].push(x)); q.push(evalBlock(type, v, 1000, st, 100)) }
  const line = (v: boolean[], y: number) => v.map((x, i) => `${i ? 'L' : 'M'}${50 + i * 5} ${y + (x ? 0 : 18)} L${55 + i * 5} ${y + (x ? 0 : 18)}`).join(' ')
  const rows = [...w.map(([n], i) => [s.ports[i] ?? n, inp[i]] as const), ['출력', q] as const]
  return <figure><svg viewBox={`0 0 360 ${rows.length * 34 + 22}`} role="img" aria-label={`${type} 타이밍 그림`}>
    {rows.map(([n, v], i) => <g key={i}><text x="4" y={i * 34 + 20}>{n}</text><path d={line(v, i * 34 + 6)} className={n === '출력' ? 'wq' : 'wi'} /></g>)}
    {[0, 1, 2, 3, 4, 5, 6].map(t => <text key={t} x={50 + t * 50} y={rows.length * 34 + 16} textAnchor="middle" className="tk">{t}초</text>)}
  </svg><figcaption>{s.time ? '설정 시간이 1초일 때입니다.' : type.endsWith('TRIG') ? '출력은 한 스캔(0.1초) 동안만 켜집니다.' : '위는 입력, 아래는 출력입니다. 올라간 부분이 ON입니다.'}</figcaption></figure>
}
/** COM 결선 원리 그림: 전기가 흐르는 길을 +24V에서 0V까지 그린다. */
export function ComFigure() {
  const row = (y: number, t: string, l: string, r: string, dev: 'sw' | 'lamp') => <g>
    <text x="4" y={y - 34} className="ct">{t}</text>
    <rect x={dev === 'sw' ? 170 : 78} y={y - 24} width="96" height="48" rx="4" className="cm" /><text x={dev === 'sw' ? 218 : 126} y={y - 9} textAnchor="middle">{dev === 'sw' ? '입력 모듈' : '출력 모듈'}</text>
    <path d={`M44 ${y + 8} H${dev === 'sw' ? 84 : 112}`} className="cw" /><path d={`M${dev === 'sw' ? 108 : 140} ${y + 8} H${dev === 'sw' ? 204 : 208}`} className="cw" /><path d={`M${dev === 'sw' ? 232 : 232} ${y + 8} H298`} className="cw" />
    {dev === 'sw' ? <><path d={`M84 ${y + 8} L107 ${y + 5} M108 ${y + 1} V${y + 8}`} className="cw" /><text x="96" y={y + 26} textAnchor="middle">스위치</text><rect x="204" y={y + 1} width="28" height="14" className="cd" /><text x="218" y={y + 12} textAnchor="middle" className="tk">감지</text></>
      : <><path d={`M112 ${y + 8} L139 ${y + 5} M140 ${y + 1} V${y + 8}`} className="cw" /><circle cx="220" cy={y + 8} r="12" className="cd" /><path d={`M212 ${y} l16 16 M228 ${y} l-16 16`} className="cx" /><text x="220" y={y + 34} textAnchor="middle">표시등</text></>}
    <text x="4" y={y + 12} className="cp">+24V</text><text x="304" y={y + 12} className="c0">0V</text>
    <text x={dev === 'sw' ? 166 : 60} y={y - 1} textAnchor={dev === 'sw' ? 'end' : 'middle'} className="cl">{l}</text><text x={dev === 'sw' ? 284 : 190} y={y - 1} textAnchor="middle" className="cl">{r}</text>
    <path d={`M280 ${y + 4} l7 4 l-7 4 z`} className="ca" /><path d={`M${dev === 'sw' ? 66 : 62} ${y + 4} l7 4 l-7 4 z`} className="ca" />
  </g>
  return <figure className="comfig"><svg viewBox="0 0 334 196" role="img" aria-label="입력은 24V가 스위치와 DI 단자를 지나 COM에서 0V로, 출력은 24V가 COM으로 들어가 DO 단자와 표시등을 지나 0V로 흐른다">
    {row(56, '입력: 전기가 COM으로 나간다', 'DI', 'COM', 'sw')}{row(152, '출력: 전기가 COM으로 들어온다', 'COM', 'DO', 'lamp')}</svg><figcaption>전기는 왼쪽 +24V에서 오른쪽 0V로 흐릅니다. COM이 놓인 자리가 입력과 출력에서 서로 반대입니다.</figcaption></figure>
}
function Demo({ type }: { type: string }) {
  const s = BLOCKS[type], [v, setV] = useState(() => s.ports.map(() => false)), [st, setSt] = useState(newState)
  if (s.time || type.endsWith('TRIG') || !s.out || !s.ports.length) return null
  return <div className="demo"><span>직접 눌러 보기</span>{s.ports.map((p, i) => <button key={p} className={v[i] ? 'on' : ''} onClick={() => { const n = v.map((x, j) => j === i ? !x : x), z = { ...st }; evalBlock(type, n, 0, z, 100); setV(n); setSt(z) }}>{p} {v[i] ? 'ON' : 'OFF'}</button>)}<b className={(evalBlock(type, v, 0, { ...st }, 0)) ? 'lit' : ''}>출력 {evalBlock(type, v, 0, { ...st }, 0) ? 'ON' : 'OFF'}</b></div>
}
export function BlockPage({ type }: { type: string }) {
  const h = BLOCK_HELP[type], s = BLOCKS[type]
  return <article><h3>{type} <small>{s.title}</small></h3><p>{h.role}</p>{s.ports.length > 0 && s.out && <Timing type={type} />}<Demo key={type} type={type} />
    <h4>단자</h4><p>{h.io}</p><h4>쓰는 곳</h4><p>{h.use}</p><h4>자주 하는 실수</h4><p>{h.mistake}</p><h4>비슷한 명령</h4><p>{h.similar}</p><p className="dim">제품과 버전에 따라 다르므로 매뉴얼을 확인하세요.</p></article>
}
export function Help({ topic, setTopic, close }: { topic: string; setTopic: (t: string) => void; close: () => void }) {
  const [q, setQ] = useState(''), [k, id] = topic.split(':'), f = q.trim().toLowerCase(), has = (...x: string[]) => x.join(' ').toLowerCase().includes(f)
  const hits = f ? [
    ...GUIDES.filter(g => has(g.title, g.body)).map(g => ['g:' + g.id, g.title, '설명서']), ...Object.entries(BLOCK_HELP).filter(([t, h]) => has(t, BLOCKS[t].title, ...Object.values(h))).map(([t]) => ['b:' + t, `${t}, ${BLOCKS[t].title}`, '블록']),
    ...Object.entries(CODE_HELP).filter(([c, h]) => has(c, ...Object.values(h))).map(([c, h]) => ['c:' + c, `${c} ${h.title}`, '점검']), ...GLOSSARY.filter(g => has(...g)).map(g => ['t:' + g[0], `${g[0]}, ${g[1]}`, '용어'])] : []
  const go = (t: string) => { setTopic(t); setQ('') }
  const L = ({ t, children }: { t: string; children: React.ReactNode }) => <li><button className="link" onClick={() => go(t)}>{children}</button></li>
  const g = GUIDES.find(g => g.id === id), c = CODE_HELP[id]
  return <aside className="help" aria-label="도움말"><header><b>도움말</b>{k !== 'home' && <button onClick={() => go('home')}>목차</button>}<button onClick={close} aria-label="도움말 닫기">닫기</button></header>
    <input type="search" placeholder="예: 정지 우선, 공통선, TON" value={q} onChange={e => setQ(e.target.value)} aria-label="도움말 검색" />
    <div className="hbody">{f ? <><p className="dim">{hits.length}개 찾음</p><ul className="toc">{hits.map(([t, n, kind]) => <L key={t} t={t}>{n} <small>{kind}</small></L>)}</ul></>
      : k === 'b' && BLOCKS[id] ? <BlockPage type={id} /> : k === 'g' && g ? <article><h3>{g.title}</h3>{id === 'com' && <ComFigure />}<Md text={g.body} /></article>
      : k === 'c' && c ? <article><h3>{id} {c.title}</h3><h4>원인</h4><p>{c.cause}</p><h4>해결 방법</h4><p>{c.fix}</p></article>
      : k === 'l' ? <article><pre className="lic">{notices}</pre></article>
      : k === 't' ? <article><h3>용어</h3><dl>{[...GLOSSARY].sort((a, b) => +(b[0] === id) - +(a[0] === id)).map(([n, e, d]) => <div key={n} className={n === id ? 'hl' : ''}><dt>{n} <small>{e}</small></dt><dd>{d}</dd></div>)}</dl></article>
      : <><h4>설명서</h4><ul className="toc">{GUIDES.map(g => <L key={g.id} t={'g:' + g.id}>{g.title}</L>)}<L t="t:">용어 {GLOSSARY.length}개</L><L t="l:">공개 소프트웨어 라이선스</L></ul><h4>블록</h4><ul className="toc">{Object.values(BLOCKS).map(b => <L key={b.type} t={'b:' + b.type}><b>{b.type}</b> {b.title}</L>)}</ul><h4>점검 메시지</h4><ul className="toc">{Object.entries(CODE_HELP).map(([c, h]) => <L key={c} t={'c:' + c}>{c} {h.title}</L>)}</ul></>}</div></aside>
}

// 업체 백업 보기: 파일을 고치지 않고 읽기만 한다.
import { useMemo, useState } from 'react'
import { Backup, convert, Elem, ioOf, isCoil, isContact, pointsToProject, readBackup, Rung, show, solve, Var } from './backup'
import { saveText } from './files'
import type { Project } from './model'
import { varSheet } from './report'
const LIMIT = 200
function Ladder({ g }: { g: Rung }) {
  const rows = [...g.rows.entries()], els = rows.flatMap(x => x[1]); if (els.every(e => e.kind === 0x3f)) return null
  const r0 = rows[0][0], r1 = rows.at(-1)![0], wide = els.filter(e => isContact(e) || e.kind === 0x67).reduce((a, e) => Math.max(a, Math.floor(e.c / 3) + 1), 0)
  const X = (c: number) => 14 + (c >= 90 ? wide + .3 : Math.min(c / 3, wide + .3)) * 104, Y = (r: number) => 28 + (r - r0) * 50, end = X(93), W = end + 120, cut = (s = '') => s.length > 12 ? s.slice(0, 11) + '…' : s
  const el = (e: Elem, i: number) => {
    const y = Y(e.r)
    if (e.cls === 0 && e.kind === 0) return <path key={i} d={`M${X(e.c)} ${y}V${Y(e.r + 1)}`} />
    if (e.cls === 0xff && (e.kind === 1 || e.kind === 2)) return <path key={i} d={`M${X(e.c - 1)} ${y}H${X((e.end ?? e.c) + 2)}`} />
    if (isContact(e)) { const a = X(e.c - 1), b = X(e.c + 2), m = (a + b) / 2; return <g key={i}><title>{e.text[0]}</title><path d={`M${a} ${y}H${m - 6}M${m + 6} ${y}H${b}M${m - 6} ${y - 9}V${y + 9}M${m + 6} ${y - 9}V${y + 9}${e.kind === 7 ? `M${m - 10} ${y + 9}L${m + 10} ${y - 9}` : ''}`} />{e.kind > 7 && <text x={m} y={y + 21} textAnchor="middle" className="tk">{e.kind === 8 ? '켜지는 순간' : '종류 미확인'}</text>}<text x={m} y={y - 13} textAnchor="middle">{cut(e.text[0])}</text></g> }
    if (isCoil(e)) return <g key={i}><title>{e.text[0]}</title><path d={`M${end} ${y}H${end + 18}M${end + 24} ${y - 9}Q${end + 12} ${y} ${end + 24} ${y + 9}M${end + 38} ${y - 9}Q${end + 50} ${y} ${end + 38} ${y + 9}`} />{e.kind !== 0xe && <text x={end + 31} y={y + 21} textAnchor="middle" className="tk">종류 미확인</text>}<text x={end + 31} y={y - 13} textAnchor="middle">{cut(e.text[0])}</text></g>
    if (e.kind === 0x67) { const a = X(e.c - 1); return <g key={i}><rect x={a} y={y - 16} width="96" height="74" className="fbx" /><text x={a + 48} y={y + 2} textAnchor="middle" className="bold">{e.fb ?? '펑션'}</text><text x={a + 48} y={y + 20} textAnchor="middle">{cut(e.text[0])}</text></g> }
    if (e.kind === 0x46) return <text key={i} x={X(e.c + 2) - 6} y={y + 4} textAnchor="end">{e.text[0]}</text>
    return null
  }
  return <svg className="lad" viewBox={`0 0 ${W} ${Y(r1) + 34}`} width={W} role="img" aria-label={`${g.no}번 회로`}><path d={`M14 6V${Y(r1) + 22}`} className="rail" />{els.map(el)}</svg>
}
export function Import({ use }: { use: (p: Project, m: string) => void }) {
  const [b, setB] = useState<Backup | null>(null), [msg, setMsg] = useState(''), [q, setQ] = useState(''), [tab, setTab] = useState<'vars' | 'lad'>('vars'), [k, setK] = useState(0), [more, setMore] = useState(LIMIT)
  const load = async (f?: File) => { if (!f) return; setMsg('읽는 중입니다.'); try { if (f.size > 1e8) throw new Error('100MB보다 큰 파일은 열 수 없습니다.'); const x = await readBackup(new Uint8Array(await f.arrayBuffer()), f.name); setB(x); setTab(x.progs.length ? 'lad' : 'vars'); setK(0); setMore(LIMIT); setQ(''); setMsg('') } catch (e) { setMsg((e as Error).message) } }
  const conv = useMemo(() => b?.progs.length ? convert(b) : null, [b]), prog = b?.progs[k]
  const used = useMemo(() => { const m = new Map<string, Set<string>>(); b?.progs.forEach(g => g.rungs.forEach(r => [...r.rows.values()].flat().forEach(e => { if (e.kind !== 0x3f) e.text.forEach(t => { const n = t.replace(/\.(Q|ET)$/, ''); m.set(n, (m.get(n) ?? new Set()).add(b.progs.length > 1 ? `${g.name} ${r.no}` : `${r.no}`)) }) }))); return m }, [b])
  const solved = useMemo(() => prog?.rungs.map(r => ({ r, s: solve(r) })) ?? [], [prog]), f = q.trim().toLowerCase(), has = (...x: string[]) => !f || x.join(' ').toLowerCase().includes(f)
  const vars = b?.vars.filter((v: Var) => has(v.name, v.addr, v.desc, v.type)) ?? [], io = b?.vars.filter(v => ['입력', '출력'].includes(ioOf(v))) ?? [], rungs = solved.filter(x => has(x.s.comment, ...[...x.r.rows.values()].flat().flatMap(e => e.text))), n = tab === 'vars' ? vars.length : rungs.length
  const sheet = () => void saveText(`포인트점검표-${b!.file.replace(/\.\w+$/, '')}.html`, varSheet(b!.file, (io.length ? io : b!.vars).map(v => [v.desc || v.name, ioOf(v), v.addr, v.type]))).then(v => v && setMsg('저장했습니다.')).catch((e: Error) => setMsg(e.message))
  return <main className="imp" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void load(e.dataTransfer.files[0]) }}>
    <div className="ibar"><label className="filebtn">백업 파일 고르기<input type="file" accept=".xgwx,.csv,.txt,.tsv" onChange={e => { void load(e.target.files?.[0]); e.target.value = '' }} /></label><span className="msg" role="status">{msg}</span></div>
    {!b ? <div className="note"><h3>열 수 있는 파일</h3><ul><li><b>LS XG5000 프로젝트(.xgwx)</b>: 모듈 구성, 변수, 래더의 기본 요소(접점, 코일, TON, 설명문)를 읽습니다.</li><li><b>변수 목록(.csv, .txt)</b>: XG5000이나 사이먼 CICON의 변수 편집기에서 내보낸 파일을 읽습니다.</li></ul><p>사이먼 CICON 프로젝트 파일은 공개된 규격이 없어 직접 열지 못합니다. CICON의 변수 편집기에서 내보내기(Export)로 CSV를 만든 뒤 여세요.</p><p>파일은 이 PC 안에서만 읽고 고치지 않습니다. 해석이 완전하지 않으므로 최종 확인은 제조사 프로그램에서 하세요.</p></div>
      : <><h2>{b.file} <small>{b.maker}</small></h2><p>변수 {b.vars.length}개, 입력과 출력 {io.length}개{b.progs.length ? `, 프로그램 ${b.progs.length}개, 회로 ${b.progs.reduce((a, g) => a + g.rungs.length, 0)}개` : ''}</p>
        {[...b.notes, ...b.progs.filter(g => g.stop).map(g => `${g.name}: ${g.stop}. 이 뒤의 회로는 보이지 않습니다.`)].map(n => <p key={n} className="poor">{n}</p>)}
        {b.modules.length > 0 && <details><summary>모듈 구성 {b.modules.length}개</summary><ul>{b.modules.map((m, i) => <li key={i}>베이스 {m.base}, 슬롯 {m.slot}: {m.name}</li>)}</ul></details>}
        <div className="btns">{conv && conv.done > 0 && <button className="primary" onClick={() => use(conv.p, `회로 ${conv.done}개를 펑션블록으로 바꾸었습니다.${conv.skipped.length ? ' 읽지 못한 회로는 빠져 있습니다.' : ''}`)}>펑션블록으로 바꿔 시험하기 ({conv.done}개)</button>}{io.length > 0 && !conv?.done && <button className="primary" onClick={() => use(pointsToProject(b.vars), '입력은 스위치로, 출력은 표시등으로 가져왔습니다. 로직은 직접 만드세요.')}>포인트만 프리모드로 가져오기</button>}{b.vars.length > 0 && <button onClick={sheet}>포인트 점검표 저장</button>}</div>
        {conv && conv.skipped.length > 0 && <details><summary>펑션블록으로 바꾸지 못한 회로 {conv.skipped.length}개</summary><ul>{conv.skipped.slice(0, 200).map((s, i) => <li key={i}>{s}</li>)}</ul></details>}
        <div className="ibar">{b.progs.length > 0 && <span className="seg"><button aria-pressed={tab === 'lad'} onClick={() => setTab('lad')}>래더</button><button aria-pressed={tab === 'vars'} onClick={() => setTab('vars')}>변수</button></span>}{tab === 'lad' && b.progs.length > 1 && <select aria-label="프로그램" value={k} onChange={e => { setK(+e.target.value); setMore(LIMIT) }}>{b.progs.map((g, i) => <option key={i} value={i}>{g.name}</option>)}</select>}<input type="search" value={q} onChange={e => { setQ(e.target.value); setMore(LIMIT) }} placeholder="이름, 주소, 설명 찾기" aria-label="백업에서 찾기" /></div>
        <div className="scroll">{tab === 'vars' ? <table><thead><tr><th>이름</th><th>주소</th><th>구분</th><th>형식</th><th>설명</th>{b.progs.length > 0 && <th>쓰인 회로</th>}</tr></thead><tbody>{vars.slice(0, more).map((v, i) => <tr key={i}><td>{v.name}</td><td>{v.addr}</td><td>{ioOf(v)}</td><td>{v.type}</td><td>{v.desc}</td>{b.progs.length > 0 && <td>{[...used.get(v.name) ?? []].slice(0, 6).join(', ')}</td>}</tr>)}</tbody></table>
          : rungs.slice(0, more).map(({ r, s }) => <section className="rung" key={r.no}><h4>{r.no}번 {s.comment}</h4><Ladder g={r} />{s.lines.map((l, i) => <p key={i}><b>{l.target}</b>{l.kind === 'ton' && l.pt !== undefined ? ` (타이머 ${l.pt / 1000}초)` : ''} = {l.ex ? show(l.ex) : '?'}{l.why && <span className="poor"> {l.why}</span>}</p>)}</section>)}{!n && <p className="empty2">보여 줄 내용이 없습니다.</p>}</div>
        {n > more && <button onClick={() => setMore(more + LIMIT)}>더 보기 ({n - more}개 남음)</button>}</>}
  </main>
}

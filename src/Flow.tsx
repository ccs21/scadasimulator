import { memo, useEffect, useRef, useState } from 'react'
import { Background, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, SelectionMode, useReactFlow, useUpdateNodeInternals, type Edge, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { BLOCKS, constOf, Port } from './blocks'
import { num, secs, Sim } from './engine'
import { isMacro, portLabel, portsIn, portsOut } from './flat'
import { chName, chOf, isIO, isOut, LNode, needsChannel, Project, sigOf } from './model'

type D = { n: LNode; name: string; ch: string; no: number; on: boolean; live: boolean; et: number; bad: boolean; ins: { k: string; label: string; v: number; num: boolean; free: boolean; far?: string }[]; outs: { k: string; label: string; v: number; num: boolean }[]; val: string }
const Block = memo(({ id, data, selected }: NodeProps<Node<D>>) => {
  const { n, name, ch, no, on, live, et, bad, ins, outs, val } = data, upd = useUpdateNodeInternals(), key = ins.map(p => p.k).join() + '|' + outs.map(p => p.k).join()
  useEffect(() => { upd(id) }, [key, id, upd])
  const io = isIO(n.type), mac = isMacro(n.type), b = BLOCKS[n.type], multi = outs.length > 1, v = n.type === 'VW' || n.type === 'VR'
  return <div className={`blk ${io ? 'io' : ''} ${v ? 'var' : ''} ${mac ? 'mac' : ''} ${live && on ? 'on' : ''} ${selected ? 'sel' : ''} ${bad ? 'bad' : ''}`} data-id={id}>
    <div className="bh"><b>{mac ? '내 블록' : n.type}</b><span title="실행 순서">{no || ''}</span></div>
    <div className="bb">
      <div className="ports">{ins.map(p => <div key={p.k} title={p.label} className={live && !p.num && p.v ? 'pon' : ''}><Handle type="target" position={Position.Left} id={p.k} />{p.label}{p.num && (p.free || live) && <i className="pv">{num(p.v)}</i>}{p.far && <i className="far" title={`다른 페이지: ${p.far}`}>↤ {p.far}</i>}</div>)}</div>
      <div className="bt">{io ? <><strong>{name}</strong><small>{ch}</small></> : mac ? <strong>{n.note || n.type.slice(2)}</strong> : v ? <strong>{n.name || '(이름 없음)'}</strong> : <><strong>{n.note || b.title}</strong>{b.time && <small>{live && et > 0 ? `${secs(et)} / ` : ''}{secs(n.pt ?? 0)}</small>}</>}</div>
      {multi ? <div className="ports outs">{outs.map(p => <div key={p.k} title={p.label} className={live && !p.num && p.v ? 'pon' : ''}>{live && p.num && <i className="pv">{num(p.v)}</i>}{p.label}<Handle type="source" position={Position.Right} id={p.k} /></div>)}</div> : live && <i className="val">{val}</i>}
    </div>
    {outs.length === 1 && <Handle type="source" position={Position.Right} id={outs[0].k} />}
  </div>
})
const nodeTypes = { blk: Block }
interface Props { p: Project; page: number; sim: Sim; live: boolean; sel: string[]; focus?: string; bad?: Set<string>; readOnly?: boolean; onSel?: (f: (ids: string[]) => string[]) => void; onChange?: (f: (p: Project) => Project, tag?: string) => void; onDrop?: (d: string, x: number, y: number) => void }
function Inner({ p, page, sim, live, sel, focus, bad, readOnly, onSel, onChange, onDrop }: Props) {
  const rf = useReactFlow(), size = useRef<Record<string, { width: number; height: number }>>({}), mine = p.nodes.filter(n => (n.page ?? 0) === page), ids = new Set(mine.map(n => n.id))
  const [began] = useState(() => p.nodes.some(n => (n.page ?? 0) === page)) // 빈 화면에서 켜 두면 첫 블록을 놓는 순간 그 블록만 크게 잡힌다
  useEffect(() => { if (!focus) return; const id = focus.split('#')[0], t = setTimeout(() => { if (id[0] === '@') { const [x, y, w, h] = id.slice(1).split(',').map(Number), b = box.current?.getBoundingClientRect(); void rf.setCenter(x + w / 2, y + h / 2, { zoom: Math.max(.5, Math.min(1, (b?.width ?? 800) * .85 / w, (b?.height ?? 500) * .85 / h)), duration: 250 }); return } void rf.fitView({ ...(id === '*' ? { padding: .15, maxZoom: 1 } : { nodes: [{ id }], maxZoom: 1.1 }), duration: 200 }) }, 160); return () => clearTimeout(t) }, [focus])
  const count = useRef(0), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const jump = Math.abs(mine.length - count.current) > 2; count.current = mine.length
    if (jump) { const t = setTimeout(async () => {
      await rf.fitView({ padding: .1, maxZoom: 1 })
      // 큰 로직은 글자가 읽히는 배율로 왼쪽 위부터 보여 준다. 전체는 작은 지도와 맞춤 버튼으로 본다.
      if (rf.getZoom() < .6) await rf.setViewport({ x: 20 - Math.min(...mine.map(n => n.x)) * .6, y: 24 - Math.min(...mine.map(n => n.y)) * .6, zoom: .6 })
    }, 80); return () => clearTimeout(t) }
  }, [mine.length])
  const isNum = (ps: Port[], k: string, n: LNode) => { const t = ps.find(q => q.k === k)?.t; return t === 'N' || (t === 'X' && (!!sigOf(p, n.sig)?.spec.num || (n.type[0] === 'V' && ![0, 1].includes(sim.num(n.id))))) }
  const far = (id: string) => { const m = p.nodes.find(n => n.id === id); return m ? sigOf(p, m.sig)?.name ?? (m.note || m.name || m.type) : undefined }
  const nodes: Node<D>[] = mine.map(n => {
    const pi = portsIn(p, n), po = portsOut(p, n), into = new Map(p.edges.filter(e => e.to === n.id).map(e => [e.port, e])), s = sigOf(p, n.sig), v = sim.num(n.id, po[0]?.k), isN = isOut(n.type) ? !!s?.spec.num : !!po[0] && isNum(po, po[0].k, n)
    const ch = !s ? '' : needsChannel(s.spec.dir) ? (chOf(p, s.id) ? chName(chOf(p, s.id)!) : '미배치') : s.spec.comm ? (p.comm?.[s.id] ? `주소 ${p.comm[s.id].addr}` : '주소 없음') : s.spec.dir === 'CI' ? '통신 상태' : '화면'
    return { id: n.id, type: 'blk', measured: size.current[n.id], position: { x: n.x, y: n.y }, selected: sel.includes(n.id), data: {
      n, name: s?.name ?? '(없는 포인트)', ch, no: sim.seq.indexOf(n.id) + 1, live, et: sim.st[n.id]?.et ?? 0, bad: !!bad?.has(n.id), on: isMacro(n.type) ? po.some(q => q.t !== 'N' && sim.val(n.id, q.k)) : !isN && (po.length > 1 ? po.some(q => q.t === 'B' && sim.val(n.id, q.k)) : !!v),
      val: isN ? (s && ['AI', 'AO'].includes(n.type) ? `${num(s.spec.lo! + v / 16000 * (s.spec.hi! - s.spec.lo!))}${s.spec.unit}` : num(v)) : v ? 'ON' : 'OFF',
      ins: pi.map(q => { const e = into.get(q.k); return { k: q.k, label: portLabel(p, n, q.k), num: isNum(pi, q.k, n), free: !e, far: e && !ids.has(e.from) ? far(e.from) : undefined, v: e ? sim.num(e.from, e.out) : isMacro(n.type) ? n.c?.[q.k] ?? 0 : constOf(n, q) } }), outs: po.map(q => ({ k: q.k, label: portLabel(p, n, q.k), num: q.t === 'N', v: sim.num(n.id, q.k) })) } }
  })
  const byId = new Map(p.nodes.map(n => [n.id, n])), first = (id: string) => portsOut(p, byId.get(id)!)[0]?.k
  const shown = p.edges.filter(e => ids.has(e.from) && ids.has(e.to))
  const edges: Edge[] = shown.map(e => { const n = byId.get(e.from)!, out = e.out ?? first(e.from), on = live && !isNum(portsOut(p, n), out, n) && sim.val(e.from, e.out); return { id: e.id, source: e.from, target: e.to, sourceHandle: out, targetHandle: e.port, type: 'smoothstep', selected: sel.includes(e.id), className: on ? 'eon' : '' } })
  return <ReactFlow ref={box} nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView={began} fitViewOptions={{ maxZoom: 1, padding: .15 }} minZoom={.2} maxZoom={2} deleteKeyCode={null} selectionMode={SelectionMode.Partial} multiSelectionKeyCode={['Control', 'Meta']}
    nodesDraggable={!readOnly} nodesConnectable={!readOnly} connectionRadius={28}
    onNodesChange={cs => {
      for (const c of cs.getByType('dimensions')) if (c.dimensions) size.current[c.id] = { width: c.dimensions.width, height: c.dimensions.height }
      const mv = new Map(cs.getByType('position').filter(c => c.position).map(c => [c.id, c.position!]))
      if (mv.size && !readOnly) onChange?.(p => ({ ...p, nodes: p.nodes.map(n => { const q = mv.get(n.id); return q ? { ...n, x: Math.round(q.x / 10) * 10, y: Math.round(q.y / 10) * 10 } : n }) }), 'move')
      pick(cs.getByType('select'))
    }}
    onEdgesChange={cs => pick(cs.getByType('select'))}
    onConnect={c => onChange?.(p => p.nodes.some(n => n.id === c.source) ? { ...p, edges: [...p.edges.filter(e => !(e.to === c.target && e.port === c.targetHandle)), { id: `${c.source}.${c.sourceHandle}-${c.target}-${c.targetHandle}`, from: c.source, to: c.target, port: c.targetHandle!, out: c.sourceHandle ?? undefined }] } : p)}
    onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
    onDrop={e => { e.preventDefault(); const d = e.dataTransfer.getData('text/plain'), q = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }); if (d) onDrop?.(d, q.x, q.y) }}>
    <Background gap={20} /><Controls showInteractive={false} />{mine.length > 14 && <MiniMap pannable zoomable style={{ width: 170, height: 100 }} nodeColor="#82929a" />}
  </ReactFlow>
  function pick(cs: { id: string; selected: boolean }[]) {
    if (cs.length) onSel?.(sel => { const m = new Set(sel); for (const c of cs) if (c.selected) m.add(c.id); else m.delete(c.id); return [...m] })
  }
}
export const Flow = (x: Props) => <ReactFlowProvider><Inner {...x} /></ReactFlowProvider>

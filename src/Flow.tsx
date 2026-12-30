import { memo, useEffect, useRef } from 'react'
import { Background, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow, useUpdateNodeInternals, type Edge, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { BLOCKS, portsOf } from './blocks'
import { secs, Sim } from './engine'
import { chName, chOf, LNode, Project, sigName } from './model'

type D = { n: LNode; name: string; ch: string; no: number; on: boolean; live: boolean; et: number; bad: boolean; ins: boolean[] }
const Block = memo(({ id, data, selected }: NodeProps<Node<D>>) => {
  const { n, name, ch, no, on, live, et, bad, ins } = data, ports = portsOf(n), upd = useUpdateNodeInternals()
  useEffect(() => { upd(id) }, [ports.length, id, upd])
  const io = n.type === 'DI' || n.type === 'DO'
  return <div className={`blk ${io ? 'io' : ''} ${live && on ? 'on' : ''} ${selected ? 'sel' : ''} ${bad ? 'bad' : ''}`} data-id={id}>
    <div className="bh"><b>{n.type}</b><span title="실행 순서">{no}</span></div>
    <div className="bb">
      <div className="ports">{ports.map((p, i) => <div key={p} className={live && ins[i] ? 'pon' : ''}><Handle type="target" position={Position.Left} id={p} />{p}</div>)}</div>
      <div className="bt">{io ? <><strong>{name}</strong><small>{ch}</small></> : <><strong>{n.note || BLOCKS[n.type].title}</strong>{BLOCKS[n.type].time && <small>{live && et > 0 ? `${secs(et)} / ` : ''}{secs(n.pt ?? 0)}</small>}</>}</div>
      {live && <i className="val">{on ? 'ON' : 'OFF'}</i>}
    </div>
    {BLOCKS[n.type].out && <Handle type="source" position={Position.Right} id="Q" />}
  </div>
})
const nodeTypes = { blk: Block }
interface Props { p: Project; sim: Sim; live: boolean; sel: string[]; focus?: string; bad?: Set<string>; readOnly?: boolean; onSel?: (f: (ids: string[]) => string[]) => void; onChange?: (f: (p: Project) => Project, tag?: string) => void; onDrop?: (d: string, x: number, y: number) => void }
function Inner({ p, sim, live, sel, focus, bad, readOnly, onSel, onChange, onDrop }: Props) {
  const rf = useReactFlow(), size = useRef<Record<string, { width: number; height: number }>>({})
  useEffect(() => { if (!focus) return; const id = focus.split('#')[0], t = setTimeout(() => void rf.fitView({ ...(id === '*' ? { padding: .15, maxZoom: 1 } : { nodes: [{ id }], maxZoom: 1.1 }), duration: 200 }), 60); return () => clearTimeout(t) }, [focus])
  const count = useRef(0)
  useEffect(() => {
    const jump = Math.abs(p.nodes.length - count.current) > 2; count.current = p.nodes.length
    if (jump) { const t = setTimeout(async () => {
      await rf.fitView({ padding: .1, maxZoom: 1 })
      // 큰 로직은 글자가 읽히는 배율로 왼쪽 위부터 보여 준다. 전체는 작은 지도와 맞춤 버튼으로 본다.
      if (rf.getZoom() < .65) await rf.setViewport({ x: 20 - Math.min(...p.nodes.map(n => n.x)) * .65, y: 24 - Math.min(...p.nodes.map(n => n.y)) * .65, zoom: .65 })
    }, 80); return () => clearTimeout(t) }
  }, [p.nodes.length])
  const nodes: Node<D>[] = p.nodes.map(n => ({
    id: n.id, type: 'blk', measured: size.current[n.id], position: { x: n.x, y: n.y }, selected: sel.includes(n.id),
    data: { n, name: sigName(p, n.sig), ch: n.sig && chOf(p, n.sig) ? chName(chOf(p, n.sig)!) : '미배치', no: sim.seq.indexOf(n.id) + 1, on: sim.val(n.id), live, et: sim.st[n.id]?.et ?? 0, bad: !!bad?.has(n.id), ins: portsOf(n).map(k => sim.val(sim.inp.get(n.id)?.get(k))) },
  }))
  const edges: Edge[] = p.edges.map(e => ({ id: e.id, source: e.from, target: e.to, sourceHandle: 'Q', targetHandle: e.port, type: 'smoothstep', selected: sel.includes(e.id), className: live && sim.val(e.from) ? 'eon' : '' }))
  return <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ maxZoom: 1, padding: .15 }} minZoom={.2} maxZoom={2} deleteKeyCode={null}
    nodesDraggable={!readOnly} nodesConnectable={!readOnly} connectionRadius={28}
    onNodesChange={cs => {
      for (const c of cs.getByType('dimensions')) if (c.dimensions) size.current[c.id] = { width: c.dimensions.width, height: c.dimensions.height }
      const mv = new Map(cs.getByType('position').filter(c => c.position).map(c => [c.id, c.position!]))
      if (mv.size && !readOnly) onChange?.(p => ({ ...p, nodes: p.nodes.map(n => { const q = mv.get(n.id); return q ? { ...n, x: Math.round(q.x / 10) * 10, y: Math.round(q.y / 10) * 10 } : n }) }), 'move')
      pick(cs.getByType('select'))
    }}
    onEdgesChange={cs => pick(cs.getByType('select'))}
    onConnect={c => onChange?.(p => p.nodes.some(n => n.id === c.source) ? { ...p, edges: [...p.edges.filter(e => !(e.to === c.target && e.port === c.targetHandle)), { id: `${c.source}-${c.target}-${c.targetHandle}`, from: c.source, to: c.target, port: c.targetHandle! }] } : p)}
    onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
    onDrop={e => { e.preventDefault(); const d = e.dataTransfer.getData('text/plain'), q = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }); if (d) onDrop?.(d, q.x, q.y) }}>
    <Background gap={20} /><Controls showInteractive={false} />{p.nodes.length > 8 && <MiniMap pannable zoomable style={{ width: 170, height: 100 }} nodeColor="#82929a" />}
  </ReactFlow>
  function pick(cs: { id: string; selected: boolean }[]) {
    if (cs.length) onSel?.(sel => { const m = new Set(sel); for (const c of cs) if (c.selected) m.add(c.id); else m.delete(c.id); return [...m] })
  }
}
export const Flow = (x: Props) => <ReactFlowProvider><Inner {...x} /></ReactFlowProvider>

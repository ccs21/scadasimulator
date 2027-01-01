// 저장과 불러오기. 프로그램이 스스로 파일을 만들지 않고, 사용자가 고른 위치에만 저장한다.
import { BLOCKS } from './blocks'
import { isMacro } from './flat'
import { EQ, LEdge, LNode, Project } from './model'
// exe로 실행할 때는 윈도우 저장 창을 exe가 대신 연다.
export const host = (globalThis as unknown as { chrome?: { webview?: { postMessage: (s: string) => void } } }).chrome?.webview
export async function saveText(name: string, text: string) {
  const ext = name.slice(name.lastIndexOf('.')); name = name.replace(/[\\/:*?"<>|]/g, ' ')
  if (host) return new Promise<boolean>((ok, no) => {
    (window as unknown as { __saved: (v: boolean, m: string) => void }).__saved = (v, m) => m ? no(new Error(m)) : ok(v)
    host.postMessage(JSON.stringify({ Kind: 'save', Name: name, Text: text }))
  })
  const w = window as unknown as { showSaveFilePicker?: (o: object) => Promise<{ createWritable: () => Promise<{ write: (s: string) => Promise<void>; close: () => Promise<void> }> }> }
  if (w.showSaveFilePicker) try {
    const f = await (await w.showSaveFilePicker({ suggestedName: name, types: [{ accept: { [ext === '.json' ? 'application/json' : ext === '.html' ? 'text/html' : 'text/plain']: [ext] } }] })).createWritable()
    await f.write(text); await f.close(); return true
  } catch (e) { if ((e as Error).name === 'AbortError') return false }
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text])); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return true
}
const own = Object.hasOwn, str = (x: unknown): x is string => typeof x === 'string', numOk = (x: unknown) => x === undefined || Number.isFinite(x)
const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
export function parseProject(s: string): Project {
  const p = JSON.parse(s)?.project as Project, mac = obj(p?.macros) ? p.macros! : {}
  const node = (n: LNode) => str(n.id) && str(n.type) && (own(BLOCKS, n.type) || (isMacro(n.type) && own(mac, n.type.slice(2)))) && [n.x, n.y].every(Number.isFinite) && [n.pt, n.page].every(numOk) && (n.n === undefined || (Number.isInteger(n.n) && n.n >= 1 && n.n <= 8)) && (!n.c || (obj(n.c) && Object.values(n.c).every(Number.isFinite)))
  const edge = (e: LEdge) => str(e.from) && str(e.to) && str(e.port) && (e.out === undefined || str(e.out)), strs = (o: unknown) => o === undefined || (obj(o) && Object.values(o).every(str)), nums = (o: unknown) => o === undefined || (obj(o) && Object.values(o).every(Number.isFinite))
  const loops = (name: string, up: string[]): boolean => up.includes(name) || up.length > 5 || mac[name].nodes.some(n => isMacro(n.type) && loops(n.type.slice(2), [...up, name]))
  const pin = (q: { node: string; port: string }) => str(q.node) && str(q.port)
  const ok = obj(p) && Array.isArray(p.equipment) && p.equipment.length < 200 && p.equipment.every(e => str(e.id) && str(e.label) && own(EQ, e.type) && [e.def, e.min, e.max].every(numOk) && (e.unit === undefined || str(e.unit)))
    && Object.values(mac).every(m => Array.isArray(m.nodes) && m.nodes.every(node) && Array.isArray(m.edges) && m.edges.every(edge) && Array.isArray(m.ins) && m.ins.every(x => str(x.name) && Array.isArray(x.to) && x.to.every(pin)) && Array.isArray(m.outs) && m.outs.every(x => str(x.name) && pin(x))) && !Object.keys(mac).some(k => loops(k, []))
    && Array.isArray(p.nodes) && p.nodes.length < 5000 && p.nodes.every(node) && Array.isArray(p.edges) && p.edges.every(edge) && strs(p.wiring) && !!p.wiring && !!p.com && !!p.contacts && strs(p.contacts) && strs(p.sigt) && nums(p.cond) && nums(p.size)
    && (p.pages === undefined || (Array.isArray(p.pages) && p.pages.length < 50 && p.pages.every(str))) && (p.comm === undefined || (obj(p.comm) && Object.values(p.comm).every(r => Number.isFinite(r.addr) && Number.isFinite(r.scale) && ['BIT', 'INT16', 'UINT16', 'UINT32'].includes(r.fmt) && ['R', 'W'].includes(r.rw))))
  if (!ok) throw new Error('이 프로그램에서 저장한 파일이 아니거나 내용이 손상되었습니다.')
  const ids = new Set(p.nodes.map(n => n.id)), last = Math.max(0, (p.pages?.length ?? 1) - 1)
  if (ids.size !== p.nodes.length) throw new Error('같은 번호의 블록이 두 개 있어 열 수 없습니다.')
  return { ...p, nodes: p.nodes.map(n => (n.page ?? 0) > last || (n.page ?? 0) < 0 ? { ...n, page: 0 } : n), edges: p.edges.filter(e => ids.has(e.from) && ids.has(e.to)) }
}
export type Progress = { passed: string[]; works: Record<string, { p: Project; step: number }> }
/** 여러 과정의 작업과 마친 표시를 한 파일로 저장하고 연다. 보통 과제 파일이면 undefined. */
export const progressText = (x: Progress) => JSON.stringify({ app: 'scada-sim', version: 2, progress: x })
export function parseProgress(s: string): Progress | undefined {
  const x = JSON.parse(s)?.progress as Progress; if (x === undefined) return undefined
  if (!obj(x) || !Array.isArray(x.passed) || !x.passed.every(str) || !obj(x.works) || Object.keys(x.works).length > 500) throw new Error('진도 파일의 내용이 손상되었습니다.')
  return { passed: x.passed, works: Object.fromEntries(Object.entries(x.works).map(([k, w]) => [k, { p: parseProject(JSON.stringify({ project: w?.p })), step: Number.isInteger(w.step) && w.step >= 0 ? w.step : 0 }])) }
}

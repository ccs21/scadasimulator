import { BLOCKS, parOf } from './blocks'
import { isMacro, flatten, order, outType, portLabel, portsIn, portsOut } from './flat'
import { chName, ChDir, chOf, contactOf, isIO, isOut, LNode, needsChannel, placed, Project, RAW, SIGT, signals, sigName, sigOf, sigtOf } from './model'
export interface Issue { code: string; level: '오류' | '주의' | '참고'; msg: string; screen: 'wiring' | 'logic'; node?: string }
const KIND: Record<string, string> = { DI: '디지털 입력', DO: '디지털 출력', AI: '아날로그 입력', AO: '아날로그 출력' }
export const nodeName = (p: Project, n: LNode) => isMacro(n.type) ? n.note || n.type.slice(2) : isIO(n.type) ? `${n.type} ${sigName(p, n.sig)}` : n.note || n.name ? `${n.type}(${n.note || n.name})` : n.type
export function check(p: Project): Issue[] {
  const out: Issue[] = [], sigs = signals(p), w = (code: string, level: Issue['level'], msg: string) => out.push({ code, level, msg, screen: 'wiring' })
  const use: Record<ChDir, boolean> = { DI: false, DO: false, AI: false, AO: false }, seen: Record<string, string> = {}
  for (const [ch, id] of Object.entries(p.wiring)) {
    const s = sigs.find(s => s.id === id), d = ch.slice(0, 2) as ChDir; if (!s) continue
    use[d] = true
    if (s.spec.dir !== d) w('W01', '오류', `${chName(ch)}: ${s.name}은(는) ${KIND[s.spec.dir]} 포인트인데 ${KIND[d]} 모듈에 배치했습니다.`)
    else if (s.spec.sigt && sigtOf(p, id) !== s.spec.sigt) w('W08', '오류', `${chName(ch)}: ${s.name}은(는) ${SIGT[s.spec.sigt]} 신호인데 채널은 ${SIGT[sigtOf(p, id)]}로 설정했습니다.`)
    if (seen[id]) w('W02', '오류', `${s.name}이(가) ${chName(seen[id])}와(과) ${chName(ch)} 두 곳에 배치되었습니다.`)
    seen[id] = ch
  }
  if (use.DI && p.com.DI === 'none') w('W03', '오류', '입력 모듈의 공통선(COM)이 연결되지 않았습니다.')
  if (use.DO && p.com.DO === 'none') w('W04', '오류', '출력 모듈의 공통선(COM)이 연결되지 않았습니다.')
  if (p.com.DI === 'P24') w('W05', '오류', '입력 모듈 공통선이 24V에 연결되어 스위치와 전위차가 없습니다. 이 실습에서는 0V에 연결합니다.')
  if (p.com.DO === 'N24') w('W05', '오류', '출력 모듈 공통선이 0V에 연결되어 기기에 전원이 가지 않습니다. 이 실습에서는 24V에 연결합니다.')
  for (const s of sigs) {
    if (needsChannel(s.spec.dir) && !chOf(p, s.id)) w('W06', '주의', `${s.name} 포인트가 아직 채널에 배치되지 않았습니다.`)
    if (s.spec.safe && contactOf(p, s) === 'a' && chOf(p, s.id)) w('W07', '참고', `${s.name}은(는) b접점을 권장합니다. 선이 끊어져도 정지하는 쪽으로 동작합니다.`)
    if (s.spec.comm) {
      const r = p.comm?.[s.id], c = s.spec.comm
      if (!r) { w('W09', '주의', `${s.name}의 통신 주소가 아직 없습니다.`); continue }
      const other = sigs.find(x => x.eq === s.eq && x.spec.comm?.addr === r.addr)
      if (r.addr !== c.addr) w('W10', '오류', `${s.name}: 주소 ${r.addr}은(는) ${other ? `장비 표에서 “${other.spec.label}”입니다` : '장비 표에 없는 주소입니다'}.`)
      else {
        if (r.fmt !== c.fmt) w('W11', '오류', `${s.name}: 데이터 형식이 장비 표와 다릅니다. 지금은 ${r.fmt}입니다.`)
        if (r.fmt !== 'BIT' && r.scale !== c.scale) w('W12', '오류', `${s.name}: 배율이 장비 표와 다릅니다. 지금은 ${r.scale}입니다.`)
        if (r.rw !== c.rw) w('W13', '오류', `${s.name}: ${c.rw === 'R' ? '읽기' : '쓰기'} 포인트인데 ${r.rw === 'R' ? '읽기' : '쓰기'}로 설정했습니다.`)
      }
    }
  }
  const l = (code: string, level: Issue['level'], msg: string, node?: string) => out.push({ code, level, msg, screen: 'logic', node })
  const f = flatten(p), outs: Record<string, number> = {}, top = new Map(p.nodes.map(n => [n.id, n])), vars: Record<string, number> = {}
  for (const n of p.nodes) {
    const name = nodeName(p, n), pi = portsIn(p, n), po = portsOut(p, n), mac = isMacro(n.type)
    if (mac && !p.macros?.[n.type.slice(2)]) { l('L04', '오류', `${name}: 사용자 블록의 내용이 없습니다.`, n.id); continue }
    if (isIO(n.type)) { const s = sigOf(p, n.sig); if (!s || s.spec.dir !== n.type) l('L04', '오류', `${n.type} 블록이 없는 포인트를 가리킵니다.`, n.id); else if (!placed(p, s)) l('L07', '주의', `${name}: 결선 화면에서 배치하지 않은 포인트입니다.`, n.id) }
    for (const k of pi) {
      const e = p.edges.find(e => e.to === n.id && e.port === k.k), lab = portLabel(p, n, k.k)
      if (!e) { if (k.t !== 'N' || k.d === undefined) l('L01', ['RST', 'INH', 'HOLD', 'NEXT', 'LD', 'R'].includes(lab) || /^F\d$/.test(lab) ? '주의' : '오류', `${name}의 ${lab} 단자에 연결된 선이 없습니다. 항상 ${k.t === 'N' ? '0으' : 'OFF'}로 계산됩니다.`, n.id); continue }
      const src = top.get(e.from); if (!src || k.t === 'X' && !isIO(n.type)) continue
      const st = isMacro(src.type) ? portsOut(p, src).find(x => x.k === (e.out ?? 'o0'))?.t ?? 'X' : outType(p, f, src, e.out), need = n.type === 'CO' ? (sigOf(p, n.sig)?.spec.num ? 'N' : 'B') : k.t
      if (st !== 'X' && need !== 'X' && st !== need) l('L09', '오류', `${name}의 ${lab} 단자는 ${need === 'N' ? '숫자' : 'ON/OFF'}를 받는데 ${st === 'N' ? '숫자' : 'ON/OFF'}가 연결되었습니다.`, n.id)
      if (src.type === 'AI' && n.type !== 'SCALE' && !mac && !['연산', '아날로그'].includes(BLOCKS[n.type].group)) l('L12', '주의', `${name}: 아날로그 입력의 0~${RAW} 값을 단위 변환 없이 쓰고 있습니다.`, n.id)
      if (src.type === 'AI' && n.type === 'SCALE') { const s = sigOf(p, src.sig)?.spec; if (s && (parOf(n, 'OMIN') !== s.lo || parOf(n, 'OMAX') !== s.hi || parOf(n, 'IMIN') !== 0 || parOf(n, 'IMAX') !== RAW)) l('L12', '주의', `${name}: 변환 범위가 센서 범위(${s.lo}~${s.hi}${s.unit})와 다릅니다.`, n.id) }
      if (n.type === 'AO' && src.type === 'SCALE' && (parOf(src, 'OMIN') !== 0 || parOf(src, 'OMAX') !== RAW)) l('L12', '주의', `${name}: 아날로그 출력에는 0~${RAW} 범위로 바꾼 값을 넣습니다.`, n.id)
    }
    if (po.length && !p.edges.some(e => e.from === n.id)) l('L05', '주의', `${name}의 결과를 쓰는 곳이 없습니다.`, n.id)
    if (mac) continue
    if (BLOCKS[n.type].time && !(n.pt! > 0)) l('L08', '오류', `${name}의 설정 시간이 0초입니다.`, n.id)
    if (n.type === 'VW' || n.type === 'VR') { if (!n.name) l('L10', '오류', `${n.type} 블록에 변수 이름이 없습니다.`, n.id); else if (n.type === 'VR' && !f.nodes.some(x => x.type === 'VW' && x.name === n.name)) l('L10', '오류', `변수 “${n.name}”에 값을 쓰는 곳이 없습니다.`, n.id); else if (n.type === 'VW') { vars[n.name] = (vars[n.name] ?? 0) + 1; if (vars[n.name] === 2) l('L11', '오류', `변수 “${n.name}”에 쓰는 블록이 두 개 이상입니다.`, n.id) } }
    if (isOut(n.type) && n.sig) { outs[n.sig] = (outs[n.sig] ?? 0) + 1; if (outs[n.sig] === 2) l('L03', '오류', `${sigName(p, n.sig)} 출력 블록이 두 개 이상입니다. 마지막에 실행된 것만 적용됩니다.`, n.id) }
  }
  for (const id of order(f).loop) l('L06', '참고', '신호가 되돌아오는 선이 있습니다. 되돌아온 값은 다음 스캔에 반영됩니다.', id.split('/')[0])
  return out
}

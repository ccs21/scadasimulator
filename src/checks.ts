import { portsOf, BLOCKS } from './blocks'
import { order } from './engine'
import { chName, chOf, contactOf, Project, signals, sigName } from './model'
export interface Issue { code: string; level: '오류' | '주의' | '참고'; msg: string; screen: 'wiring' | 'logic'; node?: string }
export function check(p: Project): Issue[] {
  const out: Issue[] = [], sigs = signals(p), w = (code: string, level: Issue['level'], msg: string) => out.push({ code, level, msg, screen: 'wiring' })
  const use = { DI: false, DO: false }
  const seen: Record<string, string> = {}
  for (const [ch, id] of Object.entries(p.wiring)) {
    const s = sigs.find(s => s.id === id), d = ch.slice(0, 2) as 'DI' | 'DO'; if (!s) continue
    use[d] = true
    if (s.spec.dir !== d) w('W01', '오류', `${chName(ch)}: ${s.name}은(는) ${s.spec.dir === 'DI' ? '입력' : '출력'} 포인트인데 ${d === 'DI' ? '입력' : '출력'} 모듈에 배치했습니다.`)
    if (seen[id]) w('W02', '오류', `${s.name}이(가) ${chName(seen[id])}와(과) ${chName(ch)} 두 곳에 배치되었습니다.`)
    seen[id] = ch
  }
  if (use.DI && p.com.DI === 'none') w('W03', '오류', '입력 모듈의 공통선(COM)이 연결되지 않았습니다.')
  if (use.DO && p.com.DO === 'none') w('W04', '오류', '출력 모듈의 공통선(COM)이 연결되지 않았습니다.')
  if (p.com.DI === 'P24') w('W05', '오류', '입력 모듈 공통선이 24V에 연결되어 스위치와 전위차가 없습니다. 이 실습에서는 0V에 연결합니다.')
  if (p.com.DO === 'N24') w('W05', '오류', '출력 모듈 공통선이 0V에 연결되어 기기에 전원이 가지 않습니다. 이 실습에서는 24V에 연결합니다.')
  for (const s of sigs) {
    if (!chOf(p, s.id)) w('W06', '주의', `${s.name} 포인트가 아직 채널에 배치되지 않았습니다.`)
    if (s.spec.safe && contactOf(p, s) === 'a' && chOf(p, s.id)) w('W07', '참고', `${s.name}은(는) b접점을 권장합니다. 선이 끊어져도 정지하는 쪽으로 동작합니다.`)
  }
  const l = (code: string, level: Issue['level'], msg: string, node?: string) => out.push({ code, level, msg, screen: 'logic', node })
  const outs: Record<string, number> = {}
  for (const n of p.nodes) {
    const name = n.type === 'DI' || n.type === 'DO' ? `${n.type} ${sigName(p, n.sig)}` : n.note ? `${n.type}(${n.note})` : n.type
    if ((n.type === 'DI' || n.type === 'DO') && !sigs.some(s => s.id === n.sig)) l('L04', '오류', `${n.type} 블록이 없는 포인트를 가리킵니다.`, n.id)
    else if ((n.type === 'DI' || n.type === 'DO') && !chOf(p, n.sig!)) l('L07', '주의', `${name}: 결선 화면에서 배치하지 않은 포인트입니다.`, n.id)
    for (const k of portsOf(n)) if (!p.edges.some(e => e.to === n.id && e.port === k)) l('L01', '오류', `${name}의 ${k} 단자에 연결된 선이 없습니다. 항상 OFF로 계산됩니다.`, n.id)
    if (BLOCKS[n.type].out && !p.edges.some(e => e.from === n.id)) l('L05', '주의', `${name}의 결과를 쓰는 곳이 없습니다.`, n.id)
    if (BLOCKS[n.type].time && !(n.pt! > 0)) l('L08', '오류', `${name}의 설정 시간이 0초입니다.`, n.id)
    if (n.type === 'DO' && n.sig) { outs[n.sig] = (outs[n.sig] ?? 0) + 1; if (outs[n.sig] === 2) l('L03', '오류', `${sigName(p, n.sig)} 출력 블록이 두 개 이상입니다. 마지막에 실행된 것만 적용됩니다.`, n.id) }
  }
  for (const id of order(p).loop) l('L06', '참고', '신호가 되돌아오는 선이 있습니다. 되돌아온 값은 다음 스캔에 반영됩니다.', id)
  return out
}

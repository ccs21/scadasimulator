export interface BlockSpec { type: string; group: '입출력' | '논리' | '기억과 에지' | '타이머'; title: string; ports: string[]; out: boolean; time?: boolean; vary?: boolean }
const b = (type: string, group: BlockSpec['group'], title: string, ports: string[], x: Partial<BlockSpec> = {}): BlockSpec => ({ type, group, title, ports, out: true, ...x })
export const BLOCKS: Record<string, BlockSpec> = Object.fromEntries([
  b('DI', '입출력', '입력 포인트', []), b('DO', '입출력', '출력 포인트', ['IN'], { out: false }),
  b('AND', '논리', '모두 ON이면 ON', ['1', '2'], { vary: true }), b('OR', '논리', '하나라도 ON이면 ON', ['1', '2'], { vary: true }),
  b('NOT', '논리', '반대로 뒤집기', ['IN']), b('XOR', '논리', '둘이 다르면 ON', ['1', '2']),
  b('NAND', '논리', 'AND의 반대', ['1', '2'], { vary: true }), b('NOR', '논리', 'OR의 반대', ['1', '2'], { vary: true }),
  b('SR', '기억과 에지', '기억(켜기 우선)', ['S1', 'R']), b('RS', '기억과 에지', '기억(끄기 우선)', ['S', 'R1']),
  b('R_TRIG', '기억과 에지', '켜지는 순간 감지', ['CLK']), b('F_TRIG', '기억과 에지', '꺼지는 순간 감지', ['CLK']),
  b('TON', '타이머', '켜짐 지연', ['IN'], { time: true }), b('TOF', '타이머', '꺼짐 지연', ['IN'], { time: true }), b('TP', '타이머', '정해진 시간만 ON', ['IN'], { time: true }),
].map(x => [x.type, x]))
export const portsOf = (n: { type: string; n?: number }) => {
  const s = BLOCKS[n.type]
  return s.vary ? Array.from({ length: n.n ?? 2 }, (_, i) => String(i + 1)) : s.ports
}
export interface BState { q: boolean; et: number; prev: boolean; run?: boolean }
export const newState = (): BState => ({ q: false, et: 0, prev: false })
export function evalBlock(type: string, i: boolean[], pt: number, s: BState, dt: number): boolean {
  const x = i[0]
  switch (type) {
    case 'AND': s.q = i.every(Boolean); break
    case 'OR': s.q = i.some(Boolean); break
    case 'NOT': s.q = !x; break
    case 'XOR': s.q = i[0] !== i[1]; break
    case 'NAND': s.q = !i.every(Boolean); break
    case 'NOR': s.q = !i.some(Boolean); break
    case 'SR': s.q = i[0] || (s.q && !i[1]); break
    case 'RS': s.q = !i[1] && (i[0] || s.q); break
    case 'R_TRIG': s.q = x && !s.prev; break
    case 'F_TRIG': s.q = !x && s.prev; break
    case 'TON': s.et = x ? (s.prev ? Math.min(s.et + dt, pt) : 0) : 0; s.q = x && s.et >= pt; break
    case 'TOF':
      if (x) { s.et = 0; s.q = true } else if (s.q) { s.et = s.prev ? 0 : Math.min(s.et + dt, pt); if (s.et >= pt) s.q = false } break
    case 'TP':
      if (s.run) { s.et = Math.min(s.et + dt, pt); if (s.et >= pt) { s.q = false; if (!x) { s.run = false; s.et = 0 } else s.run = undefined } }
      else if (x && !s.prev) { s.run = true; s.et = 0; s.q = pt > 0 }
      else if (!x) s.et = 0
      break
    default: s.q = !!x
  }
  s.prev = !!x
  return s.q
}

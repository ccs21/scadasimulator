// 시험 보고서와 포인트 점검표. 브라우저로 열어 인쇄할 수 있는 한 장짜리 문서로 만든다.
import { chName, chOf, contactOf, Project, SIGT, signals, sigtOf } from './model'
import type { Defect } from './courses/kit'
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const table = (head: string[], rows: string[][]) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`
const page = (title: string, body: string) => `<!doctype html><html lang="ko"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:14px/1.6 "Malgun Gothic",sans-serif;max-width:1000px;margin:24px auto;padding:0 20px;color:#1c2529}h1{font-size:22px}h2{font-size:17px;margin-top:28px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #9aa6ac;padding:5px 8px;text-align:left;vertical-align:top}th{background:#e9eef0}tr{break-inside:avoid}</style><h1>${esc(title)}</h1>${body}</html>`
const KIND: Record<string, string> = { DI: '디지털 입력', DO: '디지털 출력', AI: '아날로그 입력', AO: '아날로그 출력', CI: '통신 읽기', CO: '통신 쓰기' }
export function pointRows(p: Project, checked: Record<string, 'pass' | 'fail'> = {}): string[][] {
  return signals(p).filter(s => KIND[s.spec.dir]).map(s => {
    const ch = chOf(p, s.id), r = p.comm?.[s.id], where = s.spec.comm ? r ? `주소 ${r.addr}` : '주소 없음' : s.spec.dir === 'CI' ? '통신 상태' : ch ? chName(ch) : '미배치'
    const how = s.spec.dir === 'DI' ? `${contactOf(p, s)}접점` : s.spec.sigt ? `${SIGT[sigtOf(p, s.id)]}, ${s.spec.lo}~${s.spec.hi}${s.spec.unit}` : r ? `${r.fmt}, 배율 ${r.scale}, ${r.rw === 'R' ? '읽기' : '쓰기'}` : '24V'
    return [s.name, KIND[s.spec.dir], where, how, checked[s.id] === 'pass' ? '합격' : checked[s.id] === 'fail' ? '불합격' : '', '']
  }).sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] < b[2] ? -1 : 1)
}
export const pointSheet = (title: string, p: Project) => page(`포인트 점검표: ${title}`, `<p>포인트를 하나씩 작동시켜 현장 기기와 PLC의 값이 같은지 확인하고 적습니다.</p><p>점검자: ____________　점검일: ____________</p>${table(['포인트', '종류', '채널 또는 주소', '접점, 신호, 형식', '결과', '비고'], pointRows(p))}`)
export interface TestRow { name: string; make: string; expect: string; actual: string; judge?: 'pass' | 'fail' }
export interface Finding { title: string; body: string }
export function reviewReport(x: { course: string; quiz?: number; author: string; p: Project; tests: TestRow[]; points: Record<string, 'pass' | 'fail'>; findings: Finding[]; opinion: string; model?: Defect[] }) {
  const d = new Date(), bad = x.tests.filter(t => t.judge === 'fail').length
  return page('커미셔닝 시험 보고서', `<table><tbody><tr><th>대상</th><td>${esc(x.course)}${x.quiz ? `, 결함 문제 ${x.quiz}번` : ''}</td><th>작성일</th><td>${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}</td></tr><tr><th>작성자</th><td>${esc(x.author || '(적지 않음)')}</td><th>결과</th><td>시험 ${x.tests.length}건 중 합격 ${x.tests.length - bad}건, 불합격 ${bad}건</td></tr></tbody></table>
<h2>1. 시험 결과</h2>${table(['번호', '시험', '조작', '기대 결과', '실제 결과', '판정'], x.tests.map((t, i) => [`${i + 1}`, t.name, t.make, t.expect, t.actual, t.judge === 'pass' ? '합격' : t.judge === 'fail' ? '불합격' : '']))}
<h2>2. 지적 사항과 수정 요청</h2>${x.findings.length ? table(['번호', '시험', '원인과 수정 요청'], x.findings.map((f, i) => [`${i + 1}`, f.title, f.body || '(적지 않음)'])) : '<p>없음</p>'}
<h2>3. 종합 의견</h2><p>${esc(x.opinion || '(적지 않음)').replace(/\n/g, '<br>')}</p>
<h2>4. 포인트 점검표</h2>${table(['포인트', '종류', '채널 또는 주소', '접점, 신호, 형식', '결과', '비고'], pointRows(x.p, x.points))}${x.model ? `<h2>5. 모범 답안</h2>${table(['결함', '원인', '수정 요청'], x.model.map(m => [m.title, m.cause, m.fix]))}` : ''}`)
}
export const varSheet = (title: string, rows: string[][]) => page(`포인트 점검표: ${title}`, `<p>포인트를 하나씩 작동시켜 현장 기기와 PLC의 값이 같은지 확인하고 적습니다.</p><p>점검자: ____________　점검일: ____________</p>${table(['포인트', '종류', '주소', '형식', '결과', '비고'], rows.map(r => [...r, '', '']))}`)

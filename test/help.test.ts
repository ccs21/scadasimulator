import { expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { BLOCKS } from '../src/blocks'
import { BLOCK_HELP, CODE_HELP, GUIDES } from '../src/help'
it('모든 블록에 도움말', () => expect(Object.keys(BLOCK_HELP).sort()).toEqual(Object.keys(BLOCKS).sort()))
it('모든 점검 코드에 도움말', () => { const c = [...new Set(readFileSync('src/checks.ts', 'utf8').match(/\b[WL][01]\d\b/g))].sort(); expect(Object.keys(CODE_HELP).sort()).toEqual(c) })
it('저장소를 쓰지 않음', () => { for (const f of [...readdirSync('src').filter(f => /tsx?$/.test(f))]) expect(readFileSync('src/' + f, 'utf8')).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/) })
it('단계 안내가 가리키는 설명서가 모두 있음', () => { const ids = new Set(GUIDES.map(g => g.id)), src = ['main.tsx', 'Wiring.tsx', 'courses/basic.ts', 'courses/room.ts', 'courses/plant.ts', 'courses/steps2.ts', 'courses/steps8.ts', 'courses/steps9.ts', 'courses/steps13.ts'].map(f => readFileSync('src/' + f, 'utf8')).join(''), used = [...src.matchAll(/'g:([a-z0-9]+)'/g)].map(m => m[1]); expect(used.length).toBeGreaterThan(5); expect(used.filter(x => !ids.has(x))).toEqual([]) ; expect([...src.matchAll(/'b:([A-Z_]+)'/g)].map(m => m[1]).filter(x => !BLOCKS[x])).toEqual([]) })

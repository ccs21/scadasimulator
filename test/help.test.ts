import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { BLOCKS } from '../src/blocks'
import { BLOCK_HELP, CODE_HELP } from '../src/help'
it('모든 블록에 도움말', () => expect(Object.keys(BLOCK_HELP).sort()).toEqual(Object.keys(BLOCKS).sort()))
it('모든 점검 코드에 도움말', () => { const c = [...new Set(readFileSync('src/checks.ts', 'utf8').match(/[WL]0\d/g))].sort(); expect(Object.keys(CODE_HELP).sort()).toEqual(c) })
it('저장소를 쓰지 않음', () => { for (const f of ['main.tsx', 'Flow.tsx', 'Help.tsx', 'engine.ts']) expect(readFileSync('src/' + f, 'utf8')).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/) })

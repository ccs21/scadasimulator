// 결함 후보마다 어떤 시험이 불합격하는지 미리 계산해 src/quiz-table.json에 쓴다. 바뀐 과정만 다시 계산한다(--all이면 전부, 4개로 나눠 돌려도 10분쯤).
import { fork } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
const N = 4, load = async () => { const s = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }); return [s, await s.ssrLoadModule('/src/mutate.ts'), (await s.ssrLoadModule('/src/lessons.ts')).LESSONS] }
const [s, M, LESSONS] = await load(), me = process.argv[2]?.startsWith('--') ? undefined : process.argv[2]
if (me === undefined) {
  const old = process.argv.includes('--all') ? {} : JSON.parse(readFileSync('src/quiz-table.json', 'utf8')), todo = []
  const out = {}; for (const l of LESSONS) { const [a, cs] = M.quizBase(l), pool = M.mutants(a), stamp = M.stamp(a, cs, pool); if (old[l.id]?.stamp === stamp) out[l.id] = old[l.id]; else { todo.push(l.id); out[l.id] = { stamp, fail: Array(pool.length).fill(0) } } }
  await s.close()
  await Promise.all(Array.from({ length: N }, (_, k) => new Promise((ok, no) => fork(import.meta.filename, [String(k), todo.join()]).on('message', ([id, i, f]) => { out[id].fail[i] = f }).on('exit', c => c ? no(new Error('계산 실패')) : ok()))))
  writeFileSync('src/quiz-table.json', JSON.stringify(out) + '\n')
} else {
  let n = 0
  for (const l of LESSONS.filter(l => process.argv[3].split(',').includes(l.id))) { const [a, cs] = M.quizBase(l); for (const [i, m] of M.mutants(a).entries()) if (n++ % N === +me) { let f = 0; try { f = M.fails(m.apply(a), cs) } catch { } process.send([l.id, i, f]) } console.log(me, l.id) }
  await s.close(); process.disconnect()
}

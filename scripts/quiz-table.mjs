// 결함 후보마다 어떤 시험이 불합격하는지 미리 계산해 src/quiz-table.json에 쓴다. 4개로 나눠 돌려도 10분쯤 걸린다.
import { fork } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'
const N = 4, load = async () => { const s = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }); return [s, await s.ssrLoadModule('/src/mutate.ts'), (await s.ssrLoadModule('/src/lessons.ts')).LESSONS] }
const [s, M, LESSONS] = await load(), me = process.argv[2]
if (me === undefined) {
  const out = {}; for (const l of LESSONS) { const [a, cs] = M.quizBase(l), pool = M.mutants(a); out[l.id] = { stamp: M.stamp(a, cs, pool), fail: Array(pool.length).fill(0) } }
  await s.close()
  await Promise.all(Array.from({ length: N }, (_, k) => new Promise((ok, no) => fork(import.meta.filename, [String(k)]).on('message', ([id, i, f]) => { out[id].fail[i] = f }).on('exit', c => c ? no(new Error('계산 실패')) : ok()))))
  writeFileSync('src/quiz-table.json', JSON.stringify(out) + '\n')
} else {
  let n = 0
  for (const l of LESSONS) { const [a, cs] = M.quizBase(l); for (const [i, m] of M.mutants(a).entries()) if (n++ % N === +me) { let f = 0; try { f = M.fails(m.apply(a), cs) } catch { } process.send([l.id, i, f]) } console.log(me, l.id) }
  await s.close(); process.disconnect()
}

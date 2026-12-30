// 실제 윈도우에서 exe를 실행해 화면, 저장 창, 종료 확인, 임시 파일 정리, AppData 흔적을 확인한다.
import { chromium } from 'playwright'
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const W = resolve('win-test'), DIR = join(W, '시험 폴더'), EXE = join(DIR, 'scada-simulator.exe'), TMP = join(DIR, '시뮬레이터_임시파일'), SHOT = join(W, 'shots')
mkdirSync(DIR, { recursive: true }); mkdirSync(SHOT, { recursive: true }); copyFileSync('dist/scada-simulator.exe', EXE)
const sleep = ms => new Promise(r => setTimeout(r, ms)), bad = [], ok = (c, m) => { console.log(c ? '통과' : '실패', m); if (!c) bad.push(m) }
const until = async (f, ms = 15000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(150)) { try { const v = await f(); if (v) return v } catch { } } return false }
const ps = s => execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + s], { encoding: 'utf8' }).trim()
const files = () => { const m = new Map(), walk = d => { let l = []; try { l = readdirSync(d, { withFileTypes: true }) } catch { return } for (const e of l) { const p = join(d, e.name); if (e.isDirectory()) { m.set(p, 0); walk(p) } else try { m.set(p, statSync(p).mtimeMs) } catch { } } }; walk(process.env.APPDATA); walk(process.env.LOCALAPPDATA); walk(join(process.env.USERPROFILE, 'AppData', 'LocalLow')); return m }
const reg = () => new Set(execFileSync('reg', ['query', 'HKCU\\Software', '/s'], { encoding: 'utf8', maxBuffer: 5e8 }).split(/\r?\n/).filter(l => l.startsWith('HKEY')))
const start = port => spawn(EXE, { env: { ...process.env, SCADA_TEST_PORT: port ? `${port}` : '' }, stdio: 'ignore' })
const alive = p => p.exitCode === null && p.signalCode === null
const shot = n => ps(`Add-Type -A System.Windows.Forms,System.Drawing;$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$i=New-Object Drawing.Bitmap $b.Width,$b.Height;[Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size);$i.Save('${join(SHOT, n + '.png')}')`)
ps('1') // 파워셸이 처음 만드는 파일을 기준에서 제외한다
const WIN = `Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindow(string c,string t);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindowEx(IntPtr p,IntPtr a,string c,string t);[DllImport("user32.dll")]public static extern IntPtr PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,string l);';$t='데이터센터 자동제어 교육 시뮬레이터';`
const close = () => ps(WIN + `[W.U]::PostMessage([W.U]::FindWindow('ScadaSimulator',$t),0x10,0,0)`)
const dialog = async () => +(await until(() => { const h = ps(WIN + `[int64][W.U]::FindWindow('#32770',[NullString]::Value)`); return h !== '0' && h }, 12000))
const command = (h, id) => ps(WIN + `[W.U]::PostMessage([IntPtr]${h},0x111,${id},0)`)

const f0 = files(), r0 = reg()
let p = start(9333)
const b = await until(() => chromium.connectOverCDP('http://127.0.0.1:9333'), 40000); if (!b) { shot('시작실패'); try { console.log(readFileSync(join(TMP, `${p.pid}`, 'log.txt'), 'utf8')) } catch (e) { console.log(e.message) } console.log(ps('Get-CimInstance Win32_Process -Filter "name=\'msedgewebview2.exe\'" | % CommandLine').slice(0, 3000)); throw new Error('화면에 연결하지 못했습니다. exe 상태: ' + (alive(p) ? '실행 중' : p.exitCode)) }
const pg = await until(() => b.contexts()[0].pages()[0]); pg.setDefaultTimeout(8000)
const B = n => pg.getByRole('button', { name: n, exact: true })
ok(await pg.getByText('v' + JSON.parse(readFileSync('package.json')).version).count() === 1, '첫 화면과 버전 표시')
ok(existsSync(TMP), '임시 폴더가 exe 옆에 생김'); await sleep(500); shot('1시작')
ok(await pg.evaluate(() => fetch('https://example.com/').then(r => r.status === 403, () => true)), '외부 주소 차단')
await pg.getByRole('button', { name: /^프리모드/ }).click(); await B('운전 확인과 이상').click(); await B('3 결과').click(); await B('운전').click(); await B('누르기').first().click(); await sleep(1500)
ok(await pg.getByText('항온항습기 팬 기동 출력 ON').count() > 0, '운전과 동작 순서 표시'); shot('2결과')
await B('일시정지').click(); await B('저장').click()
let h = await dialog(); ok(h, '윈도우 저장 창 열림'); await sleep(800); shot('3저장')
const out = join(DIR, '저장 시험.json')
if (h) { ps(`Add-Type -A System.Windows.Forms;[Windows.Forms.SendKeys]::SendWait('${out.replace(/[+^%~(){}[\]]/g, '{$&}')}');Start-Sleep -m 300;[Windows.Forms.SendKeys]::SendWait('{ENTER}')`); if (!await until(() => existsSync(out), 6000)) { shot('저장실패') } }
ok(existsSync(out) && JSON.parse(readFileSync(out, 'utf8')).project.nodes.length === 17, '한글 경로에 저장'); ok(await until(() => pg.getByText('저장했습니다.').count(), 4000), '저장 완료 표시')
await B('모두 비우기').click(); await sleep(300); close(); h = await dialog(); ok(h, '저장하지 않은 작업이 있으면 확인 창'); shot('4종료확인')
if (h) command(h, 7); await sleep(800); ok(alive(p), '아니요를 누르면 계속 실행')
await pg.locator('input[type=file]').setInputFiles(out); ok(await until(() => pg.getByText('파일을 열었습니다.').count(), 4000), '저장한 파일 열기')
close(); h = await dialog(); if (h) command(h, 6); const t0 = Date.now(), log = join(TMP, `${p.pid}`, 'log.txt'); let last = ''; ok(await until(() => { try { last = readFileSync(log, 'utf8') } catch { } return !alive(p) }, 25000), '예를 누르면 종료'); console.log(`종료까지 ${Date.now() - t0} ms\n${last}`); ok(!existsSync(TMP), '종료 후 임시 폴더 삭제')
ok(readdirSync(DIR).sort().join() === ['scada-simulator.exe', '저장 시험.json'].sort().join(), 'exe 폴더에 남은 파일 없음: ' + readdirSync(DIR))

// 강제 종료 뒤 정리, 동시에 두 개 실행
p = start(); ok(await until(() => existsSync(join(TMP, `${p.pid}`, 'EBWebView'))), '다시 실행'); await sleep(1500)
execFileSync('taskkill', ['/F', '/T', '/PID', `${p.pid}`]); await sleep(1500); const old = join(TMP, `${p.pid}`); ok(existsSync(old), '강제 종료하면 임시 폴더가 남음')
const a = start(); await until(() => existsSync(join(TMP, `${a.pid}`, 'EBWebView'))); ok(!existsSync(old), '다음 실행 때 남은 폴더 삭제')
const c = start(); await until(() => existsSync(join(TMP, `${c.pid}`, 'EBWebView'))); await sleep(1500); ok(alive(a) && existsSync(join(TMP, `${a.pid}`, 'lock')), '두 개를 함께 실행해도 서로 지우지 않음')
close(); await sleep(1500); close(); ok(await until(() => !alive(a) && !alive(c), 30000), '두 창 모두 종료'); if (existsSync(TMP)) console.log(readdirSync(TMP, { recursive: true }).slice(0, 30)); ok(!existsSync(TMP), '마지막 창을 닫으면 임시 폴더 삭제')

const f1 = files(), r1 = reg(), nf = [...f1].filter(([k, v]) => !f0.has(k) || f0.get(k) !== v).map(([k]) => k), nr = [...r1].filter(k => !r0.has(k))
console.log(`\nAppData에서 바뀐 항목 ${nf.length}개`); nf.slice(0, 80).forEach(x => console.log('  ' + x)); console.log(`레지스트리에 생긴 키 ${nr.length}개`); nr.slice(0, 80).forEach(x => console.log('  ' + x))
ok(!nf.some(x => /scada|EBWebView|시뮬레이터/i.test(x)), 'AppData와 TEMP에 프로그램 파일 없음')
console.log(bad.length ? `\n실패 ${bad.length}건` : '\n모두 통과'); process.exit(bad.length ? 1 : 0)

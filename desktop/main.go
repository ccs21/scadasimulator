//go:build windows

// 교육 시뮬레이터 실행 파일. 화면(HTML)을 exe 안에 넣고, 윈도우에 설치된 WebView2로 보여 준다.
// 임시 파일은 exe 옆 폴더에만 만들고 끝날 때 지운다. AppData와 %TEMP%는 쓰지 않는다.
package main

import (
	_ "embed"
	"encoding/json"
	"io"
	"log"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"github.com/wailsapp/go-webview2/pkg/edge"
	"github.com/wailsapp/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

//go:embed app.html
var page []byte

const (
	title   = "데이터센터 자동제어 교육 시뮬레이터"
	origin  = "https://scada.invalid/"
	tmpRoot = "시뮬레이터_임시파일"

	wmDestroy, wmSize, wmMove, wmClose, wmSetFocus = 0x0002, 0x0005, 0x0003, 0x0010, 0x0007
	wmDpiChanged, wmSave                           = 0x02E0, 0x8001
)

var (
	user32            = windows.NewLazySystemDLL("user32.dll")
	comdlg32          = windows.NewLazySystemDLL("comdlg32.dll")
	shCreateMemStream = windows.NewLazySystemDLL("shlwapi.dll").NewProc("SHCreateMemStream")
	proc              = func(n string) *windows.LazyProc { return user32.NewProc(n) }

	defWindowProc, destroyWindow, postMessage, postQuit = proc("DefWindowProcW"), proc("DestroyWindow"), proc("PostMessageW"), proc("PostQuitMessage")
	setWindowPos, getDpiForWindow                       = proc("SetWindowPos"), proc("GetDpiForWindow")

	hwnd          uintptr
	view          *edge.Chromium
	dirty, saving bool
	saves         []saveReq
)

type saveReq struct {
	Kind, Name, Text string
	Dirty            bool
}

func u16(s string) *uint16 { p, _ := windows.UTF16PtrFromString(s); return p }
func box(text string, flags uint32) int32 {
	r, _ := windows.MessageBox(windows.HWND(hwnd), u16(text), u16(title), flags)
	return r
}
func fail(text string) { log.Print(text); box(text, windows.MB_ICONERROR) }

// 창과 WebView2(COM)는 처음 스레드에서만 다뤄야 한다. 라이브러리의 COM 초기화와 같은 스레드로 고정한다.
func init() { runtime.LockOSThread() }

func main() {
	log.SetOutput(io.Discard)
	exe, err := os.Executable()
	if err != nil {
		fail("실행 파일 위치를 찾을 수 없습니다.\n" + err.Error())
		os.Exit(1)
	}
	root := filepath.Join(filepath.Dir(exe), tmpRoot)
	cleanOld(root)
	dir := filepath.Join(root, strconv.Itoa(os.Getpid()))
	tmp := filepath.Join(dir, "tmp")
	if err := os.MkdirAll(tmp, 0o755); err != nil {
		fail("이 폴더에는 파일을 만들 수 없습니다.\n바탕 화면이나 문서처럼 쓸 수 있는 폴더로 옮긴 뒤 실행하세요.\n\n" + filepath.Dir(exe))
		os.Exit(1)
	}
	lock, err := lockFile(filepath.Join(dir, "lock"))
	if err != nil {
		fail("임시 파일을 만들 수 없습니다.\n" + err.Error())
		os.Exit(1)
	}
	out, _ := os.Create(filepath.Join(dir, "log.txt")) // 문제를 찾을 때만 쓰며 임시 폴더와 함께 지워진다.
	log.SetOutput(out)
	code := run(dir, tmp)
	waitBrowser()
	log.SetOutput(io.Discard)
	out.Close()
	windows.CloseHandle(lock)
	clean(root, dir)
	os.Exit(code)
}

// lockFile 은 실행 중이라는 표시다. 다른 실행이 이 폴더를 지우지 못하게 공유 없이 연다.
func lockFile(p string) (windows.Handle, error) {
	return windows.CreateFile(u16(p), windows.GENERIC_WRITE, 0, nil, windows.CREATE_ALWAYS, windows.FILE_ATTRIBUTE_NORMAL, 0)
}

// cleanOld 는 비정상 종료로 남은 임시 폴더만 지운다. 실행 중인 다른 창의 폴더는 lock 파일이 막는다.
func cleanOld(root string) {
	list, _ := os.ReadDir(root)
	for _, d := range list {
		if _, err := strconv.Atoi(d.Name()); err != nil || !d.IsDir() {
			continue
		}
		p := filepath.Join(root, d.Name())
		if err := os.Remove(filepath.Join(p, "lock")); err == nil || os.IsNotExist(err) {
			os.RemoveAll(p)
		}
	}
	os.Remove(root)
}

// clean 은 WebView2 프로세스가 파일을 놓을 때까지 잠시 기다리며 임시 폴더를 지운다.
func clean(root, dir string) {
	for end := time.Now().Add(20 * time.Second); time.Now().Before(end); time.Sleep(150 * time.Millisecond) {
		if os.RemoveAll(dir) == nil {
			break
		}
	}
	os.Remove(root) // 다른 창이 쓰는 중이면 비어 있지 않아 지워지지 않는다.
}

// waitBrowser 는 이 프로그램이 띄운 WebView2 프로세스가 끝나기를 기다린다. 3초가 지나도 남아 있으면 끝낸다.
// 파일을 잡고 있는 프로세스가 남으면 임시 폴더를 지울 수 없기 때문이다. 다른 프로그램의 WebView2는 건드리지 않는다.
func waitBrowser() {
	var m [64]byte
	start := time.Now()
	for time.Since(start) < 3*time.Second {
		if len(browsers()) == 0 {
			break
		}
		for { // 닫는 동안에도 WebView2가 보내는 메시지를 처리한다.
			if r, _, _ := proc("PeekMessageW").Call(uintptr(unsafe.Pointer(&m[0])), 0, 0, 0, 1); r == 0 {
				break
			}
			proc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&m[0])))
		}
		time.Sleep(50 * time.Millisecond)
	}
	left := browsers()
	log.Printf("WebView2 종료 대기 %v, 남은 프로세스 %d", time.Since(start), len(left))
	for _, pid := range left {
		if h, err := windows.OpenProcess(windows.PROCESS_TERMINATE|windows.SYNCHRONIZE, false, pid); err == nil {
			windows.TerminateProcess(h, 0)
			windows.WaitForSingleObject(h, 2000)
			windows.CloseHandle(h)
		}
	}
}

// browsers 는 이 프로세스에서 갈라져 나온 msedgewebview2.exe 의 번호를 찾는다.
func browsers() (out []uint32) {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return
	}
	defer windows.CloseHandle(snap)
	var e windows.ProcessEntry32
	e.Size = uint32(unsafe.Sizeof(e))
	kids := map[uint32][]uint32{}
	for err = windows.Process32First(snap, &e); err == nil; err = windows.Process32Next(snap, &e) {
		if strings.EqualFold(windows.UTF16ToString(e.ExeFile[:]), "msedgewebview2.exe") {
			kids[e.ParentProcessID] = append(kids[e.ParentProcessID], e.ProcessID)
		}
	}
	for q := []uint32{uint32(os.Getpid())}; len(q) > 0; q = q[1:] {
		k := kids[q[0]]
		delete(kids, q[0])
		out, q = append(out, k...), append(q, k...)
	}
	return
}

func run(dir, tmp string) int {
	// WebView2가 만드는 하위 프로세스도 이 위치를 쓰게 한다.
	os.Setenv("TEMP", tmp)
	os.Setenv("TMP", tmp)
	if v, err := webviewloader.GetAvailableCoreWebView2BrowserVersionString(""); err != nil || v == "" {
		fail("이 PC에 Microsoft Edge WebView2 런타임이 없습니다.\nMicrosoft 사이트에서 WebView2 런타임을 설치하거나, 함께 제공하는 HTML 파일을 크롬이나 엣지로 여세요.")
		return 1
	}
	proc("SetProcessDpiAwarenessContext").Call(^uintptr(3)) // PER_MONITOR_AWARE_V2
	makeWindow()

	view = edge.NewChromium()
	view.DataPath = dir
	view.AdditionalBrowserArgs = []string{"--no-first-run", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-features=msSmartScreenProtection"}
	if port, err := strconv.Atoi(os.Getenv("SCADA_TEST_PORT")); err == nil { // 자동 시험 전용
		view.AdditionalBrowserArgs = append(view.AdditionalBrowserArgs, "--remote-debugging-port="+strconv.Itoa(port))
	}
	view.SetErrorCallback(func(err error) { fail("화면을 만들 수 없습니다.\n" + err.Error()) })
	view.MessageCallback = onMessage
	view.ProcessFailedCallback = func(*edge.ICoreWebView2, *edge.ICoreWebView2ProcessFailedEventArgs) {
		fail("화면 표시가 중단되었습니다. 프로그램을 닫고 다시 실행하세요.")
	}
	view.WebResourceRequestedCallback = serve
	log.Print("WebView2 시작")
	view.Embed(hwnd)
	log.Print("WebView2 준비됨")
	if s, err := view.GetSettings(); err == nil {
		s.PutAreDefaultContextMenusEnabled(false)
		s.PutAreDevToolsEnabled(false)
		s.PutAreBrowserAcceleratorKeysEnabled(false) // F5를 눌러 작업이 사라지는 일을 막는다.
		s.PutIsStatusBarEnabled(false)
	}
	scale()
	view.Resize()
	view.AddWebResourceRequestedFilter("*", edge.COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)
	view.Navigate(origin)
	focus()
	log.Print("화면 표시 요청")

	var m struct {
		hwnd           uintptr
		message        uint32
		wParam, lParam uintptr
		time           uint32
		x, y           int32
	}
	get, tr, disp := proc("GetMessageW"), proc("TranslateMessage"), proc("DispatchMessageW")
	for {
		r, _, _ := get.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return 0
		}
		tr.Call(uintptr(unsafe.Pointer(&m)))
		disp.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func makeWindow() {
	inst, _, _ := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW").Call(0)
	cursor, _, _ := proc("LoadCursorW").Call(0, 32512)
	icon, _, _ := proc("LoadIconW").Call(inst, 1)
	class := u16("ScadaSimulator")
	wc := struct {
		size, style                        uint32
		proc                               uintptr
		clsExtra, wndExtra                 int32
		instance, icon, cursor, background uintptr
		menu, class                        *uint16
		iconSm                             uintptr
	}{proc: syscall.NewCallback(wndProc), instance: inst, icon: icon, cursor: cursor, background: 6, class: class, iconSm: icon}
	wc.size = uint32(unsafe.Sizeof(wc))
	proc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&wc)))
	const useDefault = 0x80000000
	hwnd, _, _ = proc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(class)), uintptr(unsafe.Pointer(u16(title))), 0x00CF0000, useDefault, useDefault, 1440, 900, 0, 0, inst, 0)
	proc("ShowWindow").Call(hwnd, 3) // 최대화
	proc("UpdateWindow").Call(hwnd)
}

// focus 는 실패해도 넘어간다. 라이브러리의 Focus 는 실패하면 프로그램을 끝낸다.
func focus() { view.GetController().MoveFocus(edge.COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC) }

func scale() {
	if view == nil || view.GetController() == nil {
		return
	}
	if c := view.GetController().GetICoreWebView2Controller3(); c != nil {
		if dpi, _, _ := getDpiForWindow.Call(hwnd); dpi > 0 {
			// 라이브러리의 PutRasterizationScale 은 값 대신 주소를 넘기므로 직접 부른다.
			c.Vtbl.PutRasterizationScale.Call(uintptr(unsafe.Pointer(c)), uintptr(math.Float64bits(float64(dpi)/96)))
		}
	}
}

func wndProc(h, msg, w, l uintptr) uintptr {
	ready := view != nil && view.GetController() != nil
	switch msg {
	case wmSize:
		if ready {
			view.Resize()
		}
	case wmMove:
		if ready {
			view.NotifyParentWindowPositionChanged()
		}
	case wmSetFocus:
		if ready {
			focus()
		}
	case wmDpiChanged:
		r := (*[4]int32)(*(*unsafe.Pointer)(unsafe.Pointer(&l)))
		setWindowPos.Call(h, 0, uintptr(r[0]), uintptr(r[1]), uintptr(r[2]-r[0]), uintptr(r[3]-r[1]), 0x14)
		scale()
		return 0
	case wmSave:
		if len(saves) > 0 {
			s := saves[0]
			saves = saves[1:]
			saving = true
			ok, msg := save(s)
			saving = false
			b, _ := json.Marshal([]any{ok, msg})
			view.Eval("window.__saved&&window.__saved(..." + string(b) + ")")
		}
		return 0
	case wmClose:
		if saving {
			return 0
		}
		if dirty && box("저장하지 않은 작업이 있습니다. 저장하지 않고 끝낼까요?", windows.MB_YESNO|windows.MB_ICONWARNING|windows.MB_DEFBUTTON2) != 6 {
			return 0
		}
		if ready {
			closeView()
		}
		destroyWindow.Call(h)
		return 0
	case wmDestroy:
		postQuit.Call(0)
		return 0
	}
	r, _, _ := defWindowProc.Call(h, msg, w, l)
	return r
}

// closeView 는 ICoreWebView2Controller::Close 를 부른다. 라이브러리에 공개된 함수가 없어 표에서 직접 찾는다.
// 순서는 WebView2.h 의 ICoreWebView2ControllerVtbl(IUnknown 3개 포함 24번)로 고정되어 있다.
func closeView() {
	view.ShuttingDown()
	c := unsafe.Pointer(view.GetController())
	view = nil // 닫는 도중 들어오는 창 메시지가 WebView2를 다시 부르지 않게 한다.
	vtbl := *(**[25]uintptr)(c)
	hr, _, _ := syscall.SyscallN(vtbl[24], uintptr(c))
	log.Printf("WebView2 닫기 %x", hr)
}

// serve 는 exe 안의 화면만 내보내고 다른 주소는 모두 막는다.
func serve(req *edge.ICoreWebView2WebResourceRequest, args *edge.ICoreWebView2WebResourceRequestedEventArgs) {
	uri, _ := req.GetUri()
	if strings.HasPrefix(uri, "data:") || strings.HasPrefix(uri, "blob:") {
		return
	}
	body, code, reason, head := []byte("blocked"), 403, "Forbidden", "Content-Type: text/plain"
	if uri == origin {
		body, code, reason, head = page, 200, "OK", "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store"
	}
	if r, err := view.Environment().CreateWebResourceResponse(body, code, reason, head); err == nil {
		setBody(r, body)
		err = args.PutResponse(r)
		r.Release()
		log.Print(uri, " ", code, " ", err)
	} else {
		log.Print(uri, " ", err)
	}
}

// setBody 는 ICoreWebView2WebResourceResponse::put_Content(표의 4번)를 부른다.
// 라이브러리 v1.0.23의 CreateWebResourceResponse 는 본문을 빠뜨리는 버그가 있어 직접 넣는다.
func setBody(r *edge.ICoreWebView2WebResourceResponse, body []byte) {
	stream, _, _ := shCreateMemStream.Call(uintptr(unsafe.Pointer(&body[0])), uintptr(len(body)))
	if stream == 0 {
		return
	}
	vtbl := *(**[5]uintptr)(unsafe.Pointer(r))
	syscall.SyscallN(vtbl[4], uintptr(unsafe.Pointer(r)), stream)
	com := *(**[3]uintptr)(*(*unsafe.Pointer)(unsafe.Pointer(&stream)))
	syscall.SyscallN(com[2], stream) // Release
}

func onMessage(m string, _ *edge.ICoreWebView2, _ *edge.ICoreWebView2WebMessageReceivedEventArgs) {
	var r saveReq
	if json.Unmarshal([]byte(m), &r) != nil {
		return
	}
	switch r.Kind {
	case "dirty":
		dirty = r.Dirty
	case "save": // 대화상자는 WebView2 콜백 밖에서 열어야 한다.
		saves = append(saves, r)
		postMessage.Call(hwnd, wmSave, 0, 0)
	}
}

func save(r saveReq) (bool, string) {
	ext := filepath.Ext(r.Name)
	buf := make([]uint16, 32768)
	name, _ := windows.UTF16FromString(r.Name)
	copy(buf, name)
	filter := windows.StringToUTF16("교육 파일 (*" + ext + ")|*" + ext + "|모든 파일|*.*||")
	for i, c := range filter {
		if c == '|' {
			filter[i] = 0
		}
	}
	o := struct {
		size                       uint32
		owner, instance            uintptr
		filter, customFilter       *uint16
		maxCustFilter, filterIndex uint32
		file                       *uint16
		maxFile                    uint32
		fileTitle                  *uint16
		maxFileTitle               uint32
		initialDir, title          *uint16
		flags                      uint32
		fileOffset, fileExtension  uint16
		defExt                     *uint16
		custData, hook             uintptr
		template                   *uint16
		reserved                   uintptr
		dwReserved, flagsEx        uint32
	}{owner: hwnd, filter: &filter[0], file: &buf[0], maxFile: uint32(len(buf)), defExt: u16(strings.TrimPrefix(ext, ".")),
		flags: 0x02000000 | 0x00080000 | 0x00000008 | 0x00000004 | 0x00000002} // 최근 목록에 남기지 않음, 덮어쓰기 확인
	o.size = uint32(unsafe.Sizeof(o))
	if ok, _, _ := comdlg32.NewProc("GetSaveFileNameW").Call(uintptr(unsafe.Pointer(&o))); ok == 0 {
		return false, ""
	}
	path := windows.UTF16ToString(buf)
	if err := os.WriteFile(path, []byte(r.Text), 0o644); err != nil {
		return false, "저장하지 못했습니다. 다른 위치를 골라 보세요. " + err.Error()
	}
	return true, ""
}

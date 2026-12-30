# 데이터센터 자동제어 교육 시뮬레이터

자동제어 경험이 없는 직원이 PLC 결선, 펑션블록 로직, 시험과 커미셔닝을 연습하는 프로그램입니다.

## 실행
[릴리즈](https://github.com/ccs21/scadasimulator/releases)에서 `scada-simulator.exe`를 내려받아 실행합니다. 설치가 필요 없습니다. 윈도우 10, 11(64비트)과 WebView2 런타임이 필요하며, 윈도우 11에는 기본으로 들어 있습니다.

exe를 쓸 수 없으면 `scada-simulator.html`을 크롬이나 엣지로 엽니다.

실행하는 동안 exe 옆에 `시뮬레이터_임시파일` 폴더가 생기고 닫으면 지워집니다. 프로그램은 AppData와 %TEMP%에 파일을 만들지 않습니다. 저장 파일은 “저장”을 눌러 고른 위치에만 생깁니다.

WebView2와 윈도우 저장 창은 윈도우 구성 요소라서 자체 기록(레지스트리의 EdgeWebView와 저장 창 항목, 윈도우 계정 캐시 등)을 남길 수 있습니다.

## 버전
`판올림.기능추가.버그픽스` 순서입니다. `package.json`의 버전을 올리고 `docs/releases/v버전.md`를 쓴 뒤 [새 릴리즈](https://github.com/ccs21/scadasimulator/releases/new) 화면에서 같은 이름의 태그(`v1.0.0`)로 발행합니다. 자동 시험을 통과하면 설명과 실행 파일이 그 릴리즈에 붙습니다.

## 들어 있는 내용
- 과정 16개: 기초(1~3), 서버실 냉방(4~7), 냉열원(8~15), 커미셔닝 종합(16)
- 과정마다 따라 만들기, 혼자 만들기(자동 채점), 검토와 커미셔닝, 결함 문제. 과정 16은 검토와 결함 문제만 있습니다.
- DI, DO, AI, AO 결선과 장비 통신 주소표
- 펑션블록 62종, 로직 페이지, 여러 블록을 하나로 묶기
- 동작 순서, 추세 그래프, 계통도, 원인 추적
- 시험 보고서와 포인트 점검표(HTML)
- 업체 백업 보기: LS XG5000 프로젝트(.xgwx)의 기본 래더, XG5000과 사이먼 CICON에서 내보낸 변수 목록(CSV)

가상 설비의 온도와 압력은 교육용 간이 계산입니다. 실제 설비의 설계나 조정값으로 쓰지 않습니다.

## 개발
```
npm ci
npm run dev     # 개발용 실행
npm test        # 엔진, 과정 정답, 도움말 누락 시험
npm run build   # dist/index.html 생성
npm run quiz    # 과정 정답이나 시험을 고친 뒤 결함 문제 표 다시 계산(10분 이상)
npm run e2e     # 빌드한 파일의 화면 시험(크롬 필요)
sh desktop/build.sh       # dist/scada-simulator.exe 생성(Go 필요)
node test/windows.mjs     # 윈도우에서 exe 시험
```

| 파일 | 내용 |
| --- | --- |
| `src/engine.ts`, `src/plant.ts` | PLC 스캔 엔진과 원인 추적, 가상 설비 |
| `src/blocks.ts`, `src/flat.ts` | 펑션블록의 동작, 페이지와 묶음 블록 |
| `src/model.ts`, `src/checks.ts` | 설비와 포인트, 결선과 로직 점검 |
| `src/courses/`, `src/lessons.ts` | 과정 내용, 정답, 업체 로직 |
| `src/mutate.ts`, `src/report.ts` | 결함 문제, 시험 보고서 |
| `src/backup.ts`, `src/bunzip.ts` | 업체 백업 읽기 |
| `src/files.ts` | 저장과 열기 |
| `src/help.ts` | 도움말, 용어, 설명서 |
| `src/*.tsx` | 화면 |
| `desktop/main.go` | exe 창, 저장 창, 임시 파일 정리 |

LS 프로젝트 파일의 구조는 공개 문서 [xg5000-skill](https://github.com/08yejune-creator/xg5000-skill)(MIT)을 참고해 새로 작성했습니다. 사용한 공개 소프트웨어의 라이선스는 `THIRD-PARTY-NOTICES.txt`에 있습니다.

# Windows 버전 준비 노트

처음부터 Windows 빌드를 염두에 두고 만들었어요. 아래는 **이미 된 것**과 **Windows 에서 처음 빌드할 때 확인할 것**이에요.

## 이미 OS 독립적으로 만들어 둔 것

| 영역 | 어떻게 |
|---|---|
| 시리얼 | `serialport` 13 은 N-API prebuild 를 포함해요 (`win32-x64`, `win32-arm64`, `win32-ia32`). Electron 재빌드 불필요. 포트 경로는 `COM3` 같은 이름이 그대로 들어와요 |
| 포트 목록 | `SerialBus.list()` 가 FTDI / CP210x / CH340 / Prolific 를 제조사·VID 로 알아보고 USB 포트를 먼저 보여줘요 (COM1 같은 내장 포트는 "더 보기") |
| 파일 경로 | `app.getPath('userData' / 'documents')` 만 사용 → `%APPDATA%\HerkuleX Playground`, `문서\HerkuleX Playground` |
| 파일 이름 | 저장할 때 `<>:"/\|?*` 를 `_` 로 바꿔요 (`files.js` `safeFileName`) |
| 글꼴 | CSS 글꼴 목록에 `Malgun Gothic` 포함 |
| 프로토콜/가상 서보 | `src/core` 는 Node 표준 모듈만 써서 OS 차이가 없어요. `npm test` 가 그대로 돌아요 |
| 패키징 | `electron-builder.yml` 의 `win` (NSIS 설치판 + 포터블) 설정 완료, 아이콘은 `build/icon.png` 에서 자동 변환 |
| CI | `.github/workflows/build.yml` 이 `windows-latest` 에서 설치 파일을 만들어요 |
| 앱 안 안내 | 권한 오류 문장(`err.permission`)은 Linux 용이에요. Windows 에선 보통 이 오류 대신 `busy`(다른 프로그램이 COM 포트 사용 중)가 나와요 |

## Windows 에서 처음 빌드할 때 체크리스트

```powershell
npm ci
npm test
npm run start:sim          # 가상 서보로 화면 확인
npm run dist:win           # dist\HerkuleX Playground-Setup-0.1.0.exe
```

- [ ] 드라이버: CH340 / CP210x 변환기는 Windows 에 드라이버 설치가 필요할 수 있어요. 앱 도움말(`scan.tip*`)에 "장치 관리자에서 COM 포트가 보이나요?" 항목을 추가할지 결정
- [ ] `err.permission` 문장을 플랫폼별로 나누기 (`state.info.platform === 'win32'` 이면 "다른 프로그램(아두이노 IDE 등)을 닫아 주세요")
- [ ] 115200 외의 높은 속도(500000, 666666)가 해당 USB 변환기 드라이버에서 열리는지 확인
- [ ] 코드 서명: 서명하지 않은 설치 파일은 SmartScreen 경고가 떠요. 학교·기관 배포라면 인증서를 `CSC_LINK` / `CSC_KEY_PASSWORD` 환경변수로 넣으면 electron-builder 가 서명해요
- [ ] 고DPI(125%, 150%) 화면에서 다이얼·카드 크기 확인
- [ ] 자동 업데이트가 필요하면 `electron-updater` + `publish` 설정 추가 (지금은 없음)

## Linux 와 다른 점 요약

| | Ubuntu | Windows |
|---|---|---|
| 포트 이름 | `/dev/ttyUSB0` | `COM3` |
| 권한 | `dialout` 그룹 필요 | 보통 필요 없음 (대신 한 프로그램만 열 수 있음) |
| 샌드박스 | .deb 는 AppArmor 프로필 자동 설치, AppImage/개발 실행은 `--no-sandbox` | 기본 샌드박스 그대로 |
| 설치 파일 | `.deb`, `.AppImage` | NSIS `Setup.exe`, 포터블 `.exe` |

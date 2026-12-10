# 🤖 HerkuleX 놀이터 (HerkuleX Playground)

HerkuleX 스마트 서보를 **돌리고, 불 켜고, 춤을 가르치는** 어린이·초보자용 데스크톱 앱이에요.
서보가 없어도 **가상 서보**로 똑같이 연습할 수 있어요.

![놀기 화면](docs/screenshots/3-play.png)

| 놀기 | 동작 만들기 | 돌보기 |
|---|---|---|
| 다이얼을 돌려 서보 움직이기, LED 색, 힘주기/쉬기, 바퀴 모드, 인사·끄덕·춤 | 손(또는 다이얼)으로 자세 잡고 📸 찰칵 → 여러 장 모아 재생·반복·저장 | 건강 검진(쉬운 말 에러 설명), ID 바꾸기, 재부팅, 전문가 도구 |

<p>
  <img src="docs/screenshots/1-connect.png" width="32%" alt="시작 화면" />
  <img src="docs/screenshots/4-teach.png" width="32%" alt="동작 만들기" />
  <img src="docs/screenshots/5-care.png" width="32%" alt="돌보기 (전문가 모드)" />
</p>

## 처음 시작하기 (Ubuntu)

### 설치 파일로
```bash
sudo apt install ./herkulex-playground_0.1.0_amd64.deb
```
앱 메뉴에서 **HerkuleX Playground** 를 실행하세요.
AppImage 를 쓸 때는 Ubuntu 24.04 의 보안 정책 때문에 `--no-sandbox` 를 붙여야 해요:
`./HerkuleX\ Playground-0.1.0-x86_64.AppImage --no-sandbox`

### 소스로
```bash
npm install
npm run start:sim     # 바로 가상 서보로 시작
npm start             # 시작 화면부터
```
> Linux 개발 실행은 `scripts/start.js` 가 `--no-sandbox` 를 붙여요. npm 으로 받은 Electron 에는 Ubuntu 24.04 가
> 요구하는 AppArmor 프로필이 없기 때문이에요. .deb 로 설치한 앱은 프로필이 함께 설치되어 샌드박스를 그대로 써요.

### 진짜 서보를 연결할 때
1. USB-시리얼 변환기(FTDI, CP210x, CH340 등)에 서보 신호선을 연결하고 **서보 전원(7~12V)** 을 켜요.
2. Linux 는 시리얼 포트 권한이 필요해요. 처음 한 번만, 어른이 터미널에서:
   ```bash
   sudo usermod -aG dialout $USER   # 그 다음 로그아웃 → 다시 로그인
   ```
3. 앱에서 **진짜 서보와 놀기 → 선 고르기 → 친구 찾기**.
   못 찾으면 앱이 확인할 것들을 알려줘요 (전원, TX/RX 방향, 통신 속도 57600, 전체 범위 찾기).

## 단축키
| 키 | 동작 |
|---|---|
| `Space` | 모두 멈춰! (어느 화면에서든) |
| `Enter` | 동작 만들기 화면에서 📸 찰칵 |
| `←` `→` | 다이얼에 포커스가 있을 때 5°씩 |

## 동작 파일 (.json)
저장한 동작은 `문서/HerkuleX Playground/` 에 들어가요. 형식은 ROS2 패키지
[`herkulex_buddy`](../herkulex_buddy) 와 같아서, 앱에서 만든 춤을 로봇에서 그대로 재생할 수 있어요:
```bash
cp ~/Documents/HerkuleX\ Playground/나의\ 춤.json ~/buddy_motions/
ros2 service call /buddy/play_motion herkulex_buddy_interfaces/srv/PlayMotion "{name: '나의 춤'}"
```

## 전문가 모드
설정(⚙️) → 전문가 모드 → 어른 확인(곱셈 문제)을 통과하면 **돌보기** 탭에 나타나요.
- PID 게인 읽기/쓰기 (RAM = 지금만, EEP = 전원을 꺼도 기억)
- 레지스터 직접 읽기/쓰기
- 통신 속도 변경 (바꾼 뒤엔 앱도 그 속도로 다시 연결)
- 공장 초기화 (ID 와 통신 속도는 유지)

---

## 개발자용

### 구조
```
src/
├── core/                 # 순수 Node 모듈 — Electron 없이 테스트됨, Windows 에서도 그대로 동작
│   ├── protocol.js       # 패킷 만들기/읽기 (C++ herkulex_driver 와 바이트 단위로 동일)
│   ├── models.js         # 모델별 각도 변환표
│   ├── status.js         # LED 색, 에러 비트 → 코드 (문장은 renderer 의 i18n 에서)
│   ├── serial-bus.js     # node-serialport, 요청을 한 줄로 세우는 큐 (폴링과 명령이 섞이지 않게)
│   ├── sim-bus.js        # 패킷을 진짜로 해석하는 가상 서보 (체크섬·ACK 정책·EEP/RAM·재부팅)
│   ├── servo-client.js   # 높은 수준 API: scan, move, color, torque, changeId, gains ...
│   └── motion.js         # 기본 동작 생성(Python 과 동일 규칙), 검증, 재생기
├── main/                 # Electron main: 시리얼은 여기서만 다룸
│   ├── main.js           # 창, IPC 등록 (허용 목록에 있는 메서드만)
│   ├── servo-service.js  # 버스·폴링(100ms)·동작 재생 소유
│   ├── files.js          # 설정/동작 파일 (Electron 경로 API → OS 독립)
│   └── preload.js        # contextBridge: window.playground.call / files / on
└── renderer/             # 번들러 없는 ES 모듈 + CSS, CSP 로 외부 리소스 차단
    ├── js/i18n.js        # 한국어/English 문장 전부 (언어 추가 = 블록 하나 추가)
    ├── js/screens/       # connect, play, teach, care(+expert)
    └── js/widgets/       # dial(SVG), servo-card, mascot, meters
```

### 테스트
```bash
npm test                 # 프로토콜(C++ 캡처 벡터), 가상 서보, 클라이언트, 동작(Python 과 동일한지)
npm run screenshot       # 가상 서보로 모든 화면을 headless 로 돌며 screenshots/*.png 저장
```
`test/protocol_vectors.json` 은 C++ `herkulex_driver` 를 pty 에 연결해 캡처한 패킷이에요.
Python 패키지도 같은 파일로 테스트하므로 세 구현이 어긋나면 바로 드러나요.

### 배포
```bash
npm run icons            # build/icon.png 다시 그리기 (Pillow 필요)
npm run dist:linux       # dist/*.deb, dist/*.AppImage
npm run dist:win         # Windows 에서: dist/*Setup*.exe, *Portable*.exe
```
Windows 버전 준비 상황과 체크리스트는 [docs/WINDOWS.md](docs/WINDOWS.md) 를 보세요.

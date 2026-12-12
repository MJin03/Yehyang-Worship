// ---------- 슬라이드 ----------

// 글자 슬라이드 (성경 구절)
export type TextSlide = {
  kind: 'text'
  ref: string // 장절 (예: '창 1:1')
  text: string // 본문
}

// 이미지 슬라이드 (자료실 PPT 한 장)
export type ImageSlide = {
  kind: 'image'
  ref: string // 표시용 이름 (예: '304장 · 2')
  src: string // 이미지 주소 (library://page/아이디/번호)
  label?: string // 작은 표시 (예: '1절')
}

// 분할 슬라이드 (구절 두 개를 좌우로)
export type SplitSlide = {
  kind: 'split'
  ref: string // 표시용 이름 (예: '창 19:24 / 마 10:15')
  left: TextSlide
  right: TextSlide
}

export type Slide = TextSlide | ImageSlide | SplitSlide | CustomSlide

// 구절 불러오기 결과
export type VerseResult = { ok: true; slides: TextSlide[] } | { ok: false; error: string }

// ---------- 빠른 성경 ----------

export type BibleBookInfo = {
  id: number // 1~66
  name: string // '창세기'
  abbr: string // '창'
  verseCounts: number[] // verseCounts[장-1] = 그 장의 절 수
}

// ---------- 자료실 ----------

// 자료실 분류: 찬송가 / 교독문 / PPT / 특송 / 기도 / 소식 / 기타
export type LibraryCategory = 'hymn' | 'reading' | 'ppt' | 'special' | 'prayer' | 'notice' | 'etc'

// 찬송가 출처: 성경책 찬송가 / 따로 올린 찬송
export type HymnSource = 'book' | 'custom'

export type LibraryEntry = {
  id: string
  category: LibraryCategory
  title: string
  pageCount: number
  verses?: (number | null)[] // 장마다 몇 절인지 (찬송가만)
  source?: HymnSource // 찬송가만: 성경책 / 따로 올린
  number?: number // 성경책 찬송가·교독문 번호
  custom?: CustomSlide[] // 직접 만든 슬라이드면 내용 그대로 (이미지 대신)
  favorite?: boolean // 즐겨찾기 (★)
}

export type ImportResult = {
  imported: LibraryEntry[]
  failed: { file: string; error: string }[]
}

export type ImportProgress = { done: number; total: number; title: string }

// ---------- 예배 순서 ----------

export type ServiceItem = {
  id: string
  kind: 'bible' | LibraryCategory
  title: string // 예배 순서에 보이는 이름 (더블클릭으로 바꿀 수 있음)
  sub?: string // 이름 아래 작은 글씨 (예: PPT 원래 파일 이름)
  slides: Slide[]
}

export type ServiceFile = {
  version: 1
  name: string // 예배 이름
  date: string // 'YYYY-MM-DD'
  items: ServiceItem[]
  savedAt?: string
  computer?: string // 저장한 컴퓨터 이름 (공유 폴더에서 '집에서 만든 예배' 표시용)
}

// 예배 순서 템플릿 (예: '주일 예배' 순서를 틀로 저장)
export type ServiceTemplate = {
  name: string // 템플릿 이름 (같은 이름이면 덮어쓰기)
  items: ServiceItem[]
  savedAt: string
}

export type ServiceSummary = {
  date: string
  name: string
  count: number
  computer?: string // 저장한 컴퓨터
  savedAt?: string // 저장한 시각
}
export type ServiceMonth = { month: string; services: ServiceSummary[] }
export type ServiceYear = { year: string; months: ServiceMonth[] }

// ---------- 화면 설정 ----------

export type DisplaySettings = {
  background: string // 배경색 '#000000'
  textColor: string // 'auto'(자동) 또는 '#ffffff' 같은 색
  fontScale: number // 글자 크기 배율 (1 = 기본, 0.6 ~ 1.6)
}

// ---------- TV 연결 상태 ----------

export type TvStatus = {
  connected: boolean // TV(외부 모니터)가 연결돼 있는지
  width: number // TV 해상도 (실제 픽셀)
  height: number
  outputOpen: boolean // 송출 창이 열려 있는지
}

// ---------- 직접 만든 슬라이드 ----------

// 글꼴 종류
export type FontKey = 'pretendard' | 'serif' | 'dodum' | 'title' | 'pen'

// 글상자 하나 (위치·크기는 화면 대비 %라서 편집 화면과 TV에서 똑같이 보임)
export type TextBox = {
  id: string
  text: string
  x: number // 왼쪽 위치 (화면 가로의 %)
  y: number // 위쪽 위치 (화면 세로의 %)
  w: number // 너비 (화면 가로의 %)
  size: number // 글자 크기 (화면 세로의 %)
  font: FontKey
  color: string
  bold: boolean // 글상자 전체 굵게
  italic?: boolean // 글상자 전체 기울임
  underline?: boolean // 글상자 전체 밑줄
  runs?: TextRun[] // 글자 일부만 꾸민 경우 (없으면 text 전체가 같은 모양)
  align: 'left' | 'center' | 'right'
  shadow: boolean // 글자 그림자 (이미지 배경에서 잘 보이게)
}

// 글상자 안의 글자 조각 (일부만 굵게·기울임·밑줄). 조각들을 이으면 text와 같아요
export type TextRun = {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

// 배경: 단색 또는 이미지
export type SlideBackground = { type: 'color'; color: string } | { type: 'image'; src: string }

// 직접 만든 슬라이드 한 장
export type CustomSlide = {
  kind: 'custom'
  ref: string // 표시용 이름 (예: '12월 광고 · 1')
  background: SlideBackground
  boxes: TextBox[]
}
// ---------- 자동 업데이트 ----------

// idle: 아직 확인 전 / checking: 확인 중 / none: 최신 버전 / downloading: 새 버전 받는 중
// ready: 받기 끝 (다시 시작하면 설치) / error: 확인 실패 (인터넷 없음 등)
export type UpdateStatus = {
  state: 'idle' | 'checking' | 'none' | 'downloading' | 'ready' | 'error'
  version?: string // 새 버전 번호 (예: '1.0.2')
  percent?: number // 받은 정도 (0~100)
  message?: string // 오류 내용
}

// ---------- 자료 공유 (구글 드라이브 등) ----------

export type ShareStatus = {
  shared: boolean // 공유 폴더를 쓰는 중인지
  dataDir: string // 지금 자료를 읽고 쓰는 폴더
  localDir: string // 이 컴퓨터 폴더 (%APPDATA%\church-presenter)
  computerName: string // 이 컴퓨터 이름 (예: '교회 노트북')
  readOnly: boolean // 보기만 하기 모드
  usingLocalFallback: boolean // 공유 폴더를 못 찾아서 이번만 이 컴퓨터 자료로 연 경우
  loadedAt: string // 마지막으로 자료를 읽은 시각
  inboxDir: string // 받은 자료함 폴더
  inboxCustom: boolean // 받은 자료함 폴더를 직접 골랐는지 (false = 자료 폴더 안 기본 위치)
}

// 받은 자료함에 들어온 파일 하나
export type InboxFile = {
  name: string // 파일 이름
  size: number // 바이트
  modifiedAt: string // 들어온(바뀐) 시각
}
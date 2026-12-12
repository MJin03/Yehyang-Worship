import { app, dialog, shell } from 'electron'
import { cp, mkdir, readdir, rename, stat } from 'node:fs/promises'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type {
  HymnSource,
  ImportResult,
  InboxFile,
  LibraryCategory,
  ShareStatus
} from '../shared/types'
import {
  assertWritable,
  computerName,
  dataDir,
  isReadOnly,
  isShared,
  isUsingLocalFallback,
  localDir,
  setComputerName,
  setInboxFolder,
  inboxFolder,
  setReadOnly,
  setSharedDir,
  sharedDir,
  openLocalThisTime
} from './paths'
import { IMPORT_EXTENSIONS, importFiles, loadLibrary } from './library'
import { loadTemplates } from './templates'

let loadedAt = new Date().toISOString()

export function shareStatus(): ShareStatus {
  return {
    shared: isShared(),
    dataDir: dataDir(),
    localDir: localDir(),
    computerName: computerName(),
    readOnly: isReadOnly(),
    usingLocalFallback: isUsingLocalFallback(),
    loadedAt,
    inboxDir: inboxDir(),
    inboxCustom: inboxFolder() !== null
  }
}

// ---------- 켤 때 확인: 공유 폴더가 있는지 · 다른 컴퓨터에서 쓰는 중인지 ----------

// 공유 폴더(예: G:\내 드라이브\...)가 안 보이면 물어보기
// 구글 드라이브가 아직 안 켜졌을 때 이 컴퓨터 자료로 '몰래' 바뀌지 않게
export async function checkSharedFolder(): Promise<boolean> {
  const dir = sharedDir()
  if (!dir) return true
  while (!existsSync(dir)) {
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: '공유 폴더를 찾지 못했어요',
      message: `공유 폴더가 보이지 않아요.\n${dir}\n\n구글 드라이브가 켜져 있는지 확인한 뒤 [다시 확인]을 눌러주세요.`,
      buttons: ['다시 확인', '이번만 이 컴퓨터 자료로 열기', '끝내기'],
      defaultId: 0,
      cancelId: 2
    })
    if (response === 1) {
      openLocalThisTime()
      return true
    }
    if (response === 2) return false
  }
  return true
}

// 사용 중 표시 파일: 공유 폴더 안 .in-use.json = { 컴퓨터, 시각 }
const lockFile = (): string => join(dataDir(), '.in-use.json')
const LOCK_FRESH_MS = 3 * 60 * 1000 // 3분 안에 갱신됐으면 '켜져 있음'
let heartbeat: NodeJS.Timeout | null = null

type Lock = { computer: string; at: string }

function readLock(): Lock | null {
  try {
    const raw = JSON.parse(readFileSync(lockFile(), 'utf-8')) as Lock
    return typeof raw.computer === 'string' && typeof raw.at === 'string' ? raw : null
  } catch {
    return null
  }
}

function writeLock(): void {
  if (!isShared() || isReadOnly()) return
  try {
    writeFileSync(
      lockFile(),
      JSON.stringify({ computer: computerName(), at: new Date().toISOString() })
    )
  } catch {
    // 드라이브가 잠깐 끊겨도 프로그램은 계속
  }
}

// 다른 컴퓨터에서 켜져 있으면 물어보기. false = 끝내기
export async function checkOtherComputer(): Promise<boolean> {
  if (!isShared()) return true
  const lock = readLock()
  const age = lock ? Date.now() - new Date(lock.at).getTime() : Infinity
  if (lock && lock.computer !== computerName() && age < LOCK_FRESH_MS) {
    const minutes = Math.max(1, Math.round(age / 60000))
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: '다른 컴퓨터에서 사용 중',
      message: `'${lock.computer}'에서 프로그램이 켜져 있어요 (${minutes}분 전 확인).\n동시에 고치면 내용이 꼬일 수 있어요.`,
      detail: '[보기만 하기]로 열면 송출은 되지만 자료실·예배 순서·템플릿은 저장되지 않아요.',
      buttons: ['보기만 하기', '그래도 열기', '끝내기'],
      defaultId: 0,
      cancelId: 2
    })
    if (response === 2) return false
    if (response === 0) setReadOnly(true)
  }
  return true
}

// 켜져 있는 동안 1분마다 '사용 중' 표시 갱신
export function startHeartbeat(): void {
  writeLock()
  heartbeat = setInterval(writeLock, 60 * 1000)
}

// 끌 때: 내 표시면 지우기
export function stopHeartbeat(): void {
  if (heartbeat) clearInterval(heartbeat)
  heartbeat = null
  if (!isShared() || isReadOnly()) return
  const lock = readLock()
  if (lock?.computer === computerName()) rmSync(lockFile(), { force: true })
}

// ---------- 공유 폴더 고르기 · 끄기 ----------

// 두 컴퓨터가 같이 쓰는 것들
const SHARED_ITEMS = ['library', 'services', 'backgrounds', 'templates.json']

const hasData = (dir: string): boolean => existsSync(join(dir, 'library', 'library.json'))

// from 폴더의 자료를 to 폴더로 복사 (자동 저장 파일은 빼고)
async function copyData(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true })
  for (const name of SHARED_ITEMS) {
    const src = join(from, name)
    if (!existsSync(src)) continue
    await cp(src, join(to, name), {
      recursive: true,
      force: true,
      filter: (path) => basename(path) !== 'autosave.json' && !path.endsWith('.tmp')
    })
  }
}

function restart(): void {
  stopHeartbeat()
  app.relaunch()
  app.exit(0)
}

// 공유 폴더 고르기 → (복사) → 다시 시작. 취소하면 false
export async function chooseSharedFolder(): Promise<boolean> {
  assertWritable()
  const pick = await dialog.showOpenDialog({
    title: '공유 폴더 고르기 (예: 구글 드라이브의 Yehyang Worship 폴더)',
    properties: ['openDirectory', 'createDirectory']
  })
  if (pick.canceled || !pick.filePaths[0]) return false
  const target = pick.filePaths[0]
  if (target === dataDir()) return false

  if (hasData(target)) {
    // 이미 다른 컴퓨터가 올려둔 자료가 있음 → 그대로 쓰기
    const { response } = await dialog.showMessageBox({
      type: 'question',
      title: '공유 폴더 사용',
      message: '이 폴더에 이미 자료가 있어요. 이 폴더 자료로 바꿔서 쓸까요?',
      detail: '이 컴퓨터에 있던 자료는 지우지 않고 그대로 둬요. 프로그램이 다시 시작돼요.',
      buttons: ['사용하기', '취소'],
      defaultId: 0,
      cancelId: 1
    })
    if (response !== 0) return false
  } else {
    const { response } = await dialog.showMessageBox({
      type: 'question',
      title: '공유 폴더 사용',
      message: '지금 이 컴퓨터의 자료(자료실·예배 순서·템플릿·배경)를 이 폴더로 복사할까요?',
      detail: '자료실이 크면 몇 분 걸릴 수 있어요. 끝나면 프로그램이 다시 시작돼요.',
      buttons: ['복사하고 사용', '빈 폴더로 시작', '취소'],
      defaultId: 0,
      cancelId: 2
    })
    if (response === 2) return false
    if (response === 0) await copyData(dataDir(), target)
  }

  setSharedDir(target)
  restart()
  return true
}

// 공유 끄기 → (공유 자료를 이 컴퓨터로 가져오기) → 다시 시작
export async function stopSharing(): Promise<boolean> {
  const dir = sharedDir()
  if (!dir) return false
  const { response } = await dialog.showMessageBox({
    type: 'question',
    title: '공유 끄기',
    message: '공유를 끄고 이 컴퓨터 자료만 쓸까요?',
    detail:
      '[가져오고 끄기]를 고르면 공유 폴더의 최신 자료를 이 컴퓨터로 복사해 와요.\n공유 폴더 자료는 지우지 않아요.',
    buttons: ['가져오고 끄기', '그냥 끄기', '취소'],
    defaultId: 0,
    cancelId: 2
  })
  if (response === 2) return false
  if (response === 0 && existsSync(dir)) await copyData(dir, localDir())
  stopHeartbeat()
  setSharedDir(null)
  restart()
  return true
}

export function renameComputer(name: string): ShareStatus {
  setComputerName(name)
  return shareStatus()
}

// 다른 컴퓨터가 바꾼 내용 다시 읽기
export function reloadData(): ShareStatus {
  loadLibrary()
  loadTemplates()
  loadedAt = new Date().toISOString()
  return shareStatus()
}

// ---------- 받은 자료함 ----------
// 받은 자료함 폴더에 파일을 넣기만 하면 프로그램에 떠요 (드라이브 앱·휴대폰에서도)
// - 직접 고른 폴더가 있으면 그 폴더 (예: G:\내 드라이브\Yehyang Worship 받은 자료함)
//   → 자료실은 이 컴퓨터에 그대로 두고, 받은 자료함만 드라이브에서 받기
// - 없으면 자료 폴더 안 '받은 자료함'

const inboxDir = (): string => inboxFolder() ?? join(dataDir(), '받은 자료함')
const doneDir = (): string => join(inboxDir(), '넣은 자료')
const INBOX_EXT = IMPORT_EXTENSIONS.map((e) => `.${e}`)

export function initInbox(): void {
  try {
    mkdirSync(inboxDir(), { recursive: true })
  } catch {
    // 보기만 하기·드라이브 오류여도 프로그램은 계속
  }
}

export async function listInbox(): Promise<InboxFile[]> {
  if (!existsSync(inboxDir())) return []
  const names = await readdir(inboxDir())
  const files: InboxFile[] = []
  for (const name of names) {
    // 지원하는 파일만, 다운로드 중인 임시 파일(~$, .tmp)은 빼기
    if (!INBOX_EXT.includes(extname(name).toLowerCase())) continue
    if (name.startsWith('~$') || name.startsWith('.')) continue
    try {
      const info = await stat(join(inboxDir(), name))
      if (!info.isFile()) continue
      files.push({ name, size: info.size, modifiedAt: info.mtime.toISOString() })
    } catch {
      // 받는 중이라 아직 못 읽는 파일은 다음에
    }
  }
  return files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)) // 최신이 위
}

// 받은 자료함 파일 하나를 자료실에 넣고 → '넣은 자료' 폴더로 옮기기
export async function importInbox(
  name: string,
  category: LibraryCategory,
  source: HymnSource,
  onProgress: (done: number, total: number, title: string) => void
): Promise<ImportResult> {
  assertWritable()
  // 화면에서 온 이름은 파일 이름만 허락 (다른 폴더 접근 방지)
  const safe = basename(String(name ?? ''))
  if (!safe || safe !== name) throw new Error('파일 이름이 올바르지 않아요')
  const file = join(inboxDir(), safe)
  if (!existsSync(file)) throw new Error('파일을 찾지 못했어요 (아직 받는 중일 수 있어요)')

  const result = await importFiles([file], category, source, onProgress)
  if (result.imported.length > 0) {
    await mkdir(doneDir(), { recursive: true })
    const target = join(doneDir(), `${Date.now()}-${safe}`)
    try {
      await rename(file, target)
    } catch {
      renameSync(file, target) // 드라이브가 잠깐 잡고 있으면 한 번 더
    }
  }
  return result
}

// 받은 자료함 폴더 고르기 (취소하면 null)
export async function chooseInboxFolder(): Promise<ShareStatus | null> {
  const pick = await dialog.showOpenDialog({
    title: '받은 자료함 폴더 고르기 (예: 구글 드라이브 안의 폴더)',
    properties: ['openDirectory', 'createDirectory']
  })
  if (pick.canceled || !pick.filePaths[0]) return null
  setInboxFolder(pick.filePaths[0])
  return shareStatus()
}

// 받은 자료함을 기본 위치(자료 폴더 안)로 되돌리기
export function resetInboxFolder(): ShareStatus {
  setInboxFolder(null)
  initInbox()
  return shareStatus()
}

export function openInbox(): void {
  initInbox()
  shell.openPath(inboxDir())
}
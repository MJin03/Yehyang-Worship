import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'

// ---------- 자료 폴더 위치 ----------
// 이 컴퓨터 폴더: C:\Users\이름\AppData\Roaming\church-presenter
//   → 화면 설정, 자동 저장, 공유 설정(location.json)처럼 '컴퓨터마다 다른 것'
// 자료 폴더: 공유를 켜면 구글 드라이브 폴더, 끄면 이 컴퓨터 폴더와 같음
//   → 자료실 · 예배 순서 · 템플릿 · 배경 이미지처럼 '두 컴퓨터가 같이 쓰는 것'

type Location = {
  sharedDir?: string // 공유 폴더 (없으면 공유 안 함)
  computerName?: string // 이 컴퓨터 이름
  inboxDir?: string // 받은 자료함 폴더 (없으면 자료 폴더 안 '받은 자료함')
}

let location: Location = {}
let readOnly = false // 보기만 하기 모드
let useLocalThisTime = false // 공유 폴더를 못 찾아서 이번만 이 컴퓨터 자료로

export const localDir = (): string => app.getPath('userData')
const locationFile = (): string => join(localDir(), 'location.json')

export function loadLocation(): void {
  try {
    if (existsSync(locationFile())) {
      const raw = JSON.parse(readFileSync(locationFile(), 'utf-8')) as Location
      location = {
        sharedDir: typeof raw.sharedDir === 'string' && raw.sharedDir ? raw.sharedDir : undefined,
        computerName: typeof raw.computerName === 'string' ? raw.computerName : undefined,
        inboxDir: typeof raw.inboxDir === 'string' && raw.inboxDir ? raw.inboxDir : undefined
      }
    }
  } catch {
    location = {} // 망가졌으면 공유 안 함으로
  }
}

function saveLocation(): void {
  const temp = `${locationFile()}.tmp`
  writeFileSync(temp, JSON.stringify(location, null, 2))
  renameSync(temp, locationFile())
}

// 지금 자료를 읽고 쓰는 폴더
export function dataDir(): string {
  if (location.sharedDir && !useLocalThisTime) return location.sharedDir
  return localDir()
}

export const sharedDir = (): string | null => location.sharedDir ?? null
export const isShared = (): boolean => !!location.sharedDir && !useLocalThisTime
export const isUsingLocalFallback = (): boolean => !!location.sharedDir && useLocalThisTime

export function setSharedDir(dir: string | null): void {
  location = { ...location, sharedDir: dir ?? undefined }
  saveLocation()
}

export function openLocalThisTime(): void {
  useLocalThisTime = true
}

// 받은 자료함 폴더: 직접 고른 폴더(예: 구글 드라이브) / 없으면 null
export const inboxFolder = (): string | null => location.inboxDir ?? null

export function setInboxFolder(dir: string | null): void {
  location = { ...location, inboxDir: dir ?? undefined }
  saveLocation()
}

// 컴퓨터 이름: 직접 정한 이름이 없으면 윈도우 컴퓨터 이름
export const computerName = (): string => location.computerName?.trim() || hostname()

export function setComputerName(name: string): void {
  const clean = String(name ?? '')
    .trim()
    .slice(0, 30)
  location = { ...location, computerName: clean || undefined }
  saveLocation()
}

// ---------- 보기만 하기 모드 ----------

export const isReadOnly = (): boolean => readOnly

export function setReadOnly(on: boolean): void {
  readOnly = on
}

// 저장하는 기능 맨 앞에서 부르기: 보기만 하기 모드면 멈추고 안내
export function assertWritable(): void {
  if (readOnly) throw new Error('보기만 하기 모드라 저장할 수 없어요 (다른 컴퓨터에서 켜져 있어요)')
}
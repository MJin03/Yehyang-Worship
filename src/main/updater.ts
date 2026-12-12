import type { BrowserWindow } from 'electron'
import { is } from '@electron-toolkit/utils'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'

// GitHub Releases에 올린 새 버전을 확인 → 몰래 받아두기 → 다음에 켤 때(또는 '다시 시작'을 누르면) 설치
// 예배 중에 갑자기 꺼지지 않도록, 절대 마음대로 다시 시작하지 않아요.

let status: UpdateStatus = { state: 'idle' }
let getWindow: () => BrowserWindow | null = () => null

// 지금 상태를 기억하고 조작 창에 알리기
function send(next: UpdateStatus): void {
  status = next
  const win = getWindow()
  if (win && !win.isDestroyed()) win.webContents.send('update-status', status)
}

export function initUpdater(windowGetter: () => BrowserWindow | null): void {
  getWindow = windowGetter

  // 개발 모드(npm run dev)에서는 확인하지 않기
  if (is.dev) return

  autoUpdater.autoDownload = true // 새 버전이 있으면 바로 받기
  autoUpdater.autoInstallOnAppQuit = true // 프로그램을 끌 때 받아둔 새 버전 설치

  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }))
  autoUpdater.on('update-not-available', () => send({ state: 'none' }))
  autoUpdater.on('update-available', (info) =>
    send({ state: 'downloading', version: info.version, percent: 0 })
  )
  autoUpdater.on('download-progress', (p) =>
    send({ state: 'downloading', version: status.version, percent: Math.round(p.percent) })
  )
  autoUpdater.on('update-downloaded', (info) => send({ state: 'ready', version: info.version }))
  autoUpdater.on('error', (err) => send({ state: 'error', message: String(err?.message ?? err) }))

  // 켜고 5초 뒤에 한 번 확인 (화면이 다 뜬 다음)
  setTimeout(checkForUpdates, 5000)
}

export function checkForUpdates(): void {
  if (is.dev) {
    send({ state: 'error', message: '개발 모드에서는 업데이트를 확인하지 않아요' })
    return
  }
  // 받는 중이거나 이미 받아뒀으면 다시 확인하지 않기
  if (status.state === 'downloading' || status.state === 'ready') return
  autoUpdater
    .checkForUpdates()
    .catch((err) => send({ state: 'error', message: String(err?.message ?? err) }))
}

export function getUpdateStatus(): UpdateStatus {
  return status
}

// '다시 시작' 버튼: 프로그램을 끄고 → 조용히 설치 → 다시 켜기
export function installUpdate(): void {
  if (status.state !== 'ready') return
  autoUpdater.quitAndInstall(true, true)
}
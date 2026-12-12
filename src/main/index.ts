import { app, shell, BrowserWindow, ipcMain, screen, dialog, protocol } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { loadBible, getVerses, getBibleStructure } from './bible'
import {
  loadLibrary,
  listLibrary,
  importFiles,
  registerLibraryProtocol,
  removeEntry,
  removeEntries,
  pickBackground,
  saveCustomEntry,
  setFavorite,
  renameEntry,
  IMPORT_EXTENSIONS
} from './library'
import {
  initServices,
  autosave,
  loadAutosave,
  saveService,
  listServices,
  loadService,
  deleteService
} from './services'
import { loadDisplay, getDisplay, setDisplay } from './settings'
import { loadTemplates, listTemplates, saveTemplate, deleteTemplate } from './templates'
import { initUpdater, checkForUpdates, getUpdateStatus, installUpdate } from './updater'
import { loadLocation } from './paths'
import {
  checkSharedFolder,
  checkOtherComputer,
  startHeartbeat,
  stopHeartbeat,
  shareStatus,
  chooseSharedFolder,
  stopSharing,
  renameComputer,
  reloadData,
  initInbox,
  listInbox,
  importInbox,
  openInbox,
  chooseInboxFolder,
  resetInboxFolder
} from './share'
import type {
  CustomSlide,
  DisplaySettings,
  HymnSource,
  LibraryCategory,
  ServiceFile,
  ServiceItem,
  Slide,
  TvStatus
} from '../shared/types'

// 개발 중이든 설치본이든 같은 데이터 폴더 쓰기: %APPDATA%\church-presenter
app.setPath('userData', join(app.getPath('appData'), 'church-presenter'))

// library:// 주소를 '안전한 정식 주소'로 등록 (반드시 app 준비 전에!)
protocol.registerSchemesAsPrivileged([
  { scheme: 'library', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

// 창에 React 화면 불러오기 ('' = 조작 화면, 'output' = 송출 화면)
function loadRenderer(win: BrowserWindow, hash = ''): void {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#${hash}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), { hash })
  }
}

let mainWindow: BrowserWindow | null = null // 조작 창
let outputWindow: BrowserWindow | null = null // 송출 창
let lastSlide: Slide | null = null // 마지막으로 송출한 화면 (송출 창을 다시 열 때 복원용)

// 창이 '있고' + '아직 살아 있는지' (닫혀서 부서진 창은 만지면 안 됨)
const isAlive = (win: BrowserWindow | null): win is BrowserWindow => !!win && !win.isDestroyed()

// ---------- TV(외부 모니터) ----------

// 기본 모니터(노트북)가 아닌 첫 번째 화면 = TV
function findTv(): Electron.Display | undefined {
  const primary = screen.getPrimaryDisplay()
  return screen.getAllDisplays().find((d) => d.id !== primary.id)
}

function tvStatus(): TvStatus {
  const tv = findTv()
  return {
    connected: !!tv,
    // size는 화면 배율이 적용된 크기라, 배율(scaleFactor)을 곱해야 실제 해상도
    width: tv ? Math.round(tv.size.width * tv.scaleFactor) : 0,
    height: tv ? Math.round(tv.size.height * tv.scaleFactor) : 0,
    outputOpen: isAlive(outputWindow)
  }
}

// 조작 창에 지금 TV 상태 알리기 (창이 살아 있을 때만)
function sendTvStatus(): void {
  if (isAlive(mainWindow)) {
    mainWindow.webContents.send('tv-status', tvStatus())
  }
}

// 송출 창을 알맞은 자리로: TV가 있으면 TV에 전체화면, 없으면 노트북에 작은 창
function placeOutputWindow(): void {
  if (isAlive(outputWindow)) {
    const tv = findTv()
    outputWindow.setFullScreen(false) // 옮기기 전에 전체화면부터 풀기
    if (tv) {
      outputWindow.setBounds(tv.bounds)
      outputWindow.setFullScreen(true)
    } else {
      const area = screen.getPrimaryDisplay().workArea
      outputWindow.setBounds({ x: area.x + 40, y: area.y + 40, width: 960, height: 540 })
    }
  }
  sendTvStatus()
}

function createOutputWindow(): void {
  const win = new BrowserWindow({
    width: 960,
    height: 540,
    show: false, // 자리 잡은 뒤에 보여주기
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    title: '송출 화면',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  outputWindow = win

  loadRenderer(win, 'output')

  win.once('ready-to-show', () => {
    placeOutputWindow()
    if (isAlive(win)) win.show()
  })

  win.on('closed', () => {
    // 지금 닫힌 창이 '현재 송출 창'일 때만 비우기 (새로 연 창을 잘못 지우지 않게)
    if (outputWindow === win) outputWindow = null
    sendTvStatus() // "송출 창 닫힘"을 조작 창에 알리기
  })
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1200,
    minHeight: 760,
    backgroundColor: '#F3F4F7',
    show: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })
  mainWindow = win

  win.on('ready-to-show', () => {
    win.show()
  })

  win.on('closed', () => {
    mainWindow = null // 부서진 창을 더 이상 가리키지 않게
    app.quit() // 조작 창을 닫으면 프로그램 종료
  })

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  loadRenderer(win)
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('org.yehyangchurch.worship')

  // ---- 자료 폴더 정하기 (공유 폴더가 있는지 · 다른 컴퓨터에서 쓰는 중인지) ----
  loadLocation()
  if (!(await checkSharedFolder()) || !(await checkOtherComputer())) {
    app.quit()
    return
  }
  startHeartbeat()

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // ---- 데이터 준비 ----
  loadBible()
  loadLibrary()
  registerLibraryProtocol()
  initServices()
  loadDisplay()
  loadTemplates()
  initInbox()

  // ---- 송출 ----
  ipcMain.on('show-slide', (_event, slide: Slide | null) => {
    lastSlide = slide // 기억해두기
    if (isAlive(outputWindow)) outputWindow.webContents.send('slide', slide)
  })
  // 송출 창이 켜질 때 "지금 뭐 띄워야 해?"
  ipcMain.handle('slide-get', () => lastSlide)

  // ---- 화면 설정 ----
  ipcMain.handle('display-get', () => getDisplay())
  ipcMain.on('display-set', (_event, next: DisplaySettings) => {
    const saved = setDisplay(next) // 검사 + 저장
    if (isAlive(outputWindow)) outputWindow.webContents.send('display', saved) // 송출 창에 바로 알리기
  })

  // ---- TV 연결 상태 ----
  ipcMain.handle('tv-status-get', () => tvStatus())
  // 상태 표시를 눌렀을 때: 송출 창이 닫혔으면 다시 열고, 아니면 TV 다시 찾기
  ipcMain.handle('tv-refresh', () => {
    if (!isAlive(outputWindow)) createOutputWindow()
    else placeOutputWindow()
    return tvStatus()
  })

  // ---- 성경 ----
  ipcMain.handle('get-verses', (_event, query: string) => getVerses(query))
  ipcMain.handle('bible-structure', () => getBibleStructure())

  // ---- 자료실 ----
  ipcMain.handle('library-remove-many', (_event, ids: string[]) => removeEntries(ids))
  ipcMain.handle(
    'library-save-custom',
    (_event, category: LibraryCategory, title: string, slides: CustomSlide[]) =>
      saveCustomEntry(category, title, slides)
  )
  ipcMain.handle('background-pick', () => pickBackground())
  ipcMain.handle('library-list', () => listLibrary())
  ipcMain.handle('library-remove', (_event, id: string) => removeEntry(id))
  ipcMain.handle('library-rename', (_event, id: string, title: string) =>
    renameEntry(String(id), String(title ?? ''))
  )
  ipcMain.handle('library-favorite', (_event, id: string, on: boolean) =>
    setFavorite(String(id), on === true)
  )
  // 받은 자료함
  ipcMain.handle('inbox-list', () => listInbox())
  ipcMain.on('inbox-open', () => openInbox())
  ipcMain.handle('inbox-choose', () => chooseInboxFolder())
  ipcMain.handle('inbox-reset', () => resetInboxFolder())
  ipcMain.handle(
    'inbox-import',
    (event, name: string, category: LibraryCategory, source: HymnSource) =>
      importInbox(
        String(name),
        category,
        source === 'book' ? 'book' : 'custom',
        (done, total, title) => {
          if (!event.sender.isDestroyed())
            event.sender.send('import-progress', { done, total, title })
        }
      )
  )
  ipcMain.handle('library-import', async (event, category: LibraryCategory, source: HymnSource) => {
    const pick = await dialog.showOpenDialog({
      title: '자료실에 올릴 파일 선택 (PPT · PDF · 사진, 여러 개 가능)',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PPT · PDF · 사진', extensions: IMPORT_EXTENSIONS }]
    })
    if (pick.canceled) return { imported: [], failed: [] }

    // 화면에서 온 값은 검사해서 사용 ('book' 아니면 전부 'custom')
    const safeSource: HymnSource = source === 'book' ? 'book' : 'custom'
    return importFiles(pick.filePaths, category, safeSource, (done, total, title) => {
      if (!event.sender.isDestroyed()) event.sender.send('import-progress', { done, total, title })
    })
  })

  // ---- 예배 순서 저장 ----
  ipcMain.on('service-autosave', (_event, data: ServiceFile) => autosave(data))
  ipcMain.handle('service-load-autosave', () => loadAutosave())
  ipcMain.handle('service-save', (_event, data: ServiceFile) => saveService(data))
  ipcMain.handle('service-list', () => listServices())
  ipcMain.handle('service-load', (_event, date: string) => loadService(date))
  ipcMain.handle('service-delete', (_event, date: string) => deleteService(date))

  // ---- 예배 순서 템플릿 ----
  ipcMain.handle('template-list', () => listTemplates())
  ipcMain.handle('template-save', (_event, name: string, items: ServiceItem[]) =>
    saveTemplate(name, items)
  )
  ipcMain.handle('template-delete', (_event, name: string) => deleteTemplate(String(name)))

  // ---- 자료 공유 (구글 드라이브) ----
  ipcMain.handle('share-status', () => shareStatus())
  ipcMain.handle('share-choose', () => chooseSharedFolder())
  ipcMain.handle('share-stop', () => stopSharing())
  ipcMain.handle('share-rename', (_event, name: string) => renameComputer(String(name ?? '')))
  ipcMain.handle('share-reload', () => reloadData())

  // ---- 버전 · 자동 업데이트 ----
  ipcMain.handle('app-version', () => app.getVersion())
  ipcMain.handle('update-status-get', () => getUpdateStatus())
  ipcMain.on('update-check', () => checkForUpdates())
  ipcMain.on('update-install', () => installUpdate())

  createWindow()
  createOutputWindow()
  initUpdater(() => mainWindow) // 새 버전 확인 (설치본에서만)

  // ---- 모니터 변화 감지 ----
  screen.on('display-added', placeOutputWindow) // TV를 꽂으면 → 송출 창을 TV로
  screen.on('display-removed', placeOutputWindow) // TV를 빼면 → 노트북으로
  screen.on('display-metrics-changed', sendTvStatus) // 해상도가 바뀌면 → 표시만 갱신

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// 끌 때: 공유 폴더의 '사용 중' 표시 지우기
app.on('before-quit', () => stopHeartbeat())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
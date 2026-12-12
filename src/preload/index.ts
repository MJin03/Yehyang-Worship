import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type {
  BibleBookInfo,
  DisplaySettings,
  ImportProgress,
  ImportResult,
  LibraryCategory,
  LibraryEntry,
  ServiceFile,
  ServiceYear,
  Slide,
  TvStatus,
  VerseResult,
  HymnSource,
  CustomSlide,
  ServiceItem,
  ServiceTemplate,
  UpdateStatus,
  ShareStatus,
  InboxFile
} from '../shared/types'

const api = {
  // ---- 송출 ----
  showSlide: (slide: Slide | null): void => ipcRenderer.send('show-slide', slide),
  getCurrentSlide: (): Promise<Slide | null> => ipcRenderer.invoke('slide-get'),
  onSlide: (callback: (slide: Slide | null) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, slide: Slide | null): void =>
      callback(slide)
    ipcRenderer.on('slide', listener)
    return () => ipcRenderer.removeListener('slide', listener)
  },

  // ---- 화면 설정 ----
  getDisplay: (): Promise<DisplaySettings> => ipcRenderer.invoke('display-get'),
  setDisplay: (settings: DisplaySettings): void => ipcRenderer.send('display-set', settings),
  onDisplay: (callback: (settings: DisplaySettings) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, s: DisplaySettings): void => callback(s)
    ipcRenderer.on('display', listener)
    return () => ipcRenderer.removeListener('display', listener)
  },

  // ---- TV 연결 상태 ----
  getTvStatus: (): Promise<TvStatus> => ipcRenderer.invoke('tv-status-get'),
  refreshTv: (): Promise<TvStatus> => ipcRenderer.invoke('tv-refresh'),
  onTvStatus: (callback: (status: TvStatus) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, s: TvStatus): void => callback(s)
    ipcRenderer.on('tv-status', listener)
    return () => ipcRenderer.removeListener('tv-status', listener)
  },

  // ---- 성경 ----
  getVerses: (query: string): Promise<VerseResult> => ipcRenderer.invoke('get-verses', query),
  getBibleStructure: (): Promise<BibleBookInfo[]> => ipcRenderer.invoke('bible-structure'),

  // ---- 자료실 ----
  removeLibraryMany: (ids: string[]): Promise<void> =>
    ipcRenderer.invoke('library-remove-many', ids),
  saveCustomToLibrary: (
    category: LibraryCategory,
    title: string,
    slides: CustomSlide[]
  ): Promise<LibraryEntry> => ipcRenderer.invoke('library-save-custom', category, title, slides),
  pickBackground: (): Promise<string | null> => ipcRenderer.invoke('background-pick'),
  listLibrary: (): Promise<LibraryEntry[]> => ipcRenderer.invoke('library-list'),
  removeLibrary: (id: string): Promise<void> => ipcRenderer.invoke('library-remove', id),
  renameLibrary: (id: string, title: string): Promise<LibraryEntry[]> =>
    ipcRenderer.invoke('library-rename', id, title),
  setFavorite: (id: string, on: boolean): Promise<LibraryEntry[]> =>
    ipcRenderer.invoke('library-favorite', id, on),
  importLibrary: (
    category: LibraryCategory,
    source: HymnSource = 'custom'
  ): Promise<ImportResult> => ipcRenderer.invoke('library-import', category, source),
  onImportProgress: (callback: (p: ImportProgress) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, p: ImportProgress): void => callback(p)
    ipcRenderer.on('import-progress', listener)
    return () => ipcRenderer.removeListener('import-progress', listener)
  },

  // ---- 예배 순서 저장 ----
  autosaveService: (data: ServiceFile): void => ipcRenderer.send('service-autosave', data),
  loadAutosave: (): Promise<ServiceFile | null> => ipcRenderer.invoke('service-load-autosave'),
  saveService: (data: ServiceFile): Promise<string | null> =>
    ipcRenderer.invoke('service-save', data),
  listServices: (): Promise<ServiceYear[]> => ipcRenderer.invoke('service-list'),
  loadService: (date: string): Promise<ServiceFile> => ipcRenderer.invoke('service-load', date),
  deleteService: (date: string): Promise<void> => ipcRenderer.invoke('service-delete', date),

  // ---- 예배 순서 템플릿 ----
  listTemplates: (): Promise<ServiceTemplate[]> => ipcRenderer.invoke('template-list'),
  saveTemplate: (name: string, items: ServiceItem[]): Promise<ServiceTemplate[] | null> =>
    ipcRenderer.invoke('template-save', name, items),
  deleteTemplate: (name: string): Promise<ServiceTemplate[]> =>
    ipcRenderer.invoke('template-delete', name),

  // ---- 받은 자료함 ----
  listInbox: (): Promise<InboxFile[]> => ipcRenderer.invoke('inbox-list'),
  openInbox: (): void => ipcRenderer.send('inbox-open'),
  chooseInboxFolder: (): Promise<ShareStatus | null> => ipcRenderer.invoke('inbox-choose'),
  resetInboxFolder: (): Promise<ShareStatus> => ipcRenderer.invoke('inbox-reset'),
  importInbox: (
    name: string,
    category: LibraryCategory,
    source: HymnSource
  ): Promise<ImportResult> => ipcRenderer.invoke('inbox-import', name, category, source),

  // ---- 자료 공유 (구글 드라이브) ----
  getShareStatus: (): Promise<ShareStatus> => ipcRenderer.invoke('share-status'),
  chooseSharedFolder: (): Promise<boolean> => ipcRenderer.invoke('share-choose'),
  stopSharing: (): Promise<boolean> => ipcRenderer.invoke('share-stop'),
  renameComputer: (name: string): Promise<ShareStatus> => ipcRenderer.invoke('share-rename', name),
  reloadData: (): Promise<ShareStatus> => ipcRenderer.invoke('share-reload'),

  // ---- 버전 · 자동 업데이트 ----
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app-version'),
  getUpdateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('update-status-get'),
  checkForUpdates: (): void => ipcRenderer.send('update-check'),
  installUpdate: (): void => ipcRenderer.send('update-install'),
  onUpdateStatus: (callback: (status: UpdateStatus) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, s: UpdateStatus): void => callback(s)
    ipcRenderer.on('update-status', listener)
    return () => ipcRenderer.removeListener('update-status', listener)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (보안 격리가 꺼진 경우를 위한 예비 코드)
  window.electron = electronAPI
  // @ts-ignore
  window.api = api
}
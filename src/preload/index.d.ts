import { ElectronAPI } from '@electron-toolkit/preload'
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

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      // 송출
      showSlide: (slide: Slide | null) => void
      getCurrentSlide: () => Promise<Slide | null>
      onSlide: (callback: (slide: Slide | null) => void) => () => void
      // 화면 설정
      getDisplay: () => Promise<DisplaySettings>
      setDisplay: (settings: DisplaySettings) => void
      onDisplay: (callback: (settings: DisplaySettings) => void) => () => void
      // TV 연결 상태
      getTvStatus: () => Promise<TvStatus>
      refreshTv: () => Promise<TvStatus>
      onTvStatus: (callback: (status: TvStatus) => void) => () => void
      // 성경
      getVerses: (query: string) => Promise<VerseResult>
      getBibleStructure: () => Promise<BibleBookInfo[]>
      // 자료실
      listLibrary: () => Promise<LibraryEntry[]>
      removeLibrary: (id: string) => Promise<void>
      renameLibrary: (id: string, title: string) => Promise<LibraryEntry[]>
      setFavorite: (id: string, on: boolean) => Promise<LibraryEntry[]>
      importLibrary: (category: LibraryCategory, source?: HymnSource) => Promise<ImportResult>
      onImportProgress: (callback: (p: ImportProgress) => void) => () => void
      // 예배 순서 저장
      autosaveService: (data: ServiceFile) => void
      loadAutosave: () => Promise<ServiceFile | null>
      saveService: (data: ServiceFile) => Promise<string | null>
      listServices: () => Promise<ServiceYear[]>
      loadService: (date: string) => Promise<ServiceFile>
      deleteService: (date: string) => Promise<void>

      pickBackground: () => Promise<string | null>

      removeLibraryMany: (ids: string[]) => Promise<void>
      saveCustomToLibrary: (
        category: LibraryCategory,
        title: string,
        slides: CustomSlide[]
      ) => Promise<LibraryEntry>

      // 예배 순서 템플릿
      listTemplates: () => Promise<ServiceTemplate[]>
      saveTemplate: (name: string, items: ServiceItem[]) => Promise<ServiceTemplate[] | null>
      deleteTemplate: (name: string) => Promise<ServiceTemplate[]>

      // 받은 자료함
      listInbox: () => Promise<InboxFile[]>
      openInbox: () => void
      chooseInboxFolder: () => Promise<ShareStatus | null>
      resetInboxFolder: () => Promise<ShareStatus>
      importInbox: (
        name: string,
        category: LibraryCategory,
        source: HymnSource
      ) => Promise<ImportResult>

      // 자료 공유 (구글 드라이브)
      getShareStatus: () => Promise<ShareStatus>
      chooseSharedFolder: () => Promise<boolean>
      stopSharing: () => Promise<boolean>
      renameComputer: (name: string) => Promise<ShareStatus>
      reloadData: () => Promise<ShareStatus>

      // 버전 · 자동 업데이트
      getAppVersion: () => Promise<string>
      getUpdateStatus: () => Promise<UpdateStatus>
      checkForUpdates: () => void
      installUpdate: () => void
      onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void
    }
  }
}
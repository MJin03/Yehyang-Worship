import { useEffect, useRef, useState } from 'react'
import type {
  CustomSlide,
  DisplaySettings,
  LibraryEntry,
  ServiceFile,
  ServiceItem,
  ServiceTemplate,
  ShareStatus,
  Slide,
  SplitSlide,
  TextSlide,
  TvStatus
} from '../../shared/types'
import { defaultServiceName, todayISO, toDotted } from '../../shared/dates'
import { DEFAULT_DISPLAY } from '../../shared/display'
import { pairSplit, verseTitle } from './split'
import OrderList from './components/OrderList'
import LibraryModal from './components/LibraryModal'
import PageStrip from './components/PageStrip'
import ServiceBar from './components/ServiceBar'
import ServiceBrowser from './components/ServiceBrowser'
import SlideCanvas from './components/SlideCanvas'
import QuickBible from './components/QuickBible'
import SplitBuilder from './components/SplitBuilder'
import DisplaySettingsModal from './components/DisplaySettingsModal'
import TvBadge from './components/TvBadge'
import SlideEditor, { type EditorKind } from './components/SlideEditor'
import TemplateModal from './components/TemplateModal'
import UpdateBadge from './components/UpdateBadge'

type Theme = 'light' | 'dark'

const newId = (): string => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const loadTheme = (): Theme => {
  try {
    return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

// 직접 만든 슬라이드로 된 항목인지
const isCustomItem = (item: ServiceItem | undefined): boolean => item?.slides[0]?.kind === 'custom'

function App(): React.JSX.Element {
  // ---- 화면 테마 ----
  const [theme, setTheme] = useState<Theme>(loadTheme)

  // ---- 예배 정보 ----
  const [serviceName, setServiceName] = useState(defaultServiceName(todayISO()))
  const [serviceDate, setServiceDate] = useState(todayISO())
  const [restored, setRestored] = useState(false)
  const [saveStatus, setSaveStatus] = useState('')

  // ---- 열려 있는 창 ----
  const [browserOpen, setBrowserOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false) // 템플릿 창
  const [editorOpen, setEditorOpen] = useState(false) // 슬라이드 만들기 창
  const [editing, setEditing] = useState<ServiceItem | null>(null) // 편집 중인 항목 (새로 만들면 null)

  // ---- 화면 설정 · TV ----
  const [display, setDisplay] = useState<DisplaySettings>(DEFAULT_DISPLAY)
  const [tv, setTv] = useState<TvStatus | null>(null)
  const [share, setShare] = useState<ShareStatus | null>(null) // 자료 공유 상태 (보기만 하기 모드 표시용)

  // ---- 순서 · 송출 ----
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<ServiceItem[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [started, setStarted] = useState(false)
  const [error, setError] = useState('')
  const [live, setLive] = useState<Slide | null>(null)
  const [liveItemId, setLiveItemId] = useState<string | null>(null)
  const [liveIndex, setLiveIndex] = useState(0)
  const [blackout, setBlackout] = useState(false)
  const [jump, setJump] = useState('')
  const jumpTimer = useRef<number | null>(null)

  const activeItem = items.find((it) => it.id === activeId)
  const liveItem = items.find((it) => it.id === liveItemId)
  const slides = activeItem ? activeItem.slides : []
  const modalOpen = browserOpen || libraryOpen || settingsOpen || editorOpen || templateOpen

  // ---------- 테마 · 화면 설정 · TV ----------

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // 저장이 안 돼도 화면 테마는 바뀌어 있으니 넘어감
    }
  }, [theme])

  useEffect(() => {
    window.api.getDisplay().then(setDisplay)
    window.api.getShareStatus().then(setShare)
  }, [])

  const updateDisplay = (next: DisplaySettings): void => {
    setDisplay(next)
    window.api.setDisplay(next)
  }

  useEffect(() => {
    window.api.getTvStatus().then(setTv)
    return window.api.onTvStatus(setTv)
  }, [])

  const refreshTv = async (): Promise<void> => setTv(await window.api.refreshTv())

  // ---------- 저장 · 불러오기 ----------

  const currentService = (): ServiceFile => ({
    version: 1,
    name: serviceName,
    date: serviceDate,
    items
  })

  useEffect(() => {
    window.api
      .loadAutosave()
      .then((data) => {
        if (data) {
          setItems(data.items)
          setServiceName(data.name)
          setServiceDate(data.date)
          setSaveStatus('지난번 작업을 불러왔어요')
        }
      })
      .finally(() => setRestored(true))
  }, [])

  useEffect(() => {
    if (!restored) return
    window.api.autosaveService({ version: 1, name: serviceName, date: serviceDate, items })
  }, [items, serviceName, serviceDate, restored])

  const applyService = (data: ServiceFile): void => {
    setItems(data.items)
    setServiceName(data.name)
    setServiceDate(data.date)
    setActiveId(null)
    setIndex(0)
    setStarted(false)
    setLiveItemId(null)
  }

  const newService = (): void => {
    if (items.length > 0 && !window.confirm('지금 순서를 비우고 새 예배를 시작할까요?')) return
    const today = todayISO()
    applyService({ version: 1, name: defaultServiceName(today), date: today, items: [] })
    setSaveStatus('새 예배를 시작했어요')
  }

  const changeDate = (date: string): void => {
    if (serviceName === defaultServiceName(serviceDate)) setServiceName(defaultServiceName(date))
    setServiceDate(date)
  }

  const saveService = async (): Promise<void> => {
    try {
      const path = await window.api.saveService(currentService())
      if (path) setSaveStatus(`${toDotted(serviceDate)} 예배로 저장했어요`)
    } catch (e) {
      setSaveStatus(`저장 실패: ${String(e)}`)
    }
  }

  const pickService = async (date: string): Promise<void> => {
    try {
      const data = await window.api.loadService(date)
      applyService(data)
      setBrowserOpen(false)
      setSaveStatus(`${toDotted(data.date)} 예배를 불러왔어요`)
    } catch (e) {
      setSaveStatus(`불러오기 실패: ${String(e)}`)
    }
  }

  // 템플릿 불러오기: 순서만 가져오고 날짜는 그대로 (항목 id는 새로 만들기)
  const applyTemplate = (template: ServiceTemplate): void => {
    if (
      items.length > 0 &&
      !window.confirm(`지금 순서를 비우고 '${template.name}' 템플릿을 불러올까요?`)
    )
      return
    applyService({
      version: 1,
      name: template.name,
      date: serviceDate,
      items: template.items.map((it) => ({ ...it, id: newId() }))
    })
    setTemplateOpen(false)
    setSaveStatus(`'${template.name}' 템플릿을 불러왔어요 · 본문·찬송을 바꿔 쓰세요`)
  }

  // ---------- 송출 ----------

  const clearJump = (): void => {
    if (jumpTimer.current) window.clearTimeout(jumpTimer.current)
    jumpTimer.current = null
    setJump('')
  }

  const showFrom = (item: ServiceItem, i: number): void => {
    const slide = item.slides[i]
    if (!slide) return
    setActiveId(item.id)
    setIndex(i)
    setStarted(true)
    setLive(slide)
    setLiveItemId(item.id)
    setLiveIndex(i)
    setBlackout(false)
    window.api.showSlide(slide)
  }

  const show = (i: number): void => {
    if (activeItem) showFrom(activeItem, i)
  }

  const next = (): void => show(started ? Math.min(index + 1, slides.length - 1) : index)
  const prev = (): void => show(started ? Math.max(index - 1, 0) : index)

  const pressDigit = (digit: string): void => {
    const buffer = (jump + digit).slice(0, 3)
    const n = Number(buffer)
    if (jumpTimer.current) window.clearTimeout(jumpTimer.current)

    const go = (): void => {
      clearJump()
      if (n >= 1 && n <= slides.length) show(n - 1)
    }

    const canGrow = Number(buffer + '0') <= slides.length
    if (!canGrow) {
      go()
      return
    }
    setJump(buffer)
    jumpTimer.current = window.setTimeout(go, 700)
  }

  const toggleBlackout = (): void => {
    if (blackout) {
      setBlackout(false)
      window.api.showSlide(live)
    } else {
      setBlackout(true)
      window.api.showSlide(null)
    }
  }

  // ---------- 순서 편집 ----------

  // 순서 항목 고르기 = 바로 송출 (송출 중이던 항목으로 돌아오면 보던 장부터)
  const selectAndShow = (id: string): void => {
    const item = items.find((it) => it.id === id)
    if (!item) return
    clearJump()
    showFrom(item, id === liveItemId ? liveIndex : 0)
  }

  // 추가 = 예배 순서 맨 끝에 붙이고 첫 장을 바로 TV로
  const appendItem = (item: ServiceItem): void => {
    setItems((prev) => [...prev, item])
    clearJump()
    showFrom(item, 0)
  }

  // 여러 항목을 한 번에 추가 (PPT를 한 장씩 따로 올릴 때) + 첫 항목을 바로 TV로
  const appendItems = (newItems: ServiceItem[]): void => {
    if (newItems.length === 0) return
    setItems((prev) => [...prev, ...newItems])
    clearJump()
    showFrom(newItems[0], 0)
  }

  // 추가만 (TV는 그대로) — 분할·슬라이드 만들기의 '예배 순서에 추가' 버튼용
  const addOnly = (item: ServiceItem): void => {
    setItems((prev) => [...prev, item])
    setActiveId(item.id)
    setIndex(0)
    setStarted(false)
    clearJump()
  }

  const addBible = async (): Promise<void> => {
    const parts = query
      .split('/')
      .map((p) => p.trim())
      .filter(Boolean)
    if (parts.length === 0) return
    if (parts.length > 2) {
      setError('분할은 두 구절까지만 돼요 (예: 창 19:24 / 마 10:15)')
      return
    }

    try {
      const results = await Promise.all(parts.map((p) => window.api.getVerses(p)))
      const lists: TextSlide[][] = []
      for (const result of results) {
        if (!result.ok) {
          setError(result.error)
          return
        }
        lists.push(result.slides)
      }

      if (lists.length === 1) {
        appendItem({ id: newId(), kind: 'bible', title: verseTitle(lists[0]), slides: lists[0] })
      } else {
        const title = `${verseTitle(lists[0])} / ${verseTitle(lists[1])}`
        appendItem({ id: newId(), kind: 'bible', title, slides: pairSplit(lists[0], lists[1]) })
      }
      setQuery('')
      setError('')
      ;(document.activeElement as HTMLElement | null)?.blur()
    } catch (e) {
      setError(`불러오기 실패: ${String(e)}`)
    }
  }

  // 자료실 항목 추가
  // - pages 없으면 전체, 있으면 고른 장만 (1부터, 고른 순서대로)
  // - PPT 분류: 한 장씩 따로 예배 순서에 올리기 ('페이지 3' + 작은 글씨로 파일 이름) → 사이사이에 다른 항목을 끼울 수 있게
  // - 그 외(찬송가·특송 등): 한 항목으로 (고른 장만이면 작은 글씨로 표시)
  const addLibrary = (entry: LibraryEntry, pages?: number[]): void => {
    const all = Array.from({ length: entry.pageCount }, (_, i) => i + 1)
    const list =
      pages && pages.length > 0 ? pages.filter((n) => n >= 1 && n <= entry.pageCount) : all

    // n번째 장 → 슬라이드 (직접 만든 슬라이드면 내용 그대로, 아니면 이미지 + 절 표시)
    const slideOf = (n: number): Slide => {
      const custom = entry.custom?.[n - 1]
      if (custom) return { ...custom, ref: `${entry.title} · ${n}` }
      const verse = entry.verses?.[n - 1]
      return {
        kind: 'image',
        ref: `${entry.title} · ${n}`,
        src: `library://page/${entry.id}/${n}`,
        label: verse ? `${verse}절` : undefined
      }
    }

    if (entry.category === 'ppt') {
      appendItems(
        list.map((n) => ({
          id: newId(),
          kind: 'ppt',
          title: `페이지 ${n}`,
          sub: entry.title,
          slides: [slideOf(n)]
        }))
      )
      return
    }

    const partial = list.length < entry.pageCount
    appendItem({
      id: newId(),
      kind: entry.category,
      title: entry.title,
      sub: partial ? `${list.join('·')}장만` : undefined,
      slides: list.map(slideOf)
    })
  }

  // 예배 순서 항목 이름 바꾸기 (그 예배 순서에만 적용 · 자료실 원본은 그대로)
  const renameItem = (id: string, title: string): void => {
    const clean = title.trim()
    if (!clean) return
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, title: clean } : it)))
  }

  const removeItem = (id: string): void => {
    setItems((prev) => prev.filter((it) => it.id !== id))
    if (id === activeId) setActiveId(null)
  }

  const reorderItem = (id: string, toIndex: number): void => {
    setItems((prev) => {
      const from = prev.findIndex((it) => it.id === id)
      if (from < 0) return prev
      const copy = [...prev]
      const [moved] = copy.splice(from, 1)
      const target = from < toIndex ? toIndex - 1 : toIndex
      copy.splice(target, 0, moved)
      return copy
    })
  }

  const selectSibling = (dir: -1 | 1): void => {
    if (items.length === 0) return
    const i = items.findIndex((it) => it.id === activeId)
    const j = i < 0 ? 0 : Math.min(Math.max(i + dir, 0), items.length - 1)
    selectAndShow(items[j].id)
  }

  const quickShow = async (abbr: string, chapter: number, verse: number): Promise<void> => {
    const title = `${abbr} ${chapter}장`
    let item = items.find((it) => it.kind === 'bible' && it.title === title)
    if (!item) {
      const result = await window.api.getVerses(`${abbr} ${chapter}`)
      if (!result.ok) {
        setError(result.error)
        return
      }
      const created: ServiceItem = { id: newId(), kind: 'bible', title, slides: result.slides }
      setItems((prev) => [...prev, created])
      item = created
    }
    showFrom(item, verse - 1)
  }

  const finishSplit = (title: string, splitSlides: SplitSlide[], goLive: boolean): void => {
    const item: ServiceItem = { id: newId(), kind: 'bible', title, slides: splitSlides }
    setSplitOpen(false)
    if (goLive) appendItem(item)
    else addOnly(item)
  }

  // ---------- 슬라이드 만들기 ----------

  // 새로 만들기 (item 없음) 또는 편집 (item 있음)
  const openEditor = (item: ServiceItem | null): void => {
    setEditing(item)
    setEditorOpen(true)
  }

  const finishEditor = (
    title: string,
    kind: EditorKind,
    customSlides: CustomSlide[],
    goLive: boolean
  ): void => {
    setEditorOpen(false)

    // 편집: 같은 자리에서 내용만 바꾸기
    if (editing) {
      const updated: ServiceItem = { ...editing, title, kind, slides: customSlides }
      setItems((prev) => prev.map((it) => (it.id === editing.id ? updated : it)))
      setEditing(null)
      if (goLive) showFrom(updated, 0)
      return
    }

    // 새로 만들기
    const item: ServiceItem = { id: newId(), kind, title, slides: customSlides }
    if (goLive) appendItem(item)
    else addOnly(item)
  }

  const editorInitial =
    editing && isCustomItem(editing)
      ? {
          title: editing.title,
          kind: editing.kind as EditorKind,
          slides: editing.slides.filter((s): s is CustomSlide => s.kind === 'custom')
        }
      : undefined

  // ---------- 키보드 ----------

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (modalOpen) return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.code === 'KeyB') {
        e.preventDefault()
        toggleBlackout()
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        selectSibling(-1)
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        selectSibling(1)
        return
      }

      if (slides.length === 0) return

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault()
        pressDigit(e.key)
        return
      }
      if (e.key === 'Escape') {
        clearJump()
        return
      }

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        prev()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        show(index)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modalOpen, slides, index, jump, next, prev, show, pressDigit, toggleBlackout, selectSibling])

  const upcoming = started ? slides[index + 1] : slides[index]

  let nextInfo = ''
  if (activeItem) {
    if (!started) nextInfo = '→ 또는 Space로 송출'
    else nextInfo = upcoming ? `${index + 2} / ${slides.length}` : '마지막'
  }

  return (
    <div className="app">
      {/* ========== 위쪽 바 ========== */}
      <header className="topbar panel">
        <div className="brand-wrap">
          <div className="brand">Yehyang Worship</div>
          <UpdateBadge />
        </div>
        {/* 공유 폴더: 다른 컴퓨터에서 켜져 있어서 '보기만 하기'로 열었을 때 */}
        {share?.readOnly && (
          <span
            className="readonly-badge"
            title="다른 컴퓨터에서 켜져 있어서 저장하지 않아요. 송출은 돼요."
          >
            보기만 하기 · 저장 안 됨
          </span>
        )}
        {share?.usingLocalFallback && (
          <span
            className="readonly-badge"
            title="공유 폴더를 찾지 못해서 이번만 이 컴퓨터 자료로 열었어요"
          >
            공유 폴더 없음 · 이 컴퓨터 자료
          </span>
        )}
        <ServiceBar
          name={serviceName}
          date={serviceDate}
          status={saveStatus}
          onNameChange={setServiceName}
          onDateChange={changeDate}
          onNew={newService}
          onOpen={() => setBrowserOpen(true)}
          onSave={saveService}
          onTemplate={() => setTemplateOpen(true)}
        />
        <TvBadge status={tv} onRefresh={refreshTv} />
        <button className="ghost settings-btn" onClick={() => setSettingsOpen(true)}>
          ⚙ 화면 설정
        </button>
        <div className="theme-toggle">
          {(['light', 'dark'] as Theme[]).map((t) => (
            <button key={t} className={theme === t ? 'active' : ''} onClick={() => setTheme(t)}>
              {t === 'light' ? '☀ 라이트' : '☾ 다크'}
            </button>
          ))}
        </div>
      </header>

      {/* ========== 왼쪽: 예배 순서 ========== */}
      <aside className="left panel">
        <div className="panel-head">
          <h2>예배 순서</h2>
          <span className="panel-count">{items.length}개</span>
        </div>

        <div className="add-row">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addBible()
              if (e.key === 'Escape') e.currentTarget.blur()
            }}
            placeholder="성경 본문 (예: 창 1:1-5)"
          />
          <button onClick={addBible}>추가</button>
        </div>
        {error && <p className="error">{error}</p>}

        <div className="tool-row">
          <button className="open-library" onClick={() => setLibraryOpen(true)}>
            자료실
          </button>
          <button className="open-split" onClick={() => setSplitOpen(true)}>
            분할 화면
          </button>
        </div>
        <button className="open-editor" onClick={() => openEditor(null)}>
          ✎ 슬라이드 만들기 (소식 · 기도 · 특송)
        </button>

        <OrderList
          items={items}
          activeId={activeId}
          liveItemId={liveItemId}
          onSelect={selectAndShow}
          onRemove={removeItem}
          onReorder={reorderItem}
          onRename={renameItem}
        />

        <p className="panel-hint">클릭·↑↓ = 바로 송출 · 끌어서 순서 변경</p>
      </aside>

      {/* ========== 가운데: 지금 TV 화면 (또는 분할 작업 화면) ========== */}
      <section className={splitOpen ? 'center panel' : 'center panel live-view'}>
        {splitOpen ? (
          <SplitBuilder
            display={display}
            onCancel={() => setSplitOpen(false)}
            onDone={finishSplit}
          />
        ) : (
          <>
            <div className="center-head">
              <span className="live-pill">● 송출 중</span>
              <h2>{blackout ? '블랙 화면' : (liveItem?.title ?? (live ? live.ref : 'TV 화면'))}</h2>
              {liveItem && !blackout && (
                <span className="center-count">
                  {liveIndex + 1} / {liveItem.slides.length}
                </span>
              )}
              <span className="live-ref">{!blackout && live ? live.ref : ''}</span>
            </div>

            <div className="center-canvas">
              <SlideCanvas
                slide={blackout ? null : live}
                display={display}
                overlay={blackout ? '블랙 화면 중' : !live ? '아직 송출 전이에요' : undefined}
              />
            </div>

            <div className="center-nav">
              <button className="ghost" onClick={prev} disabled={!activeItem}>
                ◀ 이전 <kbd>←</kbd>
              </button>
              <button onClick={next} disabled={!activeItem}>
                다음 ▶ <kbd>→</kbd>
              </button>
              <button
                className={blackout ? 'blackout-btn on' : 'blackout-btn'}
                onClick={toggleBlackout}
              >
                {blackout ? '블랙 해제' : '블랙'} <kbd>B</kbd>
              </button>
              {/* 고른 항목이 직접 만든 슬라이드면 편집 버튼 */}
              {activeItem && isCustomItem(activeItem) && (
                <button className="ghost" onClick={() => openEditor(activeItem)}>
                  ✎ 편집
                </button>
              )}
              {jump && <span className="jump-box">{jump}번으로 이동…</span>}
              <span className="center-help">↑↓ 레이어 · ←→/Space 장 이동 · 숫자 바로 이동</span>
            </div>
          </>
        )}
      </section>

      {/* ========== 오른쪽: 다음 화면 + 빠른 성경 ========== */}
      <aside className="right panel">
        <div className="next-head">
          <span className="next-pill">다음</span>
          <strong>{activeItem?.title ?? '고른 항목 없음'}</strong>
          <span className="live-ref">{nextInfo}</span>
        </div>

        <div className="next-canvas">
          <SlideCanvas
            slide={upcoming}
            display={display}
            overlay={
              !activeItem ? '예배 순서에서 고르세요' : !upcoming ? '마지막 장이에요' : undefined
            }
          />
        </div>

        <QuickBible liveRef={live?.kind === 'text' ? live.ref : null} onPick={quickShow} />
      </aside>

      {/* ========== 아래: 페이지 줄 ========== */}
      {activeItem && (
        <PageStrip item={activeItem} index={index} started={started} onSelect={show} />
      )}

      {/* ========== 창(모달) ========== */}
      {browserOpen && (
        <ServiceBrowser
          myComputer={share?.computerName ?? ''}
          onPick={pickService}
          onClose={() => setBrowserOpen(false)}
        />
      )}
      {templateOpen && (
        <TemplateModal
          currentName={serviceName}
          currentItems={items}
          onApply={applyTemplate}
          onClose={() => setTemplateOpen(false)}
        />
      )}
      {libraryOpen && <LibraryModal onAdd={addLibrary} onClose={() => setLibraryOpen(false)} />}
      {settingsOpen && (
        <DisplaySettingsModal
          value={display}
          sample={live}
          onChange={updateDisplay}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {editorOpen && (
        <SlideEditor
          initial={editorInitial}
          onCancel={() => {
            setEditorOpen(false)
            setEditing(null)
          }}
          onDone={finishEditor}
        />
      )}
    </div>
  )
}

export default App
import { useEffect, useState } from 'react'
import type {
  HymnSource,
  ImportResult,
  InboxFile,
  LibraryCategory,
  LibraryEntry
} from '../../../shared/types'
import { KIND_LABEL, LIBRARY_CATEGORIES } from '../labels'
import { compareTitle } from '../sortTitles'
import PagePicker from './PagePicker'

type Props = {
  // 예배 순서에 추가 + 바로 송출 (pages 없으면 전체, 있으면 고른 장만 · 1부터)
  onAdd: (entry: LibraryEntry, pages?: number[]) => void
  onClose: () => void
}

// 왼쪽 목록에서 고를 수 있는 것: 즐겨찾기 + 자료실 분류들 + 받은 자료함
type View = 'favorite' | 'inbox' | LibraryCategory

// 오른쪽 클릭 메뉴 (번호 버튼)
type Menu = { entry: LibraryEntry; x: number; y: number }

const SOURCE_LABEL: Record<HymnSource, string> = { book: '통일찬송가', custom: '따로 올린 찬송' }

function describeResult(result: ImportResult): string {
  let text = `${result.imported.length}개 올렸어요`
  if (result.failed.length > 0) {
    const names = result.failed
      .slice(0, 5)
      .map((f) => f.file)
      .join(', ')
    const more = result.failed.length > 5 ? ` 외 ${result.failed.length - 5}개` : ''
    text += ` · ${result.failed.length}개 실패 (${names}${more})\n실패 이유: ${result.failed[0].error}`
  }
  return text
}

// 오류 문구에서 'Error invoking remote method ...: Error:' 같은 앞부분 떼기
const cleanError = (e: unknown): string => String(e).replace(/^.*Error: /, '')

// 번호 단위: 교독문은 '번', 찬송가는 '장'
const unitOf = (c: LibraryCategory): string => (c === 'reading' ? '번' : '장')

// 번호가 있는 자료는 '304장 · 제목'처럼 (제목이 번호뿐이면 '304장')
function labelOf(e: LibraryEntry): string {
  if (e.number === undefined) return e.title
  const num = `${e.number}${unitOf(e.category)}`
  return e.title.trim() === String(e.number) ? num : `${num} · ${e.title}`
}

const sizeText = (bytes: number): string =>
  bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)}MB`
    : `${Math.max(1, Math.round(bytes / 1024))}KB`

const timeText = (iso: string): string => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function LibraryModal({ onAdd, onClose }: Props): React.JSX.Element {
  const [entries, setEntries] = useState<LibraryEntry[]>([])
  const [category, setCategory] = useState<View>('hymn')
  const [hymnTab, setHymnTab] = useState<HymnSource>('book')
  const [search, setSearch] = useState('')
  const [hovered, setHovered] = useState<LibraryEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useState('')
  const [deleteMode, setDeleteMode] = useState(false) // 삭제 모드
  const [renameMode, setRenameMode] = useState(false) // 이름 바꾸기 모드 (번호 버튼)
  const [editingId, setEditingId] = useState<string | null>(null) // 이름 바꾸는 중인 자료
  const [editText, setEditText] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null) // 목록: 페이지를 보고 있는 자료
  const [pickerId, setPickerId] = useState<string | null>(null) // 번호 버튼: 페이지 골라 넣기 중인 자료
  const [menu, setMenu] = useState<Menu | null>(null) // 오른쪽 클릭 메뉴
  const [inbox, setInbox] = useState<InboxFile[]>([]) // 받은 자료함
  const [inboxCategory, setInboxCategory] = useState<Record<string, LibraryCategory>>({})

  const refresh = async (): Promise<void> => setEntries(await window.api.listLibrary())
  const refreshInbox = async (): Promise<void> => setInbox(await window.api.listInbox())

  useEffect(() => {
    refresh()
    refreshInbox()
  }, [])

  useEffect(() => {
    return window.api.onImportProgress((p) =>
      setProgress(`${p.done}/${p.total} 변환 중: ${p.title}`)
    )
  }, [])

  // Esc: 메뉴 → 페이지 고르기 → 창 순서로 닫기
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || busy) return
      if (menu) setMenu(null)
      else if (pickerId) setPickerId(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy, menu, pickerId])

  // 메뉴 바깥을 누르면 메뉴 닫기
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menu])

  const isFavorite = category === 'favorite'
  const isInbox = category === 'inbox'
  const isHymn = category === 'hymn'
  const sourceOf = (e: LibraryEntry): HymnSource => e.source ?? 'custom'
  const showingBook = isHymn && hymnTab === 'book'
  const showGrid = showingBook || category === 'reading'

  // 화면(분류·탭)이 바뀌면 검색·안내·모드 초기화
  const resetView = (): void => {
    setSearch('')
    setMessage('')
    setHovered(null)
    setDeleteMode(false)
    setRenameMode(false)
    setEditingId(null)
    setSelectedId(null)
    setPickerId(null)
    setMenu(null)
  }

  const changeCategory = (c: View): void => {
    setCategory(c)
    resetView()
    if (c === 'inbox') refreshInbox()
  }

  const changeHymnTab = (tab: HymnSource): void => {
    setHymnTab(tab)
    resetView()
  }

  const upload = async (): Promise<void> => {
    if (isFavorite || isInbox) return
    setBusy(true)
    setMessage('')
    setProgress('')
    try {
      const result = await window.api.importLibrary(
        category as LibraryCategory,
        isHymn ? hymnTab : 'custom'
      )
      await refresh()
      if (result.imported.length + result.failed.length > 0) setMessage(describeResult(result))
    } catch (e) {
      setMessage(`올리기 실패: ${cleanError(e)}`)
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  // ---------- 즐겨찾기 ----------

  const toggleFavorite = async (entry: LibraryEntry): Promise<void> => {
    try {
      setEntries(await window.api.setFavorite(entry.id, !entry.favorite))
      setMessage(
        entry.favorite
          ? `'${labelOf(entry)}' 즐겨찾기를 뺐어요`
          : `'${labelOf(entry)}'을(를) 즐겨찾기에 넣었어요 ★`
      )
    } catch (e) {
      setMessage(`즐겨찾기 실패: ${cleanError(e)}`)
    }
  }

  // ---------- 이름 바꾸기 ----------

  const startRename = (entry: LibraryEntry): void => {
    setEditingId(entry.id)
    setEditText(entry.title)
    setMessage('')
  }

  const cancelRename = (): void => setEditingId(null)

  const saveRename = async (entry: LibraryEntry): Promise<void> => {
    const next = editText.trim()
    if (!next || next === entry.title) {
      cancelRename()
      return
    }
    try {
      setEntries(await window.api.renameLibrary(entry.id, next))
      setMessage(`'${entry.title}' → '${next}'(으)로 바꿨어요`)
      setEditingId(null)
    } catch (e) {
      // 같은 이름이 있으면 입력칸을 그대로 두고 안내
      setMessage(`이름 바꾸기 실패: ${cleanError(e)}`)
    }
  }

  // 이름 입력칸 (목록 · 번호 버튼 화면 공통)
  const renameInput = (entry: LibraryEntry): React.JSX.Element => (
    <>
      <input
        className="lib-rename"
        value={editText}
        onChange={(ev) => setEditText(ev.target.value)}
        onKeyDown={(ev) => {
          ev.stopPropagation() // Esc가 자료실 창까지 닫지 않게
          if (ev.key === 'Enter') saveRename(entry)
          if (ev.key === 'Escape') cancelRename()
        }}
        onClick={(ev) => ev.stopPropagation()}
        autoFocus
        onFocus={(ev) => ev.target.select()}
      />
      <button
        className="lib-add"
        onClick={(ev) => {
          ev.stopPropagation()
          saveRename(entry)
        }}
      >
        확인
      </button>
      <button
        className="lib-remove ghost"
        onClick={(ev) => {
          ev.stopPropagation()
          cancelRename()
        }}
      >
        취소
      </button>
    </>
  )

  // ---------- 삭제 ----------

  const remove = async (entry: LibraryEntry): Promise<void> => {
    const ok = window.confirm(
      `'${entry.title}'을(를) 자료실에서 지울까요?\n지운 자료는 되돌릴 수 없어요. (저장된 예배 순서에서도 화면이 안 나와요)`
    )
    if (!ok) return
    try {
      await window.api.removeLibrary(entry.id)
      await refresh()
      if (selectedId === entry.id) setSelectedId(null)
      setMessage(`'${entry.title}'을(를) 지웠어요`)
    } catch (e) {
      setMessage(`지우기 실패: ${cleanError(e)}`)
    }
  }

  // 지금 보고 있는 분류(탭) 전체 지우기 — 두 번 확인
  const removeAll = async (): Promise<void> => {
    if (inView.length === 0 || isFavorite) return
    const first = window.confirm(`${viewTitle} ${inView.length}개를 전부 지울까요?`)
    if (!first) return
    const second = window.confirm(
      `정말로 ${inView.length}개를 전부 지울까요?\n지운 자료는 되돌릴 수 없어요.`
    )
    if (!second) return
    setBusy(true)
    try {
      await window.api.removeLibraryMany(inView.map((e) => e.id))
      await refresh()
      setMessage(`${viewTitle} ${inView.length}개를 지웠어요`)
      setDeleteMode(false)
    } catch (e) {
      setMessage(`지우기 실패: ${cleanError(e)}`)
    } finally {
      setBusy(false)
    }
  }

  // ---------- 추가(송출) ----------

  // pages 없으면 전체
  const add = (entry: LibraryEntry, pages?: number[]): void => {
    onAdd(entry, pages)
    const what = pages ? `${pages.length}장` : '전체'
    setMessage(`'${labelOf(entry)}' ${what}을 추가하고 바로 송출했어요`)
  }

  // 번호 버튼: 삭제 모드면 지우기, 이름 바꾸기 모드면 이름 칸 열기, 아니면 바로 송출하고 창 닫기
  const clickGrid = (entry: LibraryEntry): void => {
    if (deleteMode) {
      remove(entry)
      return
    }
    if (renameMode) {
      startRename(entry)
      return
    }
    onAdd(entry)
    onClose()
  }

  // ---------- 받은 자료함 ----------

  const inboxCategoryOf = (name: string): LibraryCategory => inboxCategory[name] ?? 'ppt'

  const importFromInbox = async (file: InboxFile): Promise<void> => {
    const target = inboxCategoryOf(file.name)
    setBusy(true)
    setMessage('')
    setProgress('')
    try {
      const result = await window.api.importInbox(file.name, target, 'custom')
      await Promise.all([refresh(), refreshInbox()])
      setMessage(`${KIND_LABEL[target]}에 넣었어요 · ${describeResult(result)}`)
    } catch (e) {
      setMessage(`넣기 실패: ${cleanError(e)}`)
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  // ---- 지금 보이는 목록 ----
  const keyword = search.replace(/\s+/g, '').toLowerCase()
  const inView = isFavorite
    ? entries.filter((e) => e.favorite)
    : entries.filter((e) => e.category === category && (!isHymn || sourceOf(e) === hymnTab))
  const matches = (e: LibraryEntry): boolean =>
    e.title.replace(/\s+/g, '').toLowerCase().includes(keyword) ||
    (e.number !== undefined && String(e.number).includes(keyword))

  const gridList = inView.filter(matches).sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999))

  // 즐겨찾기: 분류 순서(찬송가 → 교독문 → …) → 번호 → 제목 / 그 외: 제목 순
  const categoryRank = (e: LibraryEntry): number => LIBRARY_CATEGORIES.indexOf(e.category)
  const list = inView
    .filter(matches)
    .sort((a, b) =>
      isFavorite
        ? categoryRank(a) - categoryRank(b) ||
          (a.number ?? 9999) - (b.number ?? 9999) ||
          compareTitle(a.title, b.title)
        : compareTitle(a.title, b.title)
    )

  const favoriteCount = entries.filter((e) => e.favorite).length
  const countOf = (c: LibraryCategory): number => entries.filter((e) => e.category === c).length
  const tabCount = (tab: HymnSource): number =>
    entries.filter((e) => e.category === 'hymn' && sourceOf(e) === tab).length
  const verseCount = (e: LibraryEntry): number =>
    Math.max(0, ...(e.verses ?? []).map((v) => v ?? 0))
  const viewTitle = isFavorite
    ? '즐겨찾기'
    : isInbox
      ? '받은 자료함'
      : isHymn
        ? SOURCE_LABEL[hymnTab]
        : KIND_LABEL[category as LibraryCategory]

  const selected = entries.find((e) => e.id === selectedId) ?? null
  const pickerEntry = entries.find((e) => e.id === pickerId) ?? null
  const renaming = entries.find((e) => e.id === editingId) ?? null

  const gridHint = deleteMode
    ? '지울 번호를 누르세요'
    : renameMode
      ? '이름을 바꿀 번호를 누르세요'
      : '번호를 누르면 바로 송출 · 마우스 오른쪽 클릭 = 메뉴 (페이지 골라 넣기 · ★ · 이름 바꾸기)'

  // ---------- 화면 조각 ----------

  // 왼쪽 분류 목록
  const nav = (
    <nav className="library-nav">
      <button
        className={isFavorite ? 'library-cat favorite active' : 'library-cat favorite'}
        onClick={() => changeCategory('favorite')}
        disabled={busy}
      >
        <span className="fav-icon">★</span>
        <span className="cat-name">즐겨찾기</span>
        <small>{favoriteCount}</small>
      </button>
      {LIBRARY_CATEGORIES.map((c) => (
        <button
          key={c}
          className={c === category ? 'library-cat active' : 'library-cat'}
          onClick={() => changeCategory(c)}
          disabled={busy}
        >
          <span className={`cat-dot ${c}`} />
          <span className="cat-name">{KIND_LABEL[c]}</span>
          <small>{countOf(c)}</small>
        </button>
      ))}
      <button
        className={isInbox ? 'library-cat inbox active' : 'library-cat inbox'}
        onClick={() => changeCategory('inbox')}
        disabled={busy}
      >
        <span className="fav-icon">📥</span>
        <span className="cat-name">받은 자료함</span>
        <small className={inbox.length > 0 ? 'inbox-count' : ''}>{inbox.length}</small>
      </button>
    </nav>
  )

  // 받은 자료함 화면
  const inboxView = (
    <div className="library-content">
      <div className="library-top">
        <strong>받은 자료함</strong>
        <span className="library-count">{inbox.length}개</span>
        <div className="library-actions">
          <button className="ghost" onClick={refreshInbox} disabled={busy}>
            새로고침
          </button>
          <button className="library-upload" onClick={() => window.api.openInbox()}>
            폴더 열기
          </button>
        </div>
      </div>
      <p className="settings-note">
        자료 폴더의 &apos;받은 자료함&apos; 폴더에 PPT·PDF·사진을 넣으면 여기 떠요. 공유 폴더(구글
        드라이브)를 쓰면 집 컴퓨터나 휴대폰에서도 넣을 수 있어요. 넣은 파일은 &apos;넣은 자료&apos;
        폴더로 옮겨져요.
      </p>
      {busy && <p className="library-progress">{progress || '변환 중…'}</p>}
      {message && <p className="library-message">{message}</p>}
      {inbox.length === 0 ? (
        <p className="modal-empty">받은 자료가 없어요.</p>
      ) : (
        <ul className="library-items">
          {inbox.map((f) => (
            <li key={f.name} className="inbox-item">
              <span className="lib-title">{f.name}</span>
              <small>
                {sizeText(f.size)} · {timeText(f.modifiedAt)}
              </small>
              <select
                value={inboxCategoryOf(f.name)}
                onChange={(e) =>
                  setInboxCategory({
                    ...inboxCategory,
                    [f.name]: e.target.value as LibraryCategory
                  })
                }
                disabled={busy}
              >
                {LIBRARY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'hymn' ? '찬송가 (따로 올린 찬송)' : KIND_LABEL[c]}
                  </option>
                ))}
              </select>
              <button className="lib-add" onClick={() => importFromInbox(f)} disabled={busy}>
                자료실에 넣기
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  // 번호 버튼 화면 (통일찬송가 · 교독문)
  const gridView = pickerEntry ? (
    <PagePicker
      entry={pickerEntry}
      onBack={() => setPickerId(null)}
      onAdd={(pages) => {
        onAdd(pickerEntry, pages)
        onClose()
      }}
    />
  ) : (
    <>
      {renaming && (
        <div className="grid-rename">
          <span>{labelOf(renaming)}</span>
          {renameInput(renaming)}
        </div>
      )}
      <p className="hymn-hover">{hovered ? labelOf(hovered) : gridHint}</p>
      {inView.length === 0 ? (
        <p className="modal-empty">
          아직 올린 {viewTitle}이(가) 없어요. <br />
          &apos;파일 올리기&apos;로 PPT·PDF를 한꺼번에 골라서 올리면 번호 버튼으로 정리돼요.
        </p>
      ) : gridList.length === 0 ? (
        <p className="modal-empty">검색 결과가 없어요</p>
      ) : (
        <div className="hymn-grid">
          {gridList.map((e) => (
            <button
              key={e.id}
              className={`hymn-cell ${category}${deleteMode ? ' deleting' : ''}${renameMode ? ' renaming' : ''}${e.favorite ? ' fav' : ''}`}
              title={`${labelOf(e)}${e.favorite ? ' ★' : ''}`}
              onMouseEnter={() => setHovered(e)}
              onClick={() => clickGrid(e)}
              onContextMenu={(ev) => {
                ev.preventDefault() // 오른쪽 클릭 = 메뉴
                if (!deleteMode) setMenu({ entry: e, x: ev.clientX, y: ev.clientY })
              }}
            >
              {e.number ?? '-'}
              {e.favorite && <span className="hymn-star">★</span>}
            </button>
          ))}
        </div>
      )}
    </>
  )

  // 목록 화면 (PPT · 특송 · 기도 · 소식 · 기타 · 따로 올린 찬송 · 즐겨찾기): 왼쪽 목록 + 오른쪽 페이지
  const listView =
    inView.length === 0 ? (
      <p className="modal-empty">
        {isFavorite ? (
          <>
            아직 즐겨찾기가 없어요. <br />
            자료 옆 ☆를 누르거나, 찬송가·교독문 번호를 오른쪽 클릭해서 ★를 고르면 여기 모여요.
          </>
        ) : (
          <>
            아직 올린 {viewTitle}이(가) 없어요. <br />
            &apos;파일 올리기&apos;로 PPT·PDF·사진을 올리거나, 슬라이드 만들기에서 저장할 수 있어요.
          </>
        )}
      </p>
    ) : list.length === 0 ? (
      <p className="modal-empty">검색 결과가 없어요</p>
    ) : (
      <div className="library-split">
        <ul className="library-items">
          {list.map((e) => (
            <li
              key={e.id}
              className={e.id === selectedId ? 'selected' : ''}
              onClick={() => !deleteMode && editingId !== e.id && setSelectedId(e.id)}
            >
              <button
                className={e.favorite ? 'lib-star on' : 'lib-star'}
                onClick={(ev) => {
                  ev.stopPropagation()
                  toggleFavorite(e)
                }}
                title={e.favorite ? '즐겨찾기 빼기' : '즐겨찾기에 넣기'}
              >
                {e.favorite ? '★' : '☆'}
              </button>
              {isFavorite && (
                <small className={`order-tag ${e.category}`}>{KIND_LABEL[e.category]}</small>
              )}
              {editingId === e.id ? (
                renameInput(e)
              ) : (
                <>
                  <span className="lib-title" onDoubleClick={() => startRename(e)}>
                    {isFavorite ? labelOf(e) : e.title}
                  </span>
                  {e.custom && <small className="lib-custom">직접 만듦</small>}
                  <small>
                    {e.pageCount}장{verseCount(e) > 0 && ` · ${verseCount(e)}절`}
                  </small>
                  {!deleteMode && (
                    <button
                      className="lib-rename-btn ghost"
                      onClick={(ev) => {
                        ev.stopPropagation()
                        startRename(e)
                      }}
                      title="이름 바꾸기 (이름을 더블클릭해도 돼요)"
                    >
                      ✎
                    </button>
                  )}
                  {!deleteMode && (
                    <button
                      className="lib-add"
                      onClick={(ev) => {
                        ev.stopPropagation()
                        add(e)
                      }}
                      title="전체를 바로 추가"
                    >
                      송출
                    </button>
                  )}
                  {!isFavorite && (
                    <button
                      className="lib-remove ghost"
                      onClick={(ev) => {
                        ev.stopPropagation()
                        remove(e)
                      }}
                      title="자료실에서 지우기"
                    >
                      ✕
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="library-pages">
          {selected ? (
            <PagePicker
              key={selected.id}
              entry={selected}
              onAdd={(pages) => add(selected, pages)}
            />
          ) : (
            <p className="picker-empty">
              왼쪽에서 자료를 누르면 페이지가 보여요.
              <br />
              [송출]을 누르면 전체가 바로 들어가요.
            </p>
          )}
        </div>
      </div>
    )

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal library-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>자료실</h2>
          <button className="modal-close" onClick={onClose} disabled={busy}>
            ✕
          </button>
        </div>

        <div className="library-body">
          {nav}

          {isInbox ? (
            inboxView
          ) : (
            <div className="library-content">
              {isHymn && (
                <div className="library-tabs">
                  {(['book', 'custom'] as HymnSource[]).map((tab) => (
                    <button
                      key={tab}
                      className={hymnTab === tab ? 'library-tab active' : 'library-tab'}
                      onClick={() => changeHymnTab(tab)}
                      disabled={busy}
                    >
                      {SOURCE_LABEL[tab]} <small>{tabCount(tab)}</small>
                    </button>
                  ))}
                </div>
              )}

              <div className="library-top">
                <strong>{viewTitle}</strong>
                <span className="library-count">{inView.length}개</span>
                {/* 즐겨찾기 화면에서는 올리기·삭제 모드 없음 (★만 끄고 켜기) */}
                {!isFavorite && (
                  <div className="library-actions">
                    {deleteMode && (
                      <button
                        className="danger-btn"
                        onClick={removeAll}
                        disabled={busy || inView.length === 0}
                      >
                        전체 지우기
                      </button>
                    )}
                    {showGrid && !deleteMode && (
                      <button
                        className={renameMode ? 'ghost delete-toggle on' : 'ghost delete-toggle'}
                        onClick={() => {
                          setRenameMode((v) => !v)
                          setEditingId(null)
                        }}
                        disabled={busy || inView.length === 0}
                      >
                        {renameMode ? '이름 바꾸기 끝내기' : '이름 바꾸기 모드'}
                      </button>
                    )}
                    {!renameMode && (
                      <button
                        className={deleteMode ? 'ghost delete-toggle on' : 'ghost delete-toggle'}
                        onClick={() => setDeleteMode((v) => !v)}
                        disabled={busy || inView.length === 0}
                      >
                        {deleteMode ? '삭제 끝내기' : '삭제 모드'}
                      </button>
                    )}
                    <button
                      className="library-upload"
                      onClick={upload}
                      disabled={busy || deleteMode}
                    >
                      파일 올리기
                    </button>
                  </div>
                )}
              </div>

              {deleteMode && (
                <p className="delete-note">
                  삭제 모드: 지울 자료를 누르세요. 지운 자료는 되돌릴 수 없어요.
                </p>
              )}
              {busy && <p className="library-progress">{progress || '처리 중…'}</p>}
              {message && <p className="library-message">{message}</p>}

              {!pickerEntry && (
                <input
                  className="library-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isFavorite
                      ? '즐겨찾기에서 찾기 (제목·번호)'
                      : showGrid
                        ? `번호로 찾기 (예: ${category === 'reading' ? '23' : '304'})`
                        : `${viewTitle} 제목 검색`
                  }
                  autoFocus
                />
              )}

              {showGrid && !isFavorite ? gridView : listView}
            </div>
          )}
        </div>

        {/* 번호 버튼 오른쪽 클릭 메뉴 */}
        {menu && (
          <div
            className="context-menu"
            style={{ left: menu.x, top: menu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="context-title">{labelOf(menu.entry)}</p>
            <button
              onClick={() => {
                onAdd(menu.entry)
                onClose()
              }}
            >
              ▶ 바로 송출
            </button>
            <button
              onClick={() => {
                setPickerId(menu.entry.id)
                setMenu(null)
              }}
            >
              ▦ 페이지 골라 넣기
            </button>
            <button
              onClick={() => {
                toggleFavorite(menu.entry)
                setMenu(null)
              }}
            >
              {menu.entry.favorite ? '★ 즐겨찾기 빼기' : '☆ 즐겨찾기에 넣기'}
            </button>
            <button
              onClick={() => {
                startRename(menu.entry)
                setMenu(null)
              }}
            >
              ✎ 이름 바꾸기
            </button>
            <button
              className="danger"
              onClick={() => {
                const target = menu.entry
                setMenu(null)
                remove(target)
              }}
            >
              ✕ 자료실에서 지우기
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default LibraryModal
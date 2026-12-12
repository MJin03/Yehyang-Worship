import { useEffect, useRef, useState } from 'react'
import type {
  CustomSlide,
  FontKey,
  LibraryCategory,
  LibraryEntry,
  SlideBackground,
  TextBox
} from '../../../shared/types'
import { PALETTE_DARK, PALETTE_LIGHT, autoTextColor } from '../../../shared/display'
import { FONTS } from '../fonts'
import { KIND_LABEL, LIBRARY_CATEGORIES } from '../labels'
import { compareTitle } from '../sortTitles'
import CustomSlideView from './CustomSlideView'
import RichTextEditor from './RichTextEditor'
import { toggleWhole } from '../richText'
import SlideCanvas from './SlideCanvas'

// 만든 슬라이드를 예배 순서에 넣을 때 쓸 수 있는 분류
export type EditorKind = Extract<LibraryCategory, 'notice' | 'prayer' | 'special' | 'etc'>
const KINDS: EditorKind[] = ['notice', 'prayer', 'special', 'etc']

const uid = (): string => Math.random().toString(36).slice(2, 10)
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

// 배경에 맞는 기본 글자색 (이미지 배경이면 흰색)
const textColorFor = (bg: SlideBackground): string => (bg.type === 'color' ? autoTextColor(bg.color) : '#ffffff')

const newBox = (color: string): TextBox => ({
  id: uid(),
  text: '',
  x: 10,
  y: 40,
  w: 80,
  size: 7,
  font: 'pretendard',
  color,
  bold: false, // 기본은 보통 굵기 (B 버튼으로 굵게)
  align: 'center',
  shadow: true
})

const newPage = (bg: SlideBackground): CustomSlide => ({
  kind: 'custom',
  ref: '',
  background: bg,
  boxes: [newBox(textColorFor(bg))]
})

type Props = {
  initial?: { title: string; kind: EditorKind; slides: CustomSlide[] } // 편집할 때만
  onCancel: () => void
  onDone: (title: string, kind: EditorKind, slides: CustomSlide[], goLive: boolean) => void
}

// 끌기 정보: 어떤 글상자를, 어떤 방식으로, 어디서부터
type Drag = {
  id: string
  mode: 'move' | 'resize'
  startX: number
  startY: number
  box: TextBox // 끌기 시작할 때의 글상자
  rect: DOMRect // 무대의 화면상 크기
}

function SlideEditor({ initial, onCancel, onDone }: Props): React.JSX.Element {
  const [title, setTitle] = useState(initial?.title ?? '소식')
  const [kind, setKind] = useState<EditorKind>(initial?.kind ?? 'notice')
  const [pages, setPages] = useState<CustomSlide[]>(
    initial?.slides ?? [newPage({ type: 'color', color: '#1B2A4A' })]
  )
  const [pageIndex, setPageIndex] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [styleVersion, setStyleVersion] = useState(0) // 글상자 전체 꾸밈을 바꾸면 입력칸을 다시 그리기
  const dragRef = useRef<Drag | null>(null)

  // 자료실에 저장
  const [saveCategory, setSaveCategory] = useState<LibraryCategory>(initial?.kind ?? 'notice')
  const [saveMessage, setSaveMessage] = useState('')

  // 자료실에서 배경 가져오기: 분류 → PPT → 장
  const [entries, setEntries] = useState<LibraryEntry[]>([])
  const [bgCategory, setBgCategory] = useState<LibraryCategory | ''>('')
  const [bgEntryId, setBgEntryId] = useState('')

  const page = pages[pageIndex]
  const selected = page.boxes.find((b) => b.id === selectedId) ?? null

  useEffect(() => {
    window.api.listLibrary().then(setEntries)
  }, [])

  // ---------- 고치기 (지금 장만) ----------

  const updatePage = (patch: Partial<CustomSlide>): void =>
    setPages((prev) => prev.map((p, i) => (i === pageIndex ? { ...p, ...patch } : p)))

  const updateBox = (id: string, patch: Partial<TextBox>): void =>
    setPages((prev) =>
      prev.map((p, i) =>
        i === pageIndex ? { ...p, boxes: p.boxes.map((b) => (b.id === id ? { ...b, ...patch } : b)) } : p
      )
    )

  const addBox = (): void => {
    const box = newBox(textColorFor(page.background))
    updatePage({ boxes: [...page.boxes, box] })
    setSelectedId(box.id)
  }

  const removeBox = (id: string): void => {
    updatePage({ boxes: page.boxes.filter((b) => b.id !== id) })
    setSelectedId(null)
  }

  const setBackground = (bg: SlideBackground): void => updatePage({ background: bg })
  const applyBgToAll = (): void => setPages((prev) => prev.map((p) => ({ ...p, background: page.background })))

  const pickImage = async (): Promise<void> => {
    const src = await window.api.pickBackground()
    if (src) setBackground({ type: 'image', src })
  }

  // ---------- 장 ----------

  const insertPage = (p: CustomSlide): void => {
    setPages((prev) => [...prev.slice(0, pageIndex + 1), p, ...prev.slice(pageIndex + 1)])
    setPageIndex(pageIndex + 1)
    setSelectedId(null)
  }

  const addPage = (): void => insertPage(newPage(page.background))
  const duplicatePage = (): void => insertPage({ ...page, boxes: page.boxes.map((b) => ({ ...b, id: uid() })) })

  const removePage = (): void => {
    if (pages.length === 1) return
    setPages((prev) => prev.filter((_, i) => i !== pageIndex))
    setPageIndex((i) => Math.max(0, i - 1))
    setSelectedId(null)
  }

  // ---------- 끌기 ----------

  const onBoxPointerDown = (e: React.PointerEvent, id: string, mode: 'move' | 'resize'): void => {
    e.preventDefault()
    const stage = (e.currentTarget as HTMLElement).closest('.custom-stage')
    const box = page.boxes.find((b) => b.id === id)
    if (!stage || !box) return
    setSelectedId(id)
    dragRef.current = { id, mode, startX: e.clientX, startY: e.clientY, box, rect: stage.getBoundingClientRect() }
  }

  // 움직임은 창 전체에서 듣기 (빨리 움직여 글상자를 벗어나도 끊기지 않게)
  useEffect(() => {
    const onMove = (e: PointerEvent): void => {
      const d = dragRef.current
      if (!d) return
      const dx = ((e.clientX - d.startX) / d.rect.width) * 100
      const dy = ((e.clientY - d.startY) / d.rect.height) * 100
      if (d.mode === 'move') {
        updateBox(d.id, { x: clamp(d.box.x + dx, -10, 95), y: clamp(d.box.y + dy, -5, 95) })
      } else {
        updateBox(d.id, { w: clamp(d.box.w + dx, 8, 100) })
      }
    }
    const onUp = (): void => {
      dragRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [pageIndex])

  // ---------- 키보드: Esc 닫기, Delete 글상자 삭제 ----------

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement
      const tag = target.tagName
      // 글자 입력 중(입력칸·글상자 편집칸)에는 Delete·Esc를 가로채지 않기
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      if (e.key === 'Escape') onCancel()
      if (e.key === 'Delete' && selectedId) removeBox(selectedId)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel, selectedId, pageIndex, page])

  // ---------- 완료 ----------

  // 장마다 표시용 이름 붙이기: '12월 소식 · 1'
  const namedPages = (name: string): CustomSlide[] => pages.map((p, i) => ({ ...p, ref: `${name} · ${i + 1}` }))

  // 예배 순서에 넣기
  const finish = (goLive: boolean): void => {
    const name = title.trim() || KIND_LABEL[kind]
    onDone(name, kind, namedPages(name), goLive)
  }

  // 자료실에 저장 (같은 분류에 같은 제목이 있으면 새것으로 교체) — 창은 열어둠
  const saveToLibrary = async (): Promise<void> => {
    const name = title.trim() || KIND_LABEL[saveCategory]
    try {
      await window.api.saveCustomToLibrary(saveCategory, name, namedPages(name))
      setSaveMessage(`자료실 › ${KIND_LABEL[saveCategory]}에 '${name}'(으)로 저장했어요`)
      setEntries(await window.api.listLibrary())
    } catch (e) {
      setSaveMessage(`저장 실패: ${String(e)}`)
    }
  }

  // ---------- 자료실 배경: 고른 분류의 PPT만, 번호순 → 가나다순 ----------

  const countIn = (c: LibraryCategory): number => entries.filter((e) => e.category === c && !e.custom).length
  const bgEntries = entries
    .filter((e) => e.category === bgCategory && !e.custom) // 직접 만든 건 이미지가 없어서 제외
    .sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999) || compareTitle(a.title, b.title))
  const bgEntry = bgEntries.find((e) => e.id === bgEntryId)

  const changeBgCategory = (c: LibraryCategory | ''): void => {
    setBgCategory(c)
    setBgEntryId('')
  }

  const swatchColors = ['#000000', '#FFFFFF', ...PALETTE_DARK, ...PALETTE_LIGHT]

  return (
    <div className="modal-backdrop">
      <div className="modal editor-modal" onClick={(e) => e.stopPropagation()}>
        {/* ---- 머리: 제목 · 분류 ---- */}
        <div className="modal-header editor-head">
          <h2>슬라이드 만들기</h2>
          <input
            className="editor-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="제목 (예: 12월 소식)"
          />
          <select value={kind} onChange={(e) => setKind(e.target.value as EditorKind)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <button className="modal-close" onClick={onCancel}>
            ✕
          </button>
        </div>

        <div className="editor-body">
          {/* ---- 왼쪽: 장 목록 ---- */}
          <aside className="editor-pages">
            {pages.map((p, i) => (
              <button
                key={i}
                className={i === pageIndex ? 'editor-page active' : 'editor-page'}
                onClick={() => {
                  setPageIndex(i)
                  setSelectedId(null)
                }}
              >
                <SlideCanvas slide={p} />
                <span>{i + 1}</span>
              </button>
            ))}
            <div className="editor-page-actions">
              <button className="ghost" onClick={addPage}>
                + 새 장
              </button>
              <button className="ghost" onClick={duplicatePage}>
                복제
              </button>
              <button className="ghost" onClick={removePage} disabled={pages.length === 1}>
                삭제
              </button>
            </div>
          </aside>

          {/* ---- 가운데: 편집 화면 (빈 곳 누르면 선택 해제) ---- */}
          <div
            className="editor-canvas"
            onPointerDown={(e) => {
              if (!(e.target as HTMLElement).closest('.custom-box')) setSelectedId(null)
            }}
          >
            <CustomSlideView slide={page} selectedId={selectedId} onBoxPointerDown={onBoxPointerDown} />
          </div>

          {/* ---- 오른쪽: 배경 · 글상자 설정 ---- */}
          <aside className="editor-props">
            <section className="settings-group">
              <h3>배경</h3>
              <div className="swatch-row">
                {swatchColors.map((c) => (
                  <button
                    key={c}
                    className={
                      page.background.type === 'color' && page.background.color === c ? 'swatch small active' : 'swatch small'
                    }
                    style={{ background: c }}
                    onClick={() => setBackground({ type: 'color', color: c })}
                    title={c}
                  />
                ))}
              </div>
              <div className="choice-row">
                <button className="choice" onClick={pickImage}>
                  이미지 불러오기
                </button>
                <button className="choice" onClick={applyBgToAll} disabled={pages.length === 1}>
                  모든 장에 적용
                </button>
              </div>

              {/* 자료실에서: ① 분류 → ② PPT → ③ 장 */}
              <select value={bgCategory} onChange={(e) => changeBgCategory(e.target.value as LibraryCategory | '')}>
                <option value="">자료실에서 배경 가져오기 · 분류 선택…</option>
                {LIBRARY_CATEGORIES.map((c) => (
                  <option key={c} value={c} disabled={countIn(c) === 0}>
                    {KIND_LABEL[c]} ({countIn(c)})
                  </option>
                ))}
              </select>

              {bgCategory && (
                <select value={bgEntryId} onChange={(e) => setBgEntryId(e.target.value)}>
                  <option value="">{KIND_LABEL[bgCategory]} 중에서 PPT 선택…</option>
                  {bgEntries.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              )}

              {bgEntry && (
                <div className="editor-bg-grid">
                  {Array.from({ length: bgEntry.pageCount }, (_, i) => {
                    const src = `library://page/${bgEntry.id}/${i + 1}`
                    return (
                      <button key={i} className="editor-bg-thumb" onClick={() => setBackground({ type: 'image', src })}>
                        <img src={src} alt="" loading="lazy" />
                      </button>
                    )
                  })}
                </div>
              )}
            </section>

            <section className="settings-group">
              <h3>글상자</h3>
              <button className="choice" onClick={addBox}>
                + 글상자 추가
              </button>

              {selected ? (
                <>
                  {/* 글자 입력: 일부만 골라서 B · I · U */}
                  <RichTextEditor
                    key={`${selected.id}-${styleVersion}`}
                    box={selected}
                    onChange={(patch) => updateBox(selected.id, patch)}
                  />
                  <select
                    value={selected.font}
                    onChange={(e) => updateBox(selected.id, { font: e.target.value as FontKey })}
                  >
                    {FONTS.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <div className="choice-row">
                    <span className="editor-label">크기</span>
                    <button className="choice" onClick={() => updateBox(selected.id, { size: clamp(selected.size - 1, 2, 30) })}>
                      −
                    </button>
                    <strong>{selected.size}</strong>
                    <button className="choice" onClick={() => updateBox(selected.id, { size: clamp(selected.size + 1, 2, 30) })}>
                      +
                    </button>
                  </div>

                  <div className="choice-row">
                    <span className="editor-label">색</span>
                    {['#FFFFFF', '#111318', '#FFD666', '#F2E6CC'].map((c) => (
                      <button
                        key={c}
                        className={selected.color.toLowerCase() === c.toLowerCase() ? 'swatch small active' : 'swatch small'}
                        style={{ background: c }}
                        onClick={() => updateBox(selected.id, { color: c })}
                      />
                    ))}
                    <label className="choice custom">
                      <input
                        type="color"
                        value={selected.color}
                        onChange={(e) => updateBox(selected.id, { color: e.target.value })}
                      />
                      직접
                    </label>
                  </div>

                  <div className="choice-row">
                    <span className="editor-label">전체</span>
                    {(
                      [
                        ['bold', '굵게'],
                        ['italic', '기울임'],
                        ['underline', '밑줄']
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        className={selected[key] ? 'choice active' : 'choice'}
                        onClick={() => {
                          updateBox(selected.id, toggleWhole(selected, key))
                          setStyleVersion((v) => v + 1)
                        }}
                        title={`글상자 글자 전체를 ${label}`}
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      className={selected.shadow ? 'choice active' : 'choice'}
                      onClick={() => updateBox(selected.id, { shadow: !selected.shadow })}
                    >
                      그림자
                    </button>
                  </div>

                  <div className="choice-row">
                    {(['left', 'center', 'right'] as const).map((a) => (
                      <button
                        key={a}
                        className={selected.align === a ? 'choice active' : 'choice'}
                        onClick={() => updateBox(selected.id, { align: a })}
                      >
                        {a === 'left' ? '왼쪽' : a === 'center' ? '가운데' : '오른쪽'}
                      </button>
                    ))}
                  </div>

                  <div className="choice-row">
                    <button className="choice" onClick={() => updateBox(selected.id, { x: (100 - selected.w) / 2 })}>
                      가로 가운데로
                    </button>
                    <button className="choice danger" onClick={() => removeBox(selected.id)}>
                      글상자 삭제
                    </button>
                  </div>
                </>
              ) : (
                <p className="settings-note">
                  글상자를 누르면 여기서 글자·글꼴·크기를 바꿀 수 있어요. 끌어서 옮기고, 오른쪽 아래 손잡이로
                  너비를 조절해요.
                </p>
              )}
            </section>
          </aside>
        </div>

        {/* ---- 아래: 자료실 저장 (왼쪽) + 예배 순서 (오른쪽) ---- */}
        <div className="editor-foot">
          <div className="editor-save">
            <span>자료실에 저장</span>
            <select value={saveCategory} onChange={(e) => setSaveCategory(e.target.value as LibraryCategory)}>
              {LIBRARY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'hymn' ? '찬송가 (따로 올린 찬송)' : KIND_LABEL[c]}
                </option>
              ))}
            </select>
            <button className="ghost" onClick={saveToLibrary}>
              저장
            </button>
            {saveMessage && <span className="editor-save-msg">{saveMessage}</span>}
          </div>

          <div className="split-actions">
            <button className="ghost" onClick={onCancel}>
              취소
            </button>
            <button className="ghost" onClick={() => finish(false)}>
              예배 순서에 추가
            </button>
            <button onClick={() => finish(true)}>추가하고 바로 송출 ▶</button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default SlideEditor
import { useEffect, useRef, useState } from 'react'
import type { TextBox } from '../../../shared/types'
import { boxToDom, domToRuns, runsToPatch } from '../richText'

type Props = {
  box: TextBox
  onChange: (patch: Partial<TextBox>) => void
}

type Active = { bold: boolean; italic: boolean; underline: boolean }

// 글상자 글자 입력칸: 글자를 드래그로 고른 뒤 B · I · U (Ctrl+B / I / U)
// 고른 글자에만 적용돼요 → TextBox.runs 에 조각으로 저장
function RichTextEditor({ box, onChange }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<Active>({ bold: false, italic: false, underline: false })

  // 다른 글상자를 고르면 그 글상자 내용으로 다시 그리기 (타자 치는 중엔 다시 그리지 않음)
  useEffect(() => {
    if (ref.current) boxToDom(box, ref.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.id])

  // 커서가 있는 곳의 꾸밈 상태 → 버튼 켜짐 표시
  useEffect(() => {
    const onSelect = (): void => {
      const sel = document.getSelection()
      if (!ref.current || !sel || !ref.current.contains(sel.anchorNode)) return
      setActive({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline')
      })
    }
    document.addEventListener('selectionchange', onSelect)
    return () => document.removeEventListener('selectionchange', onSelect)
  }, [])

  // 빈 칸에 처음 타자를 칠 때도 글상자 전체 모양(기본: 굵게)으로 써지게
  // → 빈 칸이면 <b><i><u>(보이지 않는 글자)</u></i></b> 를 넣고 커서를 그 안에 두기
  const seedTypingStyle = (): void => {
    const el = ref.current
    if (!el || el.textContent?.replace(/\u200B/g, '') !== '') return
    if (!box.bold && !box.italic && !box.underline) return
    const text = document.createTextNode('\u200B')
    let node: Node = text
    if (box.underline) node = wrapIn('u', node)
    if (box.italic) node = wrapIn('i', node)
    if (box.bold) node = wrapIn('b', node)
    el.replaceChildren(node)
    const range = document.createRange()
    range.setStart(text, 1)
    range.collapse(true)
    const sel = document.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }

  // 편집칸 내용 → 글상자에 저장
  const emit = (): void => {
    if (!ref.current) return
    if (ref.current.textContent?.replace(/\u200B/g, '') === '') {
      // 다 지웠으면 글자만 비우고 모양은 그대로 + 다음 타자도 같은 모양으로
      onChange({ text: '', runs: undefined })
      seedTypingStyle()
      return
    }
    onChange(runsToPatch(domToRuns(ref.current)))
  }

  // B · I · U 버튼 (mousedown에서 처리해야 고른 글자가 풀리지 않아요)
  const apply = (e: React.MouseEvent, command: 'bold' | 'italic' | 'underline'): void => {
    e.preventDefault()
    ref.current?.focus()
    document.execCommand(command)
    emit()
    setActive((a) => ({ ...a, [command]: document.queryCommandState(command) }))
  }

  return (
    <div className="rich-editor">
      <div className="rich-toolbar">
        <button
          className={active.bold ? 'rich-btn on' : 'rich-btn'}
          onMouseDown={(e) => apply(e, 'bold')}
          title="굵게 (Ctrl+B)"
        >
          <b>B</b>
        </button>
        <button
          className={active.italic ? 'rich-btn on' : 'rich-btn'}
          onMouseDown={(e) => apply(e, 'italic')}
          title="기울임 (Ctrl+I)"
        >
          <i>I</i>
        </button>
        <button
          className={active.underline ? 'rich-btn on' : 'rich-btn'}
          onMouseDown={(e) => apply(e, 'underline')}
          title="밑줄 (Ctrl+U)"
        >
          <u>U</u>
        </button>
        <span className="rich-hint">글자를 고른 뒤 누르면 고른 글자에만</span>
      </div>
      <div
        ref={ref}
        className="editor-text rich-input"
        contentEditable
        suppressContentEditableWarning
        data-placeholder="글자를 입력하세요 (Enter로 줄바꿈)"
        onInput={emit}
        onFocus={() => requestAnimationFrame(seedTypingStyle)}
        onKeyDown={(e) => {
          // Enter = 줄바꿈 하나 (div가 생기지 않게)
          if (e.key === 'Enter') {
            e.preventDefault()
            document.execCommand('insertLineBreak')
            emit()
          }
        }}
        onPaste={(e) => {
          // 붙여넣기는 글자만 (다른 곳의 글꼴·색이 따라오지 않게)
          e.preventDefault()
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
        }}
      />
    </div>
  )
}

function wrapIn(tag: string, child: Node): HTMLElement {
  const w = document.createElement(tag)
  w.appendChild(child)
  return w
}

export default RichTextEditor
import { useState } from 'react'
import type { ServiceItem } from '../../../shared/types'
import { KIND_LABEL } from '../labels'

type Props = {
  items: ServiceItem[]
  activeId: string | null
  liveItemId: string | null
  onSelect: (id: string) => void
  onRemove: (id: string) => void
  onReorder: (id: string, toIndex: number) => void
  onRename: (id: string, title: string) => void // 이름 바꾸기 (이 예배 순서에만)
}

function OrderList({
  items,
  activeId,
  liveItemId,
  onSelect,
  onRemove,
  onReorder,
  onRename
}: Props): React.JSX.Element {
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null) // 이름 바꾸는 중인 항목
  const [editText, setEditText] = useState('')

  const resetDrag = (): void => {
    setDragId(null)
    setDropIndex(null)
  }

  const startRename = (item: ServiceItem): void => {
    setEditingId(item.id)
    setEditText(item.title)
  }

  const finishRename = (save: boolean): void => {
    if (save && editingId) onRename(editingId, editText)
    setEditingId(null)
  }

  if (items.length === 0) {
    return <p className="order-empty">아직 순서가 없어요. 본문을 추가하거나 자료실에서 고르세요.</p>
  }

  return (
    <ol className="order-list">
      {items.map((item, i) => {
        let className = 'order-item'
        if (item.id === activeId) className += ' active'
        if (item.id === liveItemId) className += ' live'
        if (item.id === dragId) className += ' dragging'
        if (dropIndex === i) className += ' drop-before'
        if (dropIndex === items.length && i === items.length - 1) className += ' drop-after'
        const unit = item.kind === 'bible' ? '절' : '장'
        const isSplit = item.slides[0]?.kind === 'split'
        const editing = item.id === editingId

        return (
          <li
            key={item.id}
            className={className}
            draggable={!editing} // 이름 고치는 중엔 끌기 끄기 (글자 선택이 되게)
            onClick={() => !editing && onSelect(item.id)}
            onDragStart={(e) => {
              setDragId(item.id)
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', item.id)
            }}
            onDragOver={(e) => {
              e.preventDefault()
              const rect = e.currentTarget.getBoundingClientRect()
              const after = e.clientY > rect.top + rect.height / 2
              setDropIndex(after ? i + 1 : i)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId !== null && dropIndex !== null) onReorder(dragId, dropIndex)
              resetDrag()
            }}
            onDragEnd={resetDrag}
          >
            <span className="order-handle" title="끌어서 순서 바꾸기">
              ⋮⋮
            </span>
            <span className="order-num">{i + 1}</span>

            <div className="order-body">
              <div className="order-title">
                <span className={`order-tag ${item.kind}`}>
                  {isSplit ? '분할' : KIND_LABEL[item.kind]}
                </span>
                {editing ? (
                  <input
                    className="order-rename"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      e.stopPropagation() // ↑↓·Space 같은 송출 단축키로 번지지 않게
                      if (e.key === 'Enter') finishRename(true)
                      if (e.key === 'Escape') finishRename(false)
                    }}
                    onBlur={() => finishRename(true)}
                    autoFocus
                    onFocus={(e) => e.target.select()}
                  />
                ) : (
                  <strong
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      startRename(item)
                    }}
                    title="더블클릭하면 이름 바꾸기"
                  >
                    {item.title}
                  </strong>
                )}
              </div>
              <small>
                {item.sub && <span className="order-sub">{item.sub} · </span>}
                {item.slides.length}
                {unit}
              </small>
            </div>

            {item.id === liveItemId && <span className="order-live">송출</span>}

            <div className="order-actions">
              <button
                title="이름 바꾸기"
                onClick={(e) => {
                  e.stopPropagation()
                  startRename(item)
                }}
              >
                ✎
              </button>
              <button
                title="삭제"
                onClick={(e) => {
                  e.stopPropagation()
                  onRemove(item.id)
                }}
              >
                ✕
              </button>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export default OrderList
import { useState } from 'react'
import type { LibraryEntry } from '../../../shared/types'
import CustomSlideView from './CustomSlideView'

type Props = {
  entry: LibraryEntry
  onAdd: (pages?: number[]) => void // pages 없으면 전체 / 있으면 고른 장(1부터, 고른 순서)
  onBack?: () => void // 번호 버튼 화면에서 들어왔을 때 '돌아가기'
}

// 자료 한 개의 페이지 미리보기 + 페이지 골라 넣기
// - 기본은 [전체]: 그대로 추가하면 모든 장
// - [페이지 선택]: 누른 순서대로 번호가 붙고, 고른 장만 추가 (Shift+클릭 = 범위)
// - 한 장을 더블클릭하면 그 장만 바로 추가
function PagePicker({ entry, onAdd, onBack }: Props): React.JSX.Element {
  const [picking, setPicking] = useState(false) // 페이지 선택 모드인지
  const [picked, setPicked] = useState<number[]>([]) // 고른 장 (고른 순서대로)
  const [last, setLast] = useState<number | null>(null) // Shift 범위 시작점

  const pages = Array.from({ length: entry.pageCount }, (_, i) => i + 1)

  const startPicking = (): void => {
    setPicking(true)
    setPicked([])
    setLast(null)
  }

  const pickAll = (): void => {
    setPicking(false)
    setPicked([])
    setLast(null)
  }

  // 장 누르기: 전체 모드에서 누르면 '페이지 선택'으로 바뀌면서 그 장이 골라짐
  const clickPage = (n: number, shift: boolean): void => {
    if (!picking) {
      setPicking(true)
      setPicked([n])
      setLast(n)
      return
    }
    if (shift && last !== null) {
      // 범위: last ~ n 사이를 순서대로 더하기 (이미 고른 건 그대로)
      const [from, to] = last < n ? [last, n] : [n, last]
      const range = pages.filter((p) => p >= from && p <= to && !picked.includes(p))
      setPicked([...picked, ...range])
    } else {
      setPicked(picked.includes(n) ? picked.filter((p) => p !== n) : [...picked, n])
    }
    setLast(n)
  }

  const count = picking ? picked.length : entry.pageCount
  const add = (): void => onAdd(picking ? picked : undefined)

  return (
    <div className="page-picker">
      <div className="picker-top">
        {onBack && (
          <button className="ghost picker-back" onClick={onBack}>
            ← 번호로
          </button>
        )}
        <strong className="picker-title">{entry.title}</strong>
        <span className="picker-info">
          {picking
            ? `페이지 선택 중 · ${entry.pageCount}장 중 ${picked.length}장`
            : `${entry.pageCount}장`}
        </span>
        <div className="picker-mode">
          <button className={picking ? '' : 'on'} onClick={pickAll}>
            전체 {entry.pageCount}장
          </button>
          <button className={picking ? 'on' : ''} onClick={startPicking}>
            페이지 선택
          </button>
        </div>
      </div>

      <div className="picker-grid">
        {pages.map((n) => {
          const order = picked.indexOf(n) + 1 // 0이면 안 고름
          const custom = entry.custom?.[n - 1]
          return (
            <button
              key={n}
              className={order > 0 ? 'picker-page picked' : 'picker-page'}
              onClick={(e) => clickPage(n, e.shiftKey)}
              onDoubleClick={() => onAdd([n])}
              title="누르면 선택 · 더블클릭하면 이 장만 바로 추가"
            >
              <span className="picker-thumb">
                {custom ? (
                  <CustomSlideView slide={custom} />
                ) : (
                  <img
                    src={`library://page/${entry.id}/${n}`}
                    alt={`${n}장`}
                    loading="lazy"
                    draggable={false}
                  />
                )}
                {picking && <span className="picker-check">{order > 0 ? order : ''}</span>}
              </span>
              <span className="picker-num">
                {n}
                {entry.verses?.[n - 1] ? ` · ${entry.verses[n - 1]}절` : ''}
              </span>
            </button>
          )
        })}
      </div>

      <div className="picker-bar">
        <span className="picker-hint">
          {picking
            ? '누른 순서대로 들어가요 · Shift+클릭 = 범위 · 더블클릭 = 그 장만 바로'
            : '그대로 추가하면 전체 · 장을 누르거나 [페이지 선택]으로 골라 넣기'}
        </span>
        {picking && (
          <button className="ghost" onClick={() => setPicked([])} disabled={picked.length === 0}>
            선택 해제
          </button>
        )}
        <button onClick={add} disabled={count === 0}>
          {picking ? `${count}장` : `전체 ${count}장`} 추가하고 송출 ▶
        </button>
      </div>
    </div>
  )
}

export default PagePicker
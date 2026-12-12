import { useEffect, useState } from 'react'
import { toDotted, weekdayLabel } from '../../../shared/dates'
import type { ServiceYear } from '../../../shared/types'

type Props = {
  myComputer: string // 이 컴퓨터 이름 (다른 컴퓨터에서 저장한 예배를 눈에 띄게)
  onPick: (date: string) => void
  onClose: () => void
}

function ServiceBrowser({ myComputer, onPick, onClose }: Props): React.JSX.Element {
  const [years, setYears] = useState<ServiceYear[] | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [openYears, setOpenYears] = useState<Set<string>>(new Set())
  const [openMonths, setOpenMonths] = useState<Set<string>>(new Set())

  // 목록 받아오기 (처음 열 때 + 삭제 후 새로고침)
  const refresh = async (): Promise<void> => {
    try {
      setYears(await window.api.listServices())
    } catch (e) {
      setError(`목록을 불러오지 못했어요: ${String(e)}`)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const toggle = (set: Set<string>, key: string): Set<string> => {
    const next = new Set(set)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  }

  // 저장된 예배 지우기
  const remove = async (date: string, name: string): Promise<void> => {
    const label = `${toDotted(date)} ${name}`
    if (!window.confirm(`'${label}'을(를) 지울까요?\n지운 예배 순서는 되돌릴 수 없어요.`)) return
    try {
      await window.api.deleteService(date)
      await refresh()
      setMessage(`'${label}'을(를) 지웠어요`)
    } catch (e) {
      setError(`지우기 실패: ${String(e)}`)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>예배 순서 불러오기</h2>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        {error && <p className="error">{error}</p>}
        {message && <p className="library-message">{message}</p>}
        {years === null && !error && <p className="modal-empty">불러오는 중…</p>}
        {years?.length === 0 && <p className="modal-empty">저장된 예배가 아직 없어요</p>}

        <div className="service-tree">
          {years?.map((y) => {
            const yearOpen = openYears.has(y.year)
            return (
              <section key={y.year} className="tree-year">
                <button
                  className="tree-toggle year"
                  onClick={() => setOpenYears((s) => toggle(s, y.year))}
                >
                  <span className="tree-arrow">{yearOpen ? '▾' : '▸'}</span>
                  {y.year}년
                </button>

                {yearOpen &&
                  y.months.map((m) => {
                    const monthKey = `${y.year}-${m.month}`
                    const monthOpen = openMonths.has(monthKey)
                    return (
                      <div key={monthKey} className="tree-month">
                        <button
                          className="tree-toggle month"
                          onClick={() => setOpenMonths((s) => toggle(s, monthKey))}
                        >
                          <span className="tree-arrow">{monthOpen ? '▾' : '▸'}</span>
                          {Number(m.month)}월<small>{m.services.length}개</small>
                        </button>

                        {monthOpen && (
                          <ul>
                            {m.services.map((s) => (
                              <li key={s.date} className="tree-row">
                                <button className="tree-item" onClick={() => onPick(s.date)}>
                                  <span className="tree-date">
                                    {toDotted(s.date)} ({weekdayLabel(s.date)})
                                  </span>
                                  <span className="tree-name">{s.name}</span>
                                  {/* 어느 컴퓨터에서 저장했는지 (다른 컴퓨터면 파란색) */}
                                  {s.computer && (
                                    <span
                                      className={
                                        s.computer === myComputer
                                          ? 'tree-computer'
                                          : 'tree-computer other'
                                      }
                                      title={
                                        s.savedAt
                                          ? `저장: ${new Date(s.savedAt).toLocaleString()}`
                                          : ''
                                      }
                                    >
                                      💻 {s.computer}
                                    </span>
                                  )}
                                  <small>{s.count}개</small>
                                </button>
                                <button
                                  className="tree-remove"
                                  onClick={() => remove(s.date, s.name)}
                                  title="이 예배 순서 지우기"
                                >
                                  ✕
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )
                  })}
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default ServiceBrowser
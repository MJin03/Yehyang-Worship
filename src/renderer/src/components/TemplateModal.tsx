import { useEffect, useState } from 'react'
import type { ServiceItem, ServiceTemplate } from '../../../shared/types'

type Props = {
  currentName: string // 지금 예배 이름 (템플릿 이름 기본값)
  currentItems: ServiceItem[] // 지금 예배 순서
  onApply: (template: ServiceTemplate) => void // 템플릿 불러오기
  onClose: () => void
}

// 템플릿 안 순서를 짧게 보여주기 (예: '찬송가 · 교독문 · 성경 …')
function preview(items: ServiceItem[]): string {
  const titles = items.slice(0, 4).map((it) => it.title)
  return titles.join(' · ') + (items.length > 4 ? ' …' : '')
}

function TemplateModal({ currentName, currentItems, onApply, onClose }: Props): React.JSX.Element {
  const [templates, setTemplates] = useState<ServiceTemplate[] | null>(null)
  const [name, setName] = useState(currentName)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    window.api
      .listTemplates()
      .then(setTemplates)
      .catch((e) => setError(`목록을 불러오지 못했어요: ${String(e)}`))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const canSave = currentItems.length > 0 && name.trim() !== ''

  const save = async (): Promise<void> => {
    if (!canSave) return
    setError('')
    try {
      const next = await window.api.saveTemplate(name.trim(), currentItems)
      if (next) {
        setTemplates(next)
        setMessage(`'${name.trim()}' 템플릿으로 저장했어요`)
      }
    } catch (e) {
      setError(`저장 실패: ${String(e)}`)
    }
  }

  const remove = async (t: ServiceTemplate): Promise<void> => {
    if (!window.confirm(`'${t.name}' 템플릿을 지울까요?\n(저장된 예배 순서는 그대로 남아요)`))
      return
    try {
      setTemplates(await window.api.deleteTemplate(t.name))
      setMessage(`'${t.name}' 템플릿을 지웠어요`)
    } catch (e) {
      setError(`지우기 실패: ${String(e)}`)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal template-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>예배 순서 템플릿</h2>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        {/* ---- 지금 순서를 템플릿으로 저장 ---- */}
        <section className="template-save">
          <p className="template-label">
            지금 예배 순서 <strong>{currentItems.length}개</strong>를 템플릿으로 저장
          </p>
          <div className="add-row">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
              placeholder="템플릿 이름 (예: 주일 예배)"
            />
            <button onClick={save} disabled={!canSave}>
              저장
            </button>
          </div>
          {currentItems.length === 0 && (
            <p className="template-note">예배 순서가 비어 있어서 저장할 수 없어요</p>
          )}
        </section>

        {error && <p className="error">{error}</p>}
        {message && <p className="library-message">{message}</p>}

        {/* ---- 저장된 템플릿 ---- */}
        <p className="template-label">저장된 템플릿 · 누르면 불러와요</p>
        {templates === null && !error && <p className="modal-empty">불러오는 중…</p>}
        {templates?.length === 0 && (
          <p className="modal-empty">
            아직 템플릿이 없어요. <br />
            주일 예배 순서를 한 번 만들고 위에서 저장해두면, 다음 주에는 불러와서 본문·찬송만 바꾸면
            돼요.
          </p>
        )}

        <ul className="template-list">
          {templates?.map((t) => (
            <li key={t.name} className="tree-row">
              <button className="tree-item" onClick={() => onApply(t)}>
                <span className="tree-date">{t.name}</span>
                <span className="tree-name">{preview(t.items)}</span>
                <small>{t.items.length}개</small>
              </button>
              <button className="tree-remove" onClick={() => remove(t)} title="이 템플릿 지우기">
                ✕
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default TemplateModal
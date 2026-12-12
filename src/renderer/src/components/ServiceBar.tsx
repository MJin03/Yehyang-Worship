import { weekdayLabel } from '../../../shared/dates'

type Props = {
  name: string
  date: string // 'YYYY-MM-DD'
  status: string
  onNameChange: (name: string) => void
  onDateChange: (date: string) => void
  onNew: () => void
  onOpen: () => void
  onSave: () => void
  onTemplate: () => void // 템플릿 창 열기
}

function ServiceBar(props: Props): React.JSX.Element {
  const { name, date, status, onNameChange, onDateChange, onNew, onOpen, onSave, onTemplate } = props

  const leaveOnKey = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
  }

  return (
    <div className="service-bar">
      <div className="service-info">
        <div className="service-date-row">
          <input
            type="date"
            className="service-date"
            value={date}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            onKeyDown={leaveOnKey}
          />
          <span className="service-weekday">{weekdayLabel(date)}요일</span>
        </div>
        <input
          className="service-name"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={leaveOnKey}
          title="예배 이름 (클릭해서 수정)"
        />
      </div>
      <div className="service-actions">
        <button onClick={onNew}>새 예배</button>
        <button onClick={onOpen}>불러오기</button>
        <button onClick={onSave}>저장</button>
        <button className='ghost' onClick={onTemplate} title="예배 순서 템플릿 저장·불러오기">템플릿</button>
      </div>
      {status && <p className="service-status">{status}</p>}
    </div>
  )
}

export default ServiceBar
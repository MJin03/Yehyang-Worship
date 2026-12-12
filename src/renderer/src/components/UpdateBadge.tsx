import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../../shared/types'

// 로고 아래 작은 버전 표시 + 업데이트 상태
// - 평소: 'v1.0.1' (누르면 업데이트 확인)
// - 새 버전 받는 중: '새 버전 받는 중 37%'
// - 받기 끝: '새 버전 1.0.2 · 다시 시작' 버튼
function UpdateBadge(): React.JSX.Element {
  const [version, setVersion] = useState('')
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' })
  const [manual, setManual] = useState(false) // 직접 눌러서 확인했는지 (그때만 '최신이에요'·실패 안내)

  useEffect(() => {
    window.api.getAppVersion().then(setVersion)
    window.api.getUpdateStatus().then(setStatus)
    return window.api.onUpdateStatus(setStatus)
  }, [])

  // 안내 문구는 4초 뒤에 사라지게
  useEffect(() => {
    if (!manual || (status.state !== 'none' && status.state !== 'error')) return
    const timer = window.setTimeout(() => setManual(false), 4000)
    return () => window.clearTimeout(timer)
  }, [manual, status.state])

  const check = (): void => {
    setManual(true)
    window.api.checkForUpdates()
  }

  const install = (): void => {
    const ok = window.confirm(
      `새 버전 ${status.version ?? ''}을(를) 설치하려면 프로그램을 다시 시작해야 해요.\n` +
        '지금 다시 시작할까요? (예배 중이면 나중에 하세요. 프로그램을 끄면 자동으로 설치돼요)'
    )
    if (ok) window.api.installUpdate()
  }

  if (status.state === 'ready') {
    return (
      <button
        className="update-badge ready"
        onClick={install}
        title="누르면 다시 시작해서 설치해요"
      >
        새 버전 {status.version} · 다시 시작
      </button>
    )
  }

  if (status.state === 'downloading') {
    return <span className="update-badge busy">새 버전 받는 중 {status.percent ?? 0}%</span>
  }

  let text = version ? `v${version}` : ''
  if (manual && status.state === 'checking') text = '업데이트 확인 중…'
  if (manual && status.state === 'none') text = '최신 버전이에요'
  if (manual && status.state === 'error') {
    text = status.message?.startsWith('개발 모드')
      ? '개발 모드라 확인 안 해요'
      : '확인 실패 (인터넷 연결 확인)'
  }

  return (
    <button
      className="update-badge"
      onClick={check}
      title={status.message ?? '누르면 새 버전이 있는지 확인해요'}
    >
      {text}
    </button>
  )
}

export default UpdateBadge
import { useEffect, useState } from 'react'
import type { ShareStatus } from '../../../shared/types'

// 화면 설정 › 자료 공유 (구글 드라이브 등으로 집 ↔ 교회)
function ShareSettings(): React.JSX.Element {
  const [status, setStatus] = useState<ShareStatus | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    window.api.getShareStatus().then((s) => {
      setStatus(s)
      setName(s.computerName)
    })
  }, [])

  // 공유 폴더 고르기 / 끄기는 끝나면 프로그램이 다시 시작돼요
  const run = async (job: () => Promise<boolean>, doing: string): Promise<void> => {
    setBusy(true)
    setMessage(doing)
    try {
      const restarting = await job()
      if (!restarting) setMessage('')
    } catch (e) {
      setMessage(`실패: ${String(e).replace(/^.*Error: /, '')}`)
    } finally {
      setBusy(false)
    }
  }

  const saveName = async (): Promise<void> => {
    if (!status || name.trim() === status.computerName) return
    const next = await window.api.renameComputer(name)
    setStatus(next)
    setName(next.computerName)
    setMessage(`이 컴퓨터 이름을 '${next.computerName}'(으)로 바꿨어요`)
  }

  const reload = async (): Promise<void> => {
    setStatus(await window.api.reloadData())
    setMessage('자료실·템플릿을 다시 읽었어요')
  }

  if (!status) return <section className="settings-group" />

  const time = new Date(status.loadedAt)
  const loaded = `${time.getHours()}:${String(time.getMinutes()).padStart(2, '0')}`

  return (
    <section className="settings-group share-settings">
      <h3>자료 공유 (집 ↔ 교회)</h3>
      <p className="settings-note">
        두 컴퓨터에서 구글 드라이브(데스크톱 앱)의 같은 폴더를 고르면, 자료실·예배 순서·템플릿을
        같이 써요. 화면 설정은 컴퓨터마다 따로예요.
      </p>

      <div className="share-row">
        <span className="editor-label">자료 폴더</span>
        <code className="share-path" title={status.dataDir}>
          {status.dataDir}
        </code>
      </div>

      <div className={status.shared ? 'share-state on' : 'share-state'}>
        {status.shared ? `● 공유 폴더 사용 중 · ${loaded}에 읽음` : '이 컴퓨터에만 저장 중'}
        {status.readOnly && ' · 보기만 하기 모드'}
      </div>

      <div className="choice-row">
        <button
          className="choice"
          onClick={() => run(window.api.chooseSharedFolder, '폴더를 고르는 중…')}
          disabled={busy}
        >
          {status.shared ? '공유 폴더 바꾸기' : '공유 폴더 고르기'}
        </button>
        {status.shared && (
          <>
            <button className="choice" onClick={reload} disabled={busy}>
              지금 다시 읽기
            </button>
            <button
              className="choice danger"
              onClick={() => run(window.api.stopSharing, '공유를 끄는 중…')}
              disabled={busy}
            >
              공유 끄기
            </button>
          </>
        )}
      </div>

      <div className="share-row">
        <span className="editor-label">이 컴퓨터 이름</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && saveName()}
          placeholder="예: 교회 노트북"
          maxLength={30}
        />
      </div>

      {message && <p className="settings-note">{message}</p>}
    </section>
  )
}

export default ShareSettings
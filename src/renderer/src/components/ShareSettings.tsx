import { useEffect, useState } from 'react'
import type { ShareStatus } from '../../../shared/types'

// 화면 설정 › 받은 자료함 · 자료 공유 (구글 드라이브)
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

  // ---- 받은 자료함 폴더 ----

  const chooseInbox = async (): Promise<void> => {
    const next = await window.api.chooseInboxFolder()
    if (!next) return // 취소
    setStatus(next)
    setMessage('받은 자료함 폴더를 바꿨어요. 자료실은 이 컴퓨터에 그대로 있어요.')
  }

  const resetInbox = async (): Promise<void> => {
    setStatus(await window.api.resetInboxFolder())
    setMessage('받은 자료함을 기본 위치로 되돌렸어요')
  }

  // ---- 이 컴퓨터 이름 · 다시 읽기 ----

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
    <>
      {/* ---- 받은 자료함: 드라이브 폴더 하나만 연결 (자료실은 이 컴퓨터에) ---- */}
      <section className="settings-group share-settings">
        <h3>받은 자료함</h3>
        <p className="settings-note">
          구글 드라이브(데스크톱 앱) 안의 폴더를 고르면, 집이나 휴대폰에서 그 폴더에 넣은 파일을
          자료실 › 📥 받은 자료함에서 바로 넣을 수 있어요. 자료실은 이 컴퓨터에 그대로 있어요.
        </p>

        <div className="share-row">
          <span className="editor-label">폴더</span>
          <code className="share-path" title={status.inboxDir}>
            {status.inboxDir}
          </code>
        </div>

        <div className={status.inboxCustom ? 'share-state on' : 'share-state'}>
          {status.inboxCustom ? '● 고른 폴더에서 받는 중' : '기본 위치 (이 컴퓨터 자료 폴더 안)'}
        </div>

        <div className="choice-row">
          <button className="choice" onClick={chooseInbox} disabled={busy}>
            {status.inboxCustom ? '폴더 바꾸기' : '받은 자료함 폴더 고르기'}
          </button>
          <button className="choice" onClick={() => window.api.openInbox()} disabled={busy}>
            폴더 열기
          </button>
          {status.inboxCustom && (
            <button className="choice" onClick={resetInbox} disabled={busy}>
              기본 위치로
            </button>
          )}
        </div>
      </section>

      {/* ---- 자료 공유: 자료실·예배 순서·템플릿까지 두 컴퓨터가 같이 쓰기 ---- */}
      <section className="settings-group share-settings">
        <h3>자료 공유 (자료실·예배 순서까지 같이 쓰기)</h3>
        <p className="settings-note">
          집에서도 예배 순서를 짜려면 두 컴퓨터에서 같은 드라이브 폴더를 고르세요. 자료실·예배
          순서·템플릿이 그 폴더로 옮겨가요. 받은 자료함만 쓸 거라면 고르지 않아도 돼요.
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
    </>
  )
}

export default ShareSettings
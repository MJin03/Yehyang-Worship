import { useEffect } from 'react'
import type { DisplaySettings, Slide } from '../../../shared/types'
import {
  DEFAULT_DISPLAY,
  PALETTE_DARK,
  PALETTE_LIGHT,
  autoTextColor
} from '../../../shared/display'
import SlideCanvas from './SlideCanvas'
import ShareSettings from './ShareSettings'

type Props = {
  value: DisplaySettings
  sample: Slide | null // 미리보기에 쓸 화면 (지금 TV 구절, 없으면 예시)
  onChange: (next: DisplaySettings) => void
  onClose: () => void
}

const EXAMPLE: Slide = { kind: 'text', ref: '창 1:1', text: '태초에 하나님이 천지를 창조하시니라' }

function DisplaySettingsModal({ value, sample, onChange, onClose }: Props): React.JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // 일부만 바꾸기: { ...지금 설정, 바꿀 칸 }
  const update = (patch: Partial<DisplaySettings>): void => onChange({ ...value, ...patch })

  // 글자 크기: 10%씩, 60% ~ 160% (0.1 단위로 반올림해서 소수 오차 방지)
  const setScale = (scale: number): void =>
    update({ fontScale: Math.round(Math.min(1.6, Math.max(0.6, scale)) * 10) / 10 })

  // 색 칸 하나 (안에 'Aa'를 그 배경의 자동 글자색으로)
  const swatch = (color: string, label?: string): React.JSX.Element => (
    <button
      key={color}
      className={
        value.background.toLowerCase() === color.toLowerCase() ? 'swatch active' : 'swatch'
      }
      style={{ background: color, color: autoTextColor(color) }}
      onClick={() => update({ background: color })}
      title={label ?? color}
    >
      Aa
    </button>
  )

  const preview = sample && sample.kind !== 'image' ? sample : EXAMPLE

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>화면 설정</h2>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <p className="settings-note">
          성경 본문·분할 화면에 바로 적용돼요. PPT(찬송가·교독문)는 원래 디자인 그대로예요.
        </p>

        <SlideCanvas slide={preview} display={value} />

        {/* ---- 배경 ---- */}
        <section className="settings-group">
          <h3>배경</h3>
          <div className="swatch-row">
            {swatch('#000000', '블랙')}
            {swatch('#FFFFFF', '화이트')}
            <label className="swatch custom" title="직접 고르기">
              <input
                type="color"
                value={value.background}
                onChange={(e) => update({ background: e.target.value })}
              />
              직접
            </label>
          </div>
          <div className="swatch-row">{PALETTE_DARK.map((c) => swatch(c))}</div>
          <div className="swatch-row">{PALETTE_LIGHT.map((c) => swatch(c))}</div>
        </section>

        {/* ---- 글자색 ---- */}
        <section className="settings-group">
          <h3>글자색</h3>
          <div className="choice-row">
            <button
              className={value.textColor === 'auto' ? 'choice active' : 'choice'}
              onClick={() => update({ textColor: 'auto' })}
            >
              자동 ({autoTextColor(value.background) === '#ffffff' ? '흰색' : '검정'})
            </button>
            <button
              className={value.textColor.toLowerCase() === '#ffffff' ? 'choice active' : 'choice'}
              onClick={() => update({ textColor: '#ffffff' })}
            >
              흰색
            </button>
            <button
              className={value.textColor.toLowerCase() === '#111318' ? 'choice active' : 'choice'}
              onClick={() => update({ textColor: '#111318' })}
            >
              검정
            </button>
            <label className="choice custom">
              <input
                type="color"
                value={
                  value.textColor === 'auto' ? autoTextColor(value.background) : value.textColor
                }
                onChange={(e) => update({ textColor: e.target.value })}
              />
              직접
            </label>
          </div>
        </section>

        {/* ---- 글자 크기 ---- */}
        <section className="settings-group">
          <h3>글자 크기</h3>
          <div className="choice-row">
            <button className="choice" onClick={() => setScale(value.fontScale - 0.1)}>
              −
            </button>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={value.fontScale}
              onChange={(e) => setScale(Number(e.target.value))}
            />
            <button className="choice" onClick={() => setScale(value.fontScale + 0.1)}>
              +
            </button>
            <strong className="scale-value">{Math.round(value.fontScale * 100)}%</strong>
          </div>
          <p className="settings-note">긴 구절은 이 크기 안에서 화면에 맞게 자동으로 줄어들어요.</p>
        </section>

        {/* ---- 자료 공유 (구글 드라이브) ---- */}
        <ShareSettings />

        <div className="split-actions">
          <button className="ghost" onClick={() => onChange(DEFAULT_DISPLAY)}>
            기본값으로
          </button>
          <button onClick={onClose}>완료</button>
        </div>
      </div>
    </div>
  )
}

export default DisplaySettingsModal
import type { CustomSlide } from '../../../shared/types'
import { fontFamily } from '../fonts'
import { boldStyle, effective, runsOf } from '../richText'


type Props = {
  slide: CustomSlide
  selectedId?: string | null // 편집 중 고른 글상자
  // 편집 모드일 때만: 글상자를 누르면 (move = 옮기기, resize = 너비 조절)
  onBoxPointerDown?: (e: React.PointerEvent, id: string, mode: 'move' | 'resize') => void
}

function CustomSlideView({ slide, selectedId, onBoxPointerDown }: Props): React.JSX.Element {
  const handle = onBoxPointerDown // 있으면 편집 모드
  const bg = slide.background

  return (
    <div className="custom-wrap">
      {/* 16:9 무대: 글상자 위치·크기는 이 무대 대비 % */}
      <div className="custom-stage" style={{ background: bg.type === 'color' ? bg.color : '#000' }}>
        {bg.type === 'image' && <img className="custom-bg" src={bg.src} alt="" draggable={false} />}

        {slide.boxes.map((b) => {
          let className = 'custom-box'
          if (handle) className += ' editable'
          if (b.id === selectedId) className += ' selected'
          return (
            <div
              key={b.id}
              className={className}
              style={{
                left: `${b.x}%`,
                top: `${b.y}%`,
                width: `${b.w}%`,
                fontSize: `${b.size}cqh`, // 무대 높이의 b.size %
                fontFamily: fontFamily(b.font),
                color: b.color,
                textAlign: b.align,
                textShadow: b.shadow ? '0 0.4cqh 1.2cqh rgba(0, 0, 0, 0.6)' : 'none'
              }}
              onPointerDown={handle ? (e) => handle(e, b.id, 'move') : undefined}
            >
              {b.text
                ? // 글자 조각마다 굵게·기울임·밑줄 (조각에 없으면 글상자 전체 설정)
                  runsOf(b).map((r, i) => {
                    const s = effective(b, r)
                    return (
                      <span
                        key={i}
                        style={{
                          ...(s.bold ? boldStyle(b.font) : { fontWeight: 400 }),
                          fontStyle: s.italic ? 'italic' : 'normal',
                          textDecoration: s.underline ? 'underline' : 'none'
                        }}
                      >
                        {r.text}
                      </span>
                    )
                  })
                : handle && <span className="custom-placeholder">글자를 입력하세요</span>}
              {/* 고른 글상자에만: 오른쪽 아래 너비 조절 손잡이 */}
              {handle && b.id === selectedId && (
                <span
                  className="custom-handle"
                  onPointerDown={(e) => {
                    e.stopPropagation() // 글상자 '옮기기'로 번지지 않게
                    handle(e, b.id, 'resize')
                  }}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default CustomSlideView
import type { FontKey, TextBox, TextRun } from '../../shared/types'

// ---------- 글자 조각(runs) 도우미 ----------
// 글상자 글자 일부만 굵게·기울임·밑줄 → text를 조각으로 나눠 저장해요
// 예: '하나님이 세상을 이처럼 ' + [굵게]'사랑하사'

// 글상자의 조각들 (꾸밈이 없으면 text 전체가 한 조각)
export const runsOf = (box: TextBox): TextRun[] =>
  box.runs && box.runs.length > 0 ? box.runs : [{ text: box.text }]

// 조각의 실제 모양: 조각에 정해진 게 있으면 그것, 없으면(undefined) 글상자 전체 설정
export const effective = (box: TextBox, r: TextRun): Required<Omit<TextRun, 'text'>> => ({
  bold: r.bold ?? box.bold,
  italic: r.italic ?? !!box.italic,
  underline: r.underline ?? !!box.underline
})

const sameStyle = (a: TextRun, b: TextRun): boolean =>
  !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline

// 이웃한 같은 모양 조각은 하나로 합치기 + 빈 조각 빼기
export function mergeRuns(runs: TextRun[]): TextRun[] {
  const out: TextRun[] = []
  for (const r of runs) {
    if (!r.text) continue
    const last = out[out.length - 1]
    if (last && sameStyle(last, r)) last.text += r.text
    else out.push({ ...r })
  }
  return out
}

// 굵은 글꼴 파일이 없는 글꼴 (블랙한산스) → 테두리를 살짝 더해 굵게 보이게
const NO_BOLD_FONTS: FontKey[] = ['title']

export function boldStyle(font: FontKey): React.CSSProperties {
  return NO_BOLD_FONTS.includes(font)
    ? { fontWeight: 400, WebkitTextStroke: '0.035em currentColor' }
    : { fontWeight: 700 }
}

// ---------- 편집칸(contentEditable) ↔ 조각 ----------

// 글상자 → 편집칸 안 HTML 요소로 그리기 (innerHTML 대신 요소를 직접 만들어서 안전하게)
// 글상자 전체 굵게까지 합친 '실제 모양'으로 그려서, 편집칸과 TV 화면이 똑같이 보여요
export function boxToDom(box: TextBox, el: HTMLElement): void {
  el.replaceChildren()
  for (const run of runsOf(box)) {
    const r = { text: run.text, ...effective(box, run) }
    let node: Node = document.createDocumentFragment()
    const parts = r.text.split('\n')
    parts.forEach((part, i) => {
      if (i > 0) node.appendChild(document.createElement('br'))
      if (part) node.appendChild(document.createTextNode(part))
    })
    if (r.underline) node = wrap('u', node)
    if (r.italic) node = wrap('i', node)
    if (r.bold) node = wrap('b', node)
    el.appendChild(node)
  }
}

function wrap(tag: string, child: Node): HTMLElement {
  const w = document.createElement(tag)
  w.appendChild(child)
  return w
}

type Style = { bold: boolean; italic: boolean; underline: boolean }

// 편집칸 안 요소 → 조각 (b·strong·i·em·u 태그와 style 속성을 읽어요)
export function domToRuns(el: HTMLElement): TextRun[] {
  const runs: TextRun[] = []

  const walk = (node: Node, style: Style): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      // \u200B = 빈 칸 모양 유지용 보이지 않는 글자 → 빼기
      runs.push({ text: (node.textContent ?? '').replace(/\u200B/g, ''), ...style })
      return
    }
    if (!(node instanceof HTMLElement)) return
    const tag = node.tagName
    if (tag === 'BR') {
      runs.push({ text: '\n', ...style })
      return
    }
    // 붙여넣기 등으로 생긴 줄(div·p)은 줄바꿈으로
    const block = (tag === 'DIV' || tag === 'P') && runs.length > 0
    if (block) runs.push({ text: '\n', ...style })

    const css = node.style
    const weight = Number(css.fontWeight) || (css.fontWeight === 'bold' ? 700 : 0)
    const next: Style = {
      bold: style.bold || tag === 'B' || tag === 'STRONG' || weight >= 600,
      italic: style.italic || tag === 'I' || tag === 'EM' || css.fontStyle === 'italic',
      underline: style.underline || tag === 'U' || css.textDecorationLine.includes('underline')
    }
    node.childNodes.forEach((c) => walk(c, next))
  }

  el.childNodes.forEach((c) => walk(c, { bold: false, italic: false, underline: false }))

  // 맨 끝 줄바꿈 하나는 편집칸이 붙인 자리표시라 빼기
  const merged = mergeRuns(runs)
  const last = merged[merged.length - 1]
  if (last && last.text.endsWith('\n')) {
    last.text = last.text.slice(0, -1)
    if (!last.text) merged.pop()
  }
  return merged
}

// 편집칸에서 읽은 조각(모두 true/false로 정해짐) → 글상자에 저장할 값
// - 모든 조각이 같은 모양이면 그 모양을 '글상자 전체'로 올리고 조각에선 빼기
// - 꾸밈이 다 같으면 runs 없이 text만 (파일을 가볍게)
export function runsToPatch(runs: TextRun[]): Partial<TextBox> {
  if (runs.length === 0) return { text: '', runs: undefined } // 다 지웠으면 글상자 모양은 그대로
  const text = runs.map((r) => r.text).join('')
  const keys = ['bold', 'italic', 'underline'] as const
  const patch: Partial<TextBox> = { text }
  const out = runs.map((r) => ({ ...r }))
  for (const k of keys) {
    const values = new Set(runs.map((r) => !!r[k]))
    if (values.size <= 1) {
      // 다 같음 → 글상자 전체로
      patch[k] = values.has(true)
      out.forEach((r) => delete r[k])
    }
  }
  const mixed = out.some((r) => keys.some((k) => r[k] !== undefined))
  patch.runs = mixed ? mergeRuns(out) : undefined
  return patch
}

// 글상자 전체 버튼 (굵게·기울임·밑줄): 전체 설정을 바꾸고 조각마다 정한 값은 지우기
export function toggleWhole(box: TextBox, key: 'bold' | 'italic' | 'underline'): Partial<TextBox> {
  const on = !box[key]
  const runs = box.runs?.map((r) => {
    const copy = { ...r }
    delete copy[key]
    return copy
  })
  const mixed = runs?.some(
    (r) => r.bold !== undefined || r.italic !== undefined || r.underline !== undefined
  )
  return { [key]: on, runs: mixed ? mergeRuns(runs ?? []) : undefined }
}
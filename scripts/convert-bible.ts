/// <reference types="node" />
// ↑ 이 파일은 프로그램이 아니라 Node.js로 따로 실행하는 스크립트라서, VS Code에 Node 타입을 알려줘요

// 개역한글 공개 데이터와 지금 krv.json 을 비교하는 검증 스크립트
//
// 비교 대상: crizin/bible-db 의 data/krv/krv_holybible.jsonl (개역한글판 1961, Public Domain)
//   → data/private/bible-db 에 git clone 해 두기
//
// ⚠️ 2026-12 비교 결과: 시 72:20 누락, '(N절에 포함되어 있음)' 안내 문구, 일부 글자 오류가 있어서
//    본문은 지금 krv.json 을 그대로 쓰기로 함. --apply 는 쓰지 말 것.
//
// 실행: npx tsx scripts/convert-bible.ts   → 검사 + 지금 krv.json 과 비교 (krv.new.json 은 비교용)

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { BOOKS } from '../src/shared/books'

const SOURCE = 'data/private/bible-db/data/krv/krv_holybible.jsonl'
const OUTPUT_DIR = 'resources/bible'
const OUTPUT = `${OUTPUT_DIR}/krv.json`
const PREVIEW = `${OUTPUT_DIR}/krv.new.json`
const apply = process.argv.includes('--apply')

// ---- 원본 한 줄 모양 (JSON Lines: 한 줄 = 한 절) ----
// {"book": 1, "code": "GEN", "name_kr": "창세기", "chapter": 1, "verse": 1, "text": "...", "source": "holybible"}
type SourceVerse = { book: number; code: string; chapter: number; verse: number; text: string }

// ---- 우리 데이터 모양 ----
// chapters[장-1][절-1] = 본문  (배열 순서로 장·절을 표현해서 용량 절약)
type OurBook = { id: number; name: string; abbr: string; chapters: string[][] }
type OurBible = { version: string; source?: string; books: OurBook[] }

if (!existsSync(SOURCE)) {
  console.error(`원본이 없어요: ${SOURCE}`)
  console.error('먼저 실행: git clone https://github.com/crizin/bible-db data/private/bible-db')
  process.exit(1)
}

// ---- 1. 원본 읽기: 책 번호 → 장 → 절 → 본문 ----
const byBook = new Map<number, Map<number, Map<number, string>>>()
const problems: string[] = [] // 문제를 모두 모아서 한 번에 보여주기

const lines = readFileSync(SOURCE, 'utf-8').replace(/^\uFEFF/, '').split(/\r?\n/)
lines.forEach((line: string, i: number) => {
  if (!line.trim()) return
  let v: SourceVerse
  try {
    v = JSON.parse(line)
  } catch {
    problems.push(`${i + 1}번째 줄을 읽을 수 없어요`)
    return
  }
  const chapters = byBook.get(v.book) ?? new Map<number, Map<number, string>>()
  byBook.set(v.book, chapters)
  const verses = chapters.get(v.chapter) ?? new Map<number, string>()
  chapters.set(v.chapter, verses)
  if (verses.has(v.verse)) problems.push(`${v.code} ${v.chapter}:${v.verse} 가 두 번 있어요`)
  // 본문은 바꾸지 않고 앞뒤 공백만 정리 (NOTICE: 본문 임의 변경 금지)
  verses.set(v.verse, String(v.text ?? '').trim())
})

// ---- 2. 우리 형식으로 바꾸면서 검사 ----
// 장 번호 · 절 번호가 1, 2, 3… 빠짐없이 이어지는지 (홀리뷰어의 '21절 두 번' 같은 문제 방지)
let totalVerses = 0
const books: OurBook[] = BOOKS.map((info) => {
  const chapters = byBook.get(info.id)
  if (!chapters) {
    problems.push(`${info.name}: 원본에 없어요`)
    return { id: info.id, name: info.name, abbr: info.abbr, chapters: [] }
  }
  const chapterCount = Math.max(...chapters.keys())
  const result: string[][] = []
  for (let c = 1; c <= chapterCount; c++) {
    const verses = chapters.get(c)
    if (!verses) {
      problems.push(`${info.name} ${c}장이 없어요`)
      result.push([])
      continue
    }
    const verseCount = Math.max(...verses.keys())
    const texts: string[] = []
    for (let n = 1; n <= verseCount; n++) {
      const text = verses.get(n)
      if (text === undefined) problems.push(`${info.name} ${c}장 ${n}절이 없어요`)
      else if (!text) problems.push(`${info.name} ${c}장 ${n}절 본문이 비어 있어요`)
      texts.push(text ?? '')
    }
    totalVerses += texts.length
    result.push(texts)
  }
  return { id: info.id, name: info.name, abbr: info.abbr, chapters: result }
})

if (byBook.size !== 66) problems.push(`책이 ${byBook.size}권이에요 (66권이어야 함)`)

console.log(`읽음: ${books.length}권, ${totalVerses}절 (${SOURCE})`)

// ---- 3. 지금 쓰는 krv.json 과 비교 ----
// 같은 개역한글이라도 출처마다 띄어쓰기·문장부호·절 나누기가 조금씩 달라요. 얼마나 다른지 보여주기
const norm = (s: string): string => s.replace(/[\s.,;:!?'"“”‘’·()[\]{}<>-]/g, '')

if (existsSync(OUTPUT)) {
  const old: OurBible = JSON.parse(readFileSync(OUTPUT, 'utf-8'))
  let oldTotal = 0
  let same = 0
  let spacing = 0 // 띄어쓰기·문장부호만 다름
  const countDiff: string[] = []
  const textDiff: string[] = []

  books.forEach((book, b) => {
    const oldBook = old.books[b]
    if (!oldBook) return
    oldBook.chapters.forEach((ch) => (oldTotal += ch.length))
    if (oldBook.chapters.length !== book.chapters.length)
      countDiff.push(`${book.name}: 장 수 ${oldBook.chapters.length} → ${book.chapters.length}`)
    book.chapters.forEach((verses, c) => {
      const oldVerses = oldBook.chapters[c] ?? []
      if (oldVerses.length !== verses.length)
        countDiff.push(`${book.abbr} ${c + 1}장: 절 수 ${oldVerses.length} → ${verses.length}`)
      verses.forEach((text, v) => {
        const before = oldVerses[v]
        if (before === undefined) return
        if (before === text) same++
        else if (norm(before) === norm(text)) spacing++
        else textDiff.push(`${book.abbr} ${c + 1}:${v + 1}\n    지금: ${before}\n    새것: ${text}`)
      })
    })
  })

  console.log('\n=== 지금 krv.json 과 비교 ===')
  console.log(`절 수: 지금 ${oldTotal} → 새것 ${totalVerses}`)
  console.log(`완전히 같음: ${same}절`)
  console.log(`띄어쓰기·문장부호만 다름: ${spacing}절`)
  console.log(`글자가 다름: ${textDiff.length}절`)
  if (countDiff.length > 0) {
    console.log(`\n장·절 수가 다른 곳 (${countDiff.length}곳):`)
    countDiff.slice(0, 30).forEach((d) => console.log(`  ${d}`))
    if (countDiff.length > 30) console.log(`  … 외 ${countDiff.length - 30}곳`)
  }
  if (textDiff.length > 0) {
    console.log(`\n글자가 다른 절 (처음 15개):`)
    textDiff.slice(0, 15).forEach((d) => console.log(`  ${d}`))
  }
}

// ---- 4. 저장 ----
if (problems.length > 0) {
  console.error(`\n❌ 원본에 문제가 ${problems.length}개 있어요. 저장하지 않았어요.`)
  problems.slice(0, 40).forEach((p) => console.error(`  ${p}`))
  if (problems.length > 40) console.error(`  … 외 ${problems.length - 40}개`)
  process.exit(1)
}

const bible: OurBible = {
  version: '개역한글',
  source: '성경전서 개역한글판 (대한성서공회) · 데이터: crizin/bible-db (holybible)',
  books
}
mkdirSync(OUTPUT_DIR, { recursive: true })
const target = apply ? OUTPUT : PREVIEW
writeFileSync(target, JSON.stringify(bible))
console.log(`\n✅ 저장: ${target}`)
if (!apply) console.log('비교 결과가 괜찮으면 --apply 를 붙여 다시 실행하세요 (krv.json 을 바꿔요)')
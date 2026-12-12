import { app, dialog, nativeImage, net, protocol } from 'electron'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type {
  CustomSlide,
  HymnSource,
  ImportResult,
  LibraryCategory,
  LibraryEntry
} from '../shared/types'
import { assertWritable, dataDir, isReadOnly } from './paths'

// 자료실 위치: 자료 폴더\library
// (자료 폴더 = 공유를 켜면 구글 드라이브 폴더, 끄면 %APPDATA%\church-presenter)
const libraryDir = (): string => join(dataDir(), 'library')
const indexFile = (): string => join(libraryDir(), 'library.json')
const backgroundsDir = (): string => join(dataDir(), 'backgrounds')

// 설치본에선 압축(app.asar) 밖에 풀린 파일을 써야 PowerShell이 읽을 수 있어요
const scriptFile = (name: string): string =>
  join(app.getAppPath(), 'resources', 'scripts', name).replace('app.asar', 'app.asar.unpacked')

const CATEGORIES: LibraryCategory[] = [
  'hymn',
  'reading',
  'ppt',
  'special',
  'prayer',
  'notice',
  'etc'
]

let entries: LibraryEntry[] = []
let indexTime = 0 // 마지막으로 읽은 목록 파일의 수정 시각 (다른 컴퓨터가 바꿨는지 알아보기용)

const fileTime = (file: string): number => (existsSync(file) ? statSync(file).mtimeMs : 0)

// ---------- 목록 불러오기 · 저장 ----------

export function loadLibrary(): void {
  if (!isReadOnly()) mkdirSync(libraryDir(), { recursive: true })
  indexTime = fileTime(indexFile())
  const saved: LibraryEntry[] = existsSync(indexFile())
    ? JSON.parse(readFileSync(indexFile(), 'utf-8'))
    : []

  let migrated = false // 옛 자료를 고쳤는지
  entries = saved.map((e) => {
    let entry = e

    // 없어진 분류(사도신경·주기도문)는 기타로
    const oldCategory = entry.category as string
    if (oldCategory === 'creed' || oldCategory === 'lords') {
      entry = { ...entry, category: 'etc' }
      migrated = true
    }

    // 출처 표시가 없는 옛 찬송가 = 성경책 찬송가
    if (entry.category === 'hymn' && entry.source === undefined) {
      entry = { ...entry, source: 'book', number: numberOf(entry.title) }
      migrated = true
    }

    // 찬송가(PPT)는 켤 때마다 slides.json으로 절을 다시 계산
    if (entry.category === 'hymn' && !entry.custom) {
      const pages = readSlideTexts(join(libraryDir(), entry.id), entry.pageCount)
      if (pages.length > 0) entry = { ...entry, verses: detectVerses(pages) }
    }
    return entry
  })

  if (migrated && !isReadOnly()) saveIndex()
}

// 안전한 저장: 임시 파일에 다 쓴 뒤 이름 바꾸기 (드라이브가 반쯤 쓴 파일을 올리지 않게)
function saveIndex(): void {
  const temp = `${indexFile()}.tmp`
  writeFileSync(temp, JSON.stringify(entries, null, 2))
  renameSync(temp, indexFile())
  indexTime = fileTime(indexFile())
}

// 자료실을 열 때마다: 다른 컴퓨터가 목록을 바꿨으면(공유 폴더) 다시 읽기
export function listLibrary(): LibraryEntry[] {
  if (fileTime(indexFile()) > indexTime) loadLibrary()
  return entries
}

// ---------- 삭제 ----------

// 여러 개 한 번에 지우기 (목록 파일은 마지막에 한 번만 저장)
export function removeEntries(ids: string[]): void {
  assertWritable()
  const targets = new Set(ids)
  for (const entry of entries) {
    if (targets.has(entry.id))
      rmSync(join(libraryDir(), entry.id), { recursive: true, force: true })
  }
  entries = entries.filter((e) => !targets.has(e.id))
  saveIndex()
}

export function removeEntry(id: string): void {
  removeEntries([id])
}

// ---------- 이름 바꾸기 ----------

// 자료 이름 바꾸기 (바뀐 전체 목록을 돌려줌)
// - 같은 분류·같은 출처에 같은 이름이 있으면 거절 (파일을 다시 올릴 때 이름으로 교체하기 때문)
// - 번호가 있는 자료(통일찬송가·교독문)는 새 이름에 번호가 있으면 그 번호로, 없으면 원래 번호 유지
export function renameEntry(id: string, title: string): LibraryEntry[] {
  assertWritable()
  const clean = String(title ?? '').trim()
  if (!clean) throw new Error('이름을 입력해주세요')
  const target = entries.find((e) => e.id === id)
  if (!target) throw new Error('자료를 찾지 못했어요')

  const sameSource = (e: LibraryEntry): boolean =>
    (e.source ?? 'custom') === (target.source ?? 'custom')
  const duplicate = entries.some(
    (e) => e.id !== id && e.category === target.category && sameSource(e) && e.title === clean
  )
  if (duplicate) throw new Error(`'${clean}' 이름의 자료가 이미 있어요`)

  const number = target.number !== undefined ? (numberOf(clean) ?? target.number) : undefined
  entries = entries.map((e) => (e.id === id ? { ...e, title: clean, number } : e))
  saveIndex()
  return entries
}

// ---------- 즐겨찾기 ----------

// ★ 켜기·끄기 (바뀐 전체 목록을 돌려줌)
export function setFavorite(id: string, on: boolean): LibraryEntry[] {
  assertWritable()
  if (!entries.some((e) => e.id === id)) throw new Error('자료를 찾지 못했어요')
  // 끌 때는 favorite를 아예 빼기 (undefined는 파일에 저장되지 않음)
  entries = entries.map((e) => (e.id === id ? { ...e, favorite: on ? true : undefined } : e))
  saveIndex()
  return entries
}

// ---------- 이미지 주소 (library://) ----------

// library://page/아이디/번호 → 자료실 이미지, library://bg/아이디 → 배경 이미지
export function registerLibraryProtocol(): void {
  protocol.handle('library', (request) => {
    const { hostname, pathname } = new URL(request.url)
    const [first, page] = pathname.split('/').filter(Boolean)

    // 배경 이미지: 영문 소문자·숫자·하이픈 이름만 허락 (다른 폴더 엿보기 방지)
    if (hostname === 'bg') {
      const file = join(backgroundsDir(), `${first}.jpg`)
      if (!/^[a-z0-9-]+$/.test(first ?? '') || !existsSync(file))
        return new Response('not found', { status: 404 })
      return net.fetch(pathToFileURL(file).toString())
    }

    // 자료실 이미지
    const valid =
      hostname === 'page' && entries.some((e) => e.id === first) && /^\d+$/.test(page ?? '')
    if (!valid) return new Response('not found', { status: 404 })

    const jpg = join(libraryDir(), first, `${page}.jpg`)
    const file = existsSync(jpg) ? jpg : join(libraryDir(), first, `${page}.png`)
    return net.fetch(pathToFileURL(file).toString())
  })
}

// 배경 이미지 고르기 → 데이터 폴더에 JPG로 복사 → 주소 돌려주기 (취소하면 null)
export async function pickBackground(): Promise<string | null> {
  assertWritable()
  const pick = await dialog.showOpenDialog({
    title: '배경 이미지 선택',
    properties: ['openFile'],
    filters: [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg'] }]
  })
  if (pick.canceled || !pick.filePaths[0]) return null

  let image = nativeImage.createFromPath(pick.filePaths[0])
  if (image.isEmpty()) throw new Error('이미지를 열 수 없어요')
  if (image.getSize().width > 1920) image = image.resize({ width: 1920 })

  mkdirSync(backgroundsDir(), { recursive: true })
  const id = `bg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  writeFileSync(join(backgroundsDir(), `${id}.jpg`), image.toJPEG(90))
  return `library://bg/${id}`
}

// ---------- 슬라이드 글자 읽기 · 절 찾기 ----------

const TITLE_VERSE = /[가-힣a-zA-Z)]\s+(\d{1,2})$/
const LONE_VERSE = /^(\d{1,2})\s*(절|\.)?$/
const isVerseNumber = (n: number): boolean => n >= 1 && n <= 20

function readSlideTexts(outDir: string, pageCount: number): string[][] {
  const file = join(outDir, 'slides.json')
  if (!existsSync(file)) return []
  try {
    const raw = JSON.parse(readFileSync(file, 'utf-8').replace(/^﻿/, ''))
    const list: { page: number; texts?: string[] }[] = Array.isArray(raw) ? raw : [raw]
    const pages: string[][] = Array.from({ length: pageCount }, () => [])
    for (const s of list) {
      if (s.page >= 1 && s.page <= pageCount) {
        pages[s.page - 1] = (s.texts ?? [])
          .map((t) =>
            String(t)
              .replace(/[\r\n\v]+/g, ' ')
              .trim()
          )
          .filter(Boolean)
      }
    }
    return pages
  } catch {
    return []
  }
}

function verseOfPage(texts: string[]): number | null {
  for (const t of texts) {
    const match = TITLE_VERSE.exec(t)
    if (match && isVerseNumber(Number(match[1]))) return Number(match[1])
  }
  const lone = texts
    .map((t) => LONE_VERSE.exec(t))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]))
    .filter(isVerseNumber)
  return lone.length === 1 ? lone[0] : null
}

export function detectVerses(pages: string[][]): (number | null)[] {
  let current: number | null = null
  return pages.map((texts) => {
    const verse = verseOfPage(texts)
    if (verse !== null) current = verse
    return current
  })
}

// ---------- 파일 종류 ----------

// PowerPoint로 열 수 있는 것들
const PPT_EXT = ['.ppt', '.pptx', '.pptm', '.pps', '.ppsx', '.pot', '.potx', '.odp']
const IMAGE_EXT = ['.png', '.jpg', '.jpeg']

const extOf = (file: string): string => extname(file).toLowerCase()
const isPpt = (file: string): boolean => PPT_EXT.includes(extOf(file))
const isPdf = (file: string): boolean => extOf(file) === '.pdf'
const isImage = (file: string): boolean => IMAGE_EXT.includes(extOf(file))

// 올리기 창에서 고를 수 있는 확장자 (점 없이)
export const IMPORT_EXTENSIONS = [...PPT_EXT, '.pdf', ...IMAGE_EXT].map((e) => e.slice(1))

// ---------- 자료 만들기 공통 ----------

const newEntryId = (category: LibraryCategory): string =>
  `${category}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

// 파일 이름에서 번호 찾기: '통일찬송가 001장' → 1, '23' → 23
function numberOf(title: string): number | undefined {
  const match = /(?<!\d)(\d{1,3})(?!\d)/.exec(title)
  return match ? Number(match[1]) : undefined
}

function makeEntry(
  id: string,
  category: LibraryCategory,
  source: HymnSource,
  title: string,
  pageCount: number
): LibraryEntry {
  const isHymn = category === 'hymn'
  const pages = isHymn ? readSlideTexts(join(libraryDir(), id), pageCount) : []
  const hasNumber = (isHymn && source === 'book') || category === 'reading'
  return {
    id,
    category,
    title,
    pageCount,
    source: isHymn ? source : undefined,
    number: hasNumber ? numberOf(title) : undefined,
    verses: pages.length > 0 ? detectVerses(pages) : undefined
  }
}

// 목록에 넣기 (같은 분류·출처·제목이 있으면 옛것을 지우고 교체)
function addEntry(entry: LibraryEntry): void {
  const sameSource = (e: LibraryEntry): boolean =>
    (e.source ?? 'custom') === (entry.source ?? 'custom')
  const old = entries.find(
    (e) => e.category === entry.category && sameSource(e) && e.title === entry.title
  )
  if (old) {
    rmSync(join(libraryDir(), old.id), { recursive: true, force: true })
    entries = entries.filter((e) => e !== old)
  }
  // 옛것이 즐겨찾기였으면 새것도 즐겨찾기로 유지
  entries.push(old?.favorite ? { ...entry, favorite: true } : entry)
  saveIndex()
}

// PowerShell 출력 읽기: UTF-8로 읽어서 깨지면(�) 한국어 윈도우 방식(CP949)으로 다시 읽기
function decodeOutput(chunks: Buffer[]): string {
  const buffer = Buffer.concat(chunks)
  const utf8 = buffer.toString('utf-8')
  if (!utf8.includes('�')) return utf8
  try {
    return new TextDecoder('euc-kr').decode(buffer)
  } catch {
    return utf8
  }
}

const titleOf = (file: string): string => basename(file, extname(file))

type Progress = (done: number, total: number, title: string) => void

// ---------- PPT: PowerPoint 한 번만 켜서 연달아 변환 ----------

type Job = { input: string; output: string }

function runPptBatch(jobs: Job[], onLine: (line: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const jobFile = join(app.getPath('temp'), `ppt-jobs-${Date.now()}.json`)
    writeFileSync(jobFile, JSON.stringify(jobs), 'utf-8')

    const child = spawn(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptFile('ppt-to-png.ps1'),
        '-JobFile',
        jobFile
      ],
      { windowsHide: true }
    )

    createInterface({ input: child.stdout }).on('line', onLine)

    const errorChunks: Buffer[] = []
    child.stderr.on('data', (chunk: Buffer) => errorChunks.push(chunk))

    child.on('error', reject)
    child.on('close', (code) => {
      rmSync(jobFile, { force: true })
      if (code === 0) {
        resolve()
      } else {
        const errorText = decodeOutput(errorChunks)
        console.error(`[자료실] PowerShell 종료 코드 ${code}\n${errorText}`)
        reject(new Error(errorText.trim() || `PowerShell이 비정상 종료됐어요 (코드 ${code})`))
      }
    })
  })
}

async function importPpts(
  files: string[],
  category: LibraryCategory,
  source: HymnSource,
  total: number,
  result: ImportResult,
  onProgress: Progress
): Promise<void> {
  if (files.length === 0) return

  const jobs: Job[] = files.map((input) => ({
    input,
    output: join(libraryDir(), newEntryId(category))
  }))
  const finished = new Set<number>()

  const handleLine = (rawLine: string): void => {
    const line = rawLine.replace(/^﻿/, '')
    const [kind, indexText, extra] = line.split('\t')
    const i = Number(indexText)
    const job = jobs[i]
    if (!job) return

    try {
      if (kind === 'START') {
        onProgress(i + 1, total, titleOf(files[i]))
      } else if (kind === 'OK') {
        finished.add(i)
        const pageCount = parseInt(extra, 10)
        if (!pageCount) throw new Error('슬라이드를 찾지 못했어요')
        const entry = makeEntry(
          basename(job.output),
          category,
          source,
          titleOf(files[i]),
          pageCount
        )
        addEntry(entry)
        result.imported.push(entry)
      } else if (kind === 'FAIL') {
        finished.add(i)
        throw new Error(extra || '변환 실패')
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      console.error(`[자료실] ${basename(files[i])} 실패: ${message}`)
      rmSync(job.output, { recursive: true, force: true })
      result.failed.push({ file: basename(files[i]), error: message })
    }
  }

  let stopReason = ''
  try {
    await runPptBatch(jobs, handleLine)
  } catch (e) {
    stopReason = e instanceof Error ? e.message : String(e)
  }

  jobs.forEach((job, i) => {
    if (finished.has(i)) return
    rmSync(job.output, { recursive: true, force: true })
    result.failed.push({ file: basename(files[i]), error: stopReason || '변환이 중단됐어요' })
  })
}

// ---------- PDF: 윈도우 기본 PDF 기능으로 한 장씩 그림으로 ----------

function runPdf(input: string, outDir: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptFile('pdf-to-png.ps1'),
        '-InputPath',
        input,
        '-OutputDir',
        outDir
      ],
      { windowsHide: true }
    )

    let out = ''
    const errorChunks: Buffer[] = []
    child.stdout.on('data', (chunk) => (out += String(chunk)))
    child.stderr.on('data', (chunk: Buffer) => errorChunks.push(chunk))

    child.on('error', reject)
    child.on('close', (code) => {
      const match = /OK\t(\d+)/.exec(out)
      if (code === 0 && match) {
        resolve(Number(match[1]))
      } else {
        const errorText = decodeOutput(errorChunks)
        console.error(`[자료실] PDF 변환 실패 (코드 ${code})\n${errorText}`)
        reject(
          new Error(
            errorText.trim() || 'PDF를 변환하지 못했어요 (암호가 걸린 PDF인지 확인해주세요)'
          )
        )
      }
    })
  })
}

// PDF에서 나온 PNG를 JPG로 바꾸기 (PPT 자료와 같게, 용량 절약)
function pngsToJpg(outDir: string, count: number): void {
  for (let i = 1; i <= count; i++) {
    const png = join(outDir, `${i}.png`)
    const image = nativeImage.createFromPath(png)
    if (image.isEmpty()) continue
    writeFileSync(join(outDir, `${i}.jpg`), image.toJPEG(90))
    rmSync(png, { force: true })
  }
}

async function importPdfs(
  files: string[],
  category: LibraryCategory,
  source: HymnSource,
  startIndex: number, // 진행 번호 (PPT 다음부터)
  total: number,
  result: ImportResult,
  onProgress: Progress
): Promise<void> {
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    onProgress(startIndex + i + 1, total, titleOf(file))

    const id = newEntryId(category)
    const outDir = join(libraryDir(), id)
    try {
      const pageCount = await runPdf(file, outDir)
      if (!pageCount) throw new Error('페이지를 찾지 못했어요')
      pngsToJpg(outDir, pageCount)
      const entry = makeEntry(id, category, source, titleOf(file), pageCount)
      addEntry(entry)
      result.imported.push(entry)
    } catch (e) {
      rmSync(outDir, { recursive: true, force: true })
      result.failed.push({
        file: basename(file),
        error: e instanceof Error ? e.message : String(e)
      })
    }
  }
}

// ---------- 사진 여러 장 → 자료 하나 ----------

function importImages(
  files: string[],
  category: LibraryCategory,
  source: HymnSource
): LibraryEntry {
  const sorted = [...files].sort((a, b) =>
    basename(a).localeCompare(basename(b), 'ko', { numeric: true })
  )
  const firstName = titleOf(sorted[0])
  const title = firstName.replace(/[\s_-]*\d+$/, '').trim() || firstName
  const id = newEntryId(category)
  const outDir = join(libraryDir(), id)

  try {
    mkdirSync(outDir, { recursive: true })
    sorted.forEach((file, i) => {
      const image = nativeImage.createFromPath(file)
      if (image.isEmpty()) throw new Error(`사진을 열 수 없어요: ${basename(file)}`)
      writeFileSync(join(outDir, `${i + 1}.jpg`), image.toJPEG(90))
    })
    const entry = makeEntry(id, category, source, title, sorted.length)
    addEntry(entry)
    return entry
  } catch (e) {
    rmSync(outDir, { recursive: true, force: true })
    throw e
  }
}

// ---------- 가져오기 (PPT · PDF · 사진) ----------

export async function importFiles(
  files: string[],
  category: LibraryCategory,
  source: HymnSource,
  onProgress: Progress
): Promise<ImportResult> {
  assertWritable()
  if (!CATEGORIES.includes(category)) throw new Error('알 수 없는 분류예요')
  const result: ImportResult = { imported: [], failed: [] }
  const ppts = files.filter(isPpt)
  const pdfs = files.filter(isPdf)
  const images = files.filter(isImage)
  const others = files.filter((f) => !isPpt(f) && !isPdf(f) && !isImage(f))
  const total = ppts.length + pdfs.length + (images.length > 0 ? 1 : 0)

  // 지원하지 않는 파일은 바로 실패로
  for (const f of others)
    result.failed.push({ file: basename(f), error: '지원하지 않는 파일 형식이에요' })

  await importPpts(ppts, category, source, total, result, onProgress)
  await importPdfs(pdfs, category, source, ppts.length, total, result, onProgress)

  if (images.length > 0) {
    onProgress(total, total, `사진 ${images.length}장`)
    try {
      result.imported.push(importImages(images, category, source))
    } catch (e) {
      result.failed.push({
        file: `사진 ${images.length}장`,
        error: e instanceof Error ? e.message : String(e)
      })
    }
  }

  return result
}

// ---------- 직접 만든 슬라이드를 자료실에 저장 ----------

export function saveCustomEntry(
  category: LibraryCategory,
  title: string,
  slides: CustomSlide[]
): LibraryEntry {
  assertWritable()
  // 화면에서 온 값은 검사해서 사용
  if (!CATEGORIES.includes(category)) throw new Error('알 수 없는 분류예요')
  const name = String(title ?? '').trim()
  if (!name) throw new Error('제목을 입력해주세요')
  const valid =
    Array.isArray(slides) &&
    slides.length > 0 &&
    slides.every((s) => s && s.kind === 'custom' && Array.isArray(s.boxes))
  if (!valid) throw new Error('슬라이드 내용이 올바르지 않아요')

  const entry: LibraryEntry = {
    id: newEntryId(category),
    category,
    title: name,
    pageCount: slides.length,
    source: category === 'hymn' ? 'custom' : undefined, // 찬송가면 '따로 올린 찬송'으로
    number: category === 'reading' ? numberOf(name) : undefined,
    custom: slides
  }
  addEntry(entry) // 같은 분류에 같은 제목이 있으면 새것으로 교체
  return entry
}
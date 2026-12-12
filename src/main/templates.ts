import { dialog } from 'electron'
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ServiceItem, ServiceTemplate } from '../shared/types'
import { assertWritable, dataDir } from './paths'

// 템플릿 위치: 자료 폴더\templates.json (공유 폴더면 집에서 만든 템플릿도 보임)
const templatesFile = (): string => join(dataDir(), 'templates.json')

let templates: ServiceTemplate[] = []
let fileTime = 0 // 마지막으로 읽은 파일 시각

const mtime = (): number => (existsSync(templatesFile()) ? statSync(templatesFile()).mtimeMs : 0)

// 읽은 데이터가 진짜 템플릿인지 검사 (타입 가드)
function isTemplate(data: unknown): data is ServiceTemplate {
  const t = data as ServiceTemplate
  return !!t && typeof t.name === 'string' && t.name.trim() !== '' && Array.isArray(t.items)
}

// 안전한 저장: 임시 파일에 다 쓴 뒤 이름 바꾸기
function saveFile(): void {
  const file = templatesFile()
  const temp = `${file}.tmp`
  writeFileSync(temp, JSON.stringify(templates, null, 2))
  renameSync(temp, file)
  fileTime = mtime()
}

// 프로그램 시작 시 한 번 불러오기
export function loadTemplates(): void {
  fileTime = mtime()
  try {
    if (!existsSync(templatesFile())) return
    const data = JSON.parse(readFileSync(templatesFile(), 'utf-8'))
    templates = Array.isArray(data) ? data.filter(isTemplate) : []
  } catch {
    templates = [] // 파일이 망가졌으면 빈 목록으로 시작
  }
}

// 다른 컴퓨터가 바꿨으면(공유 폴더) 다시 읽기
export function listTemplates(): ServiceTemplate[] {
  if (mtime() > fileTime) loadTemplates()
  return templates
}

// 지금 순서를 템플릿으로 저장 (같은 이름이 있으면 물어보고 덮어쓰기)
// 취소하면 null, 저장하면 새 목록
export async function saveTemplate(
  name: string,
  items: ServiceItem[]
): Promise<ServiceTemplate[] | null> {
  assertWritable()
  // 화면에서 온 값은 검사해서 사용
  const clean = String(name ?? '').trim()
  if (!clean) throw new Error('템플릿 이름을 입력해주세요')
  if (!Array.isArray(items) || items.length === 0) throw new Error('예배 순서가 비어 있어요')

  const exists = templates.some((t) => t.name === clean)
  if (exists) {
    const { response } = await dialog.showMessageBox({
      type: 'question',
      title: '템플릿 저장',
      message: `'${clean}' 템플릿이 이미 있어요. 지금 순서로 덮어쓸까요?`,
      buttons: ['덮어쓰기', '취소'],
      defaultId: 0,
      cancelId: 1
    })
    if (response !== 0) return null
  }

  const next: ServiceTemplate = { name: clean, items, savedAt: new Date().toISOString() }
  templates = exists ? templates.map((t) => (t.name === clean ? next : t)) : [...templates, next]
  saveFile()
  return templates
}

export function deleteTemplate(name: string): ServiceTemplate[] {
  assertWritable()
  templates = templates.filter((t) => t.name !== name)
  saveFile()
  return templates
}
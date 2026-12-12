import type { LibraryCategory, ServiceItem } from '../../shared/types'

// 예배 순서 종류별 한글 이름
export const KIND_LABEL: Record<ServiceItem['kind'], string> = {
  bible: '성경',
  hymn: '찬송가',
  reading: '교독문',
  ppt: 'PPT',
  special: '특송',
  prayer: '기도',
  notice: '소식',
  etc: '기타'
}

// 자료실 분류 (화면에 보일 순서대로, 기타는 맨 끝)
export const LIBRARY_CATEGORIES: LibraryCategory[] = ['hymn', 'reading', 'ppt', 'special', 'prayer', 'notice', 'etc']
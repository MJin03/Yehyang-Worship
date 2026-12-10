// 성경 66권 정보 (정경 순서)
// key: 원본 데이터의 영어 이름 / name: 한글 이름 / abbr: 약칭 (대한성서공회 표준)

export type BookInfo = {
    id: number // 1~66 (정경 순서)
    key: string
    name: string
    abbr: string
}

const LIST: [string, string, string][] = [
    // 구약 39권
    ['Genesis', '창세기', '창'],
    ['Exodus', '출애굽기', '출'],
    ['Leviticus', '레위기', '레'],
    ['Numbers', '민수기', '민'],
    ['Deuteronomy', '신명기', '신'],
    ['Joshua', '여호수아', '수'],
    ['Judges', '사사기', '삿'],
    ['Ruth', '룻기', '룻'],
    ['1Samuel', '사무엘상', '삼상'],
    ['2Samuel', '사무엘하', '삼하'],
    ['1Kings', '열왕기상', '왕상'],
    ['2Kings', '열왕기하', '왕하'],
    ['1Chronicles', '역대상', '대상'],
    ['2Chronicles', '역대하', '대하'],
    ['Ezra', '에스라', '스'],
    ['Nehemiah', '느헤미야', '느'],
    ['Esther', '에스더', '에'],
    ['Job', '욥기', '욥'],
    ['Psalms', '시편', '시'],
    ['Proverbs', '잠언', '잠'],
    ['Ecclesiastes', '전도서', '전'],
    ['SongofSolomon', '아가', '아'],
    ['Isaiah', '이사야', '사'],
    ['Jeremiah', '예레미야', '렘'],
    ['Lamentations', '예레미야애가', '애'],
    ['Ezekiel', '에스겔', '겔'],
    ['Daniel', '다니엘', '단'],
    ['Hosea', '호세아', '호'],
    ['Joel', '요엘', '욜'],
    ['Amos', '아모스', '암'],
    ['Obadiah', '오바댜', '옵'],
    ['Jonah', '요나', '욘'],
    ['Micah', '미가', '미'],
    ['Nahum', '나훔', '나'],
    ['Habakkuk', '하박국', '합'],
    ['Zephaniah', '스바냐', '습'],
    ['Haggai', '학개', '학'],
    ['Zechariah', '스가랴', '슥'],
    ['Malachi', '말라기', '말'],

    // 신약 27권
    ['Matthew', '마태복음', '마'],
    ['Mark', '마가복음', '막'],
    ['Luke', '누가복음', '눅'],
    ['John', '요한복음', '요'],
    ['Acts', '사도행전', '행'],
    ['Romans', '로마서', '롬'],
    ['1Corinthians','고린도전서', '고전'],
    ['2Corinthians', '고린도후서', '고후'],
    ['Galatians', '갈라디아서', '갈'],
    ['Ephesians', '에베소서', '엡'],
    ['Philippians', '빌립보서', '빌'],
    ['Colossians', '골로새서', '골'],
    ['1Thessalonians', '데살로니가전서', '살전'],
    ['2Thessalonians', '데살로니가후서', '살후'],
    ['1Timothy', '디모데전서', '딤전'],
    ['2Timothy', '디모데후서', '딤후'],
    ['Titus', '디도서', '딛'],
    ['Philemon', '빌레몬서', '몬'],
    ['Hebrews', '히브리서', '히'],
    ['James', '야고보서', '약'],
    ['1Peter', '베드로전서', '벧전'],
    ['2Peter', '베드로후서', '벧후'],
    ['1John', '요한일서', '요일'],
    ['2John', '요한이서', '요이'],
    ['3John', '요한삼서', '요삼'],
    ['Jude', '유다서', '유'],
    ['Revelation', '요한계시록', '계'],
]

// 배열 → 객체 목록으로 변경. (id는 순서대로 1부터)
export const BOOKS: BookInfo[] = LIST.map(([key,name, abbr], i) => ({
    id: i + 1,
    key,
    name,
    abbr
}))
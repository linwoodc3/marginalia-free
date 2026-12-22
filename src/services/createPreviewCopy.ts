import type { Language } from './language';

const COPY: Record<Language, { hints: [string, string, string]; sample: [string, string, string, string, string, string] }> = {
  en: { hints: ['Interactive HTML or SVG', 'Interactive HTML or MP4', 'Interactive HTML · key numbers and trends'], sample: ['North drove the rise in claims', 'North', 'East', 'South', 'West', 'Source: weekly claims register'] },
  es: { hints: ['HTML interactivo o SVG', 'HTML interactivo o MP4', 'HTML interactivo · cifras y tendencias'], sample: ['El norte lidera las reclamaciones', 'Norte', 'Este', 'Sur', 'Oeste', 'Fuente: registro semanal'] },
  fr: { hints: ['HTML interactif ou SVG', 'HTML interactif ou MP4', 'HTML interactif · chiffres et tendances'], sample: ['Le Nord arrive en tête', 'Nord', 'Est', 'Sud', 'Ouest', 'Source : relevé hebdomadaire'] },
  de: { hints: ['Interaktives HTML oder SVG', 'Interaktives HTML oder MP4', 'Interaktives HTML · Zahlen und Trends'], sample: ['Im Norden die meisten Fälle', 'Nord', 'Ost', 'Süd', 'West', 'Quelle: Wochenbericht'] },
  'pt-BR': { hints: ['HTML interativo ou SVG', 'HTML interativo ou MP4', 'HTML interativo · números e tendências'], sample: ['Norte lidera as solicitações', 'Norte', 'Leste', 'Sul', 'Oeste', 'Fonte: registro semanal'] },
  ja: { hints: ['操作できるHTMLまたはSVG', '操作できるHTMLまたはMP4', '操作できるHTML · 主要数値と推移'], sample: ['申請件数は北部が最多', '北部', '東部', '南部', '西部', '出典：週次記録'] },
  'zh-CN': { hints: ['交互式 HTML 或 SVG', '交互式 HTML 或 MP4', '交互式 HTML · 关键数据与趋势'], sample: ['北部申请数量最多', '北部', '东部', '南部', '西部', '来源：每周记录'] },
  ar: { hints: ['HTML تفاعلي أو SVG', 'HTML تفاعلي أو MP4', 'HTML تفاعلي · أرقام واتجاهات'], sample: ['الشمال الأعلى في الطلبات', 'الشمال', 'الشرق', 'الجنوب', 'الغرب', 'المصدر: السجل الأسبوعي'] },
  'zh-TW': { hints: ['交互式 HTML 或 SVG', '交互式 HTML 或 MP4', '交互式 HTML · 關鍵資料與趨勢'], sample: ['北部申請數量最多', '北部', '東部', '南部', '西部', '來源：每周記錄'] },
  ko: { hints: ['대화형 HTML 또는 SVG', '대화형 HTML 또는 MP4', '대화형 HTML · 핵심 숫자와 추세'], sample: ['청구 증가는 북부가 주도했어요', '북부', '동부', '남부', '서부', '출처: 주간 청구 대장'] },
};

export function createChoiceHint(language: Language, index: 0 | 1 | 2): string { return COPY[language].hints[index]; }
export function previewSampleCopy(language: Language) { return COPY[language].sample; }

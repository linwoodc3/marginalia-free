import type { Language } from './language';
import type { EditorialChoice } from './editorialDesign';

const KEYS = ['design', 'description', 'preview', 'picked', 'accent', 'background', 'ink', 'font', 'customColor', 'baseFont', 'sans', 'serif', 'mono'] as const;
type DesignKey = typeof KEYS[number];
const PROFILES: EditorialChoice[] = ['economist-inspired', 'reuters-inspired', 'nyt-inspired', 'custom', 'choose-for-me', 'clean'];

const TEXT: Record<Language, readonly string[]> = {
  en: ['Design', 'How it looks. This choice works for slides, documents, pages and movies, and is remembered for next time.', 'Preview of the same sample chart', 'chosen from your content', 'Accent', 'Background', 'Text', 'Font', 'Custom {value} colour (hex)', 'From the base look', 'Sans-serif', 'Serif', 'Monospace'],
  es: ['Diseño', 'Aspecto del resultado. Esta opción sirve para presentaciones, documentos, páginas y vídeos; se recordará para la próxima vez.', 'Vista previa del mismo gráfico de ejemplo', 'elegido según el contenido', 'Color destacado', 'Fondo', 'Texto', 'Fuente', 'Color personalizado de {value} (hexadecimal)', 'Del estilo base', 'Sin remates', 'Con remates', 'Monoespaciada'],
  fr: ['Présentation', 'Aspect du résultat. Ce choix s’applique aux diaporamas, documents, pages et vidéos et sera mémorisé.', 'Aperçu du même graphique type', 'choisi selon votre contenu', 'Couleur d’accent', 'Arrière-plan', 'Texte', 'Police', 'Couleur personnalisée de {value} (hexadécimale)', 'Selon le style de base', 'Sans empattement', 'Avec empattement', 'À chasse fixe'],
  de: ['Gestaltung', 'So sieht das Ergebnis aus. Diese Auswahl gilt für Folien, Dokumente, Seiten und Videos und wird gespeichert.', 'Vorschau desselben Beispieldiagramms', 'aus Ihrem Inhalt gewählt', 'Akzentfarbe', 'Hintergrund', 'Text', 'Schriftart', 'Benutzerdefinierte Farbe für {value} (Hex)', 'Aus dem Grundstil', 'Serifenlos', 'Mit Serifen', 'Monospace'],
  'pt-BR': ['Design', 'A aparência do resultado. Esta escolha vale para slides, documentos, páginas e vídeos e será lembrada.', 'Prévia do mesmo gráfico de exemplo', 'escolhido conforme o conteúdo', 'Destaque', 'Fundo', 'Texto', 'Fonte', 'Cor personalizada de {value} (hexadecimal)', 'Do visual básico', 'Sem serifa', 'Com serifa', 'Monoespaçada'],
  ja: ['デザイン', '見た目を選びます。スライド、文書、ページ、動画に共通し、次回も使用されます。', '同じサンプルグラフのプレビュー', '内容に合わせて選択', 'アクセント', '背景', '文字', 'フォント', '{value}のカスタム色（16進数）', '基本スタイルに従う', 'ゴシック体', '明朝体', '等幅'],
  'zh-CN': ['设计', '选择外观。此选项适用于幻灯片、文档、页面和视频，并会在下次沿用。', '同一示例图表的预览', '根据内容选择', '强调色', '背景', '文字', '字体', '自定义{value}颜色（十六进制）', '沿用基础样式', '无衬线', '衬线', '等宽'],
  ar: ['التصميم', 'مظهر النتيجة. ينطبق هذا الاختيار على الشرائح والمستندات والصفحات والفيديوهات، وسيُحفظ للمرة القادمة.', 'معاينة للرسم البياني النموذجي نفسه', 'اختير بناءً على المحتوى', 'لون التمييز', 'الخلفية', 'النص', 'الخط', 'لون مخصّص لـ{value} (رمز سداسي)', 'حسب النمط الأساسي', 'بلا زوائد', 'بزوائد', 'ثابت العرض'],
  'zh-TW': ['設計', '選擇外觀。此選項適用於幻燈片、文件、頁面和影片，並會在下次沿用。', '同一示例圖表的預覽', '根據內容選擇', '強調色', '背景', '文字', '字體', '自定義{value}顏色（十六進制）', '沿用基礎樣式', '無襯線', '襯線', '等寬'],
  ko: ['디자인', '보이는 방식이에요. 이 선택은 슬라이드, 문서, 페이지, 영상에 적용되고 다음에도 기억돼요.', '같은 예시 차트의 미리 보기', '내용에 맞춰 선택됨', '강조색', '배경', '텍스트', '글꼴', '사용자 지정 {value} 색상(16진수)', '기본 스타일에서', '산세리프', '세리프', '고정폭'],
};

const PROFILE_TEXT: Record<Language, readonly (readonly [string, string])[]> = {
  en: [
    ['Economist-inspired', 'Analytical and direct: the headline states the finding, and red marks the main point.'],
    ['Reuters-inspired', 'Source-focused: precise notes and timeline, with sources visible.'],
    ['NYT-inspired', 'Narrative: serif headlines, generous space, and a gradual reveal.'],
    ['Custom', 'Your colours and font. Marginalia keeps them as entered and checks readability.'],
    ['Choose for me', 'Marginalia chooses from the content and tells you which design it used. You can switch.'],
    ['Clean professional', 'Warm white, a dark text rule, one green accent, and the system font.'],
  ],
  es: [
    ['Inspirado en The Economist', 'Analítico y directo: el título presenta el hallazgo y el rojo destaca lo principal.'],
    ['Inspirado en Reuters', 'Centrado en las fuentes: notas y cronología precisas, con las fuentes a la vista.'],
    ['Inspirado en The New York Times', 'Narrativo: títulos con remates, espacio amplio y revelación gradual.'],
    ['Personalizado', 'Tus colores y fuente. Marginalia los conserva como los indicas y comprueba que sean legibles.'],
    ['Elegir por mí', 'Marginalia elige según el contenido e indica el diseño utilizado. Puedes cambiarlo.'],
    ['Profesional sencillo', 'Blanco cálido, texto oscuro, un acento verde y la fuente del sistema.'],
  ],
  fr: [
    ['Inspiré de The Economist', 'Analytique et direct : le titre annonce le constat, et le rouge souligne l’essentiel.'],
    ['Inspiré de Reuters', 'Axé sur les sources : notes et chronologie précises, sources toujours visibles.'],
    ['Inspiré du New York Times', 'Narratif : titres à empattements, espace généreux et révélation progressive.'],
    ['Personnalisé', 'Vos couleurs et votre police. Marginalia les conserve telles quelles et vérifie la lisibilité.'],
    ['Choisir pour moi', 'Marginalia choisit selon le contenu et indique le style utilisé. Vous pouvez le changer.'],
    ['Professionnel épuré', 'Blanc chaud, texte sombre, une touche de vert et police système.'],
  ],
  de: [
    ['Von The Economist inspiriert', 'Analytisch und direkt: Die Überschrift nennt das Ergebnis, Rot hebt den Kernpunkt hervor.'],
    ['Von Reuters inspiriert', 'Quellenorientiert: genaue Hinweise und Chronologie, Quellen bleiben sichtbar.'],
    ['Von der New York Times inspiriert', 'Erzählerisch: Serifentitel, viel Raum und schrittweise Darstellung.'],
    ['Benutzerdefiniert', 'Ihre Farben und Schriftart. Marginalia übernimmt sie unverändert und prüft die Lesbarkeit.'],
    ['Für mich auswählen', 'Marginalia wählt anhand des Inhalts und nennt den verwendeten Stil. Sie können wechseln.'],
    ['Schlicht professionell', 'Warmes Weiß, dunkler Text, ein grüner Akzent und Systemschrift.'],
  ],
  'pt-BR': [
    ['Inspirado no The Economist', 'Analítico e direto: o título apresenta a conclusão e o vermelho destaca o ponto principal.'],
    ['Inspirado na Reuters', 'Focado nas fontes: notas e cronologia precisas, com as fontes sempre visíveis.'],
    ['Inspirado no The New York Times', 'Narrativo: títulos com serifa, bastante espaço e apresentação gradual.'],
    ['Personalizado', 'Suas cores e fonte. O Marginalia as mantém como você definiu e verifica a legibilidade.'],
    ['Escolher por mim', 'O Marginalia escolhe pelo conteúdo e informa o design usado. Você pode mudar.'],
    ['Profissional simples', 'Branco quente, texto escuro, um destaque verde e fonte do sistema.'],
  ],
  ja: [
    ['The Economist 風', '分析向け。見出しで結論を示し、赤で最重要点を強調します。'],
    ['Reuters 風', '出典重視。正確な注記と時系列を使い、出典を常に表示します。'],
    ['The New York Times 風', '物語向け。明朝体の見出し、広い余白、段階的な表示を使います。'],
    ['カスタム', '指定した色とフォントをそのまま使い、読みやすさを確認します。'],
    ['おまかせ', '内容に合わせて選び、使用したデザインを示します。後から変更できます。'],
    ['シンプルなビジネス向け', '温かみのある白、濃い文字、緑のアクセント、システムフォント。'],
  ],
  'zh-CN': [
    ['受《经济学人》启发', '分析型：标题直接说明发现，红色突出重点。'],
    ['受路透社启发', '注重来源：精确标注和时间顺序，始终显示来源。'],
    ['受《纽约时报》启发', '叙事型：衬线标题、宽松留白和逐步呈现。'],
    ['自定义', '使用你指定的颜色和字体，并检查可读性。'],
    ['替我选择', 'Marginalia 根据内容选择并告知所用设计。你可以更改。'],
    ['简洁专业', '暖白底色、深色文字、绿色强调色和系统字体。'],
  ],
  ar: [
    ['مستوحى من The Economist', 'تحليلي ومباشر: يذكر العنوان النتيجة ويبرز اللون الأحمر النقطة الأهم.'],
    ['مستوحى من Reuters', 'يركز على المصادر: ملاحظات وتسلسل زمني دقيقان، والمصادر ظاهرة دائمًا.'],
    ['مستوحى من The New York Times', 'سردي: عناوين بخط ذي زوائد، ومساحات واسعة، وعرض تدريجي.'],
    ['مخصّص', 'ألوانك وخطك كما أدخلتهما، مع التحقّق من سهولة القراءة.'],
    ['اختر لي', 'يختار Marginalia حسب المحتوى ويوضح التصميم المستخدم. يمكنك تغييره.'],
    ['احترافي بسيط', 'أبيض دافئ ونص داكن ولمسة خضراء وخط النظام.'],
  ],
  'zh-TW': [
    ['受《經濟學人》啓發', '分析型：標題直接說明發現，紅色突出重點。'],
    ['受路透社啓發', '注重來源：精確標注和時間順序，始終顯示來源。'],
    ['受《紐約時報》啓發', '敘事型：襯線標題、寬松留白和逐步呈現。'],
    ['自定義', '使用你指定的顏色和字體，並檢查可讀性。'],
    ['替我選擇', 'Marginalia 根據內容選擇並告知所用設計。你可以更改。'],
    ['簡潔專業', '暖白底色、深色文字、綠色強調色和系統字體。'],
  ],
  ko: [
    ['Economist 스타일', '분석적이고 직설적: 제목에서 결과를 말하고, 빨간색은 핵심을 표시해요.'],
    ['Reuters 스타일', '출처 중심: 정확한 주석과 연대순 배열, 출처를 항상 표시해요.'],
    ['NYT 스타일', '서사형: 세리프 제목, 넉넉한 여백, 점진적으로 드러내기.'],
    ['사용자 지정', '내 색상과 글꼴. Marginalia가 입력한 그대로 유지하고 읽기 쉬운지 확인해요.'],
    ['알아서 선택', 'Marginalia가 내용에 맞춰 고르고 어떤 디자인을 썼는지 알려 줘요. 바꿀 수 있어요.'],
    ['깔끔한 업무용', '따뜻한 흰색, 짙은 텍스트 선, 녹색 강조색 하나, 시스템 글꼴.'],
  ],
};

export function designUiCopy(language: Language, key: DesignKey, value = ''): string {
  return TEXT[language][KEYS.indexOf(key)].split('{value}').join(value);
}
export function designProfileCopy(language: Language, profile: EditorialChoice): { label: string; help: string } {
  const [label, help] = PROFILE_TEXT[language][PROFILES.indexOf(profile)];
  return { label, help };
}
export function designCatalogLengths(): Record<Language, [number, number]> {
  return Object.fromEntries(Object.keys(TEXT).map(language => [language, [TEXT[language as Language].length, PROFILE_TEXT[language as Language].length]])) as Record<Language, [number, number]>;
}
export const DESIGN_CATALOG_SIZES = [KEYS.length, PROFILES.length] as const;

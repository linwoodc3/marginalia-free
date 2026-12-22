export const LANGUAGES = {
  en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch',
  'pt-BR': 'Português (Brasil)', ja: '日本語', ko: '한국어', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', ar: 'العربية',
} as const;
export type Language = keyof typeof LANGUAGES;
export type InterfaceLanguage = Language | 'auto';
export type ReplyLanguage = Language | 'match' | 'master';
export type DocumentLanguage = Language | 'source' | 'reply' | 'master';
export interface LanguageSettings {
  version?: 2;
  interface: InterfaceLanguage;
  reply: ReplyLanguage;
  document: DocumentLanguage;
}
export const DEFAULT_LANGUAGE_SETTINGS: LanguageSettings = { version: 2, interface: 'auto', reply: 'master', document: 'master' };

/** Only known tags enter prompts, persisted preferences, or HTML. */
export function knownLanguage(value: unknown): Language | null {
  if (typeof value !== 'string') return null;
  const tag = value.trim().replace(/_/g, '-');
  if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(tag)) return null;
  const parts = tag.toLowerCase().split('-');
  const base = parts[0];
  if (base === 'pt') return parts.length === 1 || parts.includes('br') ? 'pt-BR' : null;
  if (base === 'zh') {
    if (parts.some((part) => ['tw', 'hk', 'mo', 'hant'].includes(part))) return 'zh-TW';
    return 'zh-CN';
  }
  return Object.prototype.hasOwnProperty.call(LANGUAGES, base) ? base as Language : null;
}

export function normalizeLanguageSettings(value: unknown): LanguageSettings {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    version: 2,
    interface: input.interface === 'auto' ? 'auto' : knownLanguage(input.interface) ?? 'auto',
    reply: input.reply === 'master' || input.reply === 'match' ? input.reply : knownLanguage(input.reply) ?? 'master',
    document: input.document === 'master' || input.document === 'source' || input.document === 'reply' ? input.document : knownLanguage(input.document) ?? 'master',
  };
}

export function migrateLanguageSettings(value: unknown): LanguageSettings {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  if (input.version !== 2 && input.reply === 'match' && input.document === 'source') return normalizeLanguageSettings({ ...input, reply: 'master', document: 'master' });
  return normalizeLanguageSettings(value);
}

export function interfaceLanguage(settings: LanguageSettings, detected: string): Language {
  return settings.interface === 'auto' ? knownLanguage(detected) ?? 'en' : settings.interface;
}

/** Keep Latin paths, model names and error details in order inside Arabic copy. */
export function languageValue(language: Language, value: string): string {
  return language === 'ar' && value ? `\u2068${value}\u2069` : value;
}

export function languageGuidance(settings: LanguageSettings, detected = 'en'): string {
  const master = interfaceLanguage(settings, detected);
  const reply = settings.reply === 'master' ? `Reply in ${LANGUAGES[master]} (${master}), unless the user explicitly asks for another language in this turn.` : settings.reply === 'match' ? 'Match the language of the latest user message.' : `Reply in ${LANGUAGES[settings.reply]} (${settings.reply}), unless the user explicitly asks for another language in this turn.`;
  const document = settings.document === 'master' ? `For new documents and movie captions, use ${LANGUAGES[master]} (${master}), unless the user explicitly asks for another language.` : settings.document === 'source' ? 'For new documents and movie captions, match the source or the user-requested language.'
    : settings.document === 'reply' ? 'For new documents and movie captions, use the reply language.'
    : `For new documents and movie captions, use ${LANGUAGES[settings.document]} (${settings.document}), unless the user explicitly asks for another language.`;
  return `Language preferences: ${reply} ${document} Keep quotations and source passages in their original language; when translating them, show the original and identify the translation. Do not translate file paths, identifiers, citations, or code. These preferences do not authorize extra tool actions.`;
}

const UI = {
  en: ['Language', 'Choose how Marginalia speaks and writes.', 'Interface language', 'Follow Obsidian', 'Reply language', 'Match my message', 'Document and video language', 'Match source', 'Match reply', 'The chosen language applies to new documents and movie captions. Existing content is not translated.', 'Translations are drafts awaiting native review. Some detailed settings and workflows remain in English.'],
  es: ['Idioma', 'Elige cómo habla y escribe Marginalia.', 'Idioma de la interfaz', 'Seguir Obsidian', 'Idioma de respuesta', 'Coincidir con mi mensaje', 'Idioma de documentos y vídeos', 'Coincidir con la fuente', 'Coincidir con la respuesta', 'El idioma elegido se aplica a los documentos nuevos y a los subtítulos de vídeo. El contenido existente no se traduce.', 'Las traducciones son borradores pendientes de revisión por hablantes nativos.'],
  fr: ['Langue', 'Choisissez la langue des réponses et des documents.', 'Langue de l’interface', 'Suivre Obsidian', 'Langue des réponses', 'Suivre mon message', 'Langue des documents et vidéos', 'Suivre la source', 'Suivre la réponse', 'La langue choisie s’applique aux nouveaux documents et sous-titres vidéo. Le contenu existant n’est pas traduit.', 'Ces traductions sont des brouillons en attente de relecture par des locuteurs natifs.'],
  de: ['Sprache', 'Wählen Sie die Sprache für Antworten und Dokumente.', 'Sprache der Oberfläche', 'Obsidian folgen', 'Antwortsprache', 'Meiner Nachricht folgen', 'Sprache für Dokumente und Videos', 'Quellsprache verwenden', 'Antwortsprache verwenden', 'Die gewählte Sprache gilt für neue Dokumente und Videountertitel. Vorhandene Inhalte werden nicht übersetzt.', 'Die Übersetzungen sind Entwürfe und wurden noch nicht von Muttersprachlern geprüft.'],
  'pt-BR': ['Idioma', 'Escolha o idioma das respostas e dos documentos.', 'Idioma da interface', 'Seguir o Obsidian', 'Idioma das respostas', 'Seguir minha mensagem', 'Idioma de documentos e vídeos', 'Seguir a fonte', 'Seguir a resposta', 'O idioma escolhido vale para novos documentos e legendas de vídeo. O conteúdo existente não é traduzido.', 'As traduções são rascunhos e ainda não foram revisadas por falantes nativos.'],
  ja: ['言語', 'Marginalia の応答と文書の言語を選択します。', '画面の言語', 'Obsidian に合わせる', '応答の言語', 'メッセージに合わせる', '文書と動画の言語', '元の資料に合わせる', '応答に合わせる', '選択した言語は新しい文書と動画の字幕に適用されます。既存の内容は翻訳されません。', '翻訳は草稿で、母語話者による確認はまだ済んでいません。'],
  'zh-CN': ['语言', '选择 Marginalia 回复和写作的语言。', '界面语言', '跟随 Obsidian', '回复语言', '跟随我的消息', '文档和视频语言', '跟随来源', '跟随回复', '所选语言适用于新文档和视频字幕。现有内容不会被翻译。', '翻译仍是草稿，尚未经母语者审校。部分详细设置和操作流程仍为英语。'],
  'zh-TW': ['語言', '選擇 Marginalia 回覆和寫作的語言。', '介面語言', '跟隨 Obsidian', '回覆語言', '跟隨我的訊息', '文件和影片語言', '跟隨來源', '跟隨回覆', '選擇的語言適用於新文件和影片字幕。現有內容不會翻譯。', '翻譯仍是草稿，尚未經母語者審校。'],
  ar: ['اللغة', 'اختر لغة ردود Marginalia ومستنداته.', 'لغة الواجهة', 'اتباع لغة Obsidian', 'لغة الرد', 'مطابقة لغة رسالتي', 'لغة المستندات والفيديو', 'مطابقة المصدر', 'مطابقة الرد', 'تُستخدم اللغة المختارة للمستندات الجديدة وتسميات الفيديو. لن يُترجم المحتوى الموجود.', 'الترجمات مسودات لم يراجعها متحدثون أصليون بعد. لا تزال بعض الإعدادات والإجراءات التفصيلية بالإنجليزية.'],
  ko: ['언어', 'Marginalia가 말하고 쓰는 언어를 고르세요.', '인터페이스 언어', 'Obsidian 따르기', '답변 언어', '내 메시지에 맞추기', '문서 및 영상 언어', '원본에 맞추기', '답변에 맞추기', '고른 언어는 새 문서와 영상 자막에 적용돼요. 기존 내용은 번역되지 않아요.', '번역은 원어민 검토를 기다리는 초안이에요.'],
} as const;
export function languageUi(language: Language) { return UI[language]; }

const MASTER_UI: Record<Language, readonly [string, string, string, string]> = {
  en: ['Marginalia language', 'More language choices', 'Use main language', 'Optional: use a different language for replies, documents or videos.'],
  es: ['Idioma de Marginalia', 'Más opciones de idioma', 'Usar el idioma principal', 'Opcional: usa otro idioma para respuestas, documentos o vídeos.'],
  fr: ['Langue de Marginalia', 'Autres choix de langue', 'Utiliser la langue principale', 'Facultatif : choisir une autre langue pour les réponses, documents ou vidéos.'],
  de: ['Marginalia-Sprache', 'Weitere Spracheinstellungen', 'Hauptsprache verwenden', 'Optional: eine andere Sprache für Antworten, Dokumente oder Videos wählen.'],
  'pt-BR': ['Idioma do Marginalia', 'Mais opções de idioma', 'Usar o idioma principal', 'Opcional: use outro idioma para respostas, documentos ou vídeos.'],
  ja: ['Marginalia の言語', 'その他の言語設定', '主な言語を使う', '任意：返答、文書、動画には別の言語を使えます。'],
  'zh-CN': ['Marginalia 语言', '更多语言选项', '使用主要语言', '可选：为回复、文档或视频使用其他语言。'],
  'zh-TW': ['Marginalia 語言', '更多語言選項', '使用主要語言', '選用：可為回覆、文件或影片使用其他語言。'],
  ar: ['لغة Marginalia', 'خيارات لغة إضافية', 'استخدام اللغة الرئيسية', 'اختياري: استخدم لغة أخرى للردود أو المستندات أو الفيديوهات.'],
  ko: ['Marginalia 언어', '더 많은 언어 선택', '기본 언어 사용', '선택 사항: 답변, 문서, 영상에 다른 언어를 쓰세요.'],
};
export function languageMasterUi(language: Language) { return MASTER_UI[language]; }

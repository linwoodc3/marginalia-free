import type { Language } from './language';

const EN = ['Hide conversations', 'Save every conversation in this vault as Word (.docx)', 'Start a new conversation. This one stays in the list.', 'Save this conversation or its latest table', 'More', 'Ask anything. Type / for commands.', 'Message to Marginalia', 'Send', 'Stop', 'Create a file', 'More formats'] as const;
type Key = typeof EN[number];
const COPY: Record<Language, readonly string[]> = {
  en: EN,
  es: ['Ocultar conversaciones', 'Guardar todas las conversaciones de esta bóveda como Word (.docx)', 'Iniciar otra conversación. Esta seguirá en la lista.', 'Guardar esta conversación o su última tabla', 'Más', 'Pregunta lo que quieras. Escribe / para ver comandos.', 'Mensaje para Marginalia', 'Enviar', 'Detener', 'Crear un archivo', 'Más formatos'],
  fr: ['Masquer les conversations', 'Enregistrer toutes les conversations de ce coffre en Word (.docx)', 'Démarrer une autre conversation. Celle-ci reste dans la liste.', 'Enregistrer cette conversation ou son dernier tableau', 'Plus', 'Posez votre question. Saisissez / pour les commandes.', 'Message à Marginalia', 'Envoyer', 'Arrêter', 'Créer un fichier', 'Autres formats'],
  de: ['Unterhaltungen ausblenden', 'Alle Unterhaltungen dieses Vaults als Word (.docx) speichern', 'Neue Unterhaltung beginnen. Diese bleibt in der Liste.', 'Diese Unterhaltung oder ihre letzte Tabelle speichern', 'Mehr', 'Fragen Sie etwas. / zeigt Befehle an.', 'Nachricht an Marginalia', 'Senden', 'Stoppen', 'Datei erstellen', 'Weitere Formate'],
  'pt-BR': ['Ocultar conversas', 'Salvar todas as conversas deste cofre como Word (.docx)', 'Iniciar outra conversa. Esta continua na lista.', 'Salvar esta conversa ou sua última tabela', 'Mais', 'Pergunte o que quiser. Digite / para ver comandos.', 'Mensagem para o Marginalia', 'Enviar', 'Parar', 'Criar um arquivo', 'Mais formatos'],
  ja: ['会話を隠す', 'この保管庫のすべての会話を Word (.docx) で保存', '新しい会話を始めます。この会話は一覧に残ります。', 'この会話または最新の表を保存', 'その他', '何でも質問できます。/ でコマンドを表示します。', 'Marginalia へのメッセージ', '送信', '停止', 'ファイルを作成', 'その他の形式'],
  'zh-CN': ['隐藏对话', '将此库的所有对话保存为 Word (.docx)', '开始新对话。当前对话仍保留在列表中。', '保存此对话或最近的表格', '更多', '输入问题。输入 / 查看命令。', '发给 Marginalia 的消息', '发送', '停止', '创建文件', '更多格式'],
  ar: ['إخفاء المحادثات', 'حفظ جميع محادثات هذه الخزنة بصيغة Word (.docx)', 'بدء محادثة جديدة. ستبقى هذه في القائمة.', 'حفظ هذه المحادثة أو أحدث جدول فيها', 'المزيد', 'اسأل ما تشاء. اكتب / لعرض الأوامر.', 'رسالة إلى Marginalia', 'إرسال', 'إيقاف', 'إنشاء ملف', 'صيغ أخرى'],
  'zh-TW': ['隱藏對話', '將此儲存庫的所有對話儲存為 Word (.docx)', '開始新對話。當前對話仍保留在列表中。', '儲存此對話或最近的表格', '更多', '輸入問題。輸入 / 查看命令。', '發給 Marginalia 的訊息', '傳送', '停止', '建立文件', '更多格式'],
  ko: ['대화 숨기기', '이 보관소의 모든 대화를 Word(.docx)로 저장', '새 대화를 시작하세요. 이 대화는 목록에 남아요.', '이 대화 또는 최신 표 저장', '더 보기', '무엇이든 물어보세요. 명령은 / 를 입력하세요.', 'Marginalia에게 보낼 메시지', '보내기', '중지', '파일 만들기', '다른 형식'],
};
export function chatChromeCopy(language: Language, key: Key): string { return COPY[language][EN.indexOf(key)]; }

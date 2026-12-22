import { languageValue, type Language } from './language';

const KEYS = ['allCommands', 'program', 'home', 'keys', 'obsidian', 'forum'] as const;
type RiskKey = typeof KEYS[number];
const COPY: Record<Language, readonly string[]> = {
  en: ['This would allow every command.', '“{value}” can run other programs or send data over the internet, so Marginalia asks each time.', 'This would cover your whole home folder or drive, so Marginalia asks each time.', 'This folder holds sign-in keys for other apps, so Marginalia asks each time.', 'This touches Obsidian’s settings folder, where files can run as code and Marginalia keeps access rules and provider keys. Allow only if you asked for exactly this.', 'This touches the agent forum file directly. Agents normally write it through forum tools that record who wrote each post.'],
  es: ['Esto permitiría todos los comandos.', '«{value}» puede ejecutar otros programas o enviar datos por internet; por eso Marginalia pregunta cada vez.', 'Esto abarcaría toda tu carpeta personal o unidad; Marginalia pregunta cada vez.', 'Esta carpeta guarda claves de acceso de otras aplicaciones; Marginalia pregunta cada vez.', 'Esto afecta a la carpeta de ajustes de Obsidian, donde los archivos pueden ejecutarse como código y Marginalia guarda reglas de acceso y claves. Permite solo si pediste exactamente esto.', 'Esto afecta directamente al archivo del foro de agentes. Normalmente se escribe mediante herramientas del foro que registran quién hizo cada publicación.'],
  fr: ['Cela autoriserait toutes les commandes.', '« {value} » peut lancer d’autres programmes ou envoyer des données sur Internet ; Marginalia demande donc un accord à chaque fois.', 'Cela couvrirait tout votre dossier personnel ou disque ; Marginalia demande donc un accord à chaque fois.', 'Ce dossier contient des clés de connexion d’autres applications ; Marginalia demande donc un accord à chaque fois.', 'Cela touche le dossier des réglages d’Obsidian, où les fichiers peuvent s’exécuter comme du code et où Marginalia garde ses règles d’accès et ses clés. N’autorisez que si vous avez demandé exactement cela.', 'Cela touche directement le fichier du forum des agents. Normalement, les agents y écrivent avec des outils qui enregistrent l’auteur de chaque message.'],
  de: ['Das würde jeden Befehl erlauben.', '„{value}“ kann andere Programme starten oder Daten über das Internet senden. Deshalb fragt Marginalia jedes Mal.', 'Das würde den gesamten persönlichen Ordner oder das Laufwerk umfassen. Deshalb fragt Marginalia jedes Mal.', 'Dieser Ordner enthält Anmeldeschlüssel anderer Apps. Deshalb fragt Marginalia jedes Mal.', 'Dies betrifft Obsidian-Einstellungen. Dort können Dateien als Code ausgeführt werden; Marginalia speichert dort Zugriffsregeln und Anbieterschlüssel. Lassen Sie es nur zu, wenn Sie genau dies verlangt haben.', 'Dies betrifft die Datei des Agentenforums direkt. Normalerweise schreiben Agenten dort mit Forenwerkzeugen, die den Autor jedes Beitrags festhalten.'],
  'pt-BR': ['Isso permitiria todos os comandos.', '“{value}” pode executar outros programas ou enviar dados pela internet; por isso o Marginalia pergunta a cada vez.', 'Isso abrangeria toda a sua pasta pessoal ou unidade; por isso o Marginalia pergunta a cada vez.', 'Esta pasta guarda chaves de login de outros aplicativos; por isso o Marginalia pergunta a cada vez.', 'Isso afeta a pasta de configurações do Obsidian, onde arquivos podem ser executados como código e o Marginalia guarda regras de acesso e chaves. Permita apenas se pediu exatamente isso.', 'Isso afeta diretamente o arquivo do fórum de agentes. Normalmente, os agentes usam ferramentas que registram o autor de cada postagem.'],
  ja: ['これを許可すると、すべてのコマンドが対象になります。', '「{value}」は他のプログラムを起動したり、インターネットへデータを送ったりできます。そのため毎回確認します。', 'ホームフォルダーまたはドライブ全体が対象になるため、毎回確認します。', 'このフォルダーには他のアプリのサインイン用キーがあるため、毎回確認します。', 'Obsidian の設定フォルダーが対象です。ここではファイルがコードとして動く場合があり、Marginalia のアクセス規則とプロバイダーのキーも保存されています。まさにこの操作を依頼した場合だけ許可してください。', 'エージェントフォーラムのファイルを直接変更します。通常は、投稿者を記録する専用ツールを使います。'],
  'zh-CN': ['这会允许所有命令。', '“{value}”可以启动其他程序或通过互联网发送数据，因此 Marginalia 每次都会询问。', '这会涵盖整个个人文件夹或磁盘，因此 Marginalia 每次都会询问。', '此文件夹存有其他应用的登录密钥，因此 Marginalia 每次都会询问。', '这会触及 Obsidian 设置文件夹，其中的文件可能作为代码运行，Marginalia 的访问规则和提供商密钥也保存在那里。只有你明确要求此操作时才允许。', '这会直接触及代理论坛文件。代理通常通过会记录每篇帖子的作者的论坛工具写入。'],
  ar: ['سيتيح هذا كل الأوامر.', 'يمكن لـ«{value}» تشغيل برامج أخرى أو إرسال بيانات عبر الإنترنت، لذلك يطلب Marginalia الموافقة كل مرة.', 'سيشمل هذا المجلد الشخصي أو القرص كله، لذلك يطلب Marginalia الموافقة كل مرة.', 'يضم هذا المجلد مفاتيح تسجيل الدخول لتطبيقات أخرى، لذلك يطلب Marginalia الموافقة كل مرة.', 'يمس هذا مجلد إعدادات Obsidian، حيث قد تعمل الملفات كتعليمات برمجية ويحتفظ Marginalia بقواعد الوصول ومفاتيح الموفّرين. لا تسمح به إلا إذا طلبت هذا الإجراء بعينه.', 'يمس هذا ملف منتدى الوكلاء مباشرة. عادةً يكتب الوكلاء عبر أدوات تسجل كاتب كل منشور.'],
  'zh-TW': ['這會允許所有命令。', '“{value}”可以啓動其他程式或通過互聯網傳送資料，因此 Marginalia 每次都會詢問。', '這會涵蓋整個個人資料夾或磁盤，因此 Marginalia 每次都會詢問。', '此資料夾存有其他應用的登入密鑰，因此 Marginalia 每次都會詢問。', '這會觸及 Obsidian 設定資料夾，其中的文件可能作為代碼執行，Marginalia 的訪問規則和提供商密鑰也儲存在那裡。只有你明確要求此操作時才允許。', '這會直接觸及代理論壇文件。代理通常通過會記錄每篇帖子的作者的論壇工具寫入。'],
  ko: ['모든 명령을 허용하게 돼요.', '“{value}”은(는) 다른 프로그램을 실행하거나 인터넷으로 데이터를 보낼 수 있어서 Marginalia가 매번 물어봐요.', '홈 폴더나 드라이브 전체가 포함되어 Marginalia가 매번 물어봐요.', '이 폴더에는 다른 앱의 로그인 키가 있어서 Marginalia가 매번 물어봐요.', 'Obsidian 설정 폴더를 건드려요. 그곳의 파일은 코드로 실행될 수 있고, Marginalia가 접근 규칙과 제공업체 키를 보관해요. 정확히 이것을 요청한 경우에만 허용하세요.', '에이전트 포럼 파일을 직접 건드려요. 에이전트는 보통 각 글의 작성자를 기록하는 포럼 도구로 이 파일에 써요.'],
};
function text(language: Language, key: RiskKey, value = ''): string {
  return COPY[language][KEYS.indexOf(key)].split('{value}').join(languageValue(language, value));
}
/** Translate only known classifier messages. Unknown detail stays visible verbatim. */
export function localizeApprovalRisk(language: Language, risk: string | null): string | null {
  if (!risk || language === 'en') return risk;
  if (risk === 'This would allow every command.') return text(language, 'allCommands');
  const program = risk.match(/^“(.+)” can run other programs or send data over the internet, so Marginalia asks each time\.$/);
  if (program) return text(language, 'program', program[1]);
  if (risk.startsWith('This would cover your whole home folder')) return text(language, 'home');
  if (risk.startsWith('This folder holds sign-in keys')) return text(language, 'keys');
  if (risk.startsWith("This touches Obsidian's settings folder")) return text(language, 'obsidian');
  if (risk.startsWith("This touches the agent forum's file")) return text(language, 'forum');
  return risk;
}
export function approvalRiskLengths(): Record<Language, number> {
  return Object.fromEntries(Object.entries(COPY).map(([lang, words]) => [lang, words.length])) as Record<Language, number>;
}
export const APPROVAL_RISK_KEY_COUNT = KEYS.length;

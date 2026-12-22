import { type Language } from './language';
import { type PermissionProfile } from '../types';

const TEXT: Record<Language, Record<PermissionProfile, readonly [string, string]>> = {
  en: {
    readOnly: ['Read only', 'Can read allowed vault files and connected services. Cannot change files or run commands.'],
    askFirst: ['Ask me first', 'Asks before changing vault files, opening outside files or changing connected services.'],
    vault: ['Vault only', 'Can read and change vault files. Blocks outside files and commands. Connected-service changes ask.'],
    fullComputer: ['Full access', 'Can read outside files. Outside edits, commands and connected-service changes still ask.'],
  },
  es: {
    readOnly: ['Solo lectura', 'Puede leer archivos permitidos de la bóveda y servicios conectados. No puede cambiar archivos ni ejecutar comandos.'],
    askFirst: ['Preguntarme primero', 'Pregunta antes de cambiar archivos de la bóveda, abrir archivos externos o modificar servicios conectados.'],
    vault: ['Solo la bóveda', 'Puede leer y cambiar archivos de la bóveda. Bloquea archivos externos y comandos. Pregunta antes de modificar servicios conectados.'],
    fullComputer: ['Acceso completo', 'Puede leer archivos externos. Sigue preguntando antes de editarlos, ejecutar comandos o modificar servicios conectados.'],
  },
  fr: {
    readOnly: ['Lecture seule', 'Peut lire les fichiers autorisés du coffre et les services connectés. Ne peut ni modifier les fichiers ni exécuter de commandes.'],
    askFirst: ['Me demander d’abord', 'Demande avant de modifier le coffre, d’ouvrir des fichiers externes ou de changer des services connectés.'],
    vault: ['Coffre uniquement', 'Peut lire et modifier les fichiers du coffre. Bloque les fichiers externes et les commandes. Demande avant de changer des services connectés.'],
    fullComputer: ['Accès complet', 'Peut lire les fichiers externes. Demande toujours avant de les modifier, d’exécuter des commandes ou de changer des services connectés.'],
  },
  de: {
    readOnly: ['Nur lesen', 'Darf erlaubte Vault-Dateien und verbundene Dienste lesen. Darf keine Dateien ändern oder Befehle ausführen.'],
    askFirst: ['Vorher fragen', 'Fragt vor Änderungen im Vault, Zugriff auf externe Dateien und Änderungen an verbundenen Diensten.'],
    vault: ['Nur Vault', 'Darf Vault-Dateien lesen und ändern. Externe Dateien und Befehle sind gesperrt. Änderungen an verbundenen Diensten erfordern Zustimmung.'],
    fullComputer: ['Voller Zugriff', 'Darf externe Dateien lesen. Vor externen Änderungen, Befehlen und Änderungen an verbundenen Diensten wird weiterhin gefragt.'],
  },
  'pt-BR': {
    readOnly: ['Somente leitura', 'Pode ler arquivos permitidos do cofre e serviços conectados. Não pode alterar arquivos nem executar comandos.'],
    askFirst: ['Perguntar antes', 'Pergunta antes de alterar arquivos do cofre, abrir arquivos externos ou mudar serviços conectados.'],
    vault: ['Só o cofre', 'Pode ler e alterar arquivos do cofre. Bloqueia arquivos externos e comandos. Pergunta antes de mudar serviços conectados.'],
    fullComputer: ['Acesso completo', 'Pode ler arquivos externos. Ainda pergunta antes de editá-los, executar comandos ou mudar serviços conectados.'],
  },
  ja: {
    readOnly: ['読み取り専用', '許可された保管庫内のファイルと接続済みサービスを読めます。ファイルの変更やコマンドの実行はできません。'],
    askFirst: ['先に確認', '保管庫の変更、外部ファイルへのアクセス、接続済みサービスの変更前に確認します。'],
    vault: ['保管庫内のみ', '保管庫内のファイルを読み書きできます。外部ファイルとコマンドは使えません。サービスの変更前には確認します。'],
    fullComputer: ['フルアクセス', '外部ファイルを読めます。外部ファイルの編集、コマンド、サービスの変更前には引き続き確認します。'],
  },
  'zh-CN': {
    readOnly: ['只读', '可以读取获准的库内文件和已连接的服务。不能修改文件或运行命令。'],
    askFirst: ['先征求我的同意', '修改库内文件、访问库外文件或更改已连接的服务前会先询问。'],
    vault: ['仅限库内', '可以读写库内文件。阻止访问库外文件和运行命令。更改已连接的服务前会询问。'],
    fullComputer: ['完全访问', '可以读取库外文件。编辑库外文件、运行命令或更改已连接的服务前仍会询问。'],
  },
  ar: {
    readOnly: ['قراءة فقط', 'يمكنه قراءة ملفات الخزنة المسموح بها والخدمات المتصلة. لا يمكنه تغيير الملفات أو تشغيل الأوامر.'],
    askFirst: ['اسألني أولًا', 'يسأل قبل تغيير ملفات الخزنة أو فتح ملفات خارجها أو تعديل الخدمات المتصلة.'],
    vault: ['الخزنة فقط', 'يمكنه قراءة ملفات الخزنة وتغييرها. يمنع الملفات الخارجية والأوامر. يسأل قبل تغيير الخدمات المتصلة.'],
    fullComputer: ['وصول كامل', 'يمكنه قراءة الملفات الخارجية. ويظل يسأل قبل تعديلها أو تشغيل الأوامر أو تغيير الخدمات المتصلة.'],
  },
  'zh-TW': {
    readOnly: ['只讀', '可以讀取獲准的儲存庫內文件和已連接的服務。不能修改文件或執行命令。'],
    askFirst: ['先問我', '修改儲存庫內檔案、存取儲存庫外檔案或變更已連接的服務前會先詢問。'],
    vault: ['僅限儲存庫', '可以讀寫儲存庫內文件。阻止訪問儲存庫外文件和執行命令。更改已連接的服務前會詢問。'],
    fullComputer: ['完整存取', '可以讀取儲存庫外文件。編輯儲存庫外文件、執行命令或更改已連接的服務前仍會詢問。'],
  },
  ko: {
    readOnly: ['읽기 전용', '허용된 보관소 파일과 연결된 서비스를 읽을 수 있어요. 파일을 바꾸거나 명령을 실행할 수 없어요.'],
    askFirst: ['먼저 묻기', '보관소 파일을 바꾸거나, 외부 파일을 열거나, 연결된 서비스를 바꾸기 전에 물어봐요.'],
    vault: ['보관소만', '보관소 파일을 읽고 바꿀 수 있어요. 외부 파일과 명령은 막아요. 연결된 서비스 변경은 물어봐요.'],
    fullComputer: ['전체 접근', '외부 파일을 읽을 수 있어요. 외부 파일 수정, 명령, 연결된 서비스 변경은 여전히 물어봐요.'],
  },
};

export function permissionUi(language: Language, profile: PermissionProfile): { label: string; help: string } {
  const [label, help] = TEXT[language][profile];
  return { label, help };
}

const NEW_CHAT_NOTE: Record<Language, string> = {
  en: 'This choice applies to new chats. An existing chat keeps the access level it started with.',
  es: 'Esta opción se aplica a los chats nuevos. Un chat existente conserva el nivel de acceso con el que comenzó.',
  fr: 'Ce choix s’applique aux nouvelles discussions. Une discussion en cours garde son niveau d’accès initial.',
  de: 'Diese Auswahl gilt für neue Chats. Ein bestehender Chat behält seine ursprüngliche Zugriffsstufe.',
  'pt-BR': 'Esta escolha vale para novos chats. Um chat existente mantém o nível de acesso com que começou.',
  ja: 'この設定は新しいチャットに適用されます。進行中のチャットは開始時のアクセスレベルを維持します。',
  'zh-CN': '此选项适用于新聊天。现有聊天保留开始时的访问级别。',
  ar: 'ينطبق هذا الاختيار على المحادثات الجديدة. تحتفظ المحادثة الحالية بمستوى الوصول الذي بدأت به.',
  'zh-TW': '此選項適用於新對話。現有對話會保留開始時的存取層級。',
  ko: '이 선택은 새 채팅에 적용돼요. 기존 채팅은 시작할 때의 접근 수준을 유지해요.',
};

export function permissionNewChatNote(language: Language): string { return NEW_CHAT_NOTE[language]; }

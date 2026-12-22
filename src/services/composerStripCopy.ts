import type { Language } from './language';
const EN = ['Projects', 'Plugins', 'Artifacts', 'Manager', 'Choose or start a project', 'Plugins and their skills', 'Files Marginalia made', 'Open the manager start page', 'More: scheduled jobs, connections and chat options', 'Change Permissions…'] as const;
export type ComposerStripText = typeof EN[number];
const COPY: Record<Language, readonly string[]> = {
 en: EN,
 es: ['Proyectos','Complementos','Archivos creados','Gestor','Elegir o iniciar un proyecto','Complementos y sus habilidades','Archivos creados por Marginalia','Abrir la página inicial del gestor','Más: tareas programadas, conexiones y opciones del chat','Cambiar permisos…'],
 fr: ['Projets','Extensions','Fichiers créés','Gestionnaire','Choisir ou créer un projet','Extensions et leurs compétences','Fichiers créés par Marginalia','Ouvrir l’accueil du gestionnaire','Plus : tâches planifiées, connexions et options de discussion','Modifier les autorisations…'],
 de: ['Projekte','Plugins','Erstellte Dateien','Manager','Projekt auswählen oder starten','Plugins und ihre Skills','Von Marginalia erstellte Dateien','Manager-Startseite öffnen','Mehr: geplante Aufgaben, Verbindungen und Chatoptionen','Berechtigungen ändern…'],
 'pt-BR': ['Projetos','Complementos','Arquivos criados','Gerenciador','Escolher ou iniciar um projeto','Complementos e suas habilidades','Arquivos criados pelo Marginalia','Abrir página inicial do gerenciador','Mais: tarefas agendadas, conexões e opções da conversa','Alterar permissões…'],
 ja: ['プロジェクト','プラグイン','作成したファイル','マネージャー','プロジェクトを選択または作成','プラグインとそのスキル','Marginalia が作成したファイル','マネージャーの開始ページを開く','その他：予定タスク、接続、チャット設定','権限を変更…'],
 'zh-CN': ['项目','插件','已创建文件','管理器','选择或创建项目','插件及其技能','Marginalia 创建的文件','打开管理器首页','更多：计划任务、连接和聊天选项','更改权限…'],
 ar: ['المشاريع','الإضافات','الملفات المُنشأة','المدير','اختيار مشروع أو بدؤه','الإضافات ومهاراتها','ملفات أنشأها Marginalia','فتح صفحة بداية المدير','المزيد: المهام المجدولة والاتصالات وخيارات المحادثة','تغيير الأذونات…'],
 'zh-TW': ['專案','外掛程式','已建立文件','管理者','選擇或建立專案','外掛程式及其技能','Marginalia 建立的文件','開啟管理者首頁','更多：排程工作、連接和聊天選項','更改權限…'],
 ko: ['프로젝트', '플러그인', '아티팩트', '관리자', '프로젝트 선택 또는 시작', '플러그인과 그 스킬', 'Marginalia가 만든 파일', '관리자 시작 페이지 열기', '더 보기: 예약 작업, 연결, 채팅 옵션', '권한 변경…'],
};
export function composerStripCopy(language: Language, key: ComposerStripText): string { return COPY[language][EN.indexOf(key)]; }

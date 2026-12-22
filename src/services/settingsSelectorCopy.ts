import type { Language } from './language';
const EN = ['Open them automatically','Only when I click','Off','Earlier Markdown mode','Year Notes','Quarter','Half year','Year','Standard — start for each message','Faster — keep it running','Automatic (recommended)','CLI default model','CLI default'] as const;
export type SettingsSelectorText = typeof EN[number];
const COPY: Record<Language, readonly string[]> = {
 en: EN,
 es: ['Abrir automáticamente','Solo cuando haga clic','Desactivado','Modo Markdown anterior','Notas del año','Trimestre','Semestre','Año','Estándar: iniciar con cada mensaje','Más rápido: mantenerlo en ejecución','Automático (recomendado)','Modelo predeterminado de la CLI','Valor predeterminado de la CLI'],
 fr: ['Ouvrir automatiquement','Seulement quand je clique','Désactivé','Ancien mode Markdown','Notes annuelles','Trimestre','Semestre','Année','Standard : démarrer pour chaque message','Plus rapide : rester actif','Automatique (recommandé)','Modèle par défaut de la CLI','Valeur par défaut de la CLI'],
 de: ['Automatisch öffnen','Nur beim Klicken','Aus','Früherer Markdown-Modus','Jahresnotizen','Quartal','Halbjahr','Jahr','Standard: für jede Nachricht starten','Schneller: weiterlaufen lassen','Automatisch (empfohlen)','CLI-Standardmodell','CLI-Standard'],
 'pt-BR': ['Abrir automaticamente','Só quando eu clicar','Desativado','Modo Markdown anterior','Notas anuais','Trimestre','Semestre','Ano','Padrão: iniciar a cada mensagem','Mais rápido: manter em execução','Automático (recomendado)','Modelo padrão da CLI','Padrão da CLI'],
 ja: ['自動的に開く','クリックしたときだけ','オフ','以前の Markdown モード','年次ノート','四半期','半年','年','標準：メッセージごとに起動','高速：起動したままにする','自動（推奨）','CLI の既定モデル','CLI の既定値'],
 'zh-CN': ['自动打开','仅在点击时打开','关闭','旧版 Markdown 模式','年度笔记','季度','半年','全年','标准：每条消息启动','更快：保持运行','自动（推荐）','CLI 默认模型','CLI 默认值'],
 ar: ['فتحها تلقائيًا','فقط عند النقر','إيقاف','وضع Markdown السابق','ملاحظات السنة','ربع السنة','نصف السنة','السنة','قياسي: يبدأ مع كل رسالة','أسرع: يبقى قيد التشغيل','تلقائي (موصى به)','النموذج الافتراضي لأداة CLI','الإعداد الافتراضي لأداة CLI'],
 'zh-TW': ['自動開啟','僅在按一下時開啟','關閉','舊版 Markdown 模式','年度筆記','季度','半年','全年','標準：每條訊息啓動','更快：保持執行','自動（推薦）','CLI 預設模型','CLI 預設值'],
 ko: ['자동으로 열기','클릭할 때만','끄기','이전 Markdown 모드','Year Notes','분기','반기','연','표준 — 메시지마다 시작','더 빠르게 — 계속 실행','자동(권장)','CLI 기본 모델','CLI 기본값'],
};
export function settingsSelectorCopy(language: Language, key: SettingsSelectorText): string { return COPY[language][EN.indexOf(key)]; }

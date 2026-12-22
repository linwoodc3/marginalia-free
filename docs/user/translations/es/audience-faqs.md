# Preguntas según tu tipo de trabajo

*Traducción preparada con IA; todavía no la ha revisado un hablante nativo. La versión en inglés es la de referencia. Los nombres de botones y menús aparecen en inglés, como en gran parte de la aplicación.*

**En resumen:** busca tu tipo de trabajo más abajo. Cada respuesta empieza con lo esencial y luego da los detalles. Marginalia funciona mejor cuando tu trabajo termina en un documento del que otra persona depende y necesitas mostrar de dónde viene cada afirmación. No puede impedir que tu material llegue al servicio de IA que elijas; para trabajo sensible, usa un modelo en tu propio ordenador.

## Idiomas (para todos)

<details>
<summary>¿En qué idiomas funciona Marginalia?</summary>

La interfaz ofrece diez idiomas: inglés, alemán, japonés, coreano, francés, español, portugués de Brasil, chino simplificado, chino tradicional y árabe. La traducción aún es parcial: algunas pantallas siguen en inglés. Las páginas de ayuda traducidas son borradores hechos con IA y aún no tienen revisión de un hablante nativo. Elige un idioma en **Settings → Marginalia → Language**. Por defecto, Marginalia sigue el idioma de Obsidian. Las respuestas y los documentos nuevos pueden usar cualquier idioma que tu modelo de IA maneje bien.
</details>

<details>
<summary>¿Puede leer fuentes en un idioma que no leo?</summary>

Sí, si tu modelo de IA maneja ese idioma. Marginalia lee el texto del archivo. Pide una traducción para entender el contenido y conservará el pasaje original al lado para que puedas comprobarlo. La calidad depende del modelo; pide a alguien con dominio del idioma que revise los pasajes importantes.
</details>

<details>
<summary>¿Puedo recibir respuestas en un idioma y documentos en otro?</summary>

Sí. Un único ajuste de idioma controla la interfaz, las respuestas y los documentos nuevos. Abre **More language choices** en **Settings → Marginalia → Language** para configurarlos por separado. También puedes pedir un idioma en cualquier solicitud.
</details>

<details>
<summary>¿Maneja nombres escritos en otros alfabetos?</summary>

Sí. Pide a Marginalia que translitere nombres, por ejemplo del árabe o del cirílico al alfabeto latino, y que mantenga la grafía original al lado. Indica el sistema de romanización si tu organización usa uno.
</details>

## Investigación OSINT y de investigación periodística

Reúnes fuentes abiertas, conservas su procedencia y necesitas conclusiones que resistan cuestionamientos.

<details>
<summary>¿Guarda de dónde viene cada prueba?</summary>

Sí. Cada página web que Marginalia lee queda registrada con su dirección final y la hora en que se obtuvo, y las citas se comprueban contra la página que abrió. Pide cada afirmación con su fuente y el pasaje exacto. Una cita que coincide demuestra que la página lo decía, no que sea cierto.
</details>

<details>
<summary>¿Puede encontrar una página que cambió o desapareció?</summary>

A menudo. Marginalia puede buscar la copia guardada más cercana en la Wayback Machine de Internet Archive. Pide la copia archivada y su fecha de captura.
</details>

<details>
<summary>¿Oculta mi identidad cuando lee la web?</summary>

No. Las páginas se obtienen desde la conexión de tu ordenador, y tu proveedor de IA ve tus solicitudes. Aplica tu propia seguridad operativa, como una red aprobada o una VPN, antes de investigar objetivos sensibles.
</details>

<details>
<summary>¿Puede leer capturas de pantalla, imágenes y vídeo?</summary>

Imágenes y capturas, sí, con un modelo que tenga visión. Audio, sí, cuando activas **Transcripción** en Ajustes: Marginalia convierte la grabación en texto y trabaja con él. Las imágenes de un vídeo, no; el sonido de un `.mp4` se puede transcribir y los subtítulos (`.srt`, `.vtt`) se leen como texto.
</details>

<details>
<summary>¿Pueden varios modelos revisar los hallazgos entre sí?</summary>

Sí, en Pro. **Agentic research** hace que modelos de distintos fabricantes investiguen y se cuestionen entre sí, conservando cada pasaje fuente. Úsalo cuando necesites comprobaciones independientes, y lee tú mismo las fuentes clave.
</details>

## Personal académico e investigador

Buscas bibliografía, lees artículos y necesitas citas que puedas defender.

<details>
<summary>¿Qué fuentes académicas puede buscar?</summary>

OpenAlex, Crossref, PubMed y arXiv están incluidos, sin iniciar sesión, en todos los planes. Semantic Scholar funciona con una clave gratuita. Puede buscar una obra por DOI, ID de PubMed o ID de arXiv, y guardar PDF de acceso abierto en `Marginalia/Papers`. Scopus y Web of Science no están incluidos.
</details>

<details>
<summary>¿Inventará citas?</summary>

Está diseñado para no hacerlo, pero compruébalo de todos modos. Los resultados vienen de las propias fuentes, combinados por DOI o identificador, y si una fuente falla se indica en lugar de rellenarla. Pide a Marginalia que respalde cada cita con un pasaje y abre tú los artículos clave.
</details>

<details>
<summary>¿Funciona con Zotero, BibTeX o LaTeX?</summary>

No directamente. No hay conexión con Zotero, y los archivos `.bib` y `.tex` no se leen como tales; guarda una copia como `.txt` para leerla. Marginalia escribe Word, PDF y Markdown; pide el código LaTeX en una nota si lo necesitas.
</details>

<details>
<summary>¿Puedo usarlo con datos de investigación sobre personas?</summary>

Solo si tu aprobación ética y tus normas de datos permiten enviar esos datos a tu servicio de IA. El contenido de una solicitud va a ese servicio. Un modelo en tu propio ordenador mantiene los datos en local.
</details>

## Estudiantes

Lees, escribes y aprendes, a menudo con poco presupuesto.

<details>
<summary>¿Puedo usarlo gratis?</summary>

Sí. El plan Free no necesita licencia. Combínalo con una clave gratuita de Google Gemini o con un modelo gratuito en tu ordenador. En el plan gratuito de Google, Google puede usar lo que envías para mejorar sus productos, así que no envíes trabajos privados.
</details>

<details>
<summary>¿Puedo usarlo en mis trabajos de clase?</summary>

Consulta antes las normas de tu institución y de tu profesorado. Las reglas sobre el uso de IA varían. Marginalia puede explicar, revisar tu razonamiento y señalar fuentes; lo que puedes entregar lo decide tu curso.
</details>

<details>
<summary>¿Puede ayudarme a aprender, no solo darme respuestas?</summary>

Sí. En **…** debajo del cuadro de mensaje → **Chat preferences…**, elige **Teach me** para recibir más explicaciones.

![Preferencias del chat: Teach me, Standard o Terse](../../images/chat-preferences.png)

También puedes pedir a Marginalia que te oriente sobre tu escritura en lugar de reescribirla, o ejecutar **Marginalia: Practice the so what** desde la paleta de comandos.
</details>

## Autores y escritores

Escribes obras largas, revisas y quieres conservar tu propia voz.

<details>
<summary>¿Se usará mi manuscrito para entrenar IA?</summary>

Marginalia no entrena con él, y yo nunca lo recibo. Las condiciones de tu proveedor de IA deciden si entrena con lo que envías. Muchos planes de pago y de empresa no lo hacen; algunos gratuitos sí. Un modelo en tu propio ordenador mantiene el manuscrito en local.
</details>

<details>
<summary>¿Puede trabajar con un libro entero?</summary>

Trabaja capítulo a capítulo. Todo modelo tiene un límite de cuánto lee a la vez. Mantén un archivo breve de notas con personajes, términos y decisiones, y adjúntalo con cada capítulo para mantener la coherencia.
</details>

<details>
<summary>¿Sobrescribirá mi borrador?</summary>

No, por defecto. **Keep originals** está activado, así que los cambios en un documento existente se guardan en una versión nueva. En la revisión de Word, cada cambio queda registrado y tú lo aceptas o lo rechazas.
</details>

<details>
<summary>¿Puede leer archivos EPUB, Scrivener o Final Draft?</summary>

No directamente. Expórtalos antes a Word, PDF o texto sin formato.
</details>

## Periodistas

Verificas afirmaciones con plazos ajustados y proteges a tus fuentes.

<details>
<summary>¿Puedo proteger fuentes confidenciales?</summary>

Solo manteniendo su material lejos de la IA en la nube. Todo lo que va en una solicitud llega a tu servicio de IA. Para material de fuentes, usa un modelo en tu propio ordenador, pon sus carpetas en **Private files and folders** y mantén el nivel de acceso en **Ask me first**.
</details>

<details>
<summary>¿Puede verificar los datos de un borrador?</summary>

Sí. Adjunta el borrador y las fuentes, y pide cada afirmación con el pasaje que la respalda, o una nota si no se encontró ninguno. No puede confirmar hechos que sus fuentes no contienen. La decisión sigue siendo tuya.
</details>

<details>
<summary>¿Puede transcribir entrevistas?</summary>

Sí, cuando activas **Transcripción** en Ajustes (gratis en todos los planes). Elige un modelo de voz a texto: uno alojado, como OpenAI o Groq, o un servidor Whisper en tu propio equipo para que la grabación no salga de él. Luego pide la transcripción de una grabación de tu bóveda (hasta 25 MB). Las transcripciones automáticas confunden nombres, cifras y voces superpuestas: comprueba cada cita con la grabación antes de publicarla.
</details>

<details>
<summary>¿Puede leer sitios de noticias con muro de pago?</summary>

No. Lee páginas a las que tu ordenador accede sin iniciar sesión. Guarda como PDF o HTML los artículos a los que tienes acceso y adjúntalos.
</details>

## Editores y traductores

Mantienes una terminología coherente y muestras cada cambio.

<details>
<summary>¿Mantiene un glosario?</summary>

Sí, en todos los planes. El control terminológico conserva los términos aprobados y comprueba un texto contra ellos. Adjunta tu glosario en Word, Excel o CSV.
</details>

<details>
<summary>¿Puede revisar una traducción frente al original?</summary>

Sí. La revisión de traducción compara original y traducción en busca de omisiones, añadidos, cambios de sentido y deriva terminológica. La traducción literal conserva la estructura para revisar línea por línea. Una persona con dominio del idioma debe aprobar el texto final.
</details>

<details>
<summary>¿Lee archivos XLIFF, TMX u otros de herramientas TAO?</summary>

No directamente. Exporta las tablas bilingües a Word, Excel o CSV desde tu herramienta de traducción.
</details>

<details>
<summary>¿Pueden mis cambios mostrar mi nombre como revisor?</summary>

Sí. Configura **Your name on tracked changes** en **Settings → Marginalia → How I work**.
</details>

## Desarrolladores

Quieres saber cómo funciona, ampliarlo o conectar tus herramientas.

<details>
<summary>¿Es de código abierto?</summary>

Sí. El código de la edición Free está bajo la Licencia Apache 2.0. Las funciones de pago se activan con una clave de licencia que se comprueba sin conexión.
</details>

<details>
<summary>¿Puede usar Claude Code, Codex u OpenCode?</summary>

Sí. Elige uno en **Settings → Marginalia → Chat runtime**, o usa el motor integrado con cualquier servicio compatible con OpenAI. Las herramientas y permisos de Marginalia funcionan con cada uno.
</details>

<details>
<summary>¿Puedo añadir servidores MCP, plugins y skills?</summary>

Sí. Las skills y los catálogos de plugins funcionan en todos los planes (escribe `/plugin marketplace add owner/repo`). Los servidores MCP de plugins instalados o de OpenCode funcionan en Free. Añadir una dirección MCP o un comando local en Settings requiere Pro. La conexión con GitHub es de solo lectura y está en Free.
</details>

<details>
<summary>¿Es un asistente de programación?</summary>

No principalmente. Está pensado para documentos, investigación y revisión. Para código, usa Claude Code, Codex o tu IDE. Marginalia puede leer archivos de código y explicarlos.
</details>

## Diseño gráfico y de impresión

Haces maquetaciones para imprenta o pantalla.

<details>
<summary>¿Sus PDF están listos para imprenta?</summary>

No. Marginalia crea PDF para leer y compartir. No tienen color CMYK, sangrado, marcas de corte ni comprobación previa. Usa tu programa de maquetación para archivos listos para imprenta.
</details>

<details>
<summary>¿Puede leer archivos de InDesign, Illustrator o Photoshop?</summary>

No. Expórtalos antes a PDF, PNG, JPG o SVG. Lee imágenes con un modelo con visión, y SVG como texto.
</details>

<details>
<summary>¿Puede seguir mi marca o estilo corporativo?</summary>

Sí, en Pro. Adjunta tu plantilla de Word o pide uno de los perfiles de diseño. Free usa el estilo predeterminado y puede usar una plantilla de Word real.
</details>

<details>
<summary>¿De quién son las imágenes generadas?</summary>

Lo deciden las condiciones de tu proveedor de imágenes. La generación de imágenes (Pro) usa el proveedor que configures. Revisa sus condiciones de uso comercial antes de imprimir imágenes generadas.
</details>

## Analistas de políticas, inteligencia y negocio

Sopesas pruebas, pones a prueba conclusiones e informas a quienes deciden.

<details>
<summary>¿Admite análisis estructurado?</summary>

Sí, en todos los planes. Pide hipótesis en competencia, una revisión de supuestos, explicaciones alternativas o una valoración de confianza. Son métodos, no pruebas; tú juzgas el resultado.
</details>

<details>
<summary>¿Puede comprobar cifras entre informes?</summary>

Sí. Pídele que concilie cifras, definiciones y fechas entre fuentes. Con Pro, el Python incluido ejecuta estadísticas y gráficos reproducibles a partir de tus datos.
</details>

<details>
<summary>¿Puedo usarlo en una red cerrada o dedicada?</summary>

Puede funcionar totalmente sin conexión con un servidor de modelos interno, y las claves de licencia se comprueban sin conexión. Si puedes usarlo en una red concreta lo deciden las normas de seguridad de tu organización. Consulta [Tus propios modelos y redes](../../own-models-and-network.md).
</details>

## Profesionales jurídicos y de cumplimiento

Investigas normas y necesitas la redacción exacta.

<details>
<summary>¿Qué fuentes jurídicas incluye?</summary>

El Federal Register de EE. UU., sin clave, y las sentencias de CourtListener, con un token gratuito. Westlaw y Lexis no están incluidos.
</details>

<details>
<summary>¿Es asesoramiento jurídico?</summary>

No. Marginalia puede encontrar y citar fuentes y comparar documentos. Una persona cualificada debe revisar cualquier conclusión jurídica.
</details>

<details>
<summary>¿Puedo usarlo con documentos confidenciales o de clientes?</summary>

Solo donde tus obligaciones profesionales y con tus clientes permitan enviarlos a tu servicio de IA. Usa el servicio aprobado por tu organización o un modelo local, y mantén privadas las carpetas de clientes.
</details>

## Responsables de equipo (Team)

Tomas notas sobre tu equipo y preparas evaluaciones con justicia.

<details>
<summary>¿Puntuará o clasificará a mi equipo?</summary>

No. Marginalia nunca puntúa ni clasifica a personas a partir de su actividad, como correos enviados o tickets cerrados. Las valoraciones son solo las que tú registras. Los borradores de evaluación usan solo notas que aprobaste, cada una vinculada a su fuente.
</details>

<details>
<summary>¿Dónde se guardan mis notas sobre personas?</summary>

En tu bóveda, en `Marginalia/Year Notes/`. Las Year Notes privadas se cifran en tu ordenador y nunca se envían a la IA. Las notas que incluyes en una solicitud van a tu servicio de IA, así que sigue las normas de tu organización sobre expedientes de personal.
</details>

<details>
<summary>¿Puede mi equipo compartir documentos con él?</summary>

Sí. Las carpetas compartidas vinculan tu bóveda con una unidad de red y combinan los cambios de Word como control de cambios con el nombre de cada colega. Consulta [Herramientas de Team](../../team-features.md).
</details>

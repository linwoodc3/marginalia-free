# Perguntas por tipo de trabalho

*Tradução preparada com IA, ainda não revisada por um falante nativo. A versão em inglês é a de referência. Os nomes de botões e menus aparecem em inglês, como em boa parte do aplicativo.*

**Em resumo:** encontre seu tipo de trabalho abaixo. Cada resposta começa pelo essencial e depois traz os detalhes. O Marginalia funciona melhor quando seu trabalho termina em um documento do qual outras pessoas dependem e você precisa mostrar de onde vem cada afirmação. Ele não consegue impedir que seu material chegue ao serviço de IA que você escolher; para trabalho sensível, use um modelo no seu próprio computador.

## Idiomas (para todos)

<details>
<summary>Em quais idiomas o Marginalia funciona?</summary>

A interface oferece dez idiomas: inglês, alemão, japonês, coreano, francês, espanhol, português do Brasil, chinês simplificado, chinês tradicional e árabe. A tradução ainda é parcial: algumas telas continuam em inglês. As páginas de ajuda traduzidas são rascunhos feitos com IA e ainda não foram revisadas por falantes nativos. Escolha um idioma em **Settings → Marginalia → Language**. Por padrão, o Marginalia segue o idioma do Obsidian. Respostas e novos documentos podem usar qualquer idioma que seu modelo de IA domine bem.
</details>

<details>
<summary>Ele lê fontes em um idioma que eu não leio?</summary>

Sim, se o seu modelo de IA dominar esse idioma. O Marginalia lê o texto do arquivo. Peça uma tradução para entender o conteúdo, e ele mantém o trecho original ao lado para você conferir. A qualidade depende do modelo; peça a alguém fluente para revisar os trechos importantes.
</details>

<details>
<summary>Posso receber respostas em um idioma e documentos em outro?</summary>

Sim. Uma única configuração de idioma controla a interface, as respostas e os novos documentos. Abra **More language choices** em **Settings → Marginalia → Language** para defini-los separadamente. Você também pode pedir um idioma em qualquer solicitação.
</details>

<details>
<summary>Ele lida com nomes escritos em outros alfabetos?</summary>

Sim. Peça ao Marginalia para transliterar nomes, por exemplo do árabe ou do cirílico para o alfabeto latino, mantendo a grafia original ao lado. Informe o sistema de romanização, se sua organização usar um padrão.
</details>

## Pesquisa OSINT e investigativa

Você reúne fontes abertas, preserva a procedência e precisa de conclusões que resistam a questionamentos.

<details>
<summary>Ele registra de onde veio cada evidência?</summary>

Sim. Cada página que o Marginalia lê fica registrada com o endereço final e o horário em que foi obtida, e as citações são conferidas com a página aberta. Peça cada afirmação com a fonte e o trecho exato. Uma citação que confere mostra que a página dizia aquilo, não que seja verdade.
</details>

<details>
<summary>Ele encontra uma página que mudou ou sumiu?</summary>

Muitas vezes. O Marginalia pode buscar a cópia salva mais próxima na Wayback Machine do Internet Archive. Peça a cópia arquivada e a data de captura.
</details>

<details>
<summary>Ele esconde minha identidade quando lê a web?</summary>

Não. As páginas são obtidas pela conexão do seu computador, e seu provedor de IA vê suas solicitações. Use sua própria segurança operacional, como uma rede aprovada ou uma VPN, antes de pesquisar alvos sensíveis.
</details>

<details>
<summary>Ele lê capturas de tela, imagens e vídeos?</summary>

Imagens e capturas de tela, sim, com um modelo com visão. Áudio, sim, depois que você ativa **Transcrição** nas Configurações: o Marginalia transforma a gravação em texto e trabalha com ele. As imagens de um vídeo, não; o som de um `.mp4` pode ser transcrito e legendas (`.srt`, `.vtt`) são lidas como texto.
</details>

<details>
<summary>Vários modelos podem conferir as conclusões uns dos outros?</summary>

Sim, no Pro. **Agentic research** faz modelos de fabricantes diferentes pesquisarem e se contestarem, guardando cada trecho de fonte. Use quando precisar de verificações independentes e leia você mesmo as fontes principais.
</details>

## Acadêmicos e pesquisadores

Você pesquisa a literatura, lê artigos e precisa de citações que possa defender.

<details>
<summary>Quais fontes acadêmicas ele pesquisa?</summary>

OpenAlex, Crossref, PubMed e arXiv vêm incluídos, sem login, em todos os planos. O Semantic Scholar funciona com uma chave gratuita. Ele busca uma obra por DOI, ID do PubMed ou ID do arXiv e salva PDFs de acesso aberto em `Marginalia/Papers`. Scopus e Web of Science não estão incluídos.
</details>

<details>
<summary>Ele vai inventar citações?</summary>

Ele foi feito para não inventar, mas confira mesmo assim. Os resultados vêm das próprias fontes, unidos por DOI ou ID, e uma fonte que falha é informada em vez de preenchida. Peça ao Marginalia para apoiar cada citação em um trecho e abra você mesmo os artigos principais.
</details>

<details>
<summary>Funciona com Zotero, BibTeX ou LaTeX?</summary>

Não diretamente. Não há conexão com o Zotero, e arquivos `.bib` e `.tex` não são lidos como tais; salve uma cópia como `.txt` para ler. O Marginalia gera Word, PDF e Markdown; peça o código LaTeX em uma nota, se precisar.
</details>

<details>
<summary>Posso usá-lo com dados de pesquisa sobre pessoas?</summary>

Só se a sua aprovação ética e as suas regras de dados permitirem enviar esses dados ao seu serviço de IA. O conteúdo de uma solicitação vai para esse serviço. Um modelo no seu computador mantém os dados no local.
</details>

## Estudantes

Você lê, escreve e aprende, muitas vezes com pouco dinheiro.

<details>
<summary>Posso usar de graça?</summary>

Sim. O plano Free não precisa de licença. Use com uma chave gratuita do Google Gemini ou com um modelo gratuito no seu computador. No plano gratuito do Google, o Google pode usar o que você envia para melhorar os produtos dele, então não envie trabalhos particulares.
</details>

<details>
<summary>Posso usá-lo nos meus trabalhos da faculdade?</summary>

Confira antes as regras da sua instituição e dos seus professores. As regras sobre uso de IA variam. O Marginalia pode explicar, revisar seu raciocínio e indicar fontes; o que você pode entregar é decisão do seu curso.
</details>

<details>
<summary>Ele me ajuda a aprender, e não só dá respostas?</summary>

Sim. Em **…** abaixo da caixa de mensagem → **Chat preferences…**, escolha **Teach me** para receber mais explicações.

![Preferências do chat: Teach me, Standard ou Terse](../../images/chat-preferences.png)

Você também pode pedir ao Marginalia que oriente sua escrita em vez de reescrevê-la, ou executar **Marginalia: Practice the so what** na paleta de comandos.
</details>

## Autores e escritores

Você escreve textos longos, revisa e quer manter sua própria voz.

<details>
<summary>Meu manuscrito será usado para treinar IA?</summary>

O Marginalia não treina com ele, e eu nunca o recebo. Os termos do seu provedor de IA decidem se ele treina com o que você envia. Muitos planos pagos e empresariais não treinam; alguns gratuitos treinam. Um modelo no seu computador mantém o manuscrito no local.
</details>

<details>
<summary>Ele trabalha com um livro inteiro?</summary>

Trabalhe capítulo por capítulo. Todo modelo tem um limite do quanto lê de uma vez. Mantenha um arquivo curto de notas com personagens, termos e decisões e anexe-o a cada capítulo para manter a coerência.
</details>

<details>
<summary>Ele vai sobrescrever meu rascunho?</summary>

Não, por padrão. **Keep originals** vem ativado, então as alterações em um documento existente vão para uma nova versão. Na revisão do Word, cada alteração fica controlada e você aceita ou recusa.
</details>

<details>
<summary>Ele lê arquivos EPUB, Scrivener ou Final Draft?</summary>

Não diretamente. Exporte antes para Word, PDF ou texto simples.
</details>

## Jornalistas

Você verifica informações com prazo apertado e protege suas fontes.

<details>
<summary>Posso proteger fontes confidenciais?</summary>

Só mantendo o material delas longe da IA na nuvem. Tudo o que vai em uma solicitação chega ao seu serviço de IA. Para material de fontes, use um modelo no seu computador, coloque as pastas em **Private files and folders** e mantenha o nível de acesso em **Ask me first**.
</details>

<details>
<summary>Ele checa os fatos de um texto?</summary>

Sim. Anexe o texto e as fontes e peça cada afirmação factual com o trecho que a apoia, ou um aviso quando nenhum for encontrado. Ele não confirma fatos que as fontes não contêm. A decisão continua sendo sua.
</details>

<details>
<summary>Ele transcreve entrevistas?</summary>

Sim, depois que você ativa **Transcrição** nas Configurações (grátis em todos os planos). Escolha um modelo de fala para texto: um serviço hospedado, como OpenAI ou Groq, ou um servidor Whisper no seu próprio computador para que a gravação não saia dele. Depois peça a transcrição de uma gravação do seu cofre (até 25 MB). Transcrições automáticas erram nomes, números e falas sobrepostas: confira cada citação na gravação antes de publicar.
</details>

<details>
<summary>Ele lê sites de notícias com paywall?</summary>

Não. Ele lê páginas que seu computador acessa sem login. Salve como PDF ou HTML os artigos a que você tem acesso e anexe-os.
</details>

## Editores e tradutores

Você mantém a terminologia consistente e mostra cada alteração.

<details>
<summary>Ele mantém um glossário?</summary>

Sim, em todos os planos. O controle de terminologia guarda os termos aprovados e confere um texto com base neles. Anexe seu glossário em Word, Excel ou CSV.
</details>

<details>
<summary>Ele revisa uma tradução em relação ao original?</summary>

Sim. A revisão de tradução compara original e tradução em busca de omissões, acréscimos, mudanças de sentido e desvios de terminologia. A tradução literal mantém a estrutura para conferência linha a linha. Uma pessoa fluente deve aprovar o texto final.
</details>

<details>
<summary>Ele lê arquivos XLIFF, TMX ou de outras ferramentas CAT?</summary>

Não diretamente. Exporte tabelas bilíngues para Word, Excel ou CSV na sua ferramenta de tradução.
</details>

<details>
<summary>Minhas alterações podem levar meu nome como revisor?</summary>

Sim. Defina **Your name on tracked changes** em **Settings → Marginalia → How I work**.
</details>

## Desenvolvedores

Você quer saber como funciona, ampliá-lo ou conectar suas ferramentas.

<details>
<summary>É de código aberto?</summary>

Sim. O código da edição Free está sob a Licença Apache 2.0. Os recursos pagos são liberados por uma chave de licença verificada offline.
</details>

<details>
<summary>Ele usa Claude Code, Codex ou OpenCode?</summary>

Sim. Escolha um em **Settings → Marginalia → Chat runtime**, ou use o mecanismo integrado com qualquer serviço compatível com OpenAI. As ferramentas e permissões do Marginalia funcionam com todos.
</details>

<details>
<summary>Posso adicionar servidores MCP, plugins e skills?</summary>

Sim. Skills e catálogos de plugins funcionam em todos os planos (digite `/plugin marketplace add owner/repo`). Servidores MCP de plugins instalados ou do OpenCode funcionam no Free. Adicionar um endereço MCP ou um comando local em Settings exige o Pro. A conexão com o GitHub é somente leitura e gratuita.
</details>

<details>
<summary>É um assistente de programação?</summary>

Não principalmente. Ele foi feito para documentos, pesquisa e revisão. Para código, use Claude Code, Codex ou sua IDE. O Marginalia lê arquivos de código e os explica.
</details>

## Designers gráficos e de impressão

Você cria layouts para impressão ou para a tela.

<details>
<summary>Os PDFs dele estão prontos para a gráfica?</summary>

Não. O Marginalia gera PDFs para leitura e compartilhamento. Eles não têm cores CMYK, sangria, marcas de corte nem preflight. Use seu programa de diagramação para arquivos prontos para impressão.
</details>

<details>
<summary>Ele lê arquivos do InDesign, Illustrator ou Photoshop?</summary>

Não. Exporte antes para PDF, PNG, JPG ou SVG. Ele lê imagens com um modelo com visão, e SVG como texto.
</details>

<details>
<summary>Ele segue minha marca ou identidade visual?</summary>

Sim, no Pro. Anexe seu modelo do Word ou peça um dos perfis de design. O Free usa o estilo padrão e pode usar um modelo real do Word.
</details>

<details>
<summary>De quem são as imagens geradas?</summary>

Os termos do seu provedor de imagens decidem. A geração de imagens (Pro) usa o provedor que você configurar. Confira os termos de uso comercial dele antes de imprimir imagens geradas.
</details>

## Analistas de políticas, inteligência e negócios

Você pesa evidências, testa conclusões e informa quem decide.

<details>
<summary>Ele apoia análise estruturada?</summary>

Sim, em todos os planos. Peça hipóteses concorrentes, uma checagem de premissas, explicações alternativas ou um grau de confiança. São métodos, não provas; quem julga o resultado é você.
</details>

<details>
<summary>Ele confere números entre relatórios?</summary>

Sim. Peça que concilie números, definições e datas entre as fontes. Com o Pro, o Python incluído gera estatísticas e gráficos reproduzíveis a partir dos seus dados.
</details>

<details>
<summary>Posso usá-lo em uma rede fechada ou dedicada?</summary>

Ele pode funcionar totalmente offline com um servidor de modelos interno, e as chaves de licença são verificadas offline. Se você pode usá-lo em determinada rede, quem decide são as regras de segurança da sua organização. Veja [Seus próprios modelos e redes](../../own-models-and-network.md).
</details>

## Profissionais jurídicos e de compliance

Você pesquisa normas e precisa do texto exato.

<details>
<summary>Quais fontes jurídicas vêm incluídas?</summary>

O Federal Register dos EUA, sem chave, e decisões judiciais do CourtListener, com um token gratuito. Westlaw e Lexis não estão incluídos.
</details>

<details>
<summary>É consultoria jurídica?</summary>

Não. O Marginalia encontra e cita fontes e compara documentos. Uma pessoa qualificada deve revisar qualquer conclusão jurídica.
</details>

<details>
<summary>Posso usá-lo com documentos sigilosos ou de clientes?</summary>

Só quando suas obrigações profissionais e com clientes permitirem enviá-los ao seu serviço de IA. Use o serviço aprovado pela sua organização ou um modelo local, e mantenha as pastas de clientes privadas.
</details>

## Gestores e líderes de equipe (Team)

Você registra observações sobre sua equipe e prepara avaliações justas.

<details>
<summary>Ele vai dar nota ou ranquear minha equipe?</summary>

Não. O Marginalia nunca dá nota nem ranqueia pessoas com base em atividade, como e-mails enviados ou chamados encerrados. As avaliações são só as que você registra. Os rascunhos de avaliação usam apenas observações que você aprovou, cada uma ligada à sua fonte.
</details>

<details>
<summary>Onde ficam minhas anotações sobre pessoas?</summary>

No seu cofre, em `Marginalia/Year Notes/`. As Year Notes privadas são criptografadas no seu computador e nunca são enviadas à IA. As anotações que você inclui em uma solicitação vão para o seu serviço de IA, então siga as regras da sua organização para registros de pessoal.
</details>

<details>
<summary>Minha equipe pode compartilhar documentos por ele?</summary>

Sim. As pastas compartilhadas ligam seu cofre a uma unidade de rede e mesclam as alterações do Word como alterações controladas no nome de cada colega. Veja [Ferramentas do Team](../../team-features.md).
</details>

# Portal 3º GBM (CBMPA, Ananindeua)

Guia para o Claude trabalhar neste repositório. Responda em português.

## Arquitetura (decidida)
- Site estático no **GitHub Pages** (ramo `main`, pasta raiz). Sem build, sem npm, sem framework. Publicar = commit + push em `main`.
- **Independente** do site da escala de oficiais (`escala-3gbm`): outro repositório e outro projeto Firebase. Unificar só quando houver aprovação.
- Um módulo por pasta (`/livro-de-partes/`, depois `/escalas/`, `/extras/`, `/notificacoes/`, `/mapas/`). Caminhos sempre relativos, para funcionar no GitHub Pages e num domínio próprio.
- `assets/core.js`: banco (Firebase compat 10.12.2 via gstatic, ou **modo demonstração** em IndexedDB quando `firebase-config.js` está vazio), login, primeiro acesso, cabeçalho, utilitários (`P.*`). Todo módulo carrega `core.js` e chama `P.boot({modulo, titulo, inicio})`.
- Bibliotecas de PDF ficam em `assets/vendor/` (jsPDF 2.5.1, jspdf-autotable 3.8.2, pdf-lib 1.17.1), não em CDN.
- Arquivos (anexos e PDFs) ficam no Firestore em pedaços: `arquivos/{id}` + `arquivos/{id}/c/{n}` (base64, 700 mil caracteres por pedaço). Sem Storage (plano gratuito).
- A segurança está em `firestore.rules`. O e-mail da administração é um marcador no repositório e só é colado no console. **Nunca** coloque e-mails, nomes reais, MF, RPs ou dados do serviço no repositório (é público). Os usuários do modo demonstração são fictícios.
- Ao mudar permissões, altere `firestore.rules` e avise a administração para colar a nova versão no console.

## Perfis
- `usuarios/{uid}`: `posto`, `quadro`, `guerra`, `nome`, `email`, `ativo`, `trocarSenha`, `admin`, `b1`.
- **Administração** (`admin`): tudo; vê todo o livro, dá ciente e visto, configura o livro.
- **B1** (`b1`): cadastra o efetivo e cria logins; designa o serviço do dia. Não lê o conteúdo das partes.
- **Aux. administrativo** (`auxAdm`, ex.: voluntário civil, posto `VOL CIVIL`): usa só o módulo Alterações.
- **Militar**: vê só as partes em que está designado.

## Livro de Partes
- `servico/{AAAA-MM-DD}`: `ofDia`, `adjunto`, `auxiliar` (`{uid, nome}`), `membros` [uids], `numero` (sequência anual em `config/numeracao`). Lançado pela B1. Define quem acessa a parte.
- `partes/{AAAA-MM-DD}`: `status` (`aberta` → `revisao` → `fechada` → `assinada` → `visada`), `conteudo` (seções I–X), `juntada` (anexos), `cientes` (por participação), `pdf.original|assinado|final`, `versao` (conferência de edição simultânea), `historico`.
- Quem faz o quê: Adjunto redige (aberta); Auxiliar só anexa (aberta/revisão); Of de Dia revisa, fecha (gera PDF), envia o assinado gov.br ou reabre; Administração dá ciente e envia o PDF com visto gov.br.
- Conferência do assinado: precisa ter assinatura nova (`/ByteRange`) e começar com os mesmos bytes do PDF anterior (assinatura incremental do gov.br). Se não começar igual, avisa e pede confirmação.
- Ao receber o visto, o site apaga PDFs intermediários e fotos da juntada; "liberar espaço" apaga o PDF final depois de arquivado.
- **Banco de dados** (`#/dados`, só administração): lista participações (VII) e ocorrências (VIII) das partes do período, com filtro por tipo de alteração, viatura, militar e texto, e exportação CSV. Cada participação pode ter `cat`, `vtrs`, `mils` marcados à mão; o que faltar é deduzido do texto em `classificar()` (tipo do modelo, palavras-chave, viaturas da config e nomes de guerra do efetivo), então partes antigas entram nos filtros sem migração.
- `config/livro`: listas (funções, viaturas, rádios, situações, armamento, tipos de documento da juntada, tipos de alteração), cidade e destinatário.

## Alterações (`/alteracoes/`, teste enquanto o livro digital não entra em uso)
- `alteracoes/{id}`: `data` (da parte), `numeroParte`, `ofDia` (texto), `texto` (um item da participação), `cat`/`vtrs`/`mils` (só se marcados à mão), `providencias` [{`tipo`: Despacho | Memorando | Cópia autêntica, `numero`, `data`, `destino`, `descricao`, `situacao`: Pendente | Concluída}], `criadoPor`, `criadoPorNome`.
- Acesso: `auxAdm` e administração (lê, cria, edita); exclui quem criou ou a administração.
- A classificação e os padrões do livro ficam em `assets/livro-comum.js` (`LC`), usado pelos dois módulos. O Banco de dados do livro também mostra esses lançamentos ("livro físico").

## Testar
- Modo demonstração: deixe `firebase-config.js` vazio e sirva a pasta (`python3 -m http.server`). "Zerar demonstração" limpa os dados.
- Regras: teste no emulador do Firestore (`@firebase/rules-unit-testing`) antes de pedir para publicar.

## Commits
Mensagens curtas em português. Publicar direto em `main`.

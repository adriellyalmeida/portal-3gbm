# Portal 3º GBM (CBMPA, Ananindeua)

Guia para o Claude trabalhar neste repositório. Responda em português.

## Arquitetura (decidida)
- Site estático no **GitHub Pages** (ramo `main`, pasta raiz). Sem build, sem npm, sem framework. Publicar = commit + push em `main`.
- **Independente** do site da escala de oficiais (`escala-3gbm`): outro repositório e outro projeto Firebase. Unificar só quando houver aprovação.
- Um módulo por pasta (`/livro-de-partes/`, depois `/escalas/`, `/extras/`, `/notificacoes/`, `/mapas/`). Caminhos sempre relativos, para funcionar no GitHub Pages e num domínio próprio.
- `assets/core.js`: banco (Firebase compat 10.12.2 via gstatic, ou **modo demonstração** em IndexedDB quando `firebase-config.js` está vazio), login, primeiro acesso, cabeçalho, utilitários (`P.*`). Todo módulo carrega `core.js` e chama `P.boot({modulo, titulo, inicio})`.
- As páginas carregam `assets/*` e `firebase-config.js` com `?v=AAAAMMDDx`: troque a versão em todos os `index.html` a cada publicação (o core.js ainda recarrega o CSS se ele não aplicar), senão o navegador usa os arquivos antigos (o GitHub Pages guarda em cache por 10 min).
- Bibliotecas de PDF ficam em `assets/vendor/` (jsPDF 2.5.1, jspdf-autotable 3.8.2, pdf-lib 1.17.1), não em CDN.
- Arquivos (anexos e PDFs) ficam no Firestore em pedaços: `arquivos/{id}` + `arquivos/{id}/c/{n}` (base64, 700 mil caracteres por pedaço). Sem Storage (plano gratuito).
- A segurança está em `firestore.rules`. O e-mail da administração é um marcador no repositório e só é colado no console. **Nunca** coloque e-mails, nomes reais, MF, RPs ou dados do serviço no repositório (é público). Os usuários do modo demonstração são fictícios.
- Ao mudar permissões, altere `firestore.rules` e avise a administração para colar a nova versão no console.

## Perfis
- `usuarios/{uid}`: `posto`, `quadro`, `guerra`, `nome`, `email`, `ativo`, `trocarSenha`, `admin`, `b1`, `auxAdm`. Lido por todos os ativos: dados pessoais ficam no pecúlio.
- **Administração** (`admin`): tudo; vê todo o livro, dá ciente e visto, configura o livro; exclui acessos em "Efetivo e acessos" (apaga `usuarios/{uid}` e desliga o pecúlio; a conta do Firebase Authentication só sai pelo console, o site não tem como apagá-la).
- **B1** (`b1`): cadastra o efetivo e cria logins; designa o serviço do dia. Não lê o conteúdo das partes.
- **Aux. administrativo** (`auxAdm`, ex.: voluntário civil, posto `VOL CIVIL`): usa só o módulo Alterações.
- **Voluntário civil** (posto `VOL CIVIL`, `P.isVol()`): não tira serviço; sempre tem o módulo Alterações (o posto já conta como `auxAdm` no site e nas regras); nas providências só gera Memorando e Cópia autêntica (Ciente e Despacho são da administração). mas não registra Despacho (só a administração). Não vê o Livro de Partes nem "Meu serviço"; o início mostra só as abas do perfil. Fica fora das listas de designação e dos datalists de militares. Com o perfil B1 ganha Pecúlio, Efetivo e acessos e a "Escala de serviço" (só `#/designar` do livro). Nunca exclui nada: `vol()` nas regras barra as exclusões.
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
- `alteracoes/{id}`: `data` (da parte), `numeroParte`, `ofDia` (texto) e `ofDiaUid` (se o nome bate com o efetivo), `letra` (do item), `tipo` + `dados` (mesmos modelos do livro: substituição, abastecimento, reforço, livre; lançamentos antigos só têm `texto` e valem como livre), `texto` (texto padrão montado, para busca), `cat`/`vtrs`/`mils` (só se marcados à mão), `providencias` [ver abaixo], `criadoPor`, `criadoPorNome`.
- Acesso: `auxAdm` e administração leem e lançam. O aux. administrativo corrige até o despacho: `despachado` = existe providência com `porAdmin` (gravado ao salvar, com `despachoEm`/`despachoPorNome`); depois disso só a administração edita (regra no Firestore). Só a administração exclui. O Oficial de Dia lê as suas (`ofDiaUid`), em "Minhas partes" do livro.

## Providências (`assets/providencias.js`, `PV`)
- Tipos: Ciente, Despacho, Memorando, Cópia autêntica. Campos: `id`, `tipo`, `porUid`, `porAdmin`, `data`, `numero`, `situacao` (Pendente | Concluída; Ciente não fica pendente), `destino`, `descricao`, `por` (Ciente), `assunto`/`prazo`/`acerca` (Memorando), `letra`/`texto` (Cópia).
- Memorando e Cópia autêntica geram PDF no modelo do 3º GBM com os dados da parte e do item, numerados por ano em `config/numMemorando` e `config/numCopia` (próximo nº ajustável em Configurações). Emitente, destinatário padrão da cópia e rodapé ficam em `config/livro` (`docEmitente`, `copiaDestino`, `docRodape`), preenchidos na tela Configurações do site, nunca no repositório.
- No livro digital: `partes.providencias` = {idDoItem: [providências]}, só a administração edita; o ciente continua em `cientes`. Quem está na parte vê os dois.
- A classificação e os padrões do livro ficam em `assets/livro-comum.js` (`LC`), usado pelos dois módulos. O Banco de dados do livro também mostra esses lançamentos ("livro físico").

## Pecúlio (`/peculio/`, B1 e administração)
- `peculio/{id}`: `antiguidade`, `posto`, `quadro`, `guerra`, `nome`, `situacao`, `mf` (0000000/0), `cpf` (com dígito verificador), `rg`, `telefone` ((91) 90000-0000), `email`, endereço em campos (`cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`), `nascimento`/`inclusao`/`promocao` (AAAA-MM-DD), `obs`, `uid` (login em `usuarios`), `orig` (valor da planilha de cada campo que ficou em branco por estar fora do padrão).
- `assets/efetivo.js` (`EF`): lê o CSV do pecúlio (colunas pelo título), padroniza, deixa em branco o que precisa de correção (inclusive repetidos entre militares e datas incoerentes) e importa: atualiza o pecúlio sem apagar o que já foi corrigido e cria ou liga o login. O mesmo importador está em "Efetivo e acessos".
- Dados pessoais: **nunca** no repositório (nem planilha de teste). Só B1 e administração leem (`firestore.rules`).

## Testar
- Modo demonstração: deixe `firebase-config.js` vazio e sirva a pasta (`python3 -m http.server`). "Zerar demonstração" limpa os dados.
- Regras: teste no emulador do Firestore (`@firebase/rules-unit-testing`) antes de pedir para publicar.

## Commits
Mensagens curtas em português. Publicar direto em `main`.

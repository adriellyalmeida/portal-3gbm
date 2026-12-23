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
- Listas de militares: `P.pesquisavel(select)` troca a lista suspensa por um campo de busca (qualquer parte do nome, sem acento) e mantém o select com o valor; campos com `datalist` ganham a mesma busca automaticamente (core.js). Use nas novas listas de nomes.
- Ao mudar permissões, altere `firestore.rules` e avise a administração para colar a nova versão no console.

## Perfis
- `usuarios/{uid}`: `posto`, `quadro`, `guerra`, `nome`, `email`, `ativo`, `trocarSenha`, `perfil`, `admin`. Lido por todos os ativos: dados pessoais ficam no pecúlio.
- `perfil` (`P.perfilDe(u)` no site, `perfilDe()` nas regras): `militar` | `b1` (B1 e auxiliares) | `voluntario` | `comando`. Sem o campo, deduz dos sinalizadores antigos: `admin` → comando, posto `VOL CIVIL` → voluntario, `b1`/`auxAdm` → b1.
- `admin` = **administração do sistema** (só ela concede `admin`). `P.isSys()`/`sys()`.
- **Comando e Subcomando** (`comando`, `P.isAdmin()`/`admin()`): funções totais (ciente, despacho, visto, configurações, exclusões), menos conceder `admin` ou mexer na conta de quem é `admin`.
- **B1 e auxiliares** (`b1`, `P.isB1()`/`b1()`): vê tudo (todas as partes só para consulta, banco de dados, alterações); cadastra escala (designar serviço), extras, pecúlio, alterações e cria/edita acessos (sem dar perfil Comando). **Não exclui nada.**
- **Voluntário civil** (`voluntario`, posto `VOL CIVIL`, `P.isVol()`): cadastra escala (só `#/designar` do livro, aba "Escala de serviço"), extras, pecúlio e alterações (sem Ciente/Despacho). Não vê partes, não cria logins, não exclui, não aparece nas listas de designação.
- `P.podeCadastrar()`/`cad()` = b1 ou voluntário (Comando incluso).
- **Militar**: vê só o que o envolve: partes em que está designado e alterações do livro físico em que é Of de Dia ou citado (`envolvidos`).

## Ambientes (seletor no cabeçalho, `P.amb`)
- **Militar** (todos menos voluntário): Início, Escala, Minhas partes, Notificações, Solicitações, Meus dados. Nesse ambiente `P.isAdmin/isB1/isSys/isVol/podeCadastrar` devolvem false: as telas se comportam como para o militar (só a interface; as regras não mudam). As permissões reais ficam em `P.perm` (`sys`, `admin`, `b1`, `vol`, `cad`).
- **Gestão** (quem cadastra): Início com pendências, Escala, Livro (vol: Designar serviço), Alterações, Pecúlio, Notificações e Solicitações (B1/Comando).
- **Administração** (`/admin/`, `assets/admin.js`): Comando e sistema veem Painel, Usuários e acessos, Permissões (matriz), Parâmetros, Auditoria, Backup (JSON de todas as coleções, sem o conteúdo dos arquivos) e Relatórios (CSV). A B1 entra só em Usuários e acessos (a antiga `#/usuarios` do início redireciona).
- Layout: menu lateral escuro (`aside.side`, vira gaveta no celular) com os itens do ambiente (`MODULOS`, cada um com `ico` de `P.icone`), cabeçalho vermelho com o menu do usuário (troca de ambiente, Meus dados, Sair). Painel inicial em `assets/inicio.js` (`Inicio`): saudação, próximo serviço, contadores, calendário da escala, notificações, comunicados, acesso rápido e lema.
- Itens do menu de cada ambiente: `MODULOS` em core.js. O ambiente vem de `?amb=`, do último usado (localStorage `amb`) ou do módulo da página (página só de gestão troca para gestão).
- Auditoria: `auditoria/{id}` {`em`, `uid`, `nome`, `acao`, `alvo`, `detalhe`}; cada login registra só as suas ações, só o Comando lê, ninguém altera. `P.audit(acao, alvo, detalhe)`; o core registra sozinho exclusões (`P.db.del`), mudanças em `usuarios` de outra pessoa, em `config` (menos numerações) e a entrada no portal (uma por sessão).

## Solicitações (`/solicitacoes/`, `/meus-dados/`, `assets/solicitacoes.js`, `SolApp`)
- `solicitacoes/{id}`: `tipo` (`dados` | `afastamento` | `troca` | `requerimento`), `uid`/`nome`, `status` (`colega` → `analise` → `deferida` | `indeferida`; `recusada` pelo colega; `cancelada` pelo militar), `historico`, `resposta` {texto, porNome, porUid, em}, `vistoEm`, `anexos` (`arquivos` com `sol: true`).
- dados: `pecId`, `alteracoes` {campo: novo}, `atual`; deferir grava no Pecúlio. afastamento: `motivo` (`config/solicitacoes.tiposAfastamento` ou `P.TIPOS_AFAST`), `inicio`, `fim`. troca: `data`/`funcao` (serviço publicado do militar), `colegaUid`/`colegaNome`, `dataColega`/`funcaoColega` (opcional); o colega aceita ou recusa; homologar troca os nomes na escala (item ganha `troca`). requerimento: `assunto`, `texto`.
- B1 e Comando analisam (voluntário não lê: dados de saúde); a decisão vai ao militar como comunicado nas Notificações. Só o Comando exclui.
- Meus dados: o militar lê o próprio `peculio` (`uid` = login) e pede correção (solicitação `dados`).

## Livro de Partes
- `servico/{AAAA-MM-DD}`: `ofDia`, `adjunto`, `auxiliar` (`{uid, nome}`), `membros` [uids], `numero` (sequência anual em `config/numeracao`). Lançado pela B1. Define quem acessa a parte.
- `partes/{AAAA-MM-DD}`: `status` (`aberta` → `revisao` → `fechada` → `assinada` → `visada`), `conteudo` (seções I–X), `juntada` (anexos), `cientes` (por participação), `pdf.original|assinado|final`, `versao` (conferência de edição simultânea), `historico`.
- Quem faz o quê: Adjunto redige (aberta); Auxiliar só anexa (aberta/revisão); Of de Dia revisa, fecha (gera PDF), envia o assinado gov.br ou reabre; Administração dá ciente e envia o PDF com visto gov.br.
- Conferência do assinado: precisa ter assinatura nova (`/ByteRange`) e começar com os mesmos bytes do PDF anterior (assinatura incremental do gov.br). Se não começar igual, avisa e pede confirmação.
- Ao receber o visto, o site apaga PDFs intermediários e fotos da juntada; "liberar espaço" apaga o PDF final depois de arquivado.
- **Banco de dados** (`#/dados`, Comando e B1): lista participações (VII) e ocorrências (VIII) das partes do período, com filtro por tipo de alteração, viatura, militar e texto, e exportação CSV. Cada participação pode ter `cat`, `vtrs`, `mils` marcados à mão; o que faltar é deduzido do texto em `classificar()` (tipo do modelo, palavras-chave, viaturas da config e nomes de guerra do efetivo), então partes antigas entram nos filtros sem migração.
- `config/livro`: listas (funções, viaturas, rádios, situações, armamento, tipos de documento da juntada, tipos de alteração), cidade e destinatário.

## Alterações (`/alteracoes/`, teste enquanto o livro digital não entra em uso)
- `alteracoes/{id}`: `data` (da parte), `numeroParte`, `ofDia` (texto) e `ofDiaUid` (se o nome bate com o efetivo), `letra` (do item), `tipo` + `dados` (mesmos modelos do livro: substituição, abastecimento, reforço, falta de expediente — `dados.militar` + `dados.exped` de `LC.EXPEDIENTES`, base para a futura notificação ao militar —, livre; lançamentos antigos só têm `texto` e valem como livre), `texto` (texto padrão montado, para busca), `cat`/`vtrs`/`mils` (só se marcados à mão), `envolvidos` [uids do Of de Dia e dos militares citados; lançamentos antigos são completados ao abrir a lista], `providencias` [ver abaixo], `criadoPor`, `criadoPorNome`.
- Oficial de Dia: escolhido da lista própria `config/oficiaisDia` (`lista`, nomes de fora do efetivo), mantida em `#/oficiais`; quem cadastra só acrescenta, só o Comando remove (regra com `hasAll`).
- Letra do item: sugerida como a próxima letra entre os lançamentos da mesma data; editável. Tipos "Falta de serviço", "Falta de expediente" e "Atestado médico" entram na lista mesmo que `config/livro.tiposAlteracao` já esteja salva (`TIPOS_NOVOS` em `livro-comum.js`).
- Telas: a lista abre `#/ver/{id}` (só leitura); as ações são botões dessa tela: Editar (`#/editar/{id}`, sem providências), Dar ciente (Comando, para o que não precisa de despacho: também tira de "aguardando despacho"), Despachar (Comando: encaminha a alguém da administração; `destinoUid` quando é do efetivo — o destinatário ou o Comando marcam concluído), Emitir memorando (notificação ao militar, PDF numerado), Extrair cópia autêntica (PDF) e Excluir (Comando, confirmação em duas etapas: diálogo + digitar EXCLUIR). Cada botão ainda será detalhado.
- Aba "Memorandos e cópias autênticas" (`#/documentos`, só Comando): junta as providências Memorando/Cópia de todas as alterações, filtro por ano (data do documento), tipo, situação e texto; Baixar PDF, Concluir e CSV. Os PDFs não são guardados: são gerados de novo a partir dos dados.
- Acesso: B1, voluntário e Comando leem e lançam. Quem não é Comando corrige até o despacho (o voluntário, só o que ele lançou: `criadoPor`): `despachado` = true ao registrar Despacho ou Ciente do Comando (com `despachoEm`/`despachoPorNome`); depois disso só o Comando edita. Quem cadastra grava providências em qualquer lançamento (regra: `affectedKeys` só `providencias`/`atualizado*` e a lista não diminui). Providências não mexem em `atualizado*`: "última alteração" no rodapé é só a edição do lançamento; cada providência guarda `porNome`. Só o Comando exclui. O militar lê as que o envolvem (`ofDiaUid` ou `envolvidos`), em "Minhas partes" do livro.

## Providências (`assets/providencias.js`, `PV`)
- Tipos: Ciente, Despacho, Memorando, Cópia autêntica. Campos: `id`, `tipo`, `porUid`, `porAdmin`, `data`, `numero`, `situacao` (Pendente | Concluída; Ciente não fica pendente), `destino`, `descricao`, `por` (Ciente), `assunto`/`prazo`/`acerca` (Memorando), `letra`/`texto` (Cópia).
- Cabeçalho dos documentos: brasões do CBMPA e da Defesa Civil à esquerda, texto ao centro e brasão do 3º GBM (`img/3gbm.png`) à direita. Memorando digital: uma via só (ciente pelo portal, impresso se houver `ctx.cienteEm`) e, na mesma folha, a justificativa com linhas, local/data e assinatura do militar. Ao trocar imagens de `img/`, suba o `?v=` delas (referências em core.js, livro-pdf.js, providencias.js, index.html e manifest).
- Parte sem número = alteração avulsa (não lançada no livro): o texto do memorando (`PV.corpoMemorando`, usado no PDF e nas Notificações) omite a citação do livro, o "acerca de" vem em branco para quem emite descrever o fato (com número, vem "do fato registrado no item x), que diz: \"texto\""; falta de expediente tem texto próprio) e a cópia autêntica não pode ser emitida.
- Memorando e Cópia autêntica geram PDF no modelo do 3º GBM com os dados da parte e do item, numerados por ano em `config/numMemorando` e `config/numCopia` (próximo nº ajustável em Configurações). Emitente, destinatário padrão da cópia e rodapé ficam em `config/livro` (`docEmitente`, `copiaDestino`, `docRodape`), preenchidos na tela Configurações do site, nunca no repositório.
- No livro digital: `partes.providencias` = {idDoItem: [providências]}, só a administração edita; o ciente continua em `cientes`. Quem está na parte vê os dois.
- A classificação e os padrões do livro ficam em `assets/livro-comum.js` (`LC`), usado pelos dois módulos. O Banco de dados do livro também mostra esses lançamentos ("livro físico").

## Notificações (`/notificacoes/`, `assets/notificacoes.js`, `NotApp`)
- `notificacoes/{id}`: `tipo` (`memorando` | `comunicado`), `destinatarios` [uids] (define quem lê), `criadoEm`/`criadoPor`/`criadoPorNome`.
- **memorando**: enviado a partir da providência Memorando das Alterações ("Enviar ao militar", Comando e B1; o destinatário precisa ter login). Campos `para`/`paraNome`, `numero`, `assunto`, `acerca`, `prazo` (h), `prov` (cópia da providência, para o PDF), `ctx` (dados da parte), `alteracaoId`/`provId`. O militar dá ciente (`cienteEm`; `prazoAte` = ciente + prazo), baixa o PDF e manda a justificativa uma vez (`resposta` {texto, anexos [{blob,nome,mime}], em}). O sistema só registra; a decisão é fora do portal. A providência ganha `notifId`/`enviadoEm`/`enviadoPorNome`.
- **comunicado**: `titulo`, `texto`, `alvoTexto` (todo o efetivo ou postos), `leituras` {uid: data}; voluntários civis não recebem.
- Quem: Comando e B1 enviam, acompanham (abas Memorandos enviados / Comunicados) e leem justificativas e anexos (dados de saúde: voluntário não lê). Só o Comando exclui (confirmação com EXCLUIR). Aviso por WhatsApp = link wa.me com o telefone do pecúlio (envio manual). O Início mostra as pendentes do militar.
- Anexos da justificativa: `arquivos` com `notif`; leem quem enviou, B1 e Comando.

## Escala (`/escalas/`, `assets/escalas.js`, `EscApp`)
- `escala/{AAAA-MM-DD}`: `itens` [{`f` função, `nome`, `uid` (do efetivo) ou `ext: true` (de fora do 3º GBM)}], `membros` [uids], `publicada`, `membrosPub` (= membros só quando publicada; o militar consulta "meus serviços" por ele), `publicadaEm`, `atualizado*`.
- `config/escala`: `funcoes` (linhas da grade) e `apelidos` {texto normalizado: uid | "EXT"} (como cada nome da planilha foi resolvido, para as próximas importações). Militares de fora (rosa-claro na tela; verde na planilha): cadastro `externos/{id}` (Pecúlio › aba Militares externos: `posto`, `quadro`, `guerra`, `nome`, `unidade` DGCEP | CFAE, `mf`, `telefone`, `obs`; leem e gravam quem cadastra, só o Comando exclui). A lista antiga `config/externosEscala.lista` ainda vale até o Comando usar "Trazer para o cadastro" (que a esvazia). O verde (e o apelido "EXT") só vale enquanto o nome estiver no cadastro; ao editar a semana, os externos são conferidos de novo; nome resolvido como externo (com unidade) ou célula verde da planilha (`novoExt`, unidade a completar) entra no cadastro (`EF.partirNome`). O CMD DE SOS usa a lista de Oficiais de Dia das Alterações (`config/oficiaisDia`): nome dessa lista fica em verde com `of: true` (não vai para os externos); oficial novo no CMD é acrescentado a ela ao salvar.
- Efetivo da escala (para quem cadastra): logins ativos + militares do Pecúlio sem login (id `pec:{id}`, gravado como `pec` sem `uid`; não entram em `membros` nem viram Of de Dia/Adjunto no livro). Ao reabrir, um `pec` que ganhou login passa a `uid`. O Designar serviço avisa quem do Pecúlio está sem login ativo.
- Nomes na escala: posto abreviado + nome de guerra, sem o quadro (`nomeEsc`; SUB TEN → ST, TEN CEL → TCEL; nomes antigos são simplificados ao exibir com `curto`). No Livro de Partes (`servico`) continua o nome completo (`P.nomeMil`).
- Importa a planilha (xlsx/xls/csv, SheetJS em `assets/vendor/xlsx.full.min.js`, carregado só na importação): acha a linha das datas, funções na coluna anterior, "XXX" = vazio; célula verde fora do efetivo entra como externa; nome não reconhecido o usuário resolve uma vez. Também se lança/corrige na grade.
- Leitura (`ver`): cabeçalho institucional (brasões CBMPA/Defesa Civil e 3º GBM, "ESCALA DE SERVIÇO ORDINÁRIO", período), grade com o dia de hoje e o nome do militar em destaque; no celular, um dia por vez (botões dos 7 dias). "Baixar PDF" gera A4 deitado com o mesmo cabeçalho (jsPDF + autotable). "Meus próximos serviços" em cartões.
- Rodapé da escala (botão "Rodapé", quem cadastra): afastamentos da semana em `escala/{primeiro dia lançado}.rodape.afast` [{nome, uid?, motivo, inicio, fim}] (botão traz das solicitações deferidas e da situação do Pecúlio); observações e assinaturas [{uid, posto, guerra, nome, cargo}] padrão em `config/escala` (`obs`, `assinaturas`; sem elas, `OBS_PADRAO` e "CHEFE DO SETOR DE PESSOAL") e copiadas para `rodape` da semana ao publicar. Assinatura: posto + nome completo com o nome de guerra em negrito. Afastamentos e observações aparecem na tela e no PDF; as assinaturas só no PDF. Externos em rosa-claro do tema (não mais verde).
- Quem cadastra (B1, voluntário, Comando) lança; B1 e Comando publicam: o efetivo passa a ler, CMD DE SOS vira `servico.ofDia` e ADJ/FISCAL `servico.adjunto` (só quem tem login; parte já fechada não muda; Auxiliar continua em "Designar serviço"), e opcionalmente sai um comunicado. O militar vê a semana publicada (seu nome em destaque) e "Meus próximos serviços" (também no Início). Só o Comando exclui.

## Pecúlio (`/peculio/`, B1, voluntário e Comando)
- Abas: Efetivo do 3º GBM | Militares externos (`externos`, ver Escala).
- `peculio/{id}`: `antiguidade`, `posto`, `quadro`, `guerra`, `nome`, `situacao`, `mf` (0000000/0), `cpf` (com dígito verificador), `rg`, `telefone` ((91) 90000-0000), `email`, endereço em campos (`cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`), `nascimento`/`inclusao`/`promocao` (AAAA-MM-DD), `obs`, `uid` (login em `usuarios`), `orig` (valor da planilha de cada campo que ficou em branco por estar fora do padrão).
- `assets/efetivo.js` (`EF`): lê o CSV do pecúlio (colunas pelo título), padroniza, deixa em branco o que precisa de correção (inclusive repetidos entre militares e datas incoerentes) e importa: atualiza o pecúlio sem apagar o que já foi corrigido e cria ou liga o login. O mesmo importador está em "Efetivo e acessos".
- Dados pessoais: **nunca** no repositório (nem planilha de teste). Só B1, voluntário e Comando leem; só o Comando exclui (`firestore.rules`).

## Testar
- Modo demonstração: deixe `firebase-config.js` vazio e sirva a pasta (`python3 -m http.server`). "Zerar demonstração" limpa os dados.
- Regras: teste no emulador do Firestore (`@firebase/rules-unit-testing`) antes de pedir para publicar.

## Commits
Mensagens curtas em português. Publicar direto em `main`.

# Portal 3º GBM

Portal interno do 3º Grupamento Bombeiro Militar (CBMPA, Ananindeua), com login para todo o efetivo e um módulo por página:

| Endereço | Módulo | Situação |
|---|---|---|
| `/` | Início (meu serviço, efetivo e acessos) | pronto |
| `/livro-de-partes/` | Livro de Partes digital, com assinatura gov.br | pronto |
| `/peculio/` | Pecúlio do efetivo (B1 e administração): importação da planilha, campos padronizados, edição e criação dos logins | pronto |
| `/alteracoes/` | Lançamento manual das participações do livro físico, com modelos do livro e providências: ciente, despacho, memorando e cópia autêntica em PDF (teste) | pronto |
| `/escalas/`, `/extras/`, `/notificacoes/`, `/mapas/` | — | próximas etapas |

Independente do site da escala de oficiais (outro repositório e outro projeto Firebase).

## Como funciona o Livro de Partes
1. **B1** designa o serviço de cada dia: Oficial de Dia, Adjunto e Auxiliar mais antigo (Livro de Partes > Designar serviço). O número da parte é dado aqui.
2. **Adjunto** redige a parte durante o serviço (seções I a X). Salva sozinho.
3. **Auxiliar** anexa os mapas e documentos na seção IX (Juntada).
4. **Oficial de Dia** revisa, fecha e baixa o PDF; assina no [assinador gov.br](https://assinador.iti.br/) e envia o arquivo assinado.
5. **Administração** dá ciente nas participações, assina o visto no gov.br (no quadro VISTO) e envia. O PDF final fica disponível para baixar e arquivar.

O site confere se o arquivo enviado tem uma assinatura digital nova e se é o mesmo documento gerado (o gov.br acrescenta a assinatura ao fim do arquivo, sem alterar o conteúdo). A validade das assinaturas pode ser conferida em https://validar.iti.gov.br/.

## Modo demonstração
Com `firebase-config.js` vazio, o portal roda em **modo demonstração**: os dados ficam só no navegador de quem abre, com usuários fictícios. Serve para conhecer e aprovar o fluxo antes de ligar o Firebase.

## Configuração (uma vez)
1. Crie um projeto novo no [Firebase](https://console.firebase.google.com/) (plano gratuito Spark).
2. **Authentication** > Método de login: ative **E-mail/senha**. Crie o login da administração. Em Configurações > Domínios autorizados, adicione `adriellyalmeida.github.io` (e o domínio próprio, quando houver).
3. **Firestore Database**: crie o banco (região `southamerica-east1`, São Paulo). Em Regras, cole `firestore.rules`, troque o marcador de e-mail pelo e-mail da administração e publique.
4. Configurações do projeto > Seus apps > Web (`</>`): copie os valores para `firebase-config.js`.
5. Entre no portal com o login da administração: o primeiro acesso cria o perfil de administração. Depois cadastre a B1 e o efetivo em **Efetivo e acessos** (dá para colar da planilha).
6. Em **Livro de Partes > Configurações**, confira viaturas, funções, rádios (RP) e armamento.

## Espaço (plano gratuito)
Anexos e PDFs ficam no Firestore em pedaços (o plano gratuito não inclui o Storage). Para economizar, quando a parte recebe o visto o site apaga os PDFs intermediários e as fotos (já estão dentro do PDF final). Depois de baixar e arquivar o PDF final, use **"Já arquivei: liberar espaço"**. Com isso uma parte ocupa só o texto (poucos KB).

## Domínio próprio
O site funciona no endereço do GitHub Pages. Para usar um domínio (ex.: `3gbm.com.br`, se aprovado), configure em Settings > Pages > Custom domain e adicione o domínio nos domínios autorizados do Firebase. Os caminhos são relativos, então nada precisa mudar no código.

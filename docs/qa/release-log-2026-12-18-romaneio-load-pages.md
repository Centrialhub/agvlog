# Log de release — folhas por carga no romaneio — 2026-12-18

## Identidade e reprodução

- Branch `codex/romaneio-load-pages-20261218`, base pública `514e3a222c91b1698532da33fe46cc2359ee0b46`.
- Usuário requer cada número de carga começar em nova folha, mantendo cidades da mesma carga no fluxo sem quebras artificiais. Autorização operacional/publicação persiste; checkout C: isolado após coordenador F: indisponível comunicado, sem usar serviços/fontes do revisor.
- Imagem mostra visualização contínua com cargas em sequência. Antes da mudança, teste Chromium/PDF com duas cargas curtas já gerava duas páginas: não foi reproduzida mistura física nesse cenário. Havia quebra CSS de impressão, mas a tela não deixava a separação visual clara. Não atribuir toda ocorrência a cache nem afirmar causa não reproduzida na impressora do usuário.

## Mudança estreita

- Cada carga recebe cartão visual separado na tela, com orientação de 1 página por folha no diálogo de impressão. O guia e a decoração não saem no papel.
- Regras estruturais explícitas de break-before/break-after entre cargas, incluindo propriedades legadas page-break, sem folha vazia após a última.
- Conteúdo da carga/cidade e suas tabelas continuam fragmentáveis, preservando cabeçalho da tabela e linhas individuais; sem altura mínima/fixa nem cidade inteira como bloco indivisível. Espaço inevitável quando a próxima linha não cabe não é prometido como eliminável.
- Renderer compartilhado mantém dados, volumes, totais, numeração, ordem e escape HTML. Sem mudanças na consulta, banco, Edge, filas, financeiro, permissões ou Auth. Visão geral não recebe fundo cinza: estilo de tela limitado a body com cargas.

## Verificação

- Quatro testes reais Chromium -> PDF aprovados (`npx playwright test -c playwright.print.config.ts`, 3,1 s): uma carga com duas cidades cabe em uma página; outra carga começa em página seguinte; três números de carga da mesma rota/cidade geram três páginas, sem folha extra; cidade longa flui, próxima cidade curta aproveita o espaço disponível, outra carga acrescenta nova página.
- Fixture longa usa 70 linhas, com espaço físico suficiente na última página. Ensaio de 80 linhas + cidade + totais excedeu naturalmente duas folhas; não se reduz fonte nem se sobrepõem linhas para forçar encaixe.
- Doze testes Vitest existentes de renderização, volumes, escape e sessão de impressão preservados/aprovados; 16 verificações somando ambos os runners. Teste com navegador separado dos shards unitários, que não instalam Chromium. Config de impressão usa apenas HTML sintético, sem servidor, URL externa, credencial ou backend.
- ESLint focal e diff --check aprovados. Build final aprovado em 25,40 s, com avisos preexistentes de tamanho de chunks.
- Typecheck global anterior registra 25 erros fora deste delta; não declarado verde. Gate hospedado completo/smoke da impressora física não comprovados. Testes PDF comprovam paginação no Chromium instalado, não configurações externas de driver/N-up da impressora.

## Promoção e retorno

Confirmar merge em release.json e bundle romaneio no alias antes de comunicar publicação. Rollback exclusivamente frontend para o bundle anterior é compatível: nenhum formato persistido/SQL foi alterado nesta rodada. Preservar migrations e readers dos releases anteriores. Arquivos não rastreados de outras frentes ficam fora do stage.

# Baixas por NF, correção auditada e recuperação de miniatura — 07/12/2026

## Identidade e estado
Base pública 6096d71561fa0b16bc746a821f6cf032f92491c7, backend qcvnsdrbcchaxvawcngk. Checkout isolado em C:, autorizado pelo usuário. Candidato em preparação; promoção depende dos dez jobs do Quality gate no mesmo SHA e da conferência do alias. Sem emissão fiscal, mensagens reais ou baixas de teste em produção.

## Evidência e mudança
O usuário informou canhoto replicado entre notas, preparação indefinida da câmera, falha de acesso e cinco falhas de upload em uma fila. Leituras de produção encontraram, na carga reportada, um envio sem resultado com original e imagem processada armazenados, sem miniatura. Isso não comprova o erro local do celular. A busca filtrava também o contador de progresso; contagens globais e busca por todas as NF-es agora são independentes.

As consultas de produtos e snapshots de todas as paradas passam por dois slots compartilhados e cancelamento de contexto. O formulário consulta seu próprio snapshot, sem esperar o restante da rota. A política de qualidade tem limite de cinco segundos e mantém o fallback já existente; leitores fiscais têm limite de oito segundos. Sem ampliar acesso, cache de permissões, GPS ou critérios de qualidade.

Cada baixa finalizadora seleciona uma NF. Trocar de nota limpa as imagens e quantidades selecionadas. O banco aplica apenas essa NF, deixa a parada aberta enquanto restarem notas e restringe também o índice de canhotos à NF da prova. Tudo Entregue exige foto; Lançar evento mantém foto opcional. Fotos de outra NF não podem ser reutilizadas automaticamente. Pedidos antigos já confirmados mantêm replay; pedidos ambíguos não são transformados em comprovantes de várias notas.

O motorista pode corrigir recebedor, documento, data, canhoto e quantidades de uma devolução parcial já registrada por ele. A API valida motorista atribuído, tenant, nota, carga, parada, tentativa e revisão do contexto. Registros substituídos, fotos e histórico são preservados; o fluxo canônico registra a correção e sinaliza revisão financeira sem alterar pagamentos aprovados. Mudanças administrativas posteriores não podem ser sobrescritas pelo motorista.

Uma falha isolada na miniatura opcional não bloqueia o original e a imagem processada. A omissão é registrada no pedido. Falhas de autorização, integridade e quota continuam bloqueadas. A recuperação de uma fila antiga somente aceita falha na miniatura, arquivos obrigatórios já enviados, nenhum payload despachado, nenhum cooldown ativo e orçamento total disponível. Preserva bytes, UUID, hashes e contadores; permite uma única confirmação final com a mesma chave. Só remove a fila após ACK válido. Uma falha nessa confirmação permanece para revisão.

## Banco reconciliado e retorno
Fontes anteriores e ACLs estão em driver-note-proof-previous-functions.json. Hashes MD5 observados: core 3f7251ce9542ac855357bd765b7808d9; índice de canhotos 8ec860d7198a0d9a507ce3237a80ee01; auditoria de metadados f1041b5635b4f6bd0da33f1ba63513d6; correção administrativa preservada 0c12c7d79cbde3620478d7381b206272. O corpo administrativo foi comparado com a fonte usada para a nova API. ACLs existentes não são ampliadas; helper novo privado sem execute para papéis da aplicação.

Aplicação específica dos três forwards, seguida do frontend; sem db push ou Edge Functions. O manifesto novo preserva o manifesto da liberação de cargas e as fontes congeladas. Retorno deve manter as APIs necessárias para filas novas e o escopo individual por NF. Não apagar filas ou restaurar o defeito de replicação de canhotos; correções já gravadas permanecem auditáveis. O formato persistido continua v1, com diagnóstico opcional adicional que leitores anteriores ignoram; um leitor anterior pode manter um pedido pendente, mas não pode converter isso em ACK.

## Validação e limites
PGlite executa o core e a correção reais, incluindo checagem de constraints após a primeira NF, replay, outra identidade, versão obsoleta, preservação da prova anterior e auditoria da conferência. É um grafo parcial; execução do índice completo de canhotos e das funções públicas ocorre no PostgreSQL nativo da fixture de sete usuários, em rollback. A fixture anexa uma segunda NF pela API canônica, registra notas em comandos independentes e verifica referências e versões das provas.

Testes de interface cobrem foto obrigatória, evento sem foto, troca de NF sem reaproveitar imagem, correção concluída, isolamento e progresso. Testes de fila cobrem falha opcional, recuperação sem zerar histórico, cooldown, ausência de original e falta de ACK. Exigir typecheck, lint, baseline estrutural, build, oito shards e database-and-e2e antes de promover. Câmera física e conferência autenticada no aparelho reportado continuam necessárias; os prints não permitem inspecionar sua fila local.

## Operação
Não limpar os dados do navegador com envios pendentes. Atualizar o app preservando o armazenamento. Em Tudo Entregue, escolher a NF, fotografar seu canhoto, informar recebedor e data real e confirmar. Repetir para as outras notas. A baixa pode ser feita depois, em qualquer local; sincronização significa envio ao servidor. Para corrigir: Cargas → Revisar baixas das entregas → Concluídas → cliente → Corrigir baixa já realizada.

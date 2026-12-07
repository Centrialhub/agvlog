# Excluir carga e liberar todas as notas — 07/12/2026

## Diagnóstico e identidade
Base pública fc57730265ee22b2c4dae4d0e1ba8fc62aa2b2b3; Supabase qcvnsdrbcchaxvawcngk. O comando de exclusão só aceitava cargas vazias: load_items e fiscal_documents disparavam load_delete_has_dependencies. Dentro da carga havia outro caminho, que apenas liberava notas e podia deixar a carga vazia. A consulta agregada encontrou 24 cargas sem saída registrada, com notas e sem vínculos financeiros; nenhuma foi excluída durante a investigação.

## Resultado e contrato
O botão Excluir da lista, a exclusão em lote e Excluir carga / Liberar notas usam o mesmo comando atômico. Para cargas com notas que não saíram, arquiva a carga operacionalmente e libera todas as notas pelo escritor canônico de composição. A carga deixa a listagem; notas, dados dos produtos, valores e histórico fiscal permanecem disponíveis. O CT-e não é emitido, cancelado ou apagado.
Mantidos tenant, operador autorizado, versão esperada, idempotência e confirmação estrita do comando. Uma falha em um lote desfaz todas as liberações. Viagem iniciada, saída, entrega/canhoto registrado, mercadoria manual sem NF ou acerto/vínculo financeiro exigem tratamento próprio. Carga em espera exige confirmação explícita da exclusão; a espera original fica no snapshot privado.

## Testes
PGlite executa o comando agregado e o escritor real de composição: 30 notas, repetição, carga planejada com viagem, estado obsoleto, outra empresa, saída e pagamento. A fixture financeira local modela somente as tabelas necessárias aos bloqueios, sem testar lançamentos. O teste nativo do baseline completo reproduz primeiro a falha antiga e, após o forward, executa exclusão, repetição, rejeição de motorista/outra empresa, rollback de lote e nova composição das notas com preservação do CT-e e produtos. Somente entidades sintéticas e rollback.
Os dois testes antigos do botão dentro da carga foram migrados para o novo componente/comando SQL, incluindo confirmação explícita de carga em espera; testes de documentos individuais permanecem separados e íntegros.

## Promoção e retorno
Forward 20261207140000_release_undeparted_load_notes.sql, manifesto incremental preservando load-note-date-release-manifest.json. Antes de aplicar conferir os leitores/escritores atuais: apply_load_aggregate_command MD5 9b8e9a34b52a6834911c74796aeff98a; delete_load_if_empty MD5 5d1f61994cb12eb40851c11654c1b4f3. Definições anteriores preservadas em load-release-previous-functions.json. Nenhuma mudança de assinatura pública, ACL, Edge, formato persistido ou limites de replay.
Exigir gate completo no mesmo SHA; aplicar o forward específico antes do frontend e conferir alias/backend. Retorno restaura as duas funções e o frontend anterior, preservando exclusões já confirmadas, notas livres e auditorias; não reata notas automaticamente. O contrato de resposta permanece versão 1. Não executar exclusões reais como teste.

## Como usar
Cargas → três pontos da carga → Excluir → confirmar. Ou abra a carga e use Excluir carga / Liberar notas → Confirmar exclusão e liberar notas. Depois abra Agrupar NF-es: todas as notas liberadas estarão disponíveis para complementar outra carga ou montar uma nova. Não é necessário retirar nota por nota. Para excluir várias cargas, selecione-as e use Excluir.

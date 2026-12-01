# Release — remanejo operacional com CT-e — 01/12/2026

Base publicada a4729dd491ca23f44d2d8668f65fbe630cf154cf; AGVLog/qcvnsdrbcchaxvawcngk. Checkout isolado C: autorizado. Estado: candidato; dez jobs Quality gate obrigatórios antes da promoção.

## Contrato e mudança

O usuário confirmou que emitir CT-e não pode impedir retirar ou transferir NF entre cargas. A liberação anterior era restrita a carga planejada sem viagem e CT-e sem referências de carga. Esse requisito não atende o remanejo operacional.

Forward novo altera somente a presença de CT-e como condição de recusa em _change_load_documents e replan_load_items. Permanecem os bloqueios por resultado final, prova de entrega, NFS-e, viagem iniciada/estado fechado, isolamento, autorização, seleção completa, revisão concorrente e replay. Não modifica dados, identidade, valores, status, load_ids ou vínculo de emissão dos registros de CT-e. Não cancela nem reemite documentos. Assinaturas/OIDs/ACLs/security mode são preservados por substituição da definição atual com âncora única conferida.

A interface deixa de tratar cte_emitted_at/cte_emitted_outbound_id como restrição de retirada. A confirmação explica a preservação fiscal. Mensagens de recusa distinguem resultado final/NFS-e de CT-e. A antiga coluna can_detach_preserving_fiscal permanece compatível e não determina mais o bloqueio no frontend novo.

## Evidência e liberação

Teste PGlite reproduz a recusa antiga, aplica o forward e executa retirada, reinclusão em carga ready e transferência direta da NF inteira com dois produtos XML; compara registros completos de CT-e/saída e replay. Preserva os testes do forward anterior sem alterar suas fontes. Fixture PostgreSQL nativa no baseline completo termina em rollback; não emite/cancela documento fiscal real.

Executar testes focados, typecheck, lint e gate completo. Conferir MD5/identidade/ACL da produção antes da aplicação específica; não usar db push. Ordem: forward revisado, contratos/segurança, frontend, alias Vercel e UI autenticada sem remanejar notas reais como teste. Evidência final será anexada ao PR/artefato privado sem alterar o SHA ensaiado.

Retorno: frontend anterior pode voltar a recusar a operação; manter o SQL e o histórico. Não limpar campos fiscais para permitir remanejo. O payload/contrato das RPCs permanece igual.

Uso: carga → Geral → Notas fiscais → Retirar nota da carga → motivo → Confirmar alteração. A nota fica disponível para outra carga. Em Mover cargas, selecionar a nota inteira, o destino e confirmar com motivo. Emitir CT-e não é motivo para bloquear essas operações.

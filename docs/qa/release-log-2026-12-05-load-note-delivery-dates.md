# Data de entrega nas notas da carga — 05/12/2026

## Identidade e diagnóstico
Base publicada 0295be3a940383fd673d15e41fec1bd64deca0eb, Supabase qcvnsdrbcchaxvawcngk. Em consulta agregada, as 45 notas entregues/parciais ativas possuem resultado auditado com occurred_at, mas nenhum alias de data no delivery_meta consumido pela tabela. Não se deve usar captura da foto ou updated_at como data de entrega.

## Contrato
O leitor get_load_operational_documents(uuid,uuid) adiciona operational_outcome com o resultado vigente da mesma empresa, carga, documento e tentativa; histórico exige também a alocação original. Correções substituídas ficam excluídas pela view canônica. Mantidos autorizador, assinatura, ACL, campos e verificações anteriores. A tabela usa occurred_at e preserva delivery_date_precision=day, com apresentação no fuso de São Paulo. Aliases legados continuam compatíveis.

## Validação
Testes PGlite executam o leitor e exibem a data no componente sem escrita, além da entrega total/parcial com dia informado e preservação dos relógios de registro. Fixture nativa transacional deriva do cenário sintético de entrega já ensaiado, testa leitura administrativa, dia, isolamento e ACL. Manifesto incremental preserva o manifesto anterior byte a byte. Quality gate completo obrigatório antes da aplicação e publicação.

## Promoção e retorno
Aplicar somente 20261205140200_load_note_delivery_dates.sql após conferir a definição anterior (MD5 36974509c99b3466643419cb50f214b6) e o gate completo. ACL anterior postgres/authenticated, sem anon. Sem migração de dados, alterações de Edge ou emissões reais. Publicar frontend depois do contrato do banco e conferir alias/release.json. Retorno possível restaurando a definição em load-note-date-previous-function.json e o frontend anterior; formato aditivo compatível e dados inalterados. Acompanhar resultados reais existentes somente por leitura autenticada.

## Uso
Abra a carga e a lista de notas. A coluna Dt. Entrega/Oco apresenta a data já registrada pelo motorista. Para alterar um resultado, use Corrigir resultado e informe o motivo; não refaça a baixa nem altere a data da foto.

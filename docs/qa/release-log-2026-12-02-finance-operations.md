# Financeiro integrado à operação — 2026-12-02

## Identidade e contrato

Base publicada: 96a35e4d5c205785954f14f6f72bccd32f8c50d1. Checkout isolado em C:, autorizado pelo usuário. Alvo qcvnsdrbcchaxvawcngk; nenhum serviço do revisor utilizado.

Leitor aditivo `get_finance_operations_overview(uuid,integer)` protegido por `finance_private.can_access`, invoker público/definer privado e search_path vazio. Página de 30 viagens, totais calculados no servidor; nenhuma escrita financeira/fiscal. O financeiro passa a mostrar cobertura fiscal, pendências de vínculos e quadro de viagens com acessos aos escritores já existentes.

Títulos compartilhados entre viagens ficam fora dos valores individuais até conferência. União das cargas primárias/secundárias e dos vínculos de títulos evita multiplicação por joins. Gastos em lote usam `canonical_trip_costs`, incluindo retificações e cancelamentos; despesas antigas são exibidas separadamente. Adiantamentos, títulos e pagamentos não são somados como novos custos. CT-e recebido de contratante permanece referência; seu esquema atual não contém valor financeiro suficiente para criar uma dívida.

Este release organiza e cruza os registros existentes. Não regulariza automaticamente documentos sem evidência fiscal, sem valor ou tomador confirmado, não inventa rateio e não transforma toda importação em título. Esses casos permanecem visíveis para conferência na fila fiscal ou no cadastro de contas. Não houve emissão fiscal de teste.

## Validação e promoção

Testes de contrato e tela; fixture PostgreSQL nativa no banco descartável do CI, autenticação de operador, acesso de motorista e outro tenant negados, leitura repetida sem efeito, título exclusivo contado uma vez, mudança para documento compartilhado refletida sem duplicação. Fixture encerrada com rollback.

Publicação condicionada a validate, oito shards unit-tests e database-and-e2e no mesmo SHA. Ordem: aplicar apenas o forward específico revisado, conferir assinatura/ACL, merge e confirmar alias Vercel/backend. Não usar db push; histórico aplicado e forwards anteriores preservados.

Retorno: frontend anterior permanece compatível, pois não há mudança persistida nem writer alterado. Leitor pode permanecer no banco; remoção opcional posterior das duas funções requer retirada do consumidor primeiro. Sem mudanças em Edge Functions. Evidência final de SHA/run/alias será registrada no PR e artefato privado após o gate, sem alterar o candidato ensaiado.

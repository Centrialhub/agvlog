# Início de entregas em veículo sem rastreador — 07/12/2026

## Identidade e estado
Responsável Codex. Checkout isolado em C:, candidato cumulativo sobre 9df7b20080093397d33a9fa4b00a9d096181c1a0; base pública reconciliada 97d9b2ed586a1b3764582f2115ce8881ffbc8e49. Backend qcvnsdrbcchaxvawcngk. Preparação; aplicar somente o forward específico após Quality gate completo, execução nativa e nova conferência do contrato publicado. Não iniciar viagens reais como teste.

## Falha e contrato
O motorista encontrou trip_tracker_binding_required ao confirmar a carga. Leituras confirmaram veículos sem qualquer vínculo em vehicle_tracker_links; a regra tratava a disponibilidade SSX da empresa como cadastro obrigatório de todos os veículos. Também não há unidade SSX correspondente por placa; não inventar vínculo ou posição.

O trigger passa a exigir o vínculo ativo quando aquele veículo já tem configuração de rastreador. Veículo nunca cadastrado pode iniciar sem rastreador; não é anunciado como rastreado. Veículos configurados mantêm validações de vigência, ambiguidade, vínculo divergente e isolamento por tenant. Vínculo antigo não é apagado para contornar regra. Nenhum comando veicular ou configuração é enviado ao provedor; nenhuma integração, política global, Auth, RLS ou guarda fiscal é desativada.

## Banco e retorno
Fonte anterior reproduzível: private.bind_dispatch_trip_tracker em 20260910170901_harden_delivery_geofence_scope.sql. Contrato live MD5 376f64e8a0401b3f438ef445292b617a; ACL {postgres=X/postgres}, security invoker, search_path vazio. O forward gerado pela CLI valida corpo e ACL antes da substituição. Manifesto novo fixa bytes LF do único forward e preserva o manifesto anterior dos canhotos. Sem db push.

Aplicação: forward SQL específico, conferência de função/ACL, depois frontend cumulativo. Retorno da função anterior reintroduz o bloqueio dos veículos sem rastreador e não pode ser aplicado às cegas depois de novas viagens iniciarem; revisar as viagens ativas e o histórico antes de qualquer retorno. Não criar rastreadores artificiais para permitir retorno.

## Validação
PGlite executa o trigger original e reproduz a exceção com SSX habilitado e nenhum cadastro; executa o forward e comprova início sem vínculo. Casos adicionais mantêm vínculo ativo, negam expirado/inativo, ambiguidade e divergência, isolam outro tenant e preservam ACL. Grafo parcial declarado, sem substituir o teste nativo.

A fixture PostgreSQL exige os sete usuários sintéticos do baseline, habilita SSX em rollback e usa as APIs reais de checklist, aceite, conferência rápida, saída e driver_start_trip. Exige início sem tracker_link_id e nenhuma ampliação de execute. Executar no mesmo banco do smoke/E2E, sem afrouxar assertions ou omitir falhas. Evidência final de SHA, gate, SQL e alias será registrada nos artefatos privados de release.

## Operação
Após publicação, Genivaldo e Geraldo devem atualizar o app e tocar Confirmar carga e iniciar entregas. A viagem continua vinculada ao motorista e ao veículo corretos. A ausência de rastreador não impede as baixas pelo app; monitoramento do veículo depende de cadastro real no provedor.

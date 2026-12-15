# Inclusão de NF em endereço de parada ainda sem localização

Base: 74e0dc2786b4a040d7af0df971a1d64c4b94278d. Estado: publicação em preparação. Autorização persistente do usuário para corrigir, testar e publicar; checkout C: isolado. Não altera os artefatos protegidos de F:, onde o coordenador informado continua indisponível.

## Causa e mudança

A opção de criar parada no mesmo endereço só aparecia quando a origem possuía latitude/longitude válidas. Em paradas antigas sem ponto, sobravam a escolha da parada existente (recusada se misturasse fornecedores) ou o preenchimento manual do zero. A orientação anterior não cobria a ausência de coordenadas.

Agora a tela também oferece “Nova parada nesse endereço — confirmar localização”. Reaproveita a descrição do destino, abre o seletor de localização existente e exige confirmação real antes de enviar o contrato mode=new já publicado. Não inventa coordenadas, não mistura fornecedores e não copia comprovantes, chegada ou resultados. Pontos existentes continuam com a opção direta anterior. Endereços de outra viagem ou paradas visitadas são excluídos.

Sem SQL, RPC, Edge ou alteração no formato do outbox. Não inclui notas reais como teste. A carga citada como 1102 não foi encontrada; existe 1002. A confirmação do destino foi solicitada ao usuário e permanece necessária antes de qualquer atribuição operacional feita pelo assistente.

## Validação e retorno

47 testes direcionados aprovados: sameAddressDocumentStop, documentChangesFrontendDatabase e runningTripNoteInclusionDatabase. Interface com fixture SQL nativa reproduz coordenadas nulas, confirma endereço preenchido, ausência de envio antes do ponto, inclusão em parada distinta depois da confirmação e preservação das coordenadas desconhecidas na parada original. O seletor de mapa é controlado em fixture sintética; não representa disponibilidade do serviço real de geocodificação.

ESLint dos quatro arquivos alterados aprovado. Build aprovado em 23,89 s. Gate global completo e smoke autenticado não executados; typecheck global na base anterior apresentava 25 erros fora do delta. Retorno: frontend anterior, preservando atribuições operacionais válidas e seus ACKs. Nenhum retorno SQL necessário.

# Release — foto simples do canhoto — 30/11/2026

## Identidade e estado

Responsável: Codex. Base/alias conferido: 52a148fab4201cf24b10e4999615c5e0d12578cb, build 6c23f14ce033b4b6, AGVLog/qcvnsdrbcchaxvawcngk. Estado: candidato em validação. Checkout isolado em C:, conforme autorização já registrada. Sem alteração de banco ou Edge Functions.

## Defeito e contrato

A entrega apresentava scanner ao vivo, câmera nativa, galeria, ajustes de cantos, confirmação de legibilidade e outra área de câmera/galeria. A detecção inconclusiva obrigava ajuste manual mesmo com foto inteira aproveitável.

Novo caminho: câmera nativa traseira → preparação automática da foto inteira → nome do recebedor → Confirmar entrega. Documento, observações e fotos adicionais ficam opcionais e recolhidos. A galeria permanece como alternativa discreta. Devoluções por item, justificativas obrigatórias, chegada, atribuição, snapshot fiscal e ACK remoto continuam validados. Não há baixa automática só por tirar uma foto.

A confirmação final atesta explicitamente a legibilidade, substituindo o botão separado. Rejeições de qualidade continuam bloqueando o envio; limites por cliente/empresa não foram reduzidos. O cliente continua mandando os mesmos campos de qualidade e confirmação ao servidor. O original e seus hashes permanecem preservados; OCR continua assíncrono no serviço já publicado, acessível à operação pelo vínculo existente.

O modo novo preserva o enquadramento inteiro e limita a imagem de trabalho a 2400 pixels no maior lado, com reamostragem nativa, evitando a transformação pixel a pixel no fluxo comum. Coordenadas de recorte e modo persistidos continuam compatíveis. Pedidos offline e leitores antigos não mudam. O utilitário de recorte legado mantém seu contrato quando o novo modo não é solicitado.

## Validação

- Testes focados: 142 casos passaram antes do caso adicional da confirmação única; nova rodada de 63 casos de formulário/captura/qualidade passou.
- Seis testes em navegador real passaram em desktop, celular e tablet: câmera nativa, enquadramento inteiro, foto sem contraste rejeitada e canhoto estreito preparado sem cortar o contexto. O caso estreito levou 623–666 ms neste ambiente; não é garantia de tempo em aparelhos ou conexões diferentes.
- Typecheck, lint e baseline estrutural locais passaram. Sem novas dependências.
- O Quality gate completo deve aprovar validate, oito shards e database-and-e2e no mesmo candidato antes da promoção. Evidências finais e SHA serão vinculados ao PR e ao registro externo.
- Fixture própria bloqueia requisições fora de seu servidor local, sem conta real, emissões, upload, OCR ou custo de API.

## Promoção e retorno

Somente frontend: depois dos gates, merge e conferência do alias Vercel/release.json e backend esperado. Nenhuma migração, publicação de Edge ou alteração de Auth/RLS. Retorno para o deployment anterior preserva banco, comprovantes e pedidos, pois o formato persistido é o mesmo. O smoke produtivo com câmera física depende do aparelho do motorista; os testes de navegador usam imagens sintéticas.

## Operação

Atualizar o aplicativo. Abrir a entrega, tocar em Tirar foto do canhoto, fotografar o papel inteiro, conferir a prévia, preencher Recebedor e tocar em Confirmar entrega. Se a foto for recusada, repetir somente a foto com mais luz e foco. Não limpar dados do aplicativo.

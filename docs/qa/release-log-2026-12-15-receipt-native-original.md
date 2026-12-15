# Release — preservar original legível quando os dois encoders falham

## Identidade e causa delimitada

- Continuação do relato do motorista após a correção anterior: outras fotos funcionam, mas determinada imagem ainda recebe o erro técnico do preparo. Não tratar o erro de encoder como prova de imagem ilegível nem presumir a versão do aparelho.
- Base pública `d645690f9549fe473f23135817a468cff6b0cc79`; branch isolada `codex/driver-original-photo-fallback-20261215`. Publicação autorizada pelo usuário no fluxo atual; coordenador F: indisponível já comunicado.
- Alvo https://agvlogistica.vercel.app; backend esperado https://qcvnsdrbcchaxvawcngk.supabase.co. Sem alteração SQL, Edge, regras de qualidade, dados operacionais reais ou baixa da NF relatada para testar.

## Mudança e controles preservados

Quando `toBlob` e `toDataURL` falham, o pipeline pode preservar os bytes originais em modo existente `native_document_scan`, somente se a imagem já foi decodificada e aprovada pela política vigente, a captura é de quadro completo, não há recorte nem rotação e o conteúdo original JPEG/PNG/WebP passa novamente pela validação de MIME/assinatura/tamanho. Rejeição de qualidade, arquivo inválido, HEIC/HEIF sem derivação ou transformação solicitada continuam sem esse atalho.

A imagem original passa a ocupar os dois slots já previstos pelo protocolo, com caminhos distintos e hash dos mesmos bytes. Não se inventa JPEG comprimido: formato original preservado e modo nativo explícito. Dimensões e DPI refletem o arquivo original; aviso pede conferência de legibilidade na confirmação normal. Miniatura permanece opcional. Hash original é calculado uma vez, reaproveitado para os mesmos bytes, sem retirar a validação real no envio. UUID, isolamento de NF, outbox, foto obrigatória por ação e confirmação do servidor não mudam.

O aviso de falha técnica agora diz “Não foi possível preparar a foto”, em vez de “Canhoto inválido”. A captura nativa e a opção da galeria usam o mesmo pipeline.

## Evidências — 2026-12-15 16:23 UTC

- 6 arquivos e 145 testes focados passaram: receiptImage, receiptScan, receiptScannerCapture, receiptScanPreparation, driverDeliverySubmission e receiptQualityPolicyClient. Casos de recorte/rotação, arquivo inválido, imagem rejeitada e conteúdo preservado cobertos sem alterar thresholds.
- Novo caso de transporte verifica modo nativo, hashes iguais de original/derivação nativa em caminhos distintos e confirmação de qualidade no payload. Transportes são isolados, sem escrita produtiva.
- `node scripts/test-receipt-original-browser.mjs` executou pipeline real em Chromium novo, sem perfil/login do usuário. Fonte JPEG sintética real 2400 × 1800, 352.988 bytes; dois encoders suspensos/rejeitados; decodificação, política baseline real e WebCrypto executados. Resultado `native_document_scan`, accepted true, original preservado e hashes iguais em 2092 ms. A constante baseline é extraída do fonte sem mudanças; repositório autenticado de políticas fica fora da fixture.
- ESLint dos arquivos TS/TSX alterados passou; build passou em 24,27 s. Esta evidência não reproduz o telefone do motorista nem certifica o fluxo completo de Storage/SQL produtivo. CI completo não executado.

## Retorno e publicação

Frontend anterior lê o modo `native_document_scan` já existente e a mesma estrutura persistida. Nenhuma migração de fila ou limpeza de dados necessária. Retorno restaura receiptScan.ts e o título do aviso; as fotos já preservadas continuam válidas. Confirmar SHA, origem backend e bundle público após promoção. Não declarar envio da nota real como concluído sem ACK.

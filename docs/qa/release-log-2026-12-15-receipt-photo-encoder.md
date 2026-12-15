# Release — foto do canhoto com encoder travado

## Identidade e escopo

- Relato: captura retorna “Não foi possível preparar a foto a tempo”, mesmo com imagem legível. A mensagem vem da geração do JPEG, não do avaliador de qualidade.
- Base pública `28f7d19a861c63854c6d343691c98d2c67b47cf8`; branch isolada `codex/driver-receipt-photo-timeout-20261215`. Publicação autorizada no fluxo atual; coordenador F: indisponível já comunicado.
- Alvo https://agvlogistica.vercel.app; backend esperado https://qcvnsdrbcchaxvawcngk.supabase.co. Somente frontend e testes; sem SQL, Edge, credenciais, captura de câmera real ou alteração de baixas produtivas.

## Causa reproduzida e mudança

`canvas.toBlob` podia não chamar o callback no retorno de câmeras Android. Após oito segundos o preparo era descartado. A miniatura, embora opcional no protocolo de envio, também fazia toda a preparação falhar se seu encoder recusasse o trabalho.

O encoder agora tenta `canvas.toDataURL('image/jpeg', quality)` sobre o mesmo canvas já avaliado após dois segundos sem callback, ou imediatamente se o encoder principal falhar. O retorno deve ser JPEG base64 não vazio; URL vazia/formato diferente continua rejeitada. Callbacks tardios não substituem a foto. Não retorna “foto pronta” se ambos os caminhos do JPEG principal falharem.

Falha na miniatura omite somente a miniatura opcional. Original, JPEG principal, hashes seguros, dimensões, avaliação de qualidade/legibilidade, política por empresa/cliente, obrigatoriedade por ação e vínculo por NF permanecem. O envio já admite ausência de miniatura; não foi necessário mudar seu protocolo nem formatos persistidos.

## Evidências — 2026-12-15 15:58 UTC

- receiptImage, receiptScan, receiptScannerCapture e receiptScanPreparation: 4 arquivos, 26 testes passaram.
- driverDeliverySubmission e receiptQualityPolicyClient: 2 arquivos, 116 testes passaram, incluindo regras de envio e qualidade. Total: 142 verificações focadas, sem novos skips.
- Encoder nativo executado em Chromium isolado por `node scripts/test-receipt-canvas-browser.mjs`, sem perfil do usuário, login ou acesso à aplicação: callback `toBlob` suspenso artificialmente, JPEG real de 191.274 bytes, 1600 × 1200, fallback em 2045 ms. Decodificação real confirmou dimensões. É fixture sintética, não reprodução no aparelho relatado.
- Teste do pipeline exercita avaliador real com pixels sintéticos de papel, hashes WebCrypto e falha dos dois encoders da miniatura. Outro caso prova que falha no JPEG principal continua rejeitada. Os pixels não substituem benchmark de foto real.
- ESLint dos arquivos TS alterados passou. `npm run build` passou em 26,60 s; avisos conhecidos de chunks/anotações Rollup.
- CI completo e smoke no aparelho do motorista não executados. Não presumir que a entrega relatada foi enviada ou confirmada pelo servidor.

## Retorno e promoção

Retorno pelo frontend anterior, restaurando receiptImage.ts e receiptScan.ts. Os dados seguem o formato anterior com miniatura opcional; nenhuma limpeza de armazenamento é necessária. Preservar filas e fotografias existentes. Conferir SHA, backend, status Vercel e fallback no bundle público antes de declarar publicado.

## Orientação

Atualizar o app/página sem limpar dados e selecionar a foto novamente, pela câmera ou galeria. Conferir a prévia e confirmar a baixa. A correção não marca entrega nem inventa confirmação do servidor.

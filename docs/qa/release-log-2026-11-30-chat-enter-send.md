# Log de release — Enter envia no chat do computador — 2026-11-30

Base publicada 9f8daeba1478de993a769949c16d38e09e9ea359. Checkout isolado C:/Users/Budinha Yamaguti/Downloads/AGV CHAT ENTER. Alteração somente no compositor de chat: em dispositivos com ponteiro preciso, Enter envia pelo mesmo submit do botão; Shift+Enter mantém a quebra de linha. No celular, Enter mantém a quebra e o botão Enviar permanece disponível. IME/composição, atalhos modificados e repetição de tecla não disparam mensagens acidentalmente. Mantidos bloqueios de envio pendente, texto vazio, contexto obsoleto, identidade e recuperação do pedido original. A dica de teclado é exibida apenas para ponteiro preciso.

Sem banco, migrations, Edge, Auth ou mensagens reais de teste. Retorno: frontend 9f8daeba, sem reversão de dados; contratos backend existentes permanecem.

Validação: testes frontend com SQL PGlite verificam Enter em operação, Shift+Enter/IME/tecla repetida sem gravação, somente uma mensagem persistida e Enter móvel sem envio. Suítes existentes de chat geral e ocorrência preservadas. E2E de dois navegadores usa Enter na resposta rápida desktop, Shift+Enter como quebra real e mantém botão móvel. Ensaios somente no banco descartável loopback.

Promoção depende do Quality gate integral no candidato: validate, oito shards e database-and-e2e. Conferir árvore da merge, release.json e backend no alias público. SHA, PR, horários UTC e resultados finais registrados no PR e evidência local externa sem alterar o candidato já ensaiado. Nenhum limite de bundle ou teste será reduzido. Smoke com mensagens reais de produção não autorizado como teste nesta tarefa.

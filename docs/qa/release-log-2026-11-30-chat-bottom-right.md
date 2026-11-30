# Log de release — posição e controles do chat — 2026-11-30

Base publicada 71f59bad9703004be623ac0b6cacdffe010dff33. Checkout isolado C:/Users/Budinha Yamaguti/Downloads/AGV CHAT CANTO. Alteração somente de frontend solicitada pelo usuário: janela e aviso de conexão no canto inferior direito; botões de minimizar/reabrir e fechar toda a janela. Minimizar mantém a conversa e o rascunho montados; fechar descarta a janela local, sem apagar mensagens; mensagem nova volta a abrir o aviso. Ativar/silenciar som e separação de usuários/empresas preservados.

Sem migrations, RPCs, Auth, RLS, Edge ou envio real de mensagens. Retorno possível ao frontend 71f59bad; banco permanece no ledger 957 / 20261130140144. Base do banco e contratos de chat já verificados nesse release anterior.

Validação local: seis testes de janela/som aprovados, incluindo minimizar sem desmontar conversa, reabrir, fechar e reabrir somente com mensagem nova. Typecheck iniciado. E2E existente ampliado para conferir geometria real no canto inferior direito, minimizar para usar o chat principal, reabrir e fechar; mantém todos os testes de ida/volta, privacidade e dois navegadores no banco descartável. Nenhum teste real em produção.

Promoção: aguardar validate, oito shards e database-and-e2e no mesmo candidato; depois integrar e verificar alias release.json/backend. SHA/PR, resultados finais e horários UTC serão registrados no PR e na evidência local externa sem alterar o candidato ensaiado. Não mudar os limites do bundle nem ignorar testes. SQL, manifestos e versões anteriores preservados.

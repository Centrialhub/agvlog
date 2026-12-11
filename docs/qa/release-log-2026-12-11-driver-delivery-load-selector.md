# Seletor de cargas nas entregas do motorista — 11/12/2026

Base `7b9e48bc12681f5ae072dda3006050653e08a265`. Usuário solicitou acesso explícito a todas as cargas do motorista, incluindo viagens em andamento e anteriores, em vez de depender somente da viagem escolhida automaticamente. Orientação de testar e publicar continua vigente.

- Incluído **Carga para dar baixa** no topo de Entregas, inclusive quando a viagem padrão estiver ausente, carregando ou com erro. Busca por número/destino/placa e paginação pelo histórico existente, sem filtro de status ou semana.
- Consulta reutiliza `list_driver_loads_page_v1`, validando empresa, ator, motorista e cursor pelo hook existente. Cada opção usa a relação canônica de viagem/carga; a viagem escolhida continua sendo lida por ID + empresa + motorista. Sem nova RPC, concessão, mudança SQL ou alteração de status.
- Seleção explícita usa `?trip=<id>`, limpa filtros das notas e abre Em rota. Não encerra outra carga nem limpa outbox. Histórico concluído continua acessível para as correções e solicitações já autorizadas, sem reabrir a viagem automaticamente.
- Troca bloqueada enquanto houver formulário/edição em aberto ou envio em execução; seleção indisponível offline, preservando a operação corrente. Erro de histórico não é tratado como lista vazia e não exibe linhas antigas; carga atual é mantida mesmo quando fora da página/filtro.
- **59 testes passaram** em três suítes: seletor, tela completa de entregas e contrato de histórico. Exercitados escolha de outra viagem aberta/concluída, paginação, busca sem filtro de status, carga fora da página, erro e bloqueio offline/formulário. ESLint dos componentes passou. Build passou em **43,91 s**.
- Retorno: frontend anterior; dados, filas locais e documentos mantêm o formato existente. Publicação será confirmada pelo SHA no alias, sem baixar notas reais como teste.

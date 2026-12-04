# Portal: atualização operacional e destaque visual — 2026-12-04

Base publicada 860190e249460bf5deecb599d0ce601eb70b6518. Checkout isolado em C:, autorização de publicação mantida. Backend qcvnsdrbcchaxvawcngk. Mudança somente de frontend; sem SQL, Edge, Auth, RLS, acesso novo, emissão fiscal ou alterações de registros reais.

Os leitores publicados projetam estados de carga/viagem/parada/nota e permissões CNPJ. A tela passa a consultar resumo, próximas entregas, alertas, mercadorias, detalhe e tracking a cada 30 segundos enquanto visível, revalidando ao recuperar foco ou conexão. Não representa GPS contínuo nem eventos que o motorista ainda não enviou. Horário da última consulta completa usa o mais antigo dos resultados requeridos; falha, primeira carga, consulta ativa e ausência de rede têm estados explícitos. Falhas continuam ocultando os indicadores, sem zeros inventados. Consultas mantêm chaves de tenant/cliente/sessão e RPCs existentes.

Cards principais com contraste, profundidade, unidades e hierarquia. Pendências não zeradas recebem destaque. Movimento leve respeita prefers-reduced-motion; navegação por teclado e layout móvel preservados. Nenhuma contagem animada artificialmente. Relatórios mantêm uso compatível do componente compartilhado.

Gate inicial identificou DOMPurify 3.4.17 transitivo já existente, afetado pelo advisory https://github.com/advisories/GHSA-hrxw-jjj6-2g2j (corrigido a partir de 3.5.0). Lock atualizado com npm 10.9.4 em diretório isolado, somente a entrada DOMPurify para 3.5.1, dentro do intervalo ^3.3.1 do jsPDF. Metadados das demais dependências preservados. Sem audit fix geral, atualização de major ou supressão do audit. Conferência visual desktop e 390px com componente real e dados sintéticos, sem overflow horizontal.

Validar testes reais React Query de polling, foco e reconexão; estado de consulta incompleta/offline; SQL de preparação/início/entrega e isolamento já existente; typecheck, lint dos arquivos e build no Quality gate completo. Conferência visual com dados sintéticos e sem acesso produtivo. Evidência de CI, SHA, horários e alias final registrada no PR e artefato privado.

Promoção após dez jobs verdes no candidato. Não há migrations ou funções para publicar. Retorno: frontend anterior 860190e2 compatível com o mesmo banco, sem compensação de dados. Confirmar alias Vercel e origem Supabase antes de declarar publicado. Não atribuir a esta mudança garantia de envio de eventos offline ou preenchimento automático de previsões ausentes: o portal mostra apenas registros confirmados pelo servidor.

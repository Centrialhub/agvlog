# Portal: cargas e viagens em andamento — 2026-12-03

Base 57f10a4ddabe35f59551d311a92654b9aef3d2d7. Checkout isolado em C:; autorização de publicação mantida. Alvo qcvnsdrbcchaxvawcngk. Nenhuma emissão fiscal, baixa real, alteração de acesso ou escrita de status operacional/fiscal como teste.

Diagnóstico somente de leitura: 100 notas com status fiscal confirmed pertenciam a cargas in_transit e viagens iniciadas in_transit; 56 estavam em loading/viagem planejada. O resumo e as próximas entregas liam apenas o status da nota. Tracking usava destinatário/cliente direto, ignorando a identidade do remetente liberada pelo login CNPJ. Filtro de mercadorias também comparava status fiscal em vez da projeção pública.

Forward de leitura alinha seis leitores ao estado operacional, mantém status fiscal original e escopo CNPJ por documento. Inclui contadores distintos de cargas e viagens, separa preparação de trânsito, prioriza andamento sem esconder atrasadas/sem ETA e resolve viagem pela relação de carga primária ou secundária. Próximas entregas/Mercadorias escolhem uma alocação por nota para não multiplicar linhas. Tracking restringe documentos e próxima parada ao escopo autorizado, respeita permissões de contato/posição e suprime coordenadas inválidas. Documentos excluídos e cargas arquivadas não geram associações ativas.

ACLs são verificadas antes/depois do forward e permanecem intactas; search_path é fixado vazio. Predicados reais de acesso/financeiro/download/CNPJ e wrappers não são substituídos. Fontes anteriores e contratos finais versionados. Não há migração de dados, mudança de autenticação, concessão de permissões ou comando SSX.

Tela adiciona cargas ativas, viagens em andamento, preparação, atualização manual conjunta e acesso à listagem completa. Listagem/detalhe atualizam a cada minuto enquanto abertos.

Validação: SQL real em PGlite com dependências declaradas, permissões e predicado CNPJ reais; notas confirmed em viagem, preparação/início, filtro público, leitura repetida, compartilhamento de carga entre remetentes, contato/posição negados e duplicação de alocação. Fixture nativa usa o seed de sete usuários, acesso por CNPJ de remetente, checklist/custódia/início reais e confere resumo, próximas, filtro, tracking, detalhe, isolamento e ausência de alterações fiscais; rollback ao fim. Sem reduzir guards ou converter falhas em skips.

Promoção condicionada aos dez jobs do Quality gate no mesmo SHA. Aplicação específica do forward, conferência dos corpos/ACLs e permissões preservadas, merge, alias Vercel/backend e smoke. Sem db push. Corpos anteriores preservados para retorno revisado; formato JSON anterior continua compatível e os campos novos são aditivos. Não há novos dados persistidos; frontend anterior permanece compatível com os leitores corrigidos. Evidência final no PR/artefato privado sem alterar o candidato testado.

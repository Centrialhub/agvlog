# Robustez da câmera do motorista — 07/12/2026

Base publicada: 49294d6abf54eea0b1a06b0c3fe2022db68b3f6e. Relato recebido: motorista não consegue tirar foto; etapa exata não informada. Logs agregados de 10:00–12:00 UTC mostram duas respostas 200 da política de qualidade, em navegador Xiaomi/MiuiBrowser de um Redmi 9C. Não se afirma reprodução física nesse aparelho nem falha do serviço de IA.

## Correção
Ativação do seletor nativo por label associado ao input, incluindo teclado, sem depender apenas de clique programático em input display:none. Preservados capture=environment, galeria e validações.
A preparação não espera mais requestAnimationFrame ao retornar da câmera Android. Bitmap rejeitado usa o decodificador nativo; leitores e codificação têm limite de espera. Bitmap tardio é fechado e object URLs são liberadas.
A tela permite cancelar e tentar novamente, limita a preparação a 25 segundos, ignora resultados tardios e preserva a foto anterior quando a substituição falha. Mensagem orienta galeria e Chrome. Não há envio, aceitação de imagem ou confirmação falsos.

## Evidências e promoção
Testes de seletor, retenção da foto, cancelamento imediato, processamento travado, resposta tardia, decoder alternativo e limites; E2E sintético abre o seletor real e processa imagens de teste, sem login, upload ou dados reais.
Typecheck, lint, build e gate completo exigidos antes de promover. Sem banco, Edge, Auth, Storage, permissões, política de qualidade ou formato de outbox alterados. Bytes originais, vínculo da entrega e envio em segundo plano preservados.
Retorno pelo frontend anterior. Conferir SHA no alias Vercel e compatibilidade do backend. Validação em câmera física Xiaomi permanece necessária após a publicação.

## Instruções à operação
Atualize o app no Chrome, abra a entrega e toque em Tirar foto do canhoto. Se a câmera do navegador não abrir, fotografe pela câmera do celular e use Usar foto já tirada. Se a preparação parar, use Cancelar preparação da foto e tente novamente. Não limpe os dados do navegador enquanto houver envios pendentes.

# Ajustes do player e da biblioteca

## Reprodução
- A lista agrupa versões do mesmo episódio e prioriza o áudio dublado quando identificado.
- Quando existem versões separadas, o seletor de áudio permite escolher a versão antes de abrir.
- As tentativas automáticas mantêm o áudio selecionado. A troca de áudio fica sob controle do leitor.
- O player não abre mais em tela cheia automaticamente.

## Biblioteca
- Capas maiores e layout responsivo, com controles para as seleções.
- Paginação com primeira, anterior, próxima e última página.
- A página atual é preservada no endereço ao abrir uma obra.
- O leitor e os detalhes internos das obras permanecem com a apresentação existente.

## Verificação
Os testes de regressão estão em tests/catalog-player-priority.test.js. Execute npm test com Node.js 22.13 ou superior. A disponibilidade de vídeos e do catálogo depende dos serviços externos.

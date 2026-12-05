# ValidaÃ§Ã£o AnimeDragon v25

## Resultado dos testes neste ambiente

- `npm run check`: passou (checagem de sintaxe dos arquivos JS principais).
- `node --test tests/ranking-v25.test.js`: passou. O teste exercita registro, participaÃ§Ã£o voluntÃ¡ria, rejeiÃ§Ã£o de batidas imediatas, validaÃ§Ã£o de token, limite de um dia, opt-out, proteÃ§Ã£o CSRF e marcaÃ§Ãµes manuais sem pontuaÃ§Ã£o.
- `node --test tests/v24-features.test.js`: passou apÃ³s atualizar os cenÃ¡rios para o design v25.
- `node --test tests/*.test.js`: 147 passaram, 9 falharam porque a dependÃªncia de testes `linkedom` nÃ£o estava instalada neste ambiente.
- `npm ci --offline`: nÃ£o concluÃ­do: pacotes nÃ£o estavam em cache. Portanto o build com Wrangler nÃ£o foi validado aqui.
- GitHub/Cloudflare: publicaÃ§Ã£o real ainda depende de execuÃ§Ã£o do usuÃ¡rio.

## Limites do ranking

Contamos somente **dias de sessÃ£o ativa no player** nos Ãºltimos 30 dias, com autenticaÃ§Ã£o e opÃ§Ã£o de participar. Cada dia vale no mÃ¡ximo um ponto; episÃ³dio marcado manualmente nÃ£o pontua. SÃ£o exigidos ao menos 8 minutos de sinais de atividade espaÃ§ados e aceitos pelo servidor, com proteÃ§Ã£o contra chamadas rÃ¡pidas, sessÃµes repetidas e tentativas sem token vÃ¡lido. Ao sair do ranking, os dados da pontuaÃ§Ã£o sÃ£o excluÃ­dos.

**O provedor de incorporação externo nÃ£o fornece prova de reproduÃ§Ã£o por iframe.** Portanto, essa pontuaÃ§Ã£o Ã© uma medida de presenÃ§a na tela do player, nÃ£o prova de que um vÃ­deo foi assistido. NÃ£o se pode garantir proteÃ§Ã£o total contra automaÃ§Ã£o. Para contabilizar minutos realmente vistos, Ã© preciso um provedor com API autenticada de eventos de reproduÃ§Ã£o confiÃ¡veis.

## GitHub â€” soluÃ§Ã£o para falhas frequentes

O novo `SUBIR-GITHUB.ps1` executa `git clone` da branch `main` para uma pasta temporÃ¡ria, substitui os arquivos do projeto nesse clone e faz commit + push normal. NÃ£o usa `git init` nem `--force` e preserva o histÃ³rico do GitHub.

Se aparecer **Git nÃ£o encontrado**, instale Git for Windows e reabra o PowerShell.
Se aparecer **nome ou e-mail ausente**, execute os comandos de configuraÃ§Ã£o exibidos na mensagem.
Se aparecer **Authentication failed/403**, faÃ§a login na sua conta GitHub e confirme que pode gravar nesse repositÃ³rio.
Se aparecer **rejected/non-fast-forward**, execute o script novamente: ele farÃ¡ um clone novo.
Se a execuÃ§Ã£o do `.ps1` for bloqueada pelo Windows, consulte a polÃ­tica de execuÃ§Ã£o e permita scripts confiÃ¡veis para a sessÃ£o ou cole manualmente comandos revisados.
Se persistir um erro, envie o texto **completo** das linhas vermelhas do PowerShell, removendo tokens ou informaÃ§Ãµes privadas.

# AnimeDragon v25 â€” ranking justo e marca RGB discreta

- O ranking **nÃ£o usa mais** `episode_progress` nem cliques em â€œMarcar assistidoâ€.
- SÃ³ entram contas autenticadas que aceitam participar. O servidor conta **um dia ativo** apÃ³s pelo menos 8 minutos de presenÃ§a periÃ³dica no player, com intervalos plausÃ­veis (45â€“110s); respostas rÃ¡pidas, repetiÃ§Ãµes e vÃ¡rias abas nÃ£o multiplicam dias.
- O ranking mostra os **Ãºltimos 30 dias**, com mÃ¡ximo de um ponto por dia. Dados sÃ£o apagados quando o usuÃ¡rio sai da participaÃ§Ã£o.
- **LimitaÃ§Ã£o:** como provedor de incorporação externo Ã© um iframe de terceiros, os sinais de atividade **nÃ£o comprovam que o vÃ­deo foi reproduzido ou assistido**. A classificaÃ§Ã£o Ã© por **dias de sessÃ£o ativa**, nÃ£o minutos assistidos. Um usuÃ¡rio com automaÃ§Ã£o ainda pode simular presenÃ§a â€” prevenÃ§Ã£o absoluta requer uma API verificÃ¡vel do provedor.
- Marca AnimeDragon: apenas letras com gradiente RGB e brilho suave, sem chamas ou efeito luminoso atrÃ¡s do texto. Respeita configuraÃ§Ãµes de movimento reduzido.
- PublicaÃ§Ã£o GitHub: `SUBIR-GITHUB.ps1` agora preserva o histÃ³rico do repositÃ³rio, sem `--force` e com mensagens de falha claras.
- MigraÃ§Ã£o D1: tabelas `leaderboard_sessions` e `leaderboard_daily_activity` criadas automaticamente pelo backend.
> **HistÃ³rico:** o ranking descrito nesta versÃ£o foi substituÃ­do pelo sistema de atividade da v25. Consulte `MELHORIAS-v25.md`.

# AnimeDragon v24 â€” alteraÃ§Ãµes e limitaÃ§Ãµes reais

- **Continuar assistindo:** registra localmente os episÃ³dios abertos. Para o iframe do provedor de incorporação externo, nÃ£o hÃ¡ acesso aos minutos ou ao estado real da reproduÃ§Ã£o; nÃ£o hÃ¡ promessa de retomada no segundo exato. VÃ­deos no player prÃ³prio ainda podem registrar o tempo.
- **Ranking:** painel ao lado de sair; atÃ© quatro contas que escolheram participar. Ordenado por episÃ³dios distintos explicitamente **marcados como assistidos** no banco D1. NÃ£o contabiliza simplesmente o clique/abertura e nÃ£o rastreia minutos dentro do provedor de incorporação externo. A participaÃ§Ã£o Ã© revogÃ¡vel dentro do painel; nome e avatar ficam pÃºblicos somente para participantes.
- **Aberturas:** continua disponÃ­vel o botÃ£o de pular abertura quando o vÃ­deo roda no player prÃ³prio e existe uma marcaÃ§Ã£o de tempo vÃ¡lida. **NÃ£o Ã© possÃ­vel** pular introduÃ§Ãµes programaticamente dentro do provedor de incorporação externo (iframe de outro domÃ­nio sem API de controle documentada).
- **Marca:** nome AnimeDragon animado em chama/glow azul e reflexos elÃ©tricos, com respeito a `prefers-reduced-motion` e Ã  preferÃªncia do usuÃ¡rio por reduzir efeitos.
- **Deploy:** o Worker jÃ¡ cria automaticamente a tabela `leaderboard_optin` ao atender uma chamada de comunidade. Em uma instalaÃ§Ã£o nova, `db/schema.sql` tambÃ©m a contÃ©m.
- **Teste necessÃ¡rio:** depois do deploy, entrar com conta, abrir episÃ³dio externo, voltar Ã  Home e ver o cartÃ£o. Marcar episÃ³dios como assistidos, ativar participaÃ§Ã£o e abrir o ranking com outra conta. Verificar no navegador real; os vÃ­deos externos nÃ£o foram testados neste ambiente.

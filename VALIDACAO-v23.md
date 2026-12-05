# AnimeDragon v23 â€” ValidaÃ§Ã£o

MudanÃ§as focadas no layout do player externo (sem tentar comandar o iframe remoto):
- CabeÃ§alho e fechar fora da superfÃ­cie do iframe.
- BotÃµes redundantes de VÃ­deo e Legendas ocultados somente no modo externo.
- Iframe do episÃ³dio mantÃ©m `loading=eager`, com prioridade de carregamento alta.
- ReferÃªncias do cliente/cache renovadas para v23.

O provedor de incorporação externo informa URL do episÃ³dio, mas nÃ£o documenta API para escolher dublado automaticamente, pular a tela de seleÃ§Ã£o ou verificar quais servidores realmente reproduzem. Esses recursos dependem do provedor. NÃ£o hÃ¡ prova de autoplay sem seleÃ§Ã£o, nem reproduÃ§Ã£o testada em navegador real.

Resultados reais no ambiente: `npm run check` OK; `npm run test:provedor de incorporação externo` OK; a suÃ­te completa apresenta nove falhas devido Ã  instalaÃ§Ã£o incompleta de `linkedom`. Build Cloudflare e reproduÃ§Ã£o dentro do iframe nÃ£o verificados.

# AnimeDragon v34 â€” Perfil e trailers oficiais

## Novidades

- O nome verdadeiro da conta aparece no perfil, sem o rÃ³tulo â€œNome exibido no perfilâ€. O destaque do perfil permanece com tamanho preservado.
- Nome prÃ³ximo ao avatar na barra superior com mais contraste e fonte maior; RGB animado Ã© mantido nas demais Ã¡reas do perfil.
- AtÃ© **6 stickers**, podendo repetir o mesmo arquivo em quantas posiÃ§Ãµes desejar. Cada ocorrÃªncia possui sua prÃ³pria posiÃ§Ã£o e tamanho.
- Para trocar sem salvar/remover: selecione uma ocorrÃªncia na prÃ©via, clique em **Trocar sticker selecionado** e clique em outro sticker no catÃ¡logo. Quando as seis posiÃ§Ãµes estiverem ocupadas, clicar em outro sticker substitui a ocorrÃªncia selecionada.
- Ajustes de tamanho dos stickers ficam visÃ­veis tanto na prÃ©via quanto no perfil salvo: o limite CSS de 125px foi removido.
- Salvar o perfil ou stickers nÃ£o volta Ã  primeira aba e nÃ£o apaga a ediÃ§Ã£o em andamento. Salvar fotos e privacidade tambÃ©m mantÃ©m a seÃ§Ã£o. Ao escolher avatar na biblioteca DragonGIF, volta para a Ã¡rea Foto e avatar.
- Na tela inicial, quando o TMDB oferece trailer oficial do anime no YouTube, o destaque tenta exibir uma prÃ©via de 12 segundos, sem Ã¡udio, com fallback automÃ¡tico para imagem quando nÃ£o houver trailer. NÃ£o aparece com economia de dados ou reduÃ§Ã£o de animaÃ§Ãµes. Alguns navegadores e vÃ­deos podem bloquear reproduÃ§Ã£o automÃ¡tica.

## LimitaÃ§Ã£o conhecida do provedor de incorporação externo

O iframe abre a URL do episÃ³dio diretamente, mas o seletor interno Blogger/Premium Ã© controlado pelo provedor de incorporação externo. O AnimeDragon nÃ£o recebe APIs documentadas que permitam selecionar o player e iniciar vÃ­deo sem essa interface. Esconder os botÃµes seria incorreto e poderia bloquear a reproduÃ§Ã£o. Ã‰ necessÃ¡ria uma fonte que disponibilize stream diretamente/autorizado para garantir reproduÃ§Ã£o sem a seleÃ§Ã£o.

## PublicaÃ§Ã£o

1. Extraia este pacote.
2. Abra a pasta `AnimeDragon_v34` no PowerShell.
3. Execute:

    powershell -NoProfile -ExecutionPolicy Bypass -File .\SUBIR-GITHUB.ps1

O script publica em `jhonjhsz2003-afk/Anime_Dragon`, sem forÃ§ar push e sem alterar o DragonGIF separado.

## VerificaÃ§Ãµes locais

- `npm run check`: passou.
- 174 testes passaram; os outros 6 testes de interface requerem a dependÃªncia `linkedom`, que nÃ£o pÃ´de ser instalada no ambiente de preparaÃ§Ã£o.
- A interface real, a autoplay do YouTube, a presenÃ§a de trailers e a reproduÃ§Ã£o via provedor de incorporação externo devem ser conferidas apÃ³s a publicaÃ§Ã£o.

# Integração AnimeFire

A integração de catálogo, detalhes, episódios e reprodução está documentada em [ANIMEFIRE-INTEGRATION.md](ANIMEFIRE-INTEGRATION.md). O site usa rotas same-origin do Cloudflare Worker; não depende do Node.js local para ficar online.

> **VersÃ£o 31.3:** IntegraÃ§Ã£o DragonGIF diretamente via navegador, documentaÃ§Ã£o em [LEIA-PRIMEIRO-v31.3.md](LEIA-PRIMEIRO-v31.3.md).

# AnimeDragon v30 â€” Biblioteca local de GIFs e Stickers

A **galeria pÃºblica `#gifs`** e o editor **Perfil > Personalizar > Stickers locais** agora usam mÃ­dias estÃ¡ticas do prÃ³prio site, sem chave ou conexÃ£o com a API do GIPHY. As pastas estÃ£o vazias: **vocÃª coloca os seus prÃ³prios arquivos autorizados** antes de subir para o GitHub.

## Passo a passo (Windows / Opera GX)

1. Extraia o ZIP do AnimeDragon e abra a pasta **AnimeDragon** que contÃ©m `package.json`, `wrangler.toml` e os scripts PowerShell.
2. Copie **GIFs** e **Stickers** de `Downloads\gifs` para **`web\assets\profile-media`** (mesclando com as pastas vazias). Ou execute o script **`COPIAR-MIDIAS.ps1`** para copiar automaticamente:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\COPIAR-MIDIAS.ps1
   ```

   Para outra origem, use `-Origem 'D:\MinhaPasta\gifs'`.

3. Na mesma pasta **AnimeDragon**, execute:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\SUBIR-GITHUB.ps1
   ```

   Esse script indexa as mÃ­dias, cria `web/assets/profile-media/catalog.json` e `server/local-media-index.js`, prepara a versÃ£o completa e faz **commit `AnimeDragon` + push na branch main** do repo `jhonjhsz2003-afk/Anime_Dragon`, **sem `--force`**.

4. Aguarde a publicaÃ§Ã£o via integraÃ§Ã£o Cloudflare/GitHub. Confirme `https://site.anime-dragon.workers.dev/api/health` com `version: 30.0.0`, recarregue com Ctrl+F5 e abra a seÃ§Ã£o GIFs. Se Cloudflare nÃ£o publicar, execute `PUBLICAR-CLOUDFLARE.ps1` com Node e npm instalados.

### Estrutura

```text
AnimeDragon/
  web/assets/profile-media/
    GIFs/               <- coloque arquivos .gif, .webp, .png, .apng, .jpg, .avif
      Naruto/            <- pastas opcionais por anime ajudam na pesquisa
    Stickers/           <- coloque os stickers aqui (subpastas tambÃ©m funcionam)
      Sakura/
    catalog.json        <- gerado automaticamente; nao editar
  server/local-media-index.js <- lista permitida usada no servidor
  COPIAR-MIDIAS.ps1
  SUBIR-GITHUB.ps1
  PUBLICAR-CLOUDFLARE.ps1
```

## Funcionalidade do site

- **Busca local** por nomes de arquivo e subpasta, com filtros GIFs / Stickers / Todos, sem chave ou limites de consulta de terceiros.
- AtÃ© **quatro stickers por perfil**, com tamanho ajustÃ¡vel, arrastar para reposicionar, setas do teclado, alterar ordem de camadas, remover e substituir.
- **Avatares GIF animados** ficam armazenados como caminhos locais validados no banco D1 e aparecem tambÃ©m para outras pessoas nos perfis pÃºblicos, comentÃ¡rios e outros componentes que mostram o avatar.
- Perfis com conta preservada, capa/atmosfera, 30 molduras, cores RGB, coleÃ§Ã£o, privacidade e tema atuais.
- Filtro que esconde arquivos de conteÃºdo idÃªntico dentro da mesma categoria durante a indexaÃ§Ã£o.
- Arquivos nÃ£o sÃ£o guardados no D1; somente caminhos e coordenadas sÃ£o guardados, preservando o banco anterior.

A busca **nÃ£o consegue descobrir quem aparece dentro de GIFs com nomes aleatÃ³rios**: ela usa o nome dos arquivos e das pastas. Organize por nome de anime/personagem para melhores resultados. Nada falso Ã© exibido quando a biblioteca estiver vazia.

## Limites e seguranÃ§a

Somente publique arquivos criados por vocÃª ou com licenÃ§a/autorizaÃ§Ã£o para divulgaÃ§Ã£o pÃºblica. Baixar uma mÃ­dia nÃ£o concede automaticamente permissÃ£o para redistribuÃ­-la. O site jÃ¡ nÃ£o depende da API de terceiros, mas **a hospedagem, GitHub e Cloudflare continuam sujeitos aos seus prÃ³prios limites**. O indexador interrompe arquivos individuais maiores que 24 MiB; acervos muito grandes podem precisar de Cloudflare R2 ou outro serviÃ§o apropriado em vez de assets do Worker/Git. Evite renomear ou excluir arquivos jÃ¡ usados nos perfis, pois isso altera seus caminhos.

Para gerar o catÃ¡logo sem subir: `npm run media:index`. Para validar JavaScript: `npm run check`. Para rodar testes: `npm ci` e `npm test`.

A D1 e o nome do Worker continuam os mesmos e nÃ£o hÃ¡ comando para excluir dados de usuÃ¡rio. 

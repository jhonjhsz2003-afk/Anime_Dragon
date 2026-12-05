# AnimeDragon v33.0.0 â€” ajustes visuais, perfil e player

## O que mudou
- Capas dos trilhos da pÃ¡gina inicial discretamente menores, sem deformar as imagens; banner rotativo maior e independente dos trilhos.
- NavegaÃ§Ã£o superior mais legÃ­vel no desktop: Ã­cones, nome AnimeDragon, links de navegaÃ§Ã£o e avatar do perfil ampliados. Layout mobile preservado.
- A etiqueta do perfil usa o nome real da pessoa, nÃ£o um tÃ­tulo pessoal. O tÃ­tulo antigo permanece apenas nos dados para compatibilidade. O nome pode ser alterado em **Conta e privacidade**.
- Corrigida a posiÃ§Ã£o inicial dos seis stickers (os Ãºltimos deixaram de ultrapassar 100% na horizontal). O sexto sticker agora pode ser salvo com valores aceitos pelo servidor; teste automatizado cobre seis stickers.
- Ao selecionar um episÃ³dio com ID TMDB, temporada e nÃºmero vÃ¡lidos, abre-se imediatamente o iframe oficial de **episÃ³dio direto** do provedor de incorporação externo, antes da confirmaÃ§Ã£o da rota do Worker. A seleÃ§Ã£o de episÃ³dio no AnimeDragon Ã© feita automaticamente. Os botÃµes de trocar de episÃ³dio usam o mesmo fluxo.

## LimitaÃ§Ã£o importante do provedor externo
O provedor de incorporação externo pode abrir **uma tela prÃ³pria com Blogger/Premium/dublado/legendado**. Sua documentaÃ§Ã£o pÃºblica sÃ³ fornece a URL direta do episÃ³dio. NÃ£o documenta opÃ§Ã£o de selecionar o servidor interno, remover essa tela ou iniciar o Ã¡udio automaticamente. O AnimeDragon nÃ£o pode clicar dentro do iframe de outro domÃ­nio por seguranÃ§a do navegador. Assim, abrir o episÃ³dio estÃ¡ mais rÃ¡pido, mas **nÃ£o hÃ¡ garantia de pular o seletor interno nem de reproduÃ§Ã£o automÃ¡tica com som**. Isso exigiria suporte oficial do serviÃ§o ou um provedor controlado por vocÃª que disponibilize uma API prÃ³pria para seleÃ§Ã£o do player. A disponibilidade dos tÃ­tulos tambÃ©m depende do serviÃ§o.

## Como instalar e publicar
1. Extraia o ZIP.
2. Abra a pasta `AnimeDragon_v33`.
3. Execute o `SUBIR-GITHUB.ps1` no PowerShell **dentro dessa pasta**. Ã‰ preciso ter Git instalado e estar autenticado no GitHub para acessar o repositÃ³rio.
4. Se seu Cloudflare Workers nÃ£o estiver configurado para fazer deploy quando o GitHub atualizar, publique pelo seu fluxo Cloudflare habitual (`PUBLICAR-CLOUDFLARE.ps1` existe no projeto).
5. ApÃ³s o deploy, verifique `/api/health` (versÃ£o `33.0.0`) e atualize a pÃ¡gina com `Ctrl+F5` se ainda vir arquivos em cache.

## Testes
Rode `npm ci` seguido de `npm test` usando Node.js 22.13+ para instalar tambÃ©m a dependÃªncia de testes `linkedom`. Testes automatizados novos estÃ£o em `tests/v33-refinements.test.js`. A prÃ©via local (`npm run preview`) utiliza catÃ¡logo ilustrativo e nÃ£o reproduz vÃ­deos reais.


### Correcao do PowerShell (publicacao)
- `SUBIR-GITHUB.ps1` agora usa `$PSScriptRoot` quando executado como arquivo, ou a pasta atual quando o codigo e colado no terminal.
- Tambem reconhece uma subpasta `AnimeDragon_v33` e exibe a pasta utilizada antes da publicacao.
- Maneira recomendada: abra o PowerShell dentro de `AnimeDragon_v33` e execute `powershell -NoProfile -ExecutionPolicy Bypass -File .\SUBIR-GITHUB.ps1`.

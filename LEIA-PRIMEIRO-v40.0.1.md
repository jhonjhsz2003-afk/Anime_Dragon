# AnimeDragon 40.0.1 — Correção de catálogo, player e lançamentos

## Correções desta versão

- O catálogo e o player continuam usando os identificadores opacos do AnimeFire; IDs de anime e episódio não são convertidos para números.
- A home busca os episódios recentes com até quatro consultas simultâneas e reaproveita os dados devolvidos pelo próprio endpoint do episódio, sem uma segunda consulta de detalhes por anime.
- A página **Lançamentos** exibe episódios realmente publicados, usando a data de publicação fornecida pelo AnimeFire. Datas futuras só são exibidas quando o catálogo realmente informa uma data confirmada.
- A consulta de lançamentos não repete a mesma carga em uma etapa de resumo e outra completa.
- Cache do catálogo e arquivos JavaScript receberam novas versões para evitar que o navegador continue usando os arquivos antigos.
- Os testes e a validação do CI foram alinhados à integração AnimeFire atual; testes antigos específicos de TMDB/StreamBetter não são executados como se fossem parte da integração ativa.

## Validar localmente

Requer Node.js 22.13 ou superior.

```powershell
npm ci
npm run check
npm test
npm run build
```

`npm run build` executa a verificação de sintaxe e o `wrangler deploy --dry-run`; não publica na Cloudflare.

## Publicar no GitHub

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\SUBIR-GITHUB.ps1
```

O script preserva o histórico do repositório e não usa `git push --force`. A publicação no GitHub não significa que a Cloudflare já implantou a versão; confirme `/api/health` depois do deploy.

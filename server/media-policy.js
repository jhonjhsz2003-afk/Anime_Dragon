/** Política do AnimeDragon para a API AnimeFire e a mídia local DragonGIF. */
export function contentSecurityPolicy(){
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-src 'self'",
    "child-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self'",
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:",
    "font-src 'self' data:",
    "media-src 'self' https: blob:",
    "connect-src 'self' https://api.animefire.one https://akumast.net https://dragongif-api.jhonjhszgame2003.workers.dev",
    "worker-src 'self' blob:",
    "manifest-src 'self'"
  ].join('; ');
}

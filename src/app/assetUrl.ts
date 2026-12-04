/**
 * Construye la URL de un recurso estático respetando la `base` de Vite
 * (necesario en GitHub Pages: https://USUARIO.github.io/REPO/).
 * Todo `fetch`, worker o modelo debe pasar por aquí; nunca usar rutas absolutas '/x'.
 */
export function assetUrl(path: string, base: string = import.meta.env.BASE_URL): string {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return normalizedBase + path.replace(/^\/+/, '');
}

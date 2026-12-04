// Única fuente de verdad para la propiedad `base` de Vite (ver ADR-0002).
// Prioridad: VITE_BASE explícito > repo de GitHub Actions > '/'.
export function resolveBase(env = process.env) {
  const explicit = env.VITE_BASE;
  if (explicit) return explicit.endsWith('/') ? explicit : `${explicit}/`;
  if (env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY) {
    const repo = env.GITHUB_REPOSITORY.split('/')[1] ?? '';
    // Los repos <usuario>.github.io se sirven desde la raíz del dominio.
    if (repo.toLowerCase().endsWith('.github.io')) return '/';
    return `/${repo}/`;
  }
  return '/';
}

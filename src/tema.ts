/** Aparência do app. Fica no próprio aparelho e vale antes de a tela aparecer (ver o script no index.html). */
export type Tema = 'claro' | 'noturno' | 'auto'
const escuroNoCelular = () => window.matchMedia('(prefers-color-scheme: dark)')
export const lerTema = (): Tema => { try { return (localStorage.getItem('tema') as Tema) || 'claro' } catch { return 'claro' } }
export const noturno = () => { const t = lerTema(); return t === 'noturno' || (t === 'auto' && escuroNoCelular().matches) }
export function aplicarTema(t?: Tema) {
  if (t) try { localStorage.setItem('tema', t) } catch { /* sem armazenamento */ }
  document.documentElement.dataset.tema = noturno() ? 'noturno' : 'claro'
  window.dispatchEvent(new Event('tema'))
}
escuroNoCelular().addEventListener('change', () => aplicarTema())

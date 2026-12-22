import { useEffect, useState } from 'preact/hooks'
import { liveQuery } from 'dexie'

/** Lê do banco e atualiza a tela sozinho quando os dados mudam. */
export function useLive<T>(consulta: () => Promise<T> | T, deps: unknown[] = []): T | undefined {
  const [valor, setValor] = useState<T | undefined>(undefined)
  useEffect(() => {
    const sub = liveQuery(consulta).subscribe({ next: setValor, error: (e) => console.error(e) })
    return () => sub.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return valor
}

/** Rota pelo "#": o botão voltar do Android funciona sem esforço. */
export function useRota(): [string[], (r: string) => void] {
  const ler = () => (location.hash.replace(/^#\/?/, '') || 'painel').split('/')
  const [rota, setRota] = useState<string[]>(ler())
  useEffect(() => {
    const f = () => setRota(ler())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return [rota, (r: string) => { location.hash = '#/' + r }]
}
export const ir = (r: string) => { location.hash = '#/' + r }
export const voltar = (alternativa = 'painel') => { if (history.length > 1) history.back(); else ir(alternativa) }
/** Troca a tela sem deixar a atual no botão voltar. */
export const trocar = (r: string) => { location.replace('#/' + r) }

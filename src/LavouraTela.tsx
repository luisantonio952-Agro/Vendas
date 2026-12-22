import { useEffect, useMemo, useState } from 'preact/hooks'
import { lavouraSVG } from './lavoura'
import { noturno } from './tema'

/** Lavoura do ano nas telas. Redesenha quando a aparência muda. */
export function Lavoura({ pct, esperado }: { pct: number; esperado: number | null }) {
  const [noite, setNoite] = useState(noturno())
  useEffect(() => { const f = () => setNoite(noturno()); window.addEventListener('tema', f); return () => window.removeEventListener('tema', f) }, [])
  const svg = useMemo(() => lavouraSVG(390, 190, pct, esperado, noite), [pct, esperado, noite])
  return <div class="lavoura" role="img" aria-label={`Lavoura do ano: ${Math.round(pct)}% da meta plantada`} dangerouslySetInnerHTML={{ __html: svg }} />
}

import type { Campanha, FormaPag, Linha, Unidade, Venda } from './db'
import { calcVenda } from './lib'

export const NOMES_FAIXA = ['Start', 'Prêmio cheio', 'Prêmio extra'] as const
export const FORMA_ROTULO: Record<FormaPag, string> = { t: 'por tonelada', kg: 'por kg', L: 'por litro' }
export const FORMA_UN: Record<FormaPag, string> = { t: 't', kg: 'kg', L: 'L' }

/** Converte a quantidade da venda para a unidade de pagamento. Só troca de unidade (t ↔ kg); nada de média. */
export function qtdNaForma(q: number, un: Unidade, forma: FormaPag): number | null {
  if (un === forma) return q
  if (un === 't' && forma === 'kg') return q * 1000
  if (un === 'kg' && forma === 't') return q / 1000
  return null
}

export interface Visao {
  valor: number
  qtd: number // na unidade de pagamento
  pct: number // % da meta
  faixa: -1 | 0 | 1 | 2 // faixa atingida (-1 = abaixo do start)
  premio: number
  faltaProxima: number | null // R$ que faltam para a próxima faixa
  nVendas: number
  foraDaForma: number // vendas que não têm quantidade na unidade de pagamento
}

function visao(c: Campanha, vs: Venda[]): Visao {
  let valor = 0, qtd = 0, fora = 0
  for (const v of vs) {
    valor += calcVenda(v).valor
    const q = qtdNaForma(v.quantidade, v.unidade, c.forma)
    if (q === null) fora++; else qtd += q
  }
  const pct = c.meta > 0 ? (valor / c.meta) * 100 : 0
  let idx = -1
  for (let i = 0; i < 3; i++) if (c.meta > 0 && valor + 1e-9 >= (c.meta * c.faixas[i].pct) / 100) idx = i
  const faixa = idx as Visao['faixa']
  const premio = idx >= 0 ? qtd * c.faixas[idx].valor : 0
  const prox = c.faixas[idx + 1]
  return { valor, qtd, pct, faixa, premio, faltaProxima: prox ? Math.max(0, (c.meta * prox.pct) / 100 - valor) : null, nVendas: vs.length, foraDaForma: fora }
}

export const vendasDaCampanha = (c: Campanha, vendas: Venda[]) =>
  vendas.filter((v) => v.parceiroId === c.parceiroId && v.data >= c.inicio && v.data <= c.fim && (c.linhas.length === 0 || c.linhas.includes(v.linha as Linha)))

/** Faturado = vale o prêmio. Lançado = tudo que foi lançado (previsão). */
export function calcCampanha(c: Campanha, vendas: Venda[]) {
  const todas = vendasDaCampanha(c, vendas)
  return { faturado: visao(c, todas.filter((v) => v.faturado === 1)), lancado: visao(c, todas) }
}

export const encerrada = (c: Campanha, hojeIso: string) => c.fim < hojeIso
export const nomeFaixa = (i: number) => (i < 0 ? 'Abaixo do start' : NOMES_FAIXA[i])
/** % da meta para mostrar: sempre arredondado para baixo, para nunca mostrar 100% antes de atingir. */
export const pctMeta = (p: number) => Math.floor(p + 1e-6)

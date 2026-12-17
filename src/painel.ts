import { ANO, LINHAS, totalBudget, type BudgetMes, type HistoricoMes, type Linha, type Parceiro, type Venda } from './db'
import { calcVenda } from './lib'

export const DIAS_SEM_FATURAR = 15
/** Um item fica "abaixo do ritmo" quando o realizado está abaixo desta fração do que era esperado até hoje. */
export const FRACAO_RITMO = 0.7

export interface ItemBarra { nome: string; budget: number; realizado: number; pct: number; esperadoPct: number; abaixo: boolean; falta: number }
export interface Alerta { tipo: 'ritmo' | 'faturar'; texto: { forte: string; resto: string }; irPara?: string }

export interface Painel {
  ref: string
  mesRef: number
  diaRef: number
  diasNoMes: number
  preInicio: boolean
  budgetAno: number
  realizadoAno: number
  pctAno: number
  saldoAno: number
  budgetAcumulado: number // meses inteiros até o mês de referência
  esperadoAteHoje: number
  projecao: number | null
  projecaoPct: number | null
  faturado: number
  aFaturar: number
  nAFaturar: number
  descontoAno: number
  descontoPct: number
  budgetMes: number
  realizadoMes: number
  pctMes: number
  faltaMes: number
  diasRestantes: number
  porDiaParaFechar: number
  series: { real: (number | null)[]; budget: number[]; h2026: number[]; h2025: number[] }
  porLinha: ItemBarra[]
  porParceiro: ItemBarra[]
  alertas: Alerta[]
  semBudget: boolean
}

const dias = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000)

/** Data de referência dentro de 2027: hoje, ou o limite do ano se hoje estiver fora dele. */
export function dataReferencia(hojeIso: string): { ref: string; preInicio: boolean } {
  if (hojeIso < `${ANO}-01-01`) return { ref: `${ANO}-01-01`, preInicio: true }
  if (hojeIso > `${ANO}-12-31`) return { ref: `${ANO}-12-31`, preInicio: false }
  return { ref: hojeIso, preInicio: false }
}

export function calcularPainel(a: { vendas: Venda[]; budgetMensal: BudgetMes[]; historico: HistoricoMes[]; parceiros: Parceiro[]; nomes: Map<number, string>; hoje: string }): Painel {
  const { ref, preInicio } = dataReferencia(a.hoje)
  const mesRef = +ref.slice(5, 7), diaRef = +ref.slice(8, 10)
  const diasNoMes = new Date(ANO, mesRef, 0).getDate()

  const bm = (m: number, l?: Linha) => a.budgetMensal.filter((x) => x.ano === ANO && x.mes === m && (!l || x.linha === l)).reduce((s, x) => s + x.valor, 0)
  const budgetMeses = Array.from({ length: 12 }, (_, i) => bm(i + 1))
  const parcAtivos = a.parceiros.filter((p) => p.ativo)
  const budgetParceiros = parcAtivos.reduce((s, p) => s + totalBudget(p.budget), 0)
  const budgetAno = budgetMeses.reduce((s, v) => s + v, 0) || budgetParceiros

  const vAno = a.vendas.filter((v) => v.data.startsWith(String(ANO)))
  const val = (v: Venda) => calcVenda(v)
  const realizadoAno = vAno.reduce((s, v) => s + val(v).valor, 0)
  const realMes = (m: number) => vAno.filter((v) => +v.data.slice(5, 7) === m).reduce((s, v) => s + val(v).valor, 0)

  const esperado = (l?: Linha) => {
    if (preInicio) return 0
    let s = 0
    for (let m = 1; m < mesRef; m++) s += bm(m, l)
    return s + bm(mesRef, l) * (diaRef / diasNoMes)
  }
  const esperadoAteHoje = esperado()
  const budgetAcumulado = Array.from({ length: mesRef }, (_, i) => budgetMeses[i]).reduce((s, v) => s + v, 0)

  let projecao: number | null = null
  if (!preInicio && esperadoAteHoje > 0 && budgetAno > 0) {
    const ritmo = realizadoAno / esperadoAteHoje
    projecao = realizadoAno + ritmo * Math.max(0, budgetAno - esperadoAteHoje)
  }

  const faturado = vAno.filter((v) => v.faturado).reduce((s, v) => s + val(v).valor, 0)
  const naoFat = vAno.filter((v) => !v.faturado)
  const aFaturar = naoFat.reduce((s, v) => s + val(v).valor, 0)
  const descontoAno = vAno.reduce((s, v) => s + val(v).desconto, 0)
  const brutoAno = vAno.reduce((s, v) => s + val(v).bruto, 0)

  const budgetMes = budgetMeses[mesRef - 1]
  const realizadoMes = realMes(mesRef)
  const diasRestantes = diasNoMes - diaRef
  const faltaMes = Math.max(0, budgetMes - realizadoMes)

  const series = {
    real: Array.from({ length: 12 }, (_, i) => (i + 1 <= mesRef ? realMes(i + 1) : null)),
    budget: budgetMeses,
    h2026: Array.from({ length: 12 }, (_, i) => a.historico.find((h) => h.ano === 2026 && h.mes === i + 1)?.valor ?? 0),
    h2025: Array.from({ length: 12 }, (_, i) => a.historico.find((h) => h.ano === 2025 && h.mes === i + 1)?.valor ?? 0),
  }

  const item = (nome: string, budget: number, realizado: number, esperadoValor: number): ItemBarra => {
    const pct = budget > 0 ? (realizado / budget) * 100 : 0
    const esperadoPct = budget > 0 ? (esperadoValor / budget) * 100 : 0
    const abaixo = budget > 0 && esperadoPct >= 5 && pct < FRACAO_RITMO * esperadoPct
    return { nome, budget, realizado, pct, esperadoPct, abaixo, falta: Math.max(0, esperadoValor - realizado) }
  }

  const porLinha = LINHAS.map((l) => {
    const b = a.budgetMensal.filter((x) => x.ano === ANO && x.linha === l).reduce((s, x) => s + x.valor, 0) || parcAtivos.reduce((s, p) => s + p.budget[l], 0)
    const r = vAno.filter((v) => v.linha === l).reduce((s, v) => s + val(v).valor, 0)
    return item(l, b, r, esperado(l) || (b > 0 && budgetAno > 0 ? (b * esperadoAteHoje) / budgetAno : 0))
  }).sort((x, y) => y.budget - x.budget)

  const fracEsperada = budgetAno > 0 ? esperadoAteHoje / budgetAno : 0
  const porParceiro = a.parceiros
    .map((p) => {
      const b = totalBudget(p.budget)
      const r = vAno.filter((v) => v.parceiroId === p.id).reduce((s, v) => s + val(v).valor, 0)
      return { p, b, r }
    })
    .filter(({ p, b, r }) => (p.ativo && b > 0) || r > 0)
    .map(({ p, b, r }) => item(p.nome, b, r, b * fracEsperada))
    .sort((x, y) => y.budget - x.budget || y.realizado - x.realizado)

  const alertas: Alerta[] = []
  const abaixo = [...porParceiro.map((i) => ({ ...i, tipo: 'parceiro' })), ...porLinha.map((i) => ({ ...i, tipo: 'linha' }))].filter((i) => i.abaixo).sort((x, y) => y.falta - x.falta)
  for (const i of abaixo) {
    const f = (n: number) => n.toFixed(0)
    alertas.push({ tipo: 'ritmo', texto: { forte: i.nome, resto: ` está em ${f(i.pct)}% do budget; o ritmo esperado é ${f(i.esperadoPct)}%.` } })
  }
  const antigas = naoFat.filter((v) => dias(v.data, ref) > DIAS_SEM_FATURAR)
  if (antigas.length) alertas.unshift({ tipo: 'faturar', texto: { forte: `${antigas.length} ${antigas.length === 1 ? 'venda' : 'vendas'}`, resto: ` lançada${antigas.length === 1 ? '' : 's'} há mais de ${DIAS_SEM_FATURAR} dias sem faturar.` }, irPara: 'vendas/a-faturar' })

  return {
    ref, mesRef, diaRef, diasNoMes, preInicio, budgetAno, realizadoAno,
    pctAno: budgetAno > 0 ? (realizadoAno / budgetAno) * 100 : 0,
    saldoAno: budgetAno - realizadoAno, budgetAcumulado, esperadoAteHoje, projecao,
    projecaoPct: projecao !== null && budgetAno > 0 ? (projecao / budgetAno) * 100 : null,
    faturado, aFaturar, nAFaturar: naoFat.length,
    descontoAno, descontoPct: brutoAno > 0 ? (descontoAno / brutoAno) * 100 : 0,
    budgetMes, realizadoMes, pctMes: budgetMes > 0 ? (realizadoMes / budgetMes) * 100 : 0, faltaMes,
    diasRestantes, porDiaParaFechar: diasRestantes > 0 ? faltaMes / diasRestantes : faltaMes,
    series, porLinha, porParceiro, alertas, semBudget: budgetAno === 0,
  }
}

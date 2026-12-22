import { ANO, LINHAS, totalBudget, type BudgetMes, type Campanha, type HistoricoMes, type Linha, type Parceiro, type Venda } from './db'
import { calcVenda, difDias, fmtCurto, fmtDiaMes, fmtInt, porPedido, ritmoCompra } from './lib'
import { calcCampanha, encerrada, nomeFaixa } from './campanha'

export const DIAS_SEM_FATURAR = 15
/** Um item fica "abaixo do ritmo" quando o realizado está abaixo desta fração do que era esperado até hoje. */
export const FRACAO_RITMO = 0.7

export interface ItemBarra { id?: number; nome: string; budget: number; realizado: number; pct: number; esperadoPct: number; abaixo: boolean; falta: number }
export interface Alerta { tipo: 'parceiro' | 'faturar' | 'campanha' | 'linha'; titulo: string; sub: string; irPara?: string }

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

/** Data de referência dentro de 2027: hoje, ou o limite do ano se hoje estiver fora dele. */
export function dataReferencia(hojeIso: string): { ref: string; preInicio: boolean } {
  if (hojeIso < `${ANO}-01-01`) return { ref: `${ANO}-01-01`, preInicio: true }
  if (hojeIso > `${ANO}-12-31`) return { ref: `${ANO}-12-31`, preInicio: false }
  return { ref: hojeIso, preInicio: false }
}

export function calcularPainel(a: { vendas: Venda[]; budgetMensal: BudgetMes[]; historico: HistoricoMes[]; parceiros: Parceiro[]; campanhas?: Campanha[]; hoje: string }): Painel {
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
    .map(({ p, b, r }) => ({ ...item(p.nome, b, r, b * fracEsperada), id: p.id }))
    .sort((x, y) => y.budget - x.budget || y.realizado - x.realizado)

  // Alertas, do mais urgente para o menos.
  const urgentes: (Alerta & { falta: number })[] = [], lentos: (Alerta & { falta: number })[] = [], parados: Alerta[] = []
  for (const p of a.parceiros.filter((x) => x.ativo)) {
    const i = porParceiro.find((x) => x.id === p.id)
    const c = ritmoCompra(a.vendas.filter((v) => v.parceiroId === p.id).map((v) => v.data), a.hoje)
    const irPara = 'parceiro/' + p.id
    const sem = `${c.diasSem} dias sem comprar`
    if (i?.abaixo) {
      const al = { tipo: 'parceiro' as const, titulo: `${p.nome} está em ${fmtInt(i.pct)}%`, sub: c.parou ? sem : i.realizado === 0 ? `Ainda não comprou em ${ANO}` : `O esperado até hoje é ${fmtInt(i.esperadoPct)}%`, irPara, falta: i.falta }
      ;(c.parou ? urgentes : lentos).push(al)
    } else if (c.parou) parados.push({ tipo: 'parceiro', titulo: p.nome, sub: c.intervalo !== null ? `${sem}. O normal é a cada ${fmtInt(c.intervalo)}` : sem, irPara })
  }
  const maior = (x: { falta: number }, y: { falta: number }) => y.falta - x.falta
  const antigas = naoFat.filter((v) => difDias(v.data, ref) > DIAS_SEM_FATURAR)
  const nAntigas = porPedido(antigas).length
  const faturar: Alerta[] = antigas.length ? [{ tipo: 'faturar', titulo: `${nAntigas} ${nAntigas === 1 ? 'venda parada' : 'vendas paradas'} sem faturar`, sub: `${fmtCurto(antigas.reduce((s, v) => s + val(v).valor, 0))}, há mais de ${DIAS_SEM_FATURAR} dias`, irPara: 'vendas/a-faturar' }] : []
  const camp: Alerta[] = (a.campanhas ?? []).filter((c) => !encerrada(c, a.hoje) && c.inicio <= a.hoje).flatMap((c) => {
    const f = calcCampanha(c, a.vendas).faturado, falta = f.faltaProxima
    const acaba = difDias(a.hoje, c.fim) <= 30
    if (falta === null || falta <= 0 || (falta > c.meta * 0.1 && !(acaba && f.faixa < 0))) return []
    return [{ tipo: 'campanha' as const, titulo: `${a.parceiros.find((p) => p.id === c.parceiroId)?.nome ?? 'Campanha'}: faltam ${fmtCurto(falta)}`, sub: `para o ${nomeFaixa(f.faixa + 1).toLowerCase()}, até ${fmtDiaMes(c.fim)}`, irPara: 'mais/campanhas/' + c.id }]
  })
  const linhasLentas: Alerta[] = porLinha.filter((i) => i.abaixo).map((i) => ({ tipo: 'linha', titulo: `${i.nome} está em ${fmtInt(i.pct)}%`, sub: `O esperado até hoje é ${fmtInt(i.esperadoPct)}%` }))
  const limpo = ({ falta: _f, ...x }: Alerta & { falta: number }): Alerta => x
  const alertas = [...urgentes.sort(maior).map(limpo), ...faturar, ...camp, ...lentos.sort(maior).map(limpo), ...parados, ...linhasLentas]

  return {
    ref, mesRef, diaRef, diasNoMes, preInicio, budgetAno, realizadoAno,
    pctAno: budgetAno > 0 ? (realizadoAno / budgetAno) * 100 : 0,
    saldoAno: budgetAno - realizadoAno, budgetAcumulado, esperadoAteHoje, projecao,
    projecaoPct: projecao !== null && budgetAno > 0 ? (projecao / budgetAno) * 100 : null,
    faturado, aFaturar, nAFaturar: porPedido(naoFat).length,
    descontoAno, descontoPct: brutoAno > 0 ? (descontoAno / brutoAno) * 100 : 0,
    budgetMes, realizadoMes, pctMes: budgetMes > 0 ? (realizadoMes / budgetMes) * 100 : 0, faltaMes,
    diasRestantes, porDiaParaFechar: diasRestantes > 0 ? faltaMes / diasRestantes : faltaMes,
    series, porLinha, porParceiro, alertas, semBudget: budgetAno === 0,
  }
}

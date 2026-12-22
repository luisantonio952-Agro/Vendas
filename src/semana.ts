import type { BudgetMes, Campanha, HistoricoMes, Parceiro, Venda } from './db'
import { calcularPainel, type Alerta } from './painel'
import { calcVenda, difDias, fmtCurto, fmtInt, MESES, porPedido } from './lib'

const iso = (d: Date) => d.toISOString().slice(0, 10)
const somaDias = (dia: string, n: number) => iso(new Date(Date.parse(dia) + n * 86400000))
/** Segunda-feira da semana deste dia. */
export const segundaDe = (dia: string) => somaDias(dia, -((new Date(dia).getUTCDay() + 6) % 7))

/** "14 a 20 de dezembro", ou "28 de dezembro a 3 de janeiro". */
export function periodo(ini: string, fim: string): string {
  const [d1, m1, d2, m2] = [+ini.slice(8), MESES[+ini.slice(5, 7) - 1].toLowerCase(), +fim.slice(8), MESES[+fim.slice(5, 7) - 1].toLowerCase()]
  return m1 === m2 ? `${d1} a ${d2} de ${m2}` : `${d1} de ${m1} a ${d2} de ${m2}`
}
export const semanaPassada = (hoje: string) => { const s = segundaDe(hoje); return { ini: somaDias(s, -7), fim: somaDias(s, -1) } }

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const lista = (xs: string[], max: number) => [...xs.slice(0, max).map((x) => '• ' + x), ...(xs.length > max ? [`• e mais ${xs.length - max}`] : [])]

/** Resumo em texto para o próprio usuário: como foi a semana passada e o que falta fazer nesta. Os *asteriscos* viram negrito no WhatsApp. */
export function resumoSemana(a: { vendas: Venda[]; budgetMensal: BudgetMes[]; historico: HistoricoMes[]; parceiros: Parceiro[]; campanhas: Campanha[]; hoje: string }): string {
  const seg = segundaDe(a.hoje), dom = somaDias(seg, 6), { ini, fim } = semanaPassada(a.hoje)
  const p = calcularPainel(a), mes = MESES[p.mesRef - 1]
  const valor = (vs: Venda[]) => vs.reduce((s, v) => s + calcVenda(v).valor, 0)
  const entre = (de: string, ate: string, dia: (v: Venda) => string | null) => a.vendas.filter((v) => { const d = dia(v); return d !== null && d >= de && d <= ate })
  const vendidas = entre(ini, fim, (v) => v.data), antes = valor(entre(somaDias(ini, -7), somaDias(ini, -1), (v) => v.data))
  const faturadas = entre(ini, fim, (v) => (v.faturado ? v.dataFaturamento ?? v.data : null))
  const nome = (id: number) => a.parceiros.find((x) => x.id === id)?.nome ?? 'Sem parceiro'

  const l: string[] = ['*Resumo da semana*', periodo(ini, fim), '', '*Como foi*']
  if (vendidas.length) {
    l.push(`Vendido: ${fmtCurto(valor(vendidas))} em ${plural(porPedido(vendidas).length, 'venda', 'vendas')}`)
    const porP = [...new Set(vendidas.map((v) => v.parceiroId))].map((id) => ({ id, v: valor(vendidas.filter((x) => x.parceiroId === id)) })).sort((x, y) => y.v - x.v)
    l.push(...lista(porP.map((x) => `${nome(x.id)}: ${fmtCurto(x.v)}`), 6))
  } else l.push('Nenhuma venda lançada.')
  if (antes > 0) l.push(`Na semana anterior a essa: ${fmtCurto(antes)}`)
  l.push(`Faturado: ${fmtCurto(valor(faturadas))}`)

  if (!p.semBudget && !p.preInicio) {
    const dif = p.realizadoAno - p.esperadoAteHoje
    l.push('', '*Onde você está hoje*')
    l.push(`${mes}: ${fmtInt(p.pctMes)}% da meta (${fmtCurto(p.realizadoMes)} de ${fmtCurto(p.budgetMes)})`)
    l.push(`Ano: ${fmtInt(p.pctAno)}% da meta, ${Math.abs(dif) < 500 ? 'no ritmo esperado' : `${fmtCurto(Math.abs(dif))} ${dif < 0 ? 'abaixo' : 'acima'} do esperado`}`)
  }

  l.push('', `*O que fazer nesta semana* (${periodo(seg, dom)})`)
  const passos: string[][] = []
  if (!p.semBudget) {
    if (p.preInicio) { const d = difDias(a.hoje, p.ref); passos.push([`O ano de meta começa em ${plural(d, 'dia', 'dias')}. ${mes} pede ${fmtCurto(p.budgetMes)}.`]) }
    else if (p.faltaMes <= 0) passos.push([`Meta de ${mes.toLowerCase()} batida. O que vender agora adianta o ano.`])
    else {
      const restam = p.diasRestantes + 1, naSemana = Math.min(restam, difDias(a.hoje, dom) + 1)
      passos.push([naSemana >= restam ? `Vender ${fmtCurto(p.faltaMes)} para fechar ${mes.toLowerCase()}, que acaba nesta semana.`
        : `Vender cerca de ${fmtCurto((p.faltaMes * naSemana) / restam)}. Faltam ${fmtCurto(p.faltaMes)} para a meta de ${mes.toLowerCase()}.`])
    }
  }
  const abertas = a.vendas.filter((v) => !v.faturado)
  if (abertas.length) {
    const porP = [...new Set(abertas.map((v) => v.parceiroId))].map((id) => { const vs = abertas.filter((x) => x.parceiroId === id); return { id, v: valor(vs), dias: Math.max(...vs.map((x) => difDias(x.data, a.hoje))) } }).sort((x, y) => y.dias - x.dias)
    passos.push([`Cobrar o faturamento de ${plural(porPedido(abertas).length, 'venda', 'vendas')}, ${fmtCurto(valor(abertas))}:`, ...lista(porP.map((x) => `${nome(x.id)}: ${fmtCurto(x.v)}${x.dias > 0 ? `, há ${plural(x.dias, 'dia', 'dias')}` : ''}`), 5)])
  }
  const doTipo = (t: Alerta['tipo']) => p.alertas.filter((x) => x.tipo === t)
  const falar = doTipo('parceiro'), camp = doTipo('campanha')
  if (falar.length) passos.push(['Falar com:', ...lista(falar.map((x) => `${x.titulo}. ${x.sub}`), 5)])
  if (camp.length) passos.push(['Campanhas perto do prêmio:', ...lista(camp.map((x) => `${x.titulo} ${x.sub}`), 5)])
  if (!passos.length) passos.push(['Nada pendente no app.'])
  passos.forEach(([t, ...resto], i) => l.push(passos.length > 1 ? `${i + 1}. ${t}` : t, ...resto))
  return l.join('\n').replace(/\u00a0/g, ' ')
}

/** Só os números, com o 55 do Brasil na frente quando faltar. Vazio se não parece um celular. */
export function numeroZap(t: string): string {
  const n = t.replace(/\D/g, '').replace(/^0+/, '')
  return n.length === 10 || n.length === 11 ? '55' + n : n.length >= 12 && n.length <= 15 ? n : ''
}
export const linkZap = (numero: string, texto: string) => `https://wa.me/${numeroZap(numero)}?text=${encodeURIComponent(texto)}`

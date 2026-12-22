import type { Venda } from './db'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const fmtBRL = (v: number) => brl.format(Math.round(v * 100) / 100)
const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
export const fmtInt = (v: number) => inteiro.format(Math.round(v))
const mil = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
export const fmtMil = (v: number) => mil.format(v / 1000)
const pct = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const fmtPct = (v: number) => pct.format(v) + '%'
const qtd = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
export const fmtQtd = (v: number) => qtd.format(v)

export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
export const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

export function hoje(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const fmtData = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '')
export const mesDe = (iso: string) => iso.slice(0, 7) // AAAA-MM
export function nomeMes(ym: string): string {
  const [a, m] = ym.split('-').map(Number)
  return `${MESES[m - 1]}/${a}`
}

/** Lê número digitado em português: "1.200,50", "1200,5", "1.120", "R$ 28". */
export function parseNum(s: string): number {
  let t = (s ?? '').toString().replace(/R\$|\s/g, '')
  if (!t) return NaN
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}
export const numParaCampo = (n: number) => (Number.isFinite(n) && n !== 0 ? String(n).replace('.', ',') : n === 0 ? '0' : '')

/** Cálculos da venda: realizado = valor com desconto. */
export function calcVenda(v: Pick<Venda, 'quantidade' | 'precoNormal' | 'precoDesconto'>) {
  const valor = v.quantidade * v.precoDesconto
  const bruto = v.quantidade * v.precoNormal
  const desconto = bruto - valor
  const descontoPct = bruto > 0 ? (desconto / bruto) * 100 : 0
  return { valor, bruto, desconto, descontoPct }
}

export function chaveVenda(v: { data: string; parceiroId: number; produtoId: number; quantidade: number; precoDesconto: number }) {
  return [v.data, v.parceiroId, v.produtoId, v.quantidade, v.precoDesconto].join('|')
}

/** Produtos lançados juntos com esta venda (ela mesma, quando é um produto só), na ordem do lançamento. */
export function doMesmoPedido(vendas: Venda[], id: number): Venda[] {
  const v = vendas.find((x) => x.id === id)
  if (!v) return []
  return v.pedido ? vendas.filter((x) => x.pedido === v.pedido).sort((a, b) => a.id! - b.id!) : [v]
}
/** Junta os registros que são da mesma venda, mantendo a ordem recebida. */
export function porPedido(vendas: Venda[]): Venda[][] {
  const g = new Map<string, Venda[]>()
  for (const v of vendas) { const k = v.pedido ? 'p' + v.pedido : 'v' + v.id; g.set(k, [...(g.get(k) ?? []), v]) }
  return [...g.values()].map((vs) => vs.sort((a, b) => (a.id ?? 0) - (b.id ?? 0)))
}

/** Nome para mostrar: "Force MG, Bag 1000 kg". */
export const nomeProduto = (p?: { nome: string; embalagem?: string }) => (!p ? '—' : p.embalagem ? `${p.nome}, ${p.embalagem}` : p.nome)

// ---------- valores para ler rápido ----------
const zero = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
/** Valor exato, sem os centavos quando eles são zero. */
export const fmtR = (v: number) => (Math.abs(Math.round(v * 100) % 100) === 0 ? zero.format(Math.round(v)) : fmtBRL(v))
const dec = (v: number, n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: n }).format(v)
/** Valor resumido em duas partes: ["1,514", "milhão"], ["428", "mil"], ["950", ""]. */
export function partesValor(v: number, casasMilhao = 2): [string, string] {
  const a = Math.abs(v)
  if (a >= 999500) { const t = dec(v / 1e6, casasMilhao); return [t, a / 1e6 < 2 && !t.startsWith('2') ? 'milhão' : 'milhões'] }
  if (a >= 1000) return [dec(v / 1000, a < 10000 ? 1 : 0), 'mil']
  return [dec(v, 0), '']
}
export const fmtCurto = (v: number, casasMilhao = 2) => { const [n, u] = partesValor(v, casasMilhao); return `R$\u00a0${n}${u ? '\u00a0' + u : ''}` }
export const fmtDiaMes = (iso: string) => (iso ? `${+iso.slice(8, 10)}\u00a0${MESES_CURTOS[+iso.slice(5, 7) - 1].toLowerCase()}` : '')
export const difDias = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)

/** De quanto em quanto tempo o parceiro compra, e se passou do normal dele. */
export function ritmoCompra(datas: string[], hojeIso: string) {
  const d = [...new Set(datas.filter((x) => x <= hojeIso))].sort()
  if (d.length === 0) return { ultima: null, diasSem: null, intervalo: null, parou: false }
  const ultima = d[d.length - 1], diasSem = difDias(ultima, hojeIso)
  const intervalo = d.length >= 3 ? difDias(d[0], ultima) / (d.length - 1) : null
  return { ultima, diasSem, intervalo, parou: intervalo !== null ? diasSem > Math.max(20, 2 * intervalo) : diasSem > 60 }
}

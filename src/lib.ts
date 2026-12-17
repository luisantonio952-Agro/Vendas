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

/** Nome para mostrar: "Force MG · Bag 1000 kg". */
export const nomeProduto = (p?: { nome: string; embalagem?: string }) => (!p ? '—' : p.embalagem ? `${p.nome} · ${p.embalagem}` : p.nome)

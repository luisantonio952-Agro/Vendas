import { calcCampanha, vendasDaCampanha, FORMA_UN, FORMA_ROTULO, nomeFaixa, NOMES_FAIXA, pctMeta } from './campanha'
import { ANO, LINHAS, totalBudget, type Campanha, type BudgetMes, type Linha, type Parceiro, type Produto, type Venda } from './db'
import { calcVenda, fmtData, fmtInt, fmtPct, fmtQtd, MESES, nomeProduto } from './lib'

export interface Dados { vendas: Venda[]; parceiros: Parceiro[]; produtos: Produto[]; budgetMensal: BudgetMes[]; campanhas?: Campanha[] }

const soma = (vs: Venda[], f: (v: Venda) => number) => vs.reduce((s, v) => s + f(v), 0)
const valor = (v: Venda) => calcVenda(v).valor
const desc = (v: Venda) => calcVenda(v).desconto
const bruto = (v: Venda) => calcVenda(v).bruto

export interface Totais { realizado: number; faturado: number; aFaturar: number; desconto: number; descontoPct: number }
export function totais(vs: Venda[]): Totais {
  const realizado = soma(vs, valor), d = soma(vs, desc), b = soma(vs, bruto)
  return { realizado, faturado: soma(vs.filter((v) => v.faturado === 1), valor), aFaturar: soma(vs.filter((v) => v.faturado === 0), valor), desconto: d, descontoPct: b > 0 ? (d / b) * 100 : 0 }
}

const doMes = (d: Dados, mes: number) => d.vendas.filter((v) => v.data.startsWith(`${ANO}-${String(mes).padStart(2, '0')}`))
const budgetDoMes = (d: Dados, mes: number, l?: Linha) => d.budgetMensal.filter((b) => b.ano === ANO && b.mes === mes && (!l || b.linha === l)).reduce((s, b) => s + b.valor, 0)

export interface Fechamento {
  mes: number; titulo: string; budget: number; t: Totais; pct: number; ano: number
  linhas: { nome: string; budget: number; realizado: number; pct: number }[]
  parceiros: { nome: string; realizado: number; faturado: number; aFaturar: number }[]
  campanhas: { nome: string; forma: string; meta: number; faturado: number; pct: number; faixa: string; aReceber: number; previsao: number }[]
}
export function calcFechamento(d: Dados, mes: number): Fechamento {
  const vs = doMes(d, mes)
  const t = totais(vs)
  const budget = budgetDoMes(d, mes)
  const linhas = LINHAS.map((l) => { const b = budgetDoMes(d, mes, l), r = soma(vs.filter((v) => v.linha === l), valor); return { nome: l as string, budget: b, realizado: r, pct: b > 0 ? (r / b) * 100 : 0 } })
  const parceiros = d.parceiros.map((p) => {
    const pv = vs.filter((v) => v.parceiroId === p.id)
    const x = totais(pv)
    return { nome: p.nome, realizado: x.realizado, faturado: x.faturado, aFaturar: x.aFaturar, n: pv.length, ativo: p.ativo }
  }).filter((p) => p.n > 0 || p.ativo).sort((a, b) => b.realizado - a.realizado || a.nome.localeCompare(b.nome)).map(({ nome, realizado, faturado, aFaturar }) => ({ nome, realizado, faturado, aFaturar }))
  // campanhas que correm no mês, na posição do fim do mês (ou do fim da campanha, se terminar antes)
  const ini = `${ANO}-${String(mes).padStart(2, '0')}-01`
  const fimMes = `${ANO}-${String(mes).padStart(2, '0')}-${String(new Date(ANO, mes, 0).getDate()).padStart(2, '0')}`
  const campanhas = (d.campanhas ?? []).filter((c) => c.inicio <= fimMes && c.fim >= ini).map((c) => {
    const r = calcCampanha({ ...c, fim: c.fim < fimMes ? c.fim : fimMes }, d.vendas)
    const nome = (d.parceiros.find((p) => p.id === c.parceiroId)?.nome ?? '—') + (c.nome.trim() ? ', ' + c.nome.trim() : '')
    return { nome, forma: FORMA_ROTULO[c.forma], meta: c.meta, faturado: r.faturado.valor, pct: r.faturado.pct, faixa: nomeFaixa(r.faturado.faixa), aReceber: r.faturado.premio, previsao: r.lancado.premio }
  })
  return { mes, titulo: `${MESES[mes - 1]} de ${ANO}`, ano: soma(d.vendas.filter((v) => v.data.startsWith(String(ANO)) && v.data <= fimMes), valor), budget, t, pct: budget > 0 ? (t.realizado / budget) * 100 : 0, linhas, parceiros, campanhas }
}

export interface RelParceiro {
  nome: string; inicio: string; fim: string; budgetAno: number; t: Totais; pct: number
  meses: { nome: string; realizado: number; faturado: number; aFaturar: number }[]
  vendas: { data: string; produto: string; qtd: string; valor: number; desconto: number; faturado: boolean }[]
}
export function calcParceiro(d: Dados, parceiroId: number, inicio: string, fim: string): RelParceiro {
  const p = d.parceiros.find((x) => x.id === parceiroId)
  const vs = d.vendas.filter((v) => v.parceiroId === parceiroId && v.data >= inicio && v.data <= fim).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : (b.id ?? 0) - (a.id ?? 0)))
  const t = totais(vs)
  const budgetAno = p ? totalBudget(p.budget) : 0
  const chaves = [...new Set(vs.map((v) => v.data.slice(0, 7)))].sort()
  const meses = chaves.map((k) => { const x = totais(vs.filter((v) => v.data.startsWith(k))); return { nome: `${MESES[+k.slice(5, 7) - 1]}${k.slice(0, 4) === String(ANO) ? '' : '/' + k.slice(0, 4)}`, realizado: x.realizado, faturado: x.faturado, aFaturar: x.aFaturar } })
  const prod = new Map(d.produtos.map((x) => [x.id!, x]))
  return {
    nome: p?.nome ?? '—', inicio, fim, budgetAno, t, pct: budgetAno > 0 ? (t.realizado / budgetAno) * 100 : 0, meses,
    vendas: vs.map((v) => ({ data: v.data, produto: nomeProduto(prod.get(v.produtoId)), qtd: `${fmtQtd(v.quantidade)} ${v.unidade}`, valor: valor(v), desconto: desc(v), faturado: v.faturado === 1 })),
  }
}

export interface LinhaProduto {
  titulo: string; t: Totais
  grupos: { linha: string; volume: string; valor: number; desconto: number; produtos: { nome: string; volume: string; valor: number; desconto: number }[] }[]
}
const volume = (vs: Venda[]) => {
  const por = new Map<string, number>()
  for (const v of vs) por.set(v.unidade, (por.get(v.unidade) ?? 0) + v.quantidade)
  return [...por].map(([u, q]) => `${fmtQtd(q)} ${u}`).join(' + ')
}
/** mes = 1..12 ou 0 para o ano todo. */
export function calcLinhaProduto(d: Dados, mes: number): LinhaProduto {
  const vs = mes === 0 ? d.vendas.filter((v) => v.data.startsWith(String(ANO))) : doMes(d, mes)
  const prod = new Map(d.produtos.map((x) => [x.id!, x]))
  const grupos = LINHAS.map((l) => {
    const lv = vs.filter((v) => v.linha === l)
    const ids = [...new Set(lv.map((v) => v.produtoId))]
    const produtos = ids.map((id) => { const pv = lv.filter((v) => v.produtoId === id); return { nome: nomeProduto(prod.get(id)), volume: volume(pv), valor: soma(pv, valor), desconto: soma(pv, desc) } }).sort((a, b) => b.valor - a.valor)
    return { linha: l as string, volume: '', valor: soma(lv, valor), desconto: soma(lv, desc), produtos }
  }).filter((g) => g.produtos.length > 0)
  return { titulo: mes === 0 ? `Ano ${ANO}` : `${MESES[mes - 1]} de ${ANO}`, t: totais(vs), grupos }
}

// ---------- desenho do PDF (jsPDF e as letras são carregados só quando precisa) ----------
type Doc = import('jspdf').jsPDF
const TINTA = [23, 48, 42] as const, VERDE = [36, 93, 80] as const, CINZA = [95, 105, 101] as const, FIO = [226, 221, 213] as const, TRILHO = [229, 232, 228] as const
const R = (n: number) => fmtInt(n)
const W = 210, H = 297, M = 15, UTIL = W - 2 * M
const curta = (iso: string) => fmtData(iso).slice(0, 5)

class Pagina {
  y = 0
  n = 0
  constructor(public doc: Doc, private tipo: string, private rodape: string) { this.nova() }
  letra(tam: number, cor: readonly [number, number, number] = TINTA, forte = false) { this.doc.setFont('Archivo', forte ? 'bold' : 'normal'); this.doc.setFontSize(tam); this.doc.setTextColor(...cor) }
  fio(y: number, cor: readonly [number, number, number] = FIO, esp = 0.2) { this.doc.setDrawColor(...cor); this.doc.setLineWidth(esp); this.doc.line(M, y, W - M, y) }
  nova() {
    if (this.n > 0) this.doc.addPage()
    this.n++
    this.letra(17, TINTA, true); this.doc.text('Allterra', M, 20)
    this.letra(9.5); this.doc.text(this.tipo, W - M, 19.6, { align: 'right' })
    this.fio(26, VERDE, 0.7)
    this.y = 33
  }
  /** Título com a conclusão do relatório e uma frase de apoio. */
  titulo(t: string, apoio: string) {
    this.letra(18, TINTA, true)
    const ls = this.doc.splitTextToSize(t, UTIL) as string[]
    this.doc.text(ls, M, this.y + 5); this.y += ls.length * 7.4 + 1.5
    this.letra(9.8)
    const as = this.doc.splitTextToSize(apoio, UTIL) as string[]
    this.doc.text(as, M, this.y + 3.5); this.y += as.length * 4.6 + 3
  }
  barra(pct: number, marca: number | null = null, marcas: number[] = []) {
    const d = this.doc, y = this.y + 1
    d.setFillColor(...TRILHO); d.roundedRect(M, y, UTIL, 4, 2, 2, 'F')
    if (pct > 0) { const l = Math.max(4, (Math.min(100, pct) / 100) * UTIL); d.setFillColor(...VERDE); d.roundedRect(M, y, l, 4, 2, 2, 'F') }
    for (const m of [...(marca === null ? [] : [marca]), ...marcas]) { const x = M + (Math.min(100, m) / 100) * UTIL; d.setFillColor(255, 255, 255); d.rect(x - 0.9, y - 1.2, 1.8, 6.4, 'F'); d.setFillColor(...TINTA); d.rect(x - 0.4, y - 1.2, 0.8, 6.4, 'F') }
    this.y += 11
  }
  /** Números principais em uma linha. */
  numeros(itens: [string, string][]) {
    const w = UTIL / itens.length
    itens.forEach(([r, v], i) => {
      this.letra(8.4, CINZA); this.doc.text(r, M + i * w, this.y + 2)
      this.letra(12.5, TINTA, true); while (this.doc.getTextWidth(v) > w - 3) this.doc.setFontSize(this.doc.getFontSize() - 0.5)
      this.doc.text(v, M + i * w, this.y + 8)
    })
    this.y += 15
  }
  secao(t: string) { this.garantir(26); this.letra(10.5, TINTA, true); this.doc.text(t, M, this.y + 3); this.y += 5 }
  garantir(h: number) { if (this.y + h > H - 22) this.nova() }
  /** colunas: [título, largura relativa, alinhamento]. linhas: células de texto. */
  tabela(cols: [string, number, 'l' | 'r'][], linhas: { c: string[]; estilo?: 'total' | 'grupo' | 'sub' }[]) {
    const d = this.doc, k = UTIL / cols.reduce((s, c) => s + c[1], 0), alt = 6.6
    const celulas = (c: string[], y: number, recuo = 0) => {
      let x = M
      cols.forEach(([, w0, a], i) => {
        const w = w0 * k, max = w - 2 - (i === 0 ? recuo : 0)
        let t = c[i] ?? ''
        const tam = d.getFontSize(); while (d.getTextWidth(t) > max && d.getFontSize() > 7.6) d.setFontSize(d.getFontSize() - 0.2)
        if (d.getTextWidth(t) > max) { while (t.length > 1 && d.getTextWidth(t + '…') > max) t = t.slice(0, -1); t = t.trimEnd() + '…' }
        d.text(t, a === 'r' ? x + w : x + (i === 0 ? recuo : 0), y, { align: a === 'r' ? 'right' : 'left' })
        d.setFontSize(tam); x += w
      })
    }
    const cab = () => { this.letra(8.2, CINZA); celulas(cols.map((c) => c[0]), this.y + 4.4); this.fio(this.y + 6.4); this.y += 6.4 }
    this.garantir(20); cab()
    for (const l of linhas) {
      if (this.y + alt > H - 22) { this.nova(); cab() }
      const forte = l.estilo === 'total' || l.estilo === 'grupo'
      if (l.estilo === 'total') this.fio(this.y, VERDE, 0.5)
      this.letra(9.3, TINTA, forte); celulas(l.c, this.y + 4.6, l.estilo === 'sub' ? 4 : 0)
      if (l.estilo !== 'total') this.fio(this.y + alt)
      this.y += alt
    }
    this.y += 6
  }
  nota(t: string) {
    this.garantir(12); this.letra(7.8, CINZA)
    const ls = this.doc.splitTextToSize(t, UTIL) as string[]
    this.doc.text(ls, M, this.y + 1); this.y += ls.length * 3.6 + 2
  }
  fechar(hojeIso: string): Blob {
    const total = this.doc.getNumberOfPages()
    for (let i = 1; i <= total; i++) {
      this.doc.setPage(i); this.fio(H - 15); this.letra(7.8, CINZA)
      this.doc.text(this.rodape, M, H - 10)
      this.doc.text(`Gerado em ${fmtData(hojeIso)}. Página ${i} de ${total}`, W - M, H - 10, { align: 'right' })
    }
    return this.doc.output('blob')
  }
}

async function novoDoc() {
  const [{ jsPDF }, letras] = await Promise.all([import('jspdf'), import('./fontes/pdf')])
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  doc.addFileToVFS('A.ttf', letras.regular); doc.addFont('A.ttf', 'Archivo', 'normal')
  doc.addFileToVFS('B.ttf', letras.bold); doc.addFont('B.ttf', 'Archivo', 'bold')
  return doc
}
const VENDIDO = 'Valores em R$. Vendido é o valor com desconto, contado na data do lançamento.'

export async function pdfFechamento(f: Fechamento, rodape: string, hojeIso: string): Promise<Blob> {
  const p = new Pagina(await novoDoc(), 'Fechamento do mês', rodape)
  const ym = `${ANO}-${String(f.mes).padStart(2, '0')}`, diasMes = new Date(ANO, f.mes, 0).getDate(), dia = +hojeIso.slice(8, 10)
  const parcial = hojeIso.startsWith(ym) && dia < diasMes, falta = f.budget - f.t.realizado
  p.titulo(f.budget > 0 ? `${f.titulo}: ${fmtInt(f.pct)}% da meta do mês` : `${f.titulo}: R$ ${R(f.t.realizado)} vendidos`,
    `${parcial ? `Parcial até ${curta(hojeIso)}. ` : ''}${f.budget > 0 ? `Vendidos R$ ${R(f.t.realizado)} de R$ ${R(f.budget)}. ${falta > 0 ? `Faltam R$ ${R(falta)}.` : `Passou da meta em R$ ${R(-falta)}.`}` : 'Não há meta cadastrada para este mês.'}`)
  if (f.budget > 0) p.barra(f.pct, parcial ? (dia / diasMes) * 100 : null)
  p.numeros([['Faturado', 'R$ ' + R(f.t.faturado)], ['A faturar', 'R$ ' + R(f.t.aFaturar)], ['Vendido no ano', 'R$ ' + R(f.ano)], ['Desconto', `R$ ${R(f.t.desconto)} (${fmtPct(f.t.descontoPct)})`]])
  p.secao('Por linha')
  p.tabela([['Linha', 60, 'l'], ['Meta', 40, 'r'], ['Vendido', 40, 'r'], ['Atingido', 40, 'r']], [
    ...f.linhas.map((l) => ({ c: [l.nome, R(l.budget), R(l.realizado), l.budget > 0 ? fmtPct(l.pct) : 'sem meta'] })),
    { c: ['Total', R(f.budget), R(f.t.realizado), f.budget > 0 ? fmtPct(f.pct) : 'sem meta'], estilo: 'total' },
  ])
  p.secao('Por parceiro')
  p.tabela([['Parceiro', 72, 'l'], ['Vendido', 36, 'r'], ['Faturado', 36, 'r'], ['A faturar', 36, 'r']], [
    ...f.parceiros.map((x) => ({ c: [x.nome, R(x.realizado), R(x.faturado), R(x.aFaturar)] })),
    { c: ['Total', R(f.t.realizado), R(f.t.faturado), R(f.t.aFaturar)], estilo: 'total' },
  ])
  if (f.campanhas.length) {
    p.secao('Campanhas')
    p.tabela([['Campanha', 80, 'l'], ['Meta', 20, 'r'], ['Faturado', 20, 'r'], ['Faixa', 41, 'r'], ['Prêmio', 19, 'r']],
      f.campanhas.map((c) => ({ c: [c.nome, R(c.meta), R(c.faturado), `${c.faixa} (${pctMeta(c.pct)}%)`, R(c.aReceber)] })))
    p.nota('Campanhas na posição do fim do mês. O prêmio é do parceiro e não entra no vendido.')
  }
  p.nota(VENDIDO)
  return p.fechar(hojeIso)
}

export async function pdfParceiro(r: RelParceiro, rodape: string, hojeIso: string): Promise<Blob> {
  const p = new Pagina(await novoDoc(), 'Relatório do parceiro', rodape)
  const falta = r.budgetAno - r.t.realizado
  p.titulo(r.budgetAno > 0 ? `${r.nome}: ${fmtInt(r.pct)}% da meta do ano` : `${r.nome}: R$ ${R(r.t.realizado)} vendidos`,
    `De ${fmtData(r.inicio)} a ${fmtData(r.fim)}. ${r.budgetAno > 0 ? `Vendidos R$ ${R(r.t.realizado)} de R$ ${R(r.budgetAno)}. ${falta > 0 ? `Faltam R$ ${R(falta)}.` : `Passou da meta em R$ ${R(-falta)}.`}` : 'Sem meta cadastrada.'}`)
  if (r.budgetAno > 0) p.barra(r.pct)
  p.numeros([['Vendido', 'R$ ' + R(r.t.realizado)], ['Faturado', 'R$ ' + R(r.t.faturado)], ['A faturar', 'R$ ' + R(r.t.aFaturar)], ['Desconto', `R$ ${R(r.t.desconto)} (${fmtPct(r.t.descontoPct)})`]])
  p.secao('Por mês')
  p.tabela([['Mês', 60, 'l'], ['Vendido', 40, 'r'], ['Faturado', 40, 'r'], ['A faturar', 40, 'r']], r.meses.length === 0 ? [{ c: ['Sem vendas no período', '', '', ''] }] : [
    ...r.meses.map((m) => ({ c: [m.nome, R(m.realizado), R(m.faturado), R(m.aFaturar)] })),
    { c: ['Total', R(r.t.realizado), R(r.t.faturado), R(r.t.aFaturar)], estilo: 'total' },
  ])
  p.secao('Vendas do período')
  p.tabela([['Data', 20, 'l'], ['Produto', 66, 'l'], ['Quantidade', 26, 'r'], ['Valor', 24, 'r'], ['Desconto', 22, 'r'], ['Situação', 22, 'r']],
    r.vendas.length === 0 ? [{ c: ['', 'Nenhuma venda', '', '', '', ''] }] : r.vendas.map((v) => ({ c: [curta(v.data) + '/' + v.data.slice(2, 4), v.produto, v.qtd, R(v.valor), R(v.desconto), v.faturado ? 'Faturada' : 'A faturar'] })))
  p.nota(VENDIDO + ' Desconto é a diferença entre o preço normal e o preço com desconto, vezes a quantidade.')
  return p.fechar(hojeIso)
}

export async function pdfLinhaProduto(r: LinhaProduto, rodape: string, hojeIso: string): Promise<Blob> {
  const p = new Pagina(await novoDoc(), 'Relatório por linha e produto', rodape)
  const maior = [...r.grupos].sort((a, b) => b.valor - a.valor)[0]
  p.titulo(maior && r.t.realizado > 0 ? `${r.titulo}: ${maior.linha} é ${fmtInt((maior.valor / r.t.realizado) * 100)}% das vendas` : `${r.titulo}: sem vendas`, maior ? `Vendidos R$ ${R(r.t.realizado)} em ${r.grupos.length} ${r.grupos.length === 1 ? 'linha' : 'linhas'}.` : 'Nenhuma venda lançada no período.')
  p.y += 2
  p.numeros([['Vendido', 'R$ ' + R(r.t.realizado)], ['Desconto', 'R$ ' + R(r.t.desconto)], ['Desconto médio', fmtPct(r.t.descontoPct)]])
  const linhas: { c: string[]; estilo?: 'total' | 'grupo' | 'sub' }[] = []
  for (const g of r.grupos) {
    linhas.push({ c: [g.linha === 'TMF' ? 'TMF*' : g.linha, '', R(g.valor), R(g.desconto)], estilo: 'grupo' })
    for (const x of g.produtos) linhas.push({ c: [x.nome, x.volume, R(x.valor), R(x.desconto)], estilo: 'sub' })
  }
  linhas.push({ c: ['Total', '', R(r.t.realizado), R(r.t.desconto)], estilo: 'total' })
  p.tabela([['Produto', 76, 'l'], ['Volume', 40, 'r'], ['Vendido', 34, 'r'], ['Desconto', 32, 'r']], r.grupos.length === 0 ? [{ c: ['Sem vendas no período', '', '', ''] }] : linhas)
  p.nota('*TMF: fonte de cálcio, magnésio e silício.')
  p.nota('Volumes em toneladas (t), quilos (kg), litros (L) ou unidades (un), conforme o produto. ' + VENDIDO)
  return p.fechar(hojeIso)
}

// ---------- Relatório de campanha ----------

export interface RelCampanha {
  c: Campanha; nomeParceiro: string; r: ReturnType<typeof calcCampanha>
  vendas: { data: string; produto: string; qtd: string; valor: number; faturado: boolean }[]
}
export function calcRelCampanha(d: Dados, c: Campanha): RelCampanha {
  const prod = new Map(d.produtos.map((x) => [x.id!, x]))
  const vs = vendasDaCampanha(c, d.vendas).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : (b.id ?? 0) - (a.id ?? 0)))
  return {
    c, nomeParceiro: d.parceiros.find((p) => p.id === c.parceiroId)?.nome ?? '—', r: calcCampanha(c, d.vendas),
    vendas: vs.map((v) => ({ data: v.data, produto: nomeProduto(prod.get(v.produtoId)), qtd: `${fmtQtd(v.quantidade)} ${v.unidade}`, valor: valor(v), faturado: v.faturado === 1 })),
  }
}

export async function pdfCampanha(x: RelCampanha, rodape: string, hojeIso: string): Promise<Blob> {
  const { c, r } = x, un = FORMA_UN[c.forma], f = r.faturado, prox = c.faixas[f.faixa + 1]
  const p = new Pagina(await novoDoc(), 'Relatório de campanha', rodape)
  const linhas = c.linhas.length === 0 || c.linhas.length === LINHAS.length ? 'todas as linhas' : 'só ' + c.linhas.join(' e ')
  p.titulo(`${x.nomeParceiro}: ${pctMeta(f.pct)}% da meta da campanha`,
    `${c.nome.trim() || 'Campanha'}, ${linhas}, prêmio ${FORMA_ROTULO[c.forma]}, de ${fmtData(c.inicio)} a ${fmtData(c.fim)}. ${prox ? `Faltam R$ ${R(f.faltaProxima ?? 0)} faturados para o ${nomeFaixa(f.faixa + 1).toLowerCase()}.` : 'Última faixa atingida.'}`)
  const topo = Math.max(c.faixas[2].pct * 1.08, 100)
  p.barra((f.pct / topo) * 100, null, c.faixas.map((y) => (y.pct / topo) * 100))
  p.numeros([['Meta', 'R$ ' + R(c.meta)], ['Faturado', 'R$ ' + R(f.valor)], ['Faixa atual', nomeFaixa(f.faixa)], ['Prêmio hoje', 'R$ ' + R(f.premio)]])
  p.secao('Faixas de premiação')
  p.tabela([['Faixa', 52, 'l'], ['Valor da meta', 42, 'r'], [`R$ por ${un}`, 30, 'r'], ['Situação', 58, 'r']], c.faixas.map((y, i) => {
    const alvo = (c.meta * y.pct) / 100
    return { c: [`${NOMES_FAIXA[i]} (${fmtQtd(y.pct)}%)`, R(alvo), fmtQtd(y.valor), f.faixa >= i ? (f.faixa === i ? 'Atual' : 'Atingida') : `Faltam ${R(alvo - f.valor)}`] }
  }))
  p.secao('Prêmio: quantidade real vezes o valor da faixa')
  const linhaVisao = (nome: string, v: typeof f) => ({ c: [nome, R(v.valor), `${pctMeta(v.pct)}%`, `${fmtQtd(Math.round(v.qtd * 1000) / 1000)} ${un}`, nomeFaixa(v.faixa), R(v.premio)] })
  p.tabela([['Visão', 40, 'l'], ['Valor', 26, 'r'], ['Da meta', 20, 'r'], ['Quantidade', 28, 'r'], ['Faixa', 36, 'r'], ['Prêmio', 26, 'r']], [linhaVisao('Faturado', f), linhaVisao('Tudo que foi lançado', r.lancado)])
  p.secao('Vendas da campanha')
  p.tabela([['Data', 22, 'l'], ['Produto', 78, 'l'], ['Quantidade', 30, 'r'], ['Valor', 28, 'r'], ['Situação', 24, 'r']],
    x.vendas.length === 0 ? [{ c: ['', 'Nenhuma venda no período', '', '', ''] }] : x.vendas.map((v) => ({ c: [curta(v.data) + '/' + v.data.slice(2, 4), v.produto, v.qtd, R(v.valor), v.faturado ? 'Faturada' : 'A faturar'] })))
  p.nota('Valores em R$. A meta conta o que foi faturado para o parceiro, nas linhas e no período da campanha. O prêmio usa a quantidade real faturada, sem média de preço, e a faixa maior substitui a menor. O prêmio é do parceiro e não entra no vendido.')
  return p.fechar(hojeIso)
}

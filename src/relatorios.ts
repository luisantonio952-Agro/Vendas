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
  mes: number; titulo: string; budget: number; t: Totais; pct: number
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
    const nome = (d.parceiros.find((p) => p.id === c.parceiroId)?.nome ?? '—') + (c.nome.trim() ? ' · ' + c.nome.trim() : '')
    return { nome, forma: FORMA_ROTULO[c.forma], meta: c.meta, faturado: r.faturado.valor, pct: r.faturado.pct, faixa: nomeFaixa(r.faturado.faixa), aReceber: r.faturado.premio, previsao: r.lancado.premio }
  })
  return { mes, titulo: `${MESES[mes - 1]}/${ANO}`, budget, t, pct: budget > 0 ? (t.realizado / budget) * 100 : 0, linhas, parceiros, campanhas }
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
  return { titulo: mes === 0 ? `Ano ${ANO}` : `${MESES[mes - 1]}/${ANO}`, t: totais(vs), grupos }
}

// ---------- desenho do PDF (jsPDF é carregado só quando precisa) ----------
type Doc = import('jspdf').jsPDF
const VD = [22, 60, 53] as const, VM = [36, 93, 80] as const, VC = [234, 241, 236] as const, MR = [81, 47, 46] as const, CZ = [107, 100, 96] as const, LN = [226, 219, 211] as const
const R = (n: number) => fmtInt(n)
const W = 210, H = 297, M = 14

class Pagina {
  y = 0
  n = 0
  constructor(public doc: Doc, private titulo: string, private sub: string, private rodape: string) { this.nova() }
  nova() {
    if (this.n > 0) this.doc.addPage()
    this.n++
    const d = this.doc
    d.setFillColor(...VD); d.rect(0, 0, W, 26, 'F')
    d.setTextColor(255, 255, 255); d.setFont('helvetica', 'bold'); d.setFontSize(17); d.text('ALLTERRA', M, 14, { charSpace: 1.2 })
    d.setFont('helvetica', 'normal'); d.setFontSize(8); d.text('Vendas 2027', M, 19.5)
    d.setFont('helvetica', 'bold'); d.setFontSize(11); d.text(this.titulo, W - M, 12.5, { align: 'right' })
    d.setFont('helvetica', 'normal'); d.setFontSize(8.5); d.text(this.sub, W - M, 18.5, { align: 'right' })
    this.y = 34
  }
  fecharRodape(hojeTxt: string) {
    const total = this.doc.getNumberOfPages()
    for (let i = 1; i <= total; i++) {
      this.doc.setPage(i)
      this.doc.setDrawColor(...LN); this.doc.line(M, H - 14, W - M, H - 14)
      this.doc.setTextColor(...CZ); this.doc.setFont('helvetica', 'normal'); this.doc.setFontSize(7.5)
      this.doc.text(this.rodape, M, H - 9.5)
      this.doc.text(`Gerado no app em ${hojeTxt} · pág. ${i} de ${total}`, W - M, H - 9.5, { align: 'right' })
    }
  }
  garantir(h: number) { if (this.y + h > H - 20) this.nova() }
  cards(itens: [string, string][]) {
    const d = this.doc, w = (W - 2 * M - 8) / 3
    for (let i = 0; i < itens.length; i++) {
      const col = i % 3, lin = Math.floor(i / 3)
      const x = M + col * (w + 4), y = this.y + lin * 17
      d.setDrawColor(...LN); d.setFillColor(255, 255, 255); d.roundedRect(x, y, w, 14, 2, 2, 'FD')
      d.setTextColor(...VM); d.setFont('helvetica', 'bold'); d.setFontSize(6.5); d.text(itens[i][0].toUpperCase(), x + 3, y + 5)
      d.setTextColor(...VD); d.setFontSize(12); d.text(itens[i][1], x + 3, y + 11.2)
    }
    this.y += Math.ceil(itens.length / 3) * 17 + 3
  }
  secao(t: string) {
    this.garantir(22)
    const d = this.doc
    d.setTextColor(...VD); d.setFont('helvetica', 'bold'); d.setFontSize(8.5); d.text(t.toUpperCase(), M, this.y + 3)
    d.setDrawColor(...VM); d.setLineWidth(0.5); d.line(M, this.y + 5, W - M, this.y + 5); d.setLineWidth(0.2)
    this.y += 8
  }
  /** colunas: [titulo, largura(mm), alinhamento]. linhas: células de texto. */
  tabela(cols: [string, number, 'l' | 'r'][], linhas: { c: string[]; estilo?: 'total' | 'grupo' | 'sub'; barra?: number }[]) {
    const d = this.doc
    const cab = () => {
      d.setFillColor(...VM); d.rect(M, this.y, W - 2 * M, 6, 'F')
      d.setTextColor(255, 255, 255); d.setFont('helvetica', 'bold'); d.setFontSize(7.5)
      let x = M
      for (const [t, w, a] of cols) { d.text(t, a === 'r' ? x + w - 2 : x + 2, this.y + 4.2, { align: a === 'r' ? 'right' : 'left' }); x += w }
      this.y += 6
    }
    this.garantir(14); cab()
    for (const l of linhas) {
      if (this.y + 5.6 > H - 20) { this.nova(); cab() }
      const total = l.estilo === 'total', grupo = l.estilo === 'grupo'
      if (total) { d.setFillColor(...VC); d.rect(M, this.y, W - 2 * M, 5.6, 'F') }
      if (total || grupo) d.setTextColor(...VD); else d.setTextColor(31, 42, 39); d.setFont('helvetica', total || grupo ? 'bold' : 'normal'); d.setFontSize(8)
      let x = M
      l.c.forEach((txt, i) => {
        const [, w, a] = cols[i]
        const recuo = l.estilo === 'sub' && i === 0 ? 3 : 0
        if (l.barra !== undefined && i === cols.length - 1) {
          d.setFillColor(238, 231, 223); d.roundedRect(x + 2, this.y + 1.8, w - 16, 2, 1, 1, 'F')
          d.setFillColor(...VM); d.roundedRect(x + 2, this.y + 1.8, Math.max(0.5, Math.min(1, l.barra / 100) * (w - 16)), 2, 1, 1, 'F')
          d.text(txt, x + w - 2, this.y + 4, { align: 'right' })
        } else d.text(txt, a === 'r' ? x + w - 2 : x + 2 + recuo, this.y + 4, { align: a === 'r' ? 'right' : 'left', maxWidth: w - 3 - recuo })
        x += w
      })
      d.setDrawColor(240, 235, 229); d.line(M, this.y + 5.6, W - M, this.y + 5.6)
      this.y += 5.6
    }
    this.y += 3
  }
  nota(t: string) {
    this.garantir(12)
    this.doc.setTextColor(...CZ); this.doc.setFont('helvetica', 'normal'); this.doc.setFontSize(7.5)
    const ls = this.doc.splitTextToSize(t, W - 2 * M) as string[]
    this.doc.text(ls, M, this.y + 3); this.y += ls.length * 3.4 + 3
  }
}

async function novoDoc() {
  const { jsPDF } = await import('jspdf')
  return new jsPDF({ unit: 'mm', format: 'a4' })
}
const hojeBR = (iso: string) => fmtData(iso)

export async function pdfFechamento(f: Fechamento, rodape: string, hojeIso: string): Promise<Blob> {
  const doc = await novoDoc()
  const p = new Pagina(doc, 'Fechamento do mês', f.titulo, rodape)
  p.cards([['Budget', 'R$ ' + R(f.budget)], ['Realizado', 'R$ ' + R(f.t.realizado)], ['Atingimento', fmtPct(f.pct)], ['Faturado', 'R$ ' + R(f.t.faturado)], ['A faturar', 'R$ ' + R(f.t.aFaturar)], ['Desconto', `R$ ${R(f.t.desconto)} · ${fmtPct(f.t.descontoPct)}`]])
  p.secao('Por linha')
  p.tabela([['Linha', 60, 'l'], ['Budget', 40, 'r'], ['Realizado', 40, 'r'], ['Ating.', 42, 'r']], [
    ...f.linhas.map((l) => ({ c: [l.nome, R(l.budget), R(l.realizado), l.budget > 0 ? fmtPct(l.pct) : '—'], barra: l.budget > 0 ? l.pct : 0 })),
    { c: ['Total', R(f.budget), R(f.t.realizado), f.budget > 0 ? fmtPct(f.pct) : '—'], estilo: 'total' },
  ])
  p.secao('Por parceiro')
  p.tabela([['Parceiro', 72, 'l'], ['Realizado', 36, 'r'], ['Faturado', 36, 'r'], ['A faturar', 38, 'r']], [
    ...f.parceiros.map((x) => ({ c: [x.nome, R(x.realizado), R(x.faturado), R(x.aFaturar)] })),
    { c: ['Total', R(f.t.realizado), R(f.t.faturado), R(f.t.aFaturar)], estilo: 'total' },
  ])
  if (f.campanhas.length) {
    p.secao('Campanhas do mês')
    p.tabela([['Campanha', 74, 'l'], ['Meta', 20, 'r'], ['Faturado', 24, 'r'], ['% meta', 16, 'r'], ['Faixa', 26, 'r'], ['A receber', 22, 'r']],
      f.campanhas.map((c) => ({ c: [c.nome, R(c.meta), R(c.faturado), fmtPct(c.pct), c.faixa, R(c.aReceber)] })))
    p.nota('Campanhas em andamento no mês, na posição do fim do mês. Meta e faturado em R$; o prêmio é do parceiro e não entra no realizado do budget.')
  }
  p.nota('Valores em R$. Realizado = valor com desconto, contado na data do lançamento. O faturamento não altera o realizado.')
  p.fecharRodape(hojeBR(hojeIso))
  return doc.output('blob')
}

export async function pdfParceiro(r: RelParceiro, rodape: string, hojeIso: string): Promise<Blob> {
  const doc = await novoDoc()
  const p = new Pagina(doc, 'Relatório por parceiro', `${r.nome} · ${fmtData(r.inicio)} a ${fmtData(r.fim)}`, rodape)
  doc.setTextColor(...VD); doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
  doc.text(r.nome, M, p.y + 5, { maxWidth: W - 2 * M })
  doc.setTextColor(...CZ); doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  doc.text(`Período: ${fmtData(r.inicio)} a ${fmtData(r.fim)}`, M, p.y + 11)
  p.y += 16
  p.cards([['Budget do ano', 'R$ ' + R(r.budgetAno)], ['Realizado', 'R$ ' + R(r.t.realizado)], ['Atingimento', r.budgetAno > 0 ? fmtPct(r.pct) : '—'], ['Faturado', 'R$ ' + R(r.t.faturado)], ['A faturar', 'R$ ' + R(r.t.aFaturar)], ['Desconto', `R$ ${R(r.t.desconto)} · ${fmtPct(r.t.descontoPct)}`]])
  p.secao('Por mês')
  p.tabela([['Mês', 60, 'l'], ['Realizado', 40, 'r'], ['Faturado', 40, 'r'], ['A faturar', 42, 'r']], r.meses.length === 0 ? [{ c: ['Sem vendas no período', '', '', ''] }] : [
    ...r.meses.map((m) => ({ c: [m.nome, R(m.realizado), R(m.faturado), R(m.aFaturar)] })),
    { c: ['Total', R(r.t.realizado), R(r.t.faturado), R(r.t.aFaturar)], estilo: 'total' },
  ])
  p.secao('Vendas do período')
  p.tabela([['Data', 20, 'l'], ['Produto', 66, 'l'], ['Qtd', 26, 'r'], ['Valor', 28, 'r'], ['Desconto', 24, 'r'], ['Sit.', 18, 'r']],
    r.vendas.length === 0 ? [{ c: ['', 'Nenhuma venda', '', '', '', ''] }] : r.vendas.map((v) => ({ c: [fmtData(v.data).slice(0, 5) + '/' + v.data.slice(2, 4), v.produto, v.qtd, R(v.valor), R(v.desconto), v.faturado ? 'Fat.' : 'A fat.'] })))
  p.nota('Valores em R$. Realizado = valor com desconto, contado na data do lançamento. Desconto = diferença entre o preço normal e o preço com desconto, vezes a quantidade.')
  p.fecharRodape(hojeBR(hojeIso))
  return doc.output('blob')
}

export async function pdfLinhaProduto(r: LinhaProduto, rodape: string, hojeIso: string): Promise<Blob> {
  const doc = await novoDoc()
  const p = new Pagina(doc, 'Relatório por linha e produto', r.titulo, rodape)
  p.cards([['Realizado', 'R$ ' + R(r.t.realizado)], ['Desconto', 'R$ ' + R(r.t.desconto)], ['Desc. médio', fmtPct(r.t.descontoPct)]])
  const linhas: { c: string[]; estilo?: 'total' | 'grupo' | 'sub' }[] = []
  for (const g of r.grupos) {
    linhas.push({ c: [g.linha === 'TMF' ? 'TMF*' : g.linha, '', R(g.valor), R(g.desconto)], estilo: 'grupo' })
    for (const x of g.produtos) linhas.push({ c: [x.nome, x.volume, R(x.valor), R(x.desconto)], estilo: 'sub' })
  }
  linhas.push({ c: ['Total', '', R(r.t.realizado), R(r.t.desconto)], estilo: 'total' })
  p.tabela([['Produto', 76, 'l'], ['Volume', 40, 'r'], ['Valor', 34, 'r'], ['Desconto', 32, 'r']], r.grupos.length === 0 ? [{ c: ['Sem vendas no período', '', '', ''] }] : linhas)
  p.nota('*TMF: fonte de cálcio, magnésio e silício.')
  p.nota('Volumes em toneladas (t), quilos (kg), litros (L) ou unidades (un), conforme o produto. Valores em R$, com desconto.')
  p.fecharRodape(hojeBR(hojeIso))
  return doc.output('blob')
}

// ---------- Relatório de campanha ----------
import { calcCampanha, vendasDaCampanha, FORMA_UN, FORMA_ROTULO, nomeFaixa, NOMES_FAIXA } from './campanha'
import { fmtBRL } from './lib'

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
  const { c, r } = x, un = FORMA_UN[c.forma]
  const doc = await novoDoc()
  const p = new Pagina(doc, 'Relatório de campanha', `${x.nomeParceiro}${c.nome.trim() ? ' · ' + c.nome.trim() : ''}`, rodape)
  doc.setTextColor(...VD); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text(x.nomeParceiro, M, p.y + 5, { maxWidth: W - 2 * M })
  doc.setTextColor(...CZ); doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  const linhas = c.linhas.length === 0 || c.linhas.length === LINHAS.length ? 'toda a linha' : 'só ' + c.linhas.join(' + ')
  doc.text(`${c.nome.trim() ? c.nome.trim() + ' · ' : ''}${linhas} · pago ${FORMA_ROTULO[c.forma]} · ${fmtData(c.inicio)} a ${fmtData(c.fim)}`, M, p.y + 11, { maxWidth: W - 2 * M })
  p.y += 16
  p.cards([['Meta da campanha', 'R$ ' + R(c.meta)], ['Faturado', `R$ ${R(r.faturado.valor)} · ${fmtPct(r.faturado.pct)}`], ['A receber (faturado)', 'R$ ' + R(r.faturado.premio)],
    ['Lançado', `R$ ${R(r.lancado.valor)} · ${fmtPct(r.lancado.pct)}`], ['Previsão (lançado)', 'R$ ' + R(r.lancado.premio)], ['Faixa atual', nomeFaixa(r.faturado.faixa)]])
  p.secao('Faixas de premiação')
  p.tabela([['Faixa', 52, 'l'], ['Valor da meta', 42, 'r'], [`R$/${un}`, 30, 'r'], ['Situação', 58, 'r']], c.faixas.map((f, i) => {
    const alvo = (c.meta * f.pct) / 100
    return { c: [`${NOMES_FAIXA[i]} ${f.pct}%`, R(alvo), fmtQtd(f.valor), r.faturado.faixa >= i ? (r.faturado.faixa === i ? 'atual' : 'atingida') : `falta ${R(alvo - r.faturado.valor)}`] }
  }))
  p.secao('Prêmio: quantidade real × valor da faixa')
  const linhaVisao = (nome: string, v: typeof r.faturado) => ({ c: [nome, `${fmtQtd(Math.round(v.qtd * 1000) / 1000)} ${un}`, nomeFaixa(v.faixa), v.faixa >= 0 ? fmtQtd(c.faixas[Math.max(0, v.faixa)].valor) : '—', R(v.premio)] })
  p.tabela([['Visão', 40, 'l'], ['Quantidade', 40, 'r'], ['Faixa', 40, 'r'], [`R$/${un}`, 24, 'r'], ['Prêmio (R$)', 38, 'r']], [linhaVisao('Faturado', r.faturado), linhaVisao('Lançado', r.lancado)])
  p.secao('Vendas da campanha')
  p.tabela([['Data', 22, 'l'], ['Produto', 78, 'l'], ['Qtd', 30, 'r'], ['Valor', 32, 'r'], ['Sit.', 20, 'r']],
    x.vendas.length === 0 ? [{ c: ['', 'Nenhuma venda no período', '', '', ''] }] : x.vendas.map((v) => ({ c: [fmtData(v.data).slice(0, 5) + '/' + v.data.slice(2, 4), v.produto, v.qtd, R(v.valor), v.faturado ? 'Fat.' : 'A fat.'] })))
  p.nota('Meta e faixas em R$ faturado do parceiro, nas linhas e no período da campanha. O prêmio vale sobre a quantidade real faturada, sem média de preço; a faixa maior substitui a menor. O prêmio é do parceiro e não entra no realizado do budget.')
  p.fecharRodape(hojeBR(hojeIso))
  void fmtBRL
  return doc.output('blob')
}

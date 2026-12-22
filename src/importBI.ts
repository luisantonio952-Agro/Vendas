import { db, type Canal, type Linha, type Parceiro, type Produto, type Unidade, type Venda, budgetVazio, LINHAS } from './db'
import { chaveVenda, nomeProduto } from './lib'

export interface LinhaBI {
  n: number; data: string; cliente: string; nome: string; segmento: string; produto: string; familia: string; un: string
  vol: number; rob: number; considera: string; transacao: string
}
export interface BILido { linhas: LinhaBI[]; total: number }

const norm = (s: string) => (s ?? '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
const num = (v: unknown) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/\./g, '').replace(',', '.')))

function paraData(v: unknown): string | null {
  if (typeof v === 'number' && v > 20000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10)
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/) ; if (m) return `${m[1]}-${m[2]}-${m[3]}`
  const b = String(v ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (b) return `${b[3]}-${b[2]}-${b[1]}`
  return null
}

/** Lê só as colunas necessárias. CPF/CNPJ, NF, endereços e nomes de pessoas nunca são guardados. */
export async function lerBI(buf: ArrayBuffer): Promise<BILido> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buf, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const linhas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null }) as unknown[][]
  const hi = linhas.findIndex((r) => r.some((c) => norm(String(c)) === 'DATA EMISSAO'))
  if (hi < 0) throw new Error('Não achei a coluna "DATA EMISSÃO". Use a planilha do BI de faturamento consolidado.')
  const idx = new Map<string, number>()
  linhas[hi].forEach((c, i) => { const k = norm(String(c ?? '')); if (k && !idx.has(k)) idx.set(k, i) })
  const falta = ['DATA EMISSAO', 'CLIENTES', 'PRODUTO', 'UN MEDIDA', 'VOL FAT DEV', 'ROB FAT DEV'].filter((c) => !idx.has(c))
  if (falta.length) throw new Error('Faltam colunas na planilha: ' + falta.join(', ') + '.')
  const g = (r: unknown[], k: string) => (idx.has(k) ? r[idx.get(k)!] : null)
  const out: LinhaBI[] = []
  let total = 0
  linhas.slice(hi + 1).forEach((r, i) => {
    const data = paraData(g(r, 'DATA EMISSAO'))
    if (!data && !g(r, 'PRODUTO')) return
    total++
    out.push({
      n: i + 1, data: data ?? '', cliente: String(g(r, 'CLIENTES') ?? ''), nome: String(g(r, 'NOME') ?? ''), segmento: String(g(r, 'SEGMENTO') ?? ''),
      produto: String(g(r, 'PRODUTO') ?? ''), familia: String(g(r, 'FAMI PROD') ?? ''), un: String(g(r, 'UN MEDIDA') ?? ''),
      vol: num(g(r, 'VOL FAT DEV')), rob: num(g(r, 'ROB FAT DEV')), considera: String(g(r, 'CONSIDERA FATURAMENTO') ?? ''), transacao: String(g(r, 'TRANSACAO FATURAMENTO') ?? ''),
    })
  })
  return { linhas: out, total }
}

export const unidadeDoBI = (un: string): Unidade => { const u = norm(un); return u === 'TON' || u === 'T' ? 't' : u === 'KG' ? 'kg' : ['L', 'LT', 'LTS', 'LITRO'].includes(u) ? 'L' : 'un' }

// ---------- produtos ----------
export interface ProdutoBI {
  chave: string; texto: string; familia: string; un: string; linhasQtd: number
  destinoId: number | null // produto já cadastrado
  novo: { nome: string; embalagem: string; linha: Linha; unidade: Unidade } | null
  incluir: boolean
}
const palavras = (t: string) => ` ${t} `
const semPonto = (t: string) => t.replace(/(\d)\.(\d)/g, '$1$2')
const nums = (t: string) => (semPonto(t).match(/\d+/g) ?? [])
const tem = (bi: string, n: string) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(bi)

export function sugerirProduto(texto: string, familia: string, un: string, produtos: Produto[]): Pick<ProdutoBI, 'destinoId' | 'novo'> {
  const bi = norm(semPonto(texto))
  let melhor: Produto | null = null, pontos = -1
  for (const p of produtos.filter((x) => x.ativo)) {
    const n = norm(p.nome)
    if (!n || !palavras(bi).includes(palavras(n))) continue
    const ns = nums(p.embalagem ?? '')
    if (!ns.every((x) => tem(bi, x))) continue
    const s = n.length * 10 + ns.length
    if (s > pontos) { pontos = s; melhor = p }
  }
  if (melhor) return { destinoId: melhor.id!, novo: null }
  const f = norm(familia + ' ' + texto)
  const linha: Linha = /FORCE|MG PLUS|FERTILIZANTE/.test(f) ? 'TMF' : /MICROGEO|BIOESTA/.test(f) ? 'Microgeo' : /SEMENTE|ALLCROP/.test(f) ? 'Allcrop' : /TEXX|BLADE|FAZEN/.test(f) ? 'Linha Bio' : 'TMF'
  const emb = norm(texto).match(/(BAG|SC|SACO)\s*\d+\s*(KG)?/)
  const embalagem = emb ? emb[0].replace(/^SC /, 'Sc ').replace(/^BAG /, 'Bag ').replace(/^SACO /, 'Saco ').replace(/(\d)\s*$/, '$1 kg').replace(/ KG kg$/, ' kg').replace(/KG$/, ' kg').replace(/\s+/g, ' ') : ''
  return { destinoId: null, novo: { nome: titulo(familia || texto), embalagem, linha, unidade: unidadeDoBI(un) } }
}

const MINUSCULAS = new Set(['DE', 'DA', 'DO', 'E', 'DAS', 'DOS'])
const SUFIXOS = new Set(['LTDA', 'ME', 'EPP', 'SA', 'EIRELI', 'S', 'A'])
export function titulo(s: string): string {
  return s.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean).map((p, i) => (MINUSCULAS.has(p.toUpperCase()) && i > 0 ? p : (p.length <= 4 && !/[aeiouáéíóúâêôãõ]/.test(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))).join(' ')
}

export function listarProdutosBI(linhas: LinhaBI[], produtos: Produto[]): ProdutoBI[] {
  const mapa = new Map<string, ProdutoBI>()
  for (const l of linhas) {
    const k = norm(l.produto) + '|' + norm(l.un)
    const ex = mapa.get(k)
    if (ex) { ex.linhasQtd++; continue }
    mapa.set(k, { chave: k, texto: l.produto, familia: l.familia, un: l.un, linhasQtd: 1, ...sugerirProduto(l.produto, l.familia, l.un, produtos), incluir: true })
  }
  return [...mapa.values()]
}

// ---------- parceiros ----------
export interface DestinoParceiro { id: number | null; nome: string; canal: Canal; novo: boolean }
const primeira = (s: string) => norm(s).split(' ').filter((p) => !SUFIXOS.has(p))[0] ?? ''
export function casarParceiro(l: LinhaBI, parceiros: Parceiro[]): DestinoParceiro {
  const seg = norm(l.segmento)
  if (seg.includes('VENDA DIRETA')) {
    const vd = parceiros.find((p) => p.canal === 'Venda Direta')
    return vd ? { id: vd.id!, nome: vd.nome, canal: 'Venda Direta', novo: false } : { id: null, nome: 'Venda Direta', canal: 'Venda Direta', novo: true }
  }
  const chaves = [primeira(l.cliente), primeira(l.nome)].filter(Boolean)
  const achou = parceiros.find((p) => chaves.includes(primeira(p.nome)))
  if (achou) return { id: achou.id!, nome: achou.nome, canal: achou.canal, novo: false }
  const canal: Canal = seg.includes('COOPERATIVA') ? 'Cooperativa' : 'Revenda'
  const nome = titulo(norm(l.cliente).split(' ').filter((p) => !SUFIXOS.has(p)).join(' '))
  return { id: null, nome, canal, novo: true }
}

// ---------- prévia ----------
/** baixa = já lançada e a faturar (só marca como faturada); parcial = a nota cobre parte da venda lançada. */
export type Situacao = 'nova' | 'ja' | 'baixa' | 'parcial' | 'nao-considera' | 'devolucao' | 'sem-produto'
export interface LinhaPrevia { l: LinhaBI; parceiro: DestinoParceiro; produto: ProdutoBI | undefined; situacao: Situacao; valor: number; chave: string; venda?: Venda; quantidade?: number; suspeitas?: Venda[] }

const difDias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
/** Quantidade da nota na unidade da venda lançada (só t ↔ kg). */
function qtdNaUnidade(q: number, de: Unidade, para: Unidade): number | null {
  if (de === para) return q
  if (de === 't' && para === 'kg') return q * 1000
  if (de === 'kg' && para === 't') return q / 1000
  return null
}
const igual = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))
/** Quantos dias entre a baixa feita à mão e a nota ainda contam como a mesma venda. */
const JANELA_FATURADA = 31
/** O lançamento pode ter sido feito alguns dias depois da nota. */
const LANCOU_DEPOIS = 10

export function consideraFaturamento(l: LinhaBI): 'sim' | 'nao' | 'bioestacao' | 'indefinida' {
  const c = norm(l.considera)
  if (c === 'SIM') return 'sim'
  if (c === 'NAO') return 'nao'
  return norm(l.produto).includes('BIOESTACAO') ? 'bioestacao' : 'indefinida'
}

/**
 * Compara a planilha com o que já foi lançado, sem depender da data (a do BI é a da nota, a do app é a do lançamento).
 * Cada venda lançada só pode ser usada uma vez. `outras` = linhas em que o usuário disse "é outra venda".
 */
export function montarPrevia(linhas: LinhaBI[], produtosBI: ProdutoBI[], parceiros: Parceiro[], existentes: Venda[], incluirNaoConsidera: boolean, outras: ReadonlySet<number> = new Set()): LinhaPrevia[] {
  const novosPorNome = new Map<string, DestinoParceiro>()
  const previa: LinhaPrevia[] = linhas.map((l) => {
    let parceiro = casarParceiro(l, parceiros)
    if (parceiro.novo) { const k = parceiro.nome.toLowerCase(); parceiro = novosPorNome.get(k) ?? (novosPorNome.set(k, parceiro), parceiro) }
    const produto = produtosBI.find((p) => p.chave === norm(l.produto) + '|' + norm(l.un))
    const base = { l, parceiro, produto, valor: l.rob, chave: '' }
    if (!(l.vol > 0)) return { ...base, situacao: 'devolucao' as Situacao }
    if (!produto || !produto.incluir) return { ...base, situacao: 'sem-produto' as Situacao }
    const cf = consideraFaturamento(l)
    if ((cf === 'nao' || cf === 'indefinida') && !incluirNaoConsidera) return { ...base, situacao: 'nao-considera' as Situacao }
    return { ...base, situacao: 'nova' as Situacao }
  })

  const sobra = new Map<number, number>(existentes.map((v) => [v.id!, v.quantidade])) // quanto de cada venda ainda não foi casado
  const abertas = () => previa.filter((p) => p.situacao === 'nova' && p.parceiro.id !== null && p.produto!.destinoId !== null)
  const doMesmo = (p: LinhaPrevia) => existentes.filter((v) => v.parceiroId === p.parceiro.id && v.produtoId === p.produto!.destinoId && sobra.get(v.id!)! > 0)
  const qtd = (p: LinhaPrevia, v: Venda) => qtdNaUnidade(p.l.vol, unidadeDoBI(p.l.un), v.unidade)
  const cheia = (p: LinhaPrevia, v: Venda) => { const q = qtd(p, v); return q !== null && igual(q, v.quantidade) && igual(sobra.get(v.id!)!, v.quantidade) }
  const difPreco = (p: LinhaPrevia, v: Venda) => { const total = v.quantidade * v.precoDesconto; const q = qtd(p, v) ?? 0; return total > 0 ? Math.abs(p.l.rob - q * v.precoDesconto) / total : 1 }
  const usar = (p: LinhaPrevia, v: Venda, situacao: Situacao) => { const q = qtd(p, v)!; p.situacao = situacao; p.venda = v; p.quantidade = q; sobra.set(v.id!, sobra.get(v.id!)! - q) }
  const melhor = (p: LinhaPrevia, vs: Venda[], data: (v: Venda) => string) =>
    vs.sort((a, b) => Math.round(difPreco(p, a) * 200) - Math.round(difPreco(p, b) * 200) || Math.abs(difDias(data(a), p.l.data)) - Math.abs(difDias(data(b), p.l.data)))[0]

  // 1) Já conferida com esta mesma nota: importada antes, ou baixada por uma importação anterior.
  for (const p of abertas()) {
    const v = doMesmo(p).find((x) => cheia(p, x) && (x.dataNotaBI ?? (x.origem === 'importada' ? x.data : '')) === p.l.data && difPreco(p, x) < 0.005)
      ?? doMesmo(p).find((x) => cheia(p, x) && x.dataNotaBI === p.l.data)
      ?? doMesmo(p).find((x) => cheia(p, x) && x.data === p.l.data && x.faturado === 1 && difPreco(p, x) < 1e-6)
    if (v) usar(p, v, 'ja')
  }
  const livre = (v: Venda) => v.origem === 'manual' && !v.dataNotaBI
  const lancadaAntes = (p: LinhaPrevia, v: Venda) => difDias(v.data, p.l.data) >= -LANCOU_DEPOIS
  // 2) Lançada e a faturar, com a mesma quantidade: é só dar baixa.
  for (const p of abertas()) {
    if (outras.has(p.l.n)) continue
    const v = melhor(p, doMesmo(p).filter((x) => livre(x) && x.faturado === 0 && cheia(p, x) && lancadaAntes(p, x)), (x) => x.data)
    if (v) usar(p, v, 'baixa')
  }
  // 3) Lançada e já marcada como faturada à mão, perto da data da nota.
  for (const p of abertas()) {
    if (outras.has(p.l.n)) continue
    const fat = (x: Venda) => x.dataFaturamento ?? x.data
    const perto = (x: Venda) => Math.min(Math.abs(difDias(fat(x), p.l.data)), Math.abs(difDias(x.data, p.l.data))) <= JANELA_FATURADA
    const v = melhor(p, doMesmo(p).filter((x) => livre(x) && x.faturado === 1 && cheia(p, x) && lancadaAntes(p, x) && perto(x)), fat)
    if (v) usar(p, v, 'ja')
  }
  // 4) A nota cobre só uma parte da venda lançada: separa a parte faturada, sem mudar o total.
  for (const p of abertas()) {
    if (outras.has(p.l.n)) continue
    const v = melhor(p, doMesmo(p).filter((x) => { const q = qtd(p, x); return livre(x) && x.faturado === 0 && q !== null && q < sobra.get(x.id!)! + 1e-6 && lancadaAntes(p, x) }), (x) => x.data)
    if (v) usar(p, v, 'parcial')
  }
  // 5) Sobrou como nova, mas há venda do mesmo parceiro e produto esperando nota (quantidade diferente): pede conferência.
  for (const p of abertas()) {
    const s = doMesmo(p).filter((x) => livre(x) && x.faturado === 0 && lancadaAntes(p, x))
    if (s.length) p.suspeitas = s
  }
  return previa
}

export interface ResultadoImport { vendas: number; parceiros: number; produtos: number; baixas: number }
export async function aplicarBI(previa: LinhaPrevia[], produtosBI: ProdutoBI[]): Promise<ResultadoImport> {
  const novas = previa.filter((p) => p.situacao === 'nova')
  let nParc = 0, nProd = 0, nVendas = 0, nBaixas = 0
  await db.transaction('rw', db.parceiros, db.produtos, db.vendas, async () => {
    // Vendas já lançadas: marca como faturadas (e lembra a data da nota, para não casar de novo com outra).
    for (const x of previa) {
      if (!x.venda || !['ja', 'baixa', 'parcial'].includes(x.situacao)) continue
      const v = await db.vendas.get(x.venda.id!)
      if (!v) continue
      if (x.situacao === 'ja') { if (v.origem === 'manual' && !v.dataNotaBI) await db.vendas.update(v.id!, { dataNotaBI: x.l.data }); continue }
      const baixa = { faturado: 1 as const, dataFaturamento: x.l.data, dataNotaBI: x.l.data }
      if (igual(v.quantidade, x.quantidade!)) await db.vendas.update(v.id!, baixa)
      else {
        const { id: _id, ...copia } = v
        const parte = { ...copia, quantidade: x.quantidade! }, resto = { ...copia, quantidade: Math.round((v.quantidade - x.quantidade!) * 1e6) / 1e6 }
        await db.vendas.update(v.id!, { quantidade: resto.quantidade, chave: chaveVenda(resto) })
        await db.vendas.add({ ...parte, ...baixa, chave: chaveVenda(parte) })
      }
      nBaixas++
    }
    const idProd = new Map<string, number>()
    for (const p of produtosBI) {
      if (p.destinoId !== null) idProd.set(p.chave, p.destinoId)
      else if (p.novo && p.incluir && novas.some((x) => x.produto === p)) {
        idProd.set(p.chave, (await db.produtos.add({ ...p.novo, ativo: 1 })) as number); nProd++
      }
    }
    const idParc = new Map<string, number>()
    for (const x of novas) {
      let pid = x.parceiro.id
      if (pid === null) {
        const k = x.parceiro.nome.toLowerCase()
        if (!idParc.has(k)) { idParc.set(k, (await db.parceiros.add({ nome: x.parceiro.nome, canal: x.parceiro.canal, ativo: 1, budget: budgetVazio() })) as number); nParc++ }
        pid = idParc.get(k)!
      }
      const produtoId = idProd.get(x.produto!.chave)!
      const prod = (await db.produtos.get(produtoId))!
      const preco = x.l.rob / x.l.vol
      const reg: Venda = {
        data: x.l.data, parceiroId: pid, produtoId, linha: prod.linha, quantidade: x.l.vol, unidade: unidadeDoBI(x.l.un),
        precoNormal: preco, precoDesconto: preco, faturado: 1, dataFaturamento: x.l.data, obs: '', origem: 'importada', dataNotaBI: x.l.data,
        chave: chaveVenda({ data: x.l.data, parceiroId: pid, produtoId, quantidade: x.l.vol, precoDesconto: preco }), criadoEm: Date.now(),
      }
      await db.vendas.add(reg); nVendas++
    }
  })
  return { vendas: nVendas, parceiros: nParc, produtos: nProd, baixas: nBaixas }
}
export { LINHAS, nomeProduto }

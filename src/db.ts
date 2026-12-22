import Dexie, { type Table } from 'dexie'

export const LINHAS = ['TMF', 'Linha Bio', 'Allcrop', 'Microgeo'] as const
export type Linha = (typeof LINHAS)[number]
export const CANAIS = ['Revenda', 'Cooperativa', 'Venda Direta', 'À Prospectar'] as const
export type Canal = (typeof CANAIS)[number]
export type Unidade = 't' | 'kg' | 'L' | 'un'
export type FormaPag = 't' | 'kg' | 'L'

export interface Parceiro {
  id?: number
  nome: string
  canal: Canal
  ativo: 1 | 0
  budget: Record<Linha, number>
}
export interface Produto {
  id?: number
  nome: string
  embalagem: string // ex.: "Bag 1000 kg", "Saco 40 kg" (pode ficar vazio)
  linha: Linha
  unidade: Unidade
  ativo: 1 | 0
}
export interface Venda {
  id?: number
  data: string // AAAA-MM-DD (data do lançamento: define o mês do realizado)
  parceiroId: number
  produtoId: number
  linha: Linha
  quantidade: number
  unidade: Unidade
  precoNormal: number
  precoDesconto: number
  faturado: 1 | 0
  dataFaturamento: string | null
  obs: string
  origem: 'manual' | 'importada'
  chave: string // impressão digital p/ evitar duplicar na importação (etapa 4)
  pedido?: number // vendas com vários produtos: cada produto é um registro, todos com o mesmo número
  dataNotaBI?: string // data da nota no BI, quando a venda já foi conferida com a planilha
  criadoEm: number
}
export interface Faixa { pct: number; valor: number } // % da meta e R$ por unidade (t, kg ou L)
export interface Campanha {
  id?: number
  parceiroId: number
  nome: string
  linhas: Linha[] // vazio = todas as linhas
  inicio: string // AAAA-MM-DD
  fim: string
  meta: number // R$ faturado
  forma: FormaPag // pago por tonelada, kg ou litro
  faixas: [Faixa, Faixa, Faixa] // start, prêmio cheio, prêmio extra
  criadoEm: number
}
export interface BudgetMes { ano: number; mes: number; linha: Linha; valor: number }
export interface HistoricoMes { ano: number; mes: number; valor: number }
export interface Config { chave: string; valor: unknown }

// Fase 2: tabelas já criadas (vazias), sem telas nesta versão.
export interface Generico { id?: number; [campo: string]: unknown }

class VendasDB extends Dexie {
  parceiros!: Table<Parceiro, number>
  produtos!: Table<Produto, number>
  vendas!: Table<Venda, number>
  campanhas!: Table<Campanha, number>
  budgetMensal!: Table<BudgetMes, [number, number, string]>
  historico!: Table<HistoricoMes, [number, number]>
  config!: Table<Config, string>
  oportunidades!: Table<Generico, number>
  projetosMicrogeo!: Table<Generico, number>
  prospects!: Table<Generico, number>
  planoAcao!: Table<Generico, number>

  constructor() {
    super('vendas-allterra')
    // Versão 1 do banco. Mudanças futuras entram como this.version(2)... com
    // passos de migração, para atualizar o app sem apagar os dados do aparelho.
    this.version(1).stores({
      parceiros: '++id, nome, ativo',
      produtos: '++id, linha, ativo',
      vendas: '++id, data, parceiroId, produtoId, linha, faturado, chave',
      budgetMensal: '[ano+mes+linha]',
      historico: '[ano+mes]',
      config: 'chave',
      oportunidades: '++id',
      projetosMicrogeo: '++id',
      prospects: '++id',
      planoAcao: '++id',
    })
    // Versão 2: produto ganhou o campo "embalagem". Dados existentes são preservados.
    this.version(2).stores({}).upgrade((tx) =>
      tx.table('produtos').toCollection().modify((p: { nome: string; embalagem?: string }) => {
        if (p.embalagem !== undefined) return
        const i = p.nome.indexOf(' · ')
        if (i > 0) { p.embalagem = p.nome.slice(i + 3); p.nome = p.nome.slice(0, i) } else p.embalagem = ''
      }),
    )
    // Versão 3: campanhas dos parceiros.
    this.version(3).stores({ campanhas: '++id, parceiroId' })
  }
}
export const db = new VendasDB()

export const ANO = 2027

export function budgetVazio(): Record<Linha, number> {
  return { TMF: 0, 'Linha Bio': 0, Allcrop: 0, Microgeo: 0 }
}
export const totalBudget = (b: Record<Linha, number>) => LINHAS.reduce((s, l) => s + (b[l] || 0), 0)

// Produtos sugeridos (só nomes de produto; nenhum dado de parceiro, preço ou venda).
export const PRODUTOS_SUGERIDOS: Omit<Produto, 'id' | 'ativo'>[] = [
  { nome: 'Force MG', embalagem: 'Bag 1000 kg', linha: 'TMF', unidade: 't' },
  { nome: 'Force MG', embalagem: 'Saco 40 kg', linha: 'TMF', unidade: 't' },
  { nome: 'Force Café', embalagem: 'Bag 500 kg', linha: 'TMF', unidade: 't' },
  { nome: 'Force Café', embalagem: 'Bag 1000 kg', linha: 'TMF', unidade: 't' },
  { nome: 'Force Max', embalagem: '', linha: 'TMF', unidade: 't' },
  { nome: 'Texx', embalagem: '', linha: 'Linha Bio', unidade: 'kg' },
  { nome: 'Blade', embalagem: '', linha: 'Linha Bio', unidade: 'kg' },
  { nome: 'Fazen', embalagem: '', linha: 'Linha Bio', unidade: 'kg' },
  { nome: 'Allcrop Mix Brutos', embalagem: 'Sc 30 kg', linha: 'Allcrop', unidade: 'kg' },
  { nome: 'Microgeo', embalagem: '25 kg', linha: 'Microgeo', unidade: 'kg' },
  { nome: 'Microgeo Start', embalagem: '25 kg', linha: 'Microgeo', unidade: 'kg' },
  { nome: 'Bioestação', embalagem: '6.000 L', linha: 'Microgeo', unidade: 'un' },
]

export async function carregarProdutosSugeridos(): Promise<number> {
  const chave = (p: { nome: string; embalagem: string }) => (p.nome + '|' + p.embalagem).trim().toLowerCase()
  const existentes = new Set((await db.produtos.toArray()).map(chave))
  const novos = PRODUTOS_SUGERIDOS.filter((p) => !existentes.has(chave(p))).map((p) => ({ ...p, ativo: 1 as const }))
  await db.produtos.bulkAdd(novos)
  return novos.length
}

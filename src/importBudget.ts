import { db, LINHAS, CANAIS, ANO, budgetVazio, type Canal, type Linha, type BudgetMes, type HistoricoMes } from './db'
import { MESES } from './lib'

export interface ParceiroLido { nome: string; canal: Canal; budget: Record<Linha, number> }
export interface BudgetLido {
  parceiros: ParceiroLido[]
  mensal: BudgetMes[]
  historico: HistoricoMes[]
  avisos: string[]
}

const norm = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
const num = (v: unknown) => {
  if (typeof v === 'number') return v
  const n = Number(String(v ?? '').replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/** Lê a planilha de budget (abas "Parceiros" e "Budget mensal"). Roda no aparelho, sem internet. */
export async function lerPlanilhaBudget(arquivo: ArrayBuffer): Promise<BudgetLido> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(arquivo, { type: 'array' })
  const aba = (nome: string) => {
    const k = wb.SheetNames.find((n) => norm(n) === norm(nome))
    return k ? (XLSX.utils.sheet_to_json(wb.Sheets[k], { header: 1, raw: true, defval: null }) as unknown[][]) : null
  }
  const avisos: string[] = []
  const out: BudgetLido = { parceiros: [], mensal: [], historico: [], avisos }

  // ---- Parceiros ----
  const par = aba('Parceiros')
  if (!par) avisos.push('Não encontrei a aba "Parceiros".')
  else {
    const h = par.findIndex((r) => r.some((c) => norm(c) === 'parceiro'))
    if (h < 0) avisos.push('Não encontrei o cabeçalho "Parceiro" na aba "Parceiros".')
    else {
      const cab = par[h].map(norm)
      const col = (n: string) => cab.indexOf(n)
      const cNome = col('parceiro'), cCanal = col('canal'), cTot = col('budget')
      for (let i = h + 1; i < par.length; i++) {
        const r = par[i]
        const nome = typeof r[cNome] === 'string' ? String(r[cNome]).trim() : ''
        if (!nome || norm(nome) === 'total') { if (out.parceiros.length) break; else continue }
        const canal = CANAIS.find((c) => norm(c) === norm(r[cCanal]))
        if (!canal) avisos.push(`Canal não reconhecido em "${nome}": usei Revenda.`)
        const budget = budgetVazio()
        for (const l of LINHAS) { const c = col(norm(l)); if (c >= 0) budget[l] = num(r[c]) }
        const soma = LINHAS.reduce((s, l) => s + budget[l], 0)
        if (cTot >= 0 && num(r[cTot]) && Math.abs(num(r[cTot]) - soma) > 1) avisos.push(`"${nome}": budget total diferente da soma das linhas.`)
        out.parceiros.push({ nome, canal: canal ?? 'Revenda', budget })
      }
    }
  }

  // ---- Budget mensal e histórico ----
  const men = aba('Budget mensal')
  if (!men) avisos.push('Não encontrei a aba "Budget mensal".')
  else {
    const h = men.findIndex((r) => norm(r[0]) === 'mes' && r.some((c) => norm(c) === 'tmf'))
    if (h < 0) avisos.push('Não encontrei o cabeçalho da tabela mensal.')
    else {
      const cab = men[h].map(norm)
      const cL = Object.fromEntries(LINHAS.map((l) => [l, cab.indexOf(norm(l))])) as Record<Linha, number>
      const c25 = cab.indexOf('realizado 2025'), c26 = cab.indexOf('realizado 2026')
      for (let i = h + 1; i < men.length; i++) {
        const m = MESES.findIndex((n) => norm(n) === norm(men[i][0]))
        if (m < 0) { if (out.mensal.length) break; else continue }
        for (const l of LINHAS) if (cL[l] >= 0) out.mensal.push({ ano: ANO, mes: m + 1, linha: l, valor: num(men[i][cL[l]]) })
        if (c25 >= 0) out.historico.push({ ano: 2025, mes: m + 1, valor: num(men[i][c25]) })
        if (c26 >= 0) out.historico.push({ ano: 2026, mes: m + 1, valor: num(men[i][c26]) })
      }
    }
  }
  if (out.mensal.length) {
    for (const l of LINHAS) {
      const meses = out.mensal.filter((x) => x.linha === l).reduce((s, x) => s + x.valor, 0)
      const parc = out.parceiros.reduce((s, p) => s + p.budget[l], 0)
      if (Math.abs(meses - parc) > 1) avisos.push(`${l}: soma dos meses (${Math.round(meses)}) diferente da soma dos parceiros (${Math.round(parc)}).`)
    }
  }
  return out
}

/** Grava no banco do aparelho. Parceiros com o mesmo nome são atualizados; os demais ficam como estão. */
export async function aplicarBudget(l: BudgetLido): Promise<{ novos: number; atualizados: number }> {
  let novos = 0, atualizados = 0
  await db.transaction('rw', db.parceiros, db.budgetMensal, db.historico, db.config, async () => {
    const atuais = await db.parceiros.toArray()
    for (const p of l.parceiros) {
      const ex = atuais.find((a) => a.nome.trim().toLowerCase() === p.nome.toLowerCase())
      if (ex) { await db.parceiros.update(ex.id!, { canal: p.canal, budget: p.budget, ativo: 1 }); atualizados++ }
      else { await db.parceiros.add({ nome: p.nome, canal: p.canal, budget: p.budget, ativo: 1 }); novos++ }
    }
    if (l.mensal.length) await db.budgetMensal.bulkPut(l.mensal)
    if (l.historico.length) await db.historico.bulkPut(l.historico)
    await db.config.put({ chave: 'budgetCarregadoEm', valor: Date.now() })
  })
  return { novos, atualizados }
}

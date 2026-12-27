import { db, type Config } from './db'
import { APK, guardarBackup, NOME_PASTA_BACKUP } from './nativo'

export const PREFIXO = 'Backup Vendas Allterra '
const TABELAS = ['parceiros', 'produtos', 'vendas', 'budgetMensal', 'historico', 'campanhas', 'oportunidades', 'projetosMicrogeo', 'prospects', 'planoAcao'] as const
/** Chaves de configuração que só fazem sentido neste aparelho e não vão para o arquivo. */
const CONFIG_LOCAL = ['pastaBackup', 'meuWhatsApp', 'avisoResumo']

export interface Backup { app: 'vendas-allterra'; versao: 1; criadoEm: string; dados: Record<string, unknown[]>; config: Config[] }

export async function gerarBackup(): Promise<Backup> {
  const dados: Record<string, unknown[]> = {}
  for (const t of TABELAS) dados[t] = await db.table(t).toArray()
  const config = (await db.config.toArray()).filter((c) => !CONFIG_LOCAL.includes(c.chave))
  return { app: 'vendas-allterra', versao: 1, criadoEm: new Date().toISOString(), dados, config }
}

const pad = (n: number) => String(n).padStart(2, '0')
export function nomeArquivoBackup(d = new Date()) {
  return `${PREFIXO}${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}.json`
}
export const blobBackup = (b: Backup) => new Blob([JSON.stringify(b)], { type: 'application/json' })

export interface ResumoBackup { parceiros: number; produtos: number; vendas: number; campanhas: number; criadoEm: string }
export function resumoBackup(b: Backup): ResumoBackup {
  const n = (t: string) => b.dados[t]?.length ?? 0
  return { parceiros: n('parceiros'), produtos: n('produtos'), vendas: n('vendas'), campanhas: n('campanhas'), criadoEm: b.criadoEm }
}
export async function resumoAtual(): Promise<ResumoBackup> {
  const [parceiros, produtos, vendas, campanhas] = await Promise.all([db.parceiros.count(), db.produtos.count(), db.vendas.count(), db.campanhas.count()])
  return { parceiros, produtos, vendas, campanhas, criadoEm: new Date().toISOString() }
}

export function validarBackup(x: unknown): Backup {
  const b = x as Partial<Backup> | null
  if (!b || typeof b !== 'object' || b.app !== 'vendas-allterra') throw new Error('Este arquivo não é um backup do app de vendas.')
  if (b.versao !== 1) throw new Error('Este backup é de uma versão que este app não conhece.')
  if (!b.dados || typeof b.dados !== 'object') throw new Error('O backup está incompleto (sem dados).')
  for (const t of ['parceiros', 'produtos', 'vendas', 'budgetMensal'])
    if (!Array.isArray(b.dados[t])) throw new Error(`O backup está incompleto (falta "${t}").`)
  for (const v of b.dados.vendas as Record<string, unknown>[])
    if (typeof v.data !== 'string' || typeof v.quantidade !== 'number') throw new Error('O backup tem vendas com dados inválidos.')
  return { ...(b as Backup), config: Array.isArray(b.config) ? b.config : [] }
}

/** Troca TODOS os dados do aparelho pelos do backup (a pasta de backup deste aparelho é mantida). */
export async function restaurarBackup(b: Backup) {
  await db.transaction('rw', db.tables, async () => {
    for (const t of TABELAS) {
      await db.table(t).clear()
      const linhas = b.dados[t] ?? []
      if (linhas.length) await db.table(t).bulkAdd(linhas)
    }
    const locais = await db.config.where('chave').anyOf(CONFIG_LOCAL).toArray()
    await db.config.clear()
    await db.config.bulkPut([...b.config.filter((c) => !CONFIG_LOCAL.includes(c.chave)), ...locais])
  })
}

// ---------- agenda do backup automático ----------
export type Freq = 'diario' | 'semanal' | 'quinzenal'
export interface BackupCfg {
  ligado: boolean; freq: Freq; dia: number /* 0=dom … 6=sáb */; hora: string /* HH:MM */; manter: number
  ultimo: number | null; ancora: number | null; ultimoLocal?: string; ultimoModo?: 'pasta' | 'compartilhado' | 'baixado'
}
export const CFG_PADRAO: BackupCfg = { ligado: false, freq: 'semanal', dia: 5, hora: '20:00', manter: 7, ultimo: null, ancora: null }
export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
export const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

const naHora = (d: Date, hora: string) => { const [h, m] = hora.split(':').map(Number); const x = new Date(d); x.setHours(h || 0, m || 0, 0, 0); return x }
const somaDias = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }

/** Último horário marcado que já passou (ou é agora). */
export function ultimoHorario(c: BackupCfg, agora: Date): Date {
  let s = naHora(agora, c.hora)
  if (c.freq === 'diario') return s > agora ? somaDias(s, -1) : s
  s = somaDias(s, -((s.getDay() - c.dia + 7) % 7))
  if (s > agora) s = somaDias(s, -7)
  if (c.freq === 'quinzenal' && c.ancora) {
    const semanas = Math.round((s.getTime() - c.ancora) / (7 * 86400000))
    if (Math.abs(semanas) % 2 === 1) s = somaDias(s, -7)
  }
  return s
}
export function proximoHorario(c: BackupCfg, agora: Date): Date {
  const u = ultimoHorario(c, agora)
  return somaDias(u, c.freq === 'diario' ? 1 : c.freq === 'semanal' ? 7 : 14)
}
export const atrasado = (c: BackupCfg, agora: Date) => c.ligado && (c.ultimo ?? 0) < ultimoHorario(c, agora).getTime()

/** Ao ligar/salvar: ancora na próxima ocorrência semanal e conta o "último" como agora, para não disparar na hora. */
export function prepararCfg(c: BackupCfg, agora: Date): BackupCfg {
  const base = { ...c, ancora: null as number | null }
  const sem = { ...base, freq: 'semanal' as Freq }
  const prox = somaDias(ultimoHorario(sem, agora), 7)
  return { ...c, ancora: prox.getTime(), ultimo: c.ultimo ?? agora.getTime() }
}

export async function lerCfg(): Promise<BackupCfg> {
  const r = await db.config.get('backupAuto')
  return { ...CFG_PADRAO, ...((r?.valor as Partial<BackupCfg>) ?? {}) }
}
export const gravarCfg = (c: BackupCfg) => db.config.put({ chave: 'backupAuto', valor: c })

// ---------- pasta (File System Access) ----------
type Pasta = FileSystemDirectoryHandle & { queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>; requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState> }
export const temSeletorDePasta = () => typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
export async function lerPasta(): Promise<Pasta | null> {
  if (APK) return { name: NOME_PASTA_BACKUP } as Pasta // no aplicativo a pasta é fixa e não precisa de permissão
  return ((await db.config.get('pastaBackup'))?.valor as Pasta) ?? null
}
export async function escolherPasta(): Promise<Pasta> {
  const h = (await (window as unknown as { showDirectoryPicker: (o: object) => Promise<Pasta> }).showDirectoryPicker({ id: 'backup-vendas', mode: 'readwrite' }))
  await db.config.put({ chave: 'pastaBackup', valor: h })
  return h
}
export async function permissaoPasta(h: Pasta, pedir: boolean): Promise<boolean> {
  try {
    if (!h.queryPermission) return true
    if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true
    if (pedir && h.requestPermission) return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'
  } catch { /* sem permissão */ }
  return false
}
export async function gravarNaPasta(h: Pasta, nome: string, blob: Blob, manter: number): Promise<void> {
  if (APK) return guardarBackup(blob, nome, PREFIXO, manter)
  const arq = await h.getFileHandle(nome, { create: true })
  const w = await arq.createWritable(); await w.write(blob); await w.close()
  const nomes: string[] = []
  for await (const [n, e] of (h as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries())
    if (e.kind === 'file' && n.startsWith(PREFIXO) && n.endsWith('.json')) nomes.push(n)
  nomes.sort().reverse()
  for (const antigo of nomes.slice(Math.max(1, manter))) await h.removeEntry(antigo)
}

export const fmtQuando = (ts: number) => {
  const d = new Date(ts)
  return `${DIAS_LONGOS[d.getDay()][0].toUpperCase()}${DIAS_LONGOS[d.getDay()].slice(1)}${d.getDay() === 0 || d.getDay() === 6 ? '' : '-feira'}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}, às ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Resumo curto da proteção dos dados, para o topo do Início e o menu Mais. */
export async function situacaoBackup(agora = new Date()): Promise<{ ok: boolean; curto: string; cfg: BackupCfg }> {
  const cfg = await lerCfg()
  if (!cfg.ultimo || !cfg.ultimoModo) return { ok: false, curto: 'Sem backup', cfg }
  const d = new Date(cfg.ultimo), dia = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 86400000
  const dias = dia(agora) - dia(d)
  const hora = `${d.getHours()}h${d.getMinutes() ? pad(d.getMinutes()) : ''}`
  const curto = dias <= 0 ? `Backup hoje, ${hora}` : dias === 1 ? `Backup ontem, ${hora}` : `Backup há ${dias} dias`
  return { ok: cfg.ligado ? !atrasado(cfg, agora) : dias <= 7, curto, cfg }
}

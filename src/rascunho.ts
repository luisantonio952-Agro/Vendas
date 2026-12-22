import type { Unidade } from './db'
/** Dados que outra tela deixa prontos para o próximo lançamento (desfazer, repetir, lançar para um parceiro). */
export interface Rascunho { data?: string; parceiroId?: number; produtoId?: number; quantidade?: number; unidade?: Unidade; precoNormal?: number; precoDesconto?: number; faturado?: boolean; dataFaturamento?: string | null; obs?: string }
let guardado: Rascunho | null = null
export const guardarRascunho = (r: Rascunho) => { guardado = r }
export const pegarRascunho = (): Rascunho | null => { const r = guardado; guardado = null; return r }

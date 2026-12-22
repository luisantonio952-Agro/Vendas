import type { Campanha } from './db'
import { calcCampanha, FORMA_UN, nomeFaixa, pctMeta } from './campanha'
import { fmtData, fmtQtd } from './lib'
import { lavouraSVG } from './lavoura'

type Calc = ReturnType<typeof calcCampanha>
const W = 1080, M = 72
/** Conversa: 4:5. Status: tela inteira do celular, com folga em cima e embaixo, onde o WhatsApp põe o nome e a resposta. */
export type FormatoCard = 'conversa' | 'status'
const MEDIDAS = { conversa: { H: 1350, RODAPE: 152, dy: 0, lavoura: 560, base: 62 }, status: { H: 1920, RODAPE: 330, dy: 170, lavoura: 800, base: 240 } }

const imagem = (svg: string) => new Promise<HTMLImageElement>((res, rej) => {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), im = new Image()
  im.onload = () => { URL.revokeObjectURL(url); res(im) }
  im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Não consegui desenhar o card.')) }
  im.src = url
})

/** Card em imagem para o WhatsApp: só percentuais e quantidade (t, kg ou L). Nenhum valor em R$. */
export async function cardCampanha(c: Campanha, nomeParceiro: string, r: Calc, mostrarNome = true, formato: FormatoCard = 'conversa'): Promise<Blob> {
  const { H, RODAPE, dy, lavoura: alturaLav, base } = MEDIDAS[formato]
  await Promise.all([400, 600, 760].map((w) => document.fonts.load(`${w} 40px Archivo`)))
  const f = r.faturado, un = FORMA_UN[c.forma], pct = pctMeta(f.pct), prox = c.faixas[f.faixa + 1]
  const lav = await imagem(lavouraSVG(W, alturaLav, f.pct, null))
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  /** Escreve e, se passar da largura máxima, diminui a letra até caber. Devolve a largura usada. */
  const txt = (t: string, x: number, y: number, o: { size: number; w?: number; cor?: string; al?: CanvasTextAlign; larg?: FontStretch; esp?: number; max?: number }) => {
    let size = o.size
    const armar = () => { g.font = `${o.w ?? 400} ${size}px Archivo, Roboto, sans-serif`; g.fontStretch = (o.larg ?? 'normal') as CanvasFontStretch; g.letterSpacing = `${(o.esp ?? 0) * size}px` }
    armar()
    while (o.max && size > 20 && g.measureText(t).width > o.max) { size -= 2; armar() }
    g.fillStyle = o.cor ?? '#fff'; g.textAlign = o.al ?? 'left'; g.fillText(t, x, y)
    return g.measureText(t).width
  }
  const ceu = g.createLinearGradient(0, 0, 0, H * 0.6); ceu.addColorStop(0, '#12342D'); ceu.addColorStop(1, '#245D50')
  g.fillStyle = ceu; g.fillRect(0, 0, W, H)
  g.drawImage(lav, 0, H - RODAPE - alturaLav, W, alturaLav)

  txt('Allterra', M, 116 + dy, { size: 50, w: 760, larg: 'expanded' })
  txt(c.nome.trim() || 'Campanha', W - M, 112 + dy, { size: 35, al: 'right', max: 600 })
  txt(f.faixa < 0 ? 'Campanha em andamento' : `${nomeFaixa(f.faixa)} atingido!`, M, 262 + dy, { size: 84, w: 760, larg: 'semi-condensed', esp: -0.015, cor: '#F4C64E', max: W - 2 * M })
  if (mostrarNome) txt(nomeParceiro, M, 338 + dy, { size: 44, w: 600, max: W - 2 * M })
  const larg = txt(`${pct}%`, M - 8, 612 + dy, { size: 290, w: 760, larg: 'condensed', esp: -0.03 })
  const xq = M + larg + 36
  txt('da meta faturada', xq, 556 + dy, { size: 40, w: 660, max: W - M - xq })
  txt(`${fmtQtd(Math.round(f.qtd * 10) / 10)} ${un} até agora`, xq, 610 + dy, { size: 40, max: W - M - xq })

  g.fillStyle = '#F4C64E'; g.fillRect(0, H - RODAPE, W, RODAPE)
  const lp = txt(`Prazo: ${fmtData(c.fim)}`, W - M, H - base, { size: 34, cor: '#163C35', al: 'right' })
  const falta = prox ? Math.max(1, Math.ceil(prox.pct - pct)) : 0
  txt(prox ? `${falta === 1 ? 'Falta' : 'Faltam'} ${falta}% para o ${nomeFaixa(f.faixa + 1).toLowerCase()}` : 'Última faixa atingida', M, H - base, { size: 41, w: 700, cor: '#163C35', max: W - 2 * M - lp - 30 })

  // toBlob espera o aparelho ficar ocioso e chegou a levar 16 s no Android 17; toDataURL sai na hora.
  const b64 = cv.toDataURL('image/png').split(',')[1]
  if (!b64) throw new Error('Não consegui gerar a imagem.')
  return new Blob([Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))], { type: 'image/png' })
}
type FontStretch = 'condensed' | 'semi-condensed' | 'normal' | 'expanded'

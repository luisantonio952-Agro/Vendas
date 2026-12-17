import type { Campanha } from './db'
import { calcCampanha, FORMA_UN, nomeFaixa } from './campanha'
import { fmtData, fmtInt, fmtQtd } from './lib'

type Calc = ReturnType<typeof calcCampanha>
const W = 1080, H = 1350

/** Card em imagem para o WhatsApp: só percentuais e quantidade (t, kg ou L). Nenhum valor em R$. */
export async function cardCampanha(c: Campanha, nomeParceiro: string, r: Calc, mostrarNome = true): Promise<Blob> {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  const F = 'Inter, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
  const txt = (t: string, x: number, y: number, o: { size?: number; w?: number | string; cor?: string; al?: CanvasTextAlign; esp?: number; op?: number } = {}) => {
    g.save(); g.font = `${o.w ?? 400} ${o.size ?? 32}px ${F}`; g.fillStyle = o.cor ?? '#fff'; g.textAlign = o.al ?? 'left'; g.globalAlpha = o.op ?? 1
    ;(g as unknown as { letterSpacing: string }).letterSpacing = `${o.esp ?? 0}px`; g.fillText(t, x, y); g.restore()
  }
  const rr = (x: number, y: number, w: number, h: number, rad: number, fill: string, stroke?: string) => {
    g.beginPath(); g.roundRect(x, y, w, h, rad); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 3; g.stroke() }
  }
  const f = r.faturado, un = FORMA_UN[c.forma]
  g.fillStyle = '#163C35'; g.fillRect(0, 0, W, H)
  g.fillStyle = '#1B4A41'; g.fillRect(0, 0, W, 6)

  txt('ALLTERRA', 70, 120, { size: 46, w: 800, esp: 10 })
  txt('Vendas 2027', 70, 160, { size: 26, op: 0.8 })
  txt('Campanha', W - 70, 112, { size: 28, al: 'right', op: 0.85 })
  if (mostrarNome) txt(nomeParceiro, W - 70, 156, { size: 34, w: 700, al: 'right' })

  const titulo = f.faixa < 0 ? 'Campanha em andamento' : `${nomeFaixa(f.faixa)} atingido!`
  txt(titulo, 70, 300, { size: 66, w: 800 })
  txt(`${c.nome.trim() ? c.nome.trim() + ' · ' : ''}${fmtData(c.inicio)} a ${fmtData(c.fim)}`, 70, 352, { size: 30, op: 0.8 })

  txt(`${fmtInt(f.pct)}%`, 70, 590, { size: 230, w: 800 })
  txt('da meta faturada', 74, 650, { size: 36, op: 0.88 })

  // escala com as faixas
  const x0 = 70, larg = W - 140, y0 = 730, topo = Math.max(c.faixas[2].pct * 1.1, 100)
  const px = (p: number) => x0 + Math.min(1, p / topo) * larg
  rr(x0, y0, larg, 34, 17, 'rgba(255,255,255,0.18)')
  if (f.pct > 0) rr(x0, y0, Math.max(34, px(f.pct) - x0), 34, 17, '#8FC5A8')
  c.faixas.forEach((fx, i) => {
    g.fillStyle = '#fff'; g.fillRect(px(fx.pct) - 2, y0 - 10, 5, 54)
    const al: CanvasTextAlign = i === 0 ? 'right' : i === 1 ? 'left' : 'center'
    txt(`${fx.pct}%`, px(fx.pct) + (i === 0 ? -8 : i === 1 ? 8 : 0), y0 + 84, { size: 26, w: 700, al })
  })

  if (f.faixa >= 0) { rr(70, 905, 360, 72, 20, '#E9C46A'); txt(nomeFaixa(f.faixa), 250, 953, { size: 38, w: 800, cor: '#163C35', al: 'center' }) }

  rr(70, 1010, 940, 190, 24, 'rgba(255,255,255,0.10)')
  txt('FATURADO', 98, 1058, { size: 24, w: 700, op: 0.8, esp: 1 })
  txt(`${fmtInt(f.pct)}% da meta`, 98, 1130, { size: 60, w: 800 })
  txt(f.qtd > 0 ? `${fmtQtd(Math.round(f.qtd * 10) / 10)} ${un}` : `0 ${un}`, 98, 1180, { size: 40, op: 0.92 })

  const prox = f.faixa < 2 ? c.faixas[f.faixa + 1] : null
  const falta = prox ? Math.max(0, Math.round(prox.pct - f.pct)) : 0
  txt(prox ? `Falta ${falta}% da meta para o ${nomeFaixa(f.faixa + 1).toLowerCase()}` : 'Meta máxima da campanha atingida', 70, 1262, { size: 34, w: 700 })
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(70, 1292, W - 140, 2)
  txt(`Prazo: ${fmtData(c.fim)}`, 70, 1328, { size: 26, op: 0.8 })
  txt('Allterra', W - 70, 1328, { size: 26, al: 'right', op: 0.8 })

  return await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Não consegui gerar a imagem.'))), 'image/png'))
}

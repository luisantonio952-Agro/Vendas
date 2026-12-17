import { useState } from 'preact/hooks'
import { db, ANO, LINHAS, type Linha } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Seg } from '../ui'
import { MESES_CURTOS, fmtBRL, fmtMil, parseNum } from '../lib'

const campoMil = (v: number) => (v ? String(Math.round(v / 100) / 10).replace('.', ',') : '0')

function Celula({ valor, salvar }: { valor: number; salvar: (v: number) => void }) {
  return (
    <input key={valor} inputMode="decimal" defaultValue={campoMil(valor)} aria-label="valor em R$ mil"
      onFocus={(e) => (e.target as HTMLInputElement).select()}
      onBlur={(e) => {
        const n = parseNum((e.target as HTMLInputElement).value)
        const novo = Number.isFinite(n) ? Math.round(n * 1000) : valor
        if (novo !== valor) salvar(novo); else (e.target as HTMLInputElement).value = campoMil(valor)
      }} />
  )
}

export function BudgetMensal() {
  const [aba, setAba] = useState<'budget' | 'historico'>('budget')
  const dados = useLive(async () => ({
    mensal: await db.budgetMensal.toArray(),
    hist: await db.historico.toArray(),
    parceiros: await db.parceiros.where('ativo').equals(1).toArray(),
  }), [])
  if (!dados) return <><Cabecalho titulo="Budget mensal" voltarPara="mais" /><div class="main"><div class="vazio">Carregando…</div></div></>
  const val = (mes: number, l: Linha) => dados.mensal.find((x) => x.ano === ANO && x.mes === mes && x.linha === l)?.valor ?? 0
  const hv = (ano: number, mes: number) => dados.hist.find((x) => x.ano === ano && x.mes === mes)?.valor ?? 0
  const somaL = (l: Linha) => MESES_CURTOS.reduce((s, _, i) => s + val(i + 1, l), 0)
  const totalMes = (m: number) => LINHAS.reduce((s, l) => s + val(m, l), 0)
  const totalGeral = LINHAS.reduce((s, l) => s + somaL(l), 0)
  const parcL = (l: Linha) => dados.parceiros.reduce((s, p) => s + p.budget[l], 0)
  const difs = LINHAS.map((l) => ({ l, meses: somaL(l), parc: parcL(l) })).filter((x) => x.meses !== x.parc)
  const temAlgo = dados.mensal.length > 0 || dados.parceiros.length > 0

  return (
    <>
      <Cabecalho titulo="Budget mensal" voltarPara="mais" direita={<span class="d">R$ mil</span>} />
      <div class="main">
        {!temAlgo && <div class="aviso">Ainda não há budget neste aparelho. <button class="lnk" style="margin-top:4px" onClick={() => ir('mais/importar-budget')}>Carregar planilha de budget</button></div>}
        {temAlgo && (difs.length === 0
          ? <div class="okb"><b>✓ A soma bate</b><br />Meses e parceiros: {fmtBRL(totalGeral)}</div>
          : <div class="aviso"><b>⚠ A soma não bate</b>{difs.map((x) => <div key={x.l}>{x.l}: meses {fmtBRL(x.meses)} · parceiros {fmtBRL(x.parc)} <b>({x.meses > x.parc ? '+' : '−'}{fmtBRL(Math.abs(x.meses - x.parc))})</b></div>)}</div>)}
        <div style="margin:12px 0 10px"><Seg opcoes={[['budget', 'Budget 2027'], ['historico', 'Histórico 2025/26']]} valor={aba} onChange={setAba} /></div>

        {aba === 'budget' ? (
          <table class="tb">
            <thead><tr><th>Mês</th><th>TMF</th><th>Bio</th><th>Allcr.</th><th>Mgeo</th><th>Total</th></tr></thead>
            <tbody>
              {MESES_CURTOS.map((m, i) => (
                <tr key={m}>
                  <td>{m}</td>
                  {LINHAS.map((l) => <td key={l}><Celula valor={val(i + 1, l)} salvar={(v) => db.budgetMensal.put({ ano: ANO, mes: i + 1, linha: l, valor: v })} /></td>)}
                  <td style="padding-right:6px">{fmtMil(totalMes(i + 1))}</td>
                </tr>
              ))}
              <tr class="t"><td>Total</td>{LINHAS.map((l) => <td key={l} class={somaL(l) !== parcL(l) ? 'bad' : ''}>{fmtMil(somaL(l))}</td>)}<td style="padding-right:6px">{fmtMil(totalGeral)}</td></tr>
            </tbody>
          </table>
        ) : (
          <table class="tb">
            <thead><tr><th>Mês</th><th>2025</th><th>2026</th></tr></thead>
            <tbody>
              {MESES_CURTOS.map((m, i) => (
                <tr key={m}><td>{m}</td>
                  {[2025, 2026].map((a) => <td key={a}><Celula valor={hv(a, i + 1)} salvar={(v) => db.historico.put({ ano: a, mes: i + 1, valor: v })} /></td>)}
                </tr>
              ))}
              <tr class="t"><td>Total</td>{[2025, 2026].map((a) => <td key={a}>{fmtMil(MESES_CURTOS.reduce((s, _, i) => s + hv(a, i + 1), 0))}</td>)}</tr>
            </tbody>
          </table>
        )}
        <div style="font-size:12.5px;color:#6b6460;margin-top:8px;line-height:1.4">Toque num valor para editar (em R$ mil). {aba === 'historico' ? 'O histórico serve só de comparação no gráfico.' : 'A linha Total fica marrom quando a soma dos meses não bate com a dos parceiros.'}</div>
      </div>
    </>
  )
}

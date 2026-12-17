import { useState } from 'preact/hooks'
import { db, ANO } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Seg } from '../ui'
import { CardCampanhas } from './Campanhas'
import { calcularPainel, type ItemBarra, type Painel } from '../painel'
import { MESES, MESES_CURTOS, fmtBRL, fmtData, fmtInt, fmtPct, hoje } from '../lib'

function Grafico({ p }: { p: Painel }) {
  const W = 330, H = 190, L = 36, T = 10, R = 12, B = 24
  const pw = W - L - R, ph = H - T - B
  const todos = [...p.series.budget, ...p.series.h2025, ...p.series.h2026, ...(p.series.real.filter((v) => v !== null) as number[])]
  const max = Math.max(1, ...todos) / 1000
  const passo = [50, 100, 200, 250, 500, 1000, 2000].find((s) => max / s <= 4.5) ?? 5000
  const topo = Math.ceil(max / passo) * passo
  const x = (i: number) => L + (pw * i) / 11
  const y = (v: number) => T + ph * (1 - v / 1000 / topo)
  const linha = (vals: (number | null)[]) => vals.map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(' ')
  const grade = []
  for (let v = 0; v <= topo; v += passo) grade.push(v)
  const ultimo = p.mesRef - 1
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Gráfico mês a mês: budget 2027, realizado 2027, 2026 e 2025" font-family="inherit" font-size="9.5">
      {grade.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v * 1000)} y2={y(v * 1000)} stroke="#e6dfd7" />
          <text x={L - 5} y={y(v * 1000) + 3} text-anchor="end" fill="#8a817b">{fmtInt(v)}</text>
        </g>
      ))}
      {MESES_CURTOS.map((m, i) => <text key={m} x={x(i)} y={H - 8} text-anchor="middle" fill="#8a817b">{m[0]}</text>)}
      <rect x={x(ultimo) - 6} y={T} width="12" height={ph} fill="#245D50" opacity=".07" />
      <polyline data-serie="2025" points={linha(p.series.h2025)} fill="none" stroke="#BFAE9F" stroke-width="1.8" stroke-linejoin="round" />
      <polyline data-serie="2026" points={linha(p.series.h2026)} fill="none" stroke="#512F2E" stroke-width="1.8" stroke-linejoin="round" />
      <polyline data-serie="budget" points={linha(p.series.budget)} fill="none" stroke="#245D50" stroke-width="2.2" stroke-dasharray="5 4" stroke-linejoin="round" />
      <polyline data-serie="real" points={linha(p.series.real)} fill="none" stroke="#6B977F" stroke-width="3.2" stroke-linejoin="round" />
      {p.series.real[ultimo] !== null && <circle cx={x(ultimo)} cy={y(p.series.real[ultimo] as number)} r="4.5" fill="#6B977F" stroke="#fff" stroke-width="2" />}
    </svg>
  )
}

function Barras({ itens, vazio }: { itens: ItemBarra[]; vazio: string }) {
  if (itens.length === 0) return <div class="nota" style="margin-top:8px">{vazio}</div>
  return (
    <>
      {itens.map((i) => (
        <div key={i.nome}>
          <div class="lb"><b>{i.nome}</b><span>{fmtBRL(i.realizado)} / {fmtBRL(i.budget)} · <b>{i.budget > 0 ? fmtPct(i.pct) : '—'}</b></span></div>
          <div class="hb"><div style={{ width: Math.min(100, i.pct) + '%', background: i.abaixo ? '#BFAE9F' : '#245D50' }} /></div>
        </div>
      ))}
    </>
  )
}

export function PainelTela() {
  const dados = useLive(async () => {
    const [vendas, budgetMensal, historico, parceiros] = await Promise.all([db.vendas.toArray(), db.budgetMensal.toArray(), db.historico.toArray(), db.parceiros.toArray()])
    return { vendas, budgetMensal, historico, parceiros }
  }, [])
  const [visao, setVisao] = useState<'linha' | 'parceiro'>('linha')
  const [todosAlertas, setTodosAlertas] = useState(false)

  if (!dados) return <><Cabecalho titulo={`Painel ${ANO}`} /><div class="main"><div class="vazio">Carregando…</div></div></>
  const p = calcularPainel({ ...dados, nomes: new Map(), hoje: hoje() })
  const refCurta = fmtData(p.ref).slice(0, 5)

  if (p.semBudget && dados.vendas.length === 0) {
    return (
      <>
        <Cabecalho titulo={`Painel ${ANO}`} />
        <div class="main"><div class="vazio"><b>O painel começa aqui</b>Carregue o budget e lance a primeira venda para ver o acompanhamento.
          <button class="btn" onClick={() => ir('mais/importar-budget')}>Carregar planilha de budget</button></div></div>
      </>
    )
  }

  const marca = p.budgetAno > 0 ? Math.min(100, (p.budgetAcumulado / p.budgetAno) * 100) : 0
  const marcaMes = p.diasNoMes > 0 ? (p.diaRef / p.diasNoMes) * 100 : 0
  const alertas = todosAlertas ? p.alertas : p.alertas.slice(0, 4)

  return (
    <>
      <Cabecalho titulo={`Painel ${ANO}`} direita={<span class="d">{p.preInicio ? 'início do ano' : 'até ' + refCurta}</span>} />
      <div class="main">
        {p.semBudget && <div class="aviso">Ainda não há budget neste aparelho. <button class="lnk" style="margin-top:4px" onClick={() => ir('mais/importar-budget')}>Carregar planilha de budget</button></div>}

        <div class="card" style="margin-top:0">
          <div style="display:flex;justify-content:space-between;align-items:center"><span class="k">Resumo do ano</span><span class="pct">{fmtPct(p.pctAno)}</span></div>
          <div class="big">{fmtBRL(p.realizadoAno)}</div>
          <div style="font-size:13px;color:#6b6460">realizado de {fmtBRL(p.budgetAno)} de budget</div>
          <div class="bar"><div style={{ width: Math.min(100, p.pctAno) + '%' }} />{!p.preInicio && <span class="mk" style={{ left: marca + '%' }} />}</div>
          {!p.preInicio && <div style="font-size:11.5px;color:#512F2E">| = budget acumulado até {MESES[p.mesRef - 1].slice(0, 3).toLowerCase()}.: {fmtBRL(p.budgetAcumulado)}</div>}
          <div class="ln" style="margin-top:6px"><span>Saldo do ano</span><b>{fmtBRL(p.saldoAno)}</b></div>
          <div class="ln"><span>Projeção p/ dezembro</span><b>{p.projecao === null ? '—' : `${fmtBRL(p.projecao)} (${fmtInt(p.projecaoPct ?? 0)}%)`}</b></div>
          <div class="nota">Projeção: o que já vendeu mais o restante do budget, no mesmo ritmo que você está tendo em relação ao esperado até hoje.</div>
        </div>

        <div class="grid2">
          <div class="mini"><div class="k">Faturado</div><div class="v">{fmtBRL(p.faturado)}</div><div class="s">{p.realizadoAno > 0 ? fmtInt((p.faturado / p.realizadoAno) * 100) : 0}% do realizado</div></div>
          <div class="mini"><div class="k">A faturar</div><div class="v" style="color:#512F2E">{fmtBRL(p.aFaturar)}</div><div class="s">{p.nAFaturar} {p.nAFaturar === 1 ? 'venda' : 'vendas'}</div></div>
          <div class="mini" style="grid-column:span 2"><div class="k">Desconto concedido no ano</div><div class="v">{fmtBRL(p.descontoAno)} <span style="font-size:13px;color:#6b6460;font-weight:500">· {fmtPct(p.descontoPct)} em média</span></div></div>
        </div>

        <CardCampanhas />

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center"><span class="k">Mês atual · {MESES[p.mesRef - 1]}</span><span class="pct b">{fmtPct(p.pctMes)}</span></div>
          <div class="ln" style="margin-top:6px"><span>Budget do mês</span><b>{fmtBRL(p.budgetMes)}</b></div>
          <div class="ln"><span>Realizado</span><b>{fmtBRL(p.realizadoMes)}</b></div>
          <div class="bar"><div style={{ width: Math.min(100, p.pctMes) + '%' }} />{!p.preInicio && <span class="mk" style={{ left: marcaMes + '%' }} />}</div>
          <div class="ln"><span>Falta no mês</span><b style="color:#512F2E">{fmtBRL(p.faltaMes)}</b></div>
          {!p.preInicio && <div class="nota">{p.diasRestantes} {p.diasRestantes === 1 ? 'dia restante' : 'dias restantes'}{p.faltaMes > 0 && p.diasRestantes > 0 ? ` · ${fmtBRL(p.porDiaParaFechar)}/dia para fechar` : ''}</div>}
        </div>

        <div class="card">
          <div class="k" style="margin-bottom:4px">Mês a mês (R$ mil)</div>
          <Grafico p={p} />
          <div class="leg"><span><i style="background:#6B977F;height:4px" />Realizado {ANO}</span><span><i style="background:repeating-linear-gradient(90deg,#245D50 0 5px,transparent 5px 8px)" />Budget {ANO}</span><span><i style="background:#512F2E" />2026</span><span><i style="background:#BFAE9F" />2025</span></div>
          <button class="lnk" style="text-align:left;margin-top:6px;font-size:13px" onClick={() => ir('mais/budget')}>Editar histórico 2025/26 e budget</button>
        </div>

        <div style="margin:12px 0 0"><Seg opcoes={[['linha', 'Por linha'], ['parceiro', 'Por parceiro']]} valor={visao} onChange={setVisao} /></div>
        <div class="card" style="padding-top:6px">
          {visao === 'linha' ? <Barras itens={p.porLinha} vazio="Sem budget por linha." /> : <Barras itens={p.porParceiro} vazio="Nenhum parceiro com budget ou vendas." />}
          <div class="nota" style="margin-top:8px">Barra clara = abaixo do ritmo esperado.</div>
        </div>

        <div class="card" style="padding-top:9px">
          <div class="k" style="margin-bottom:2px">Alertas</div>
          {p.alertas.length === 0 && <div class="nota" style="font-size:13px;margin-top:6px">Tudo certo por enquanto: nada abaixo do ritmo e nenhuma venda antiga sem faturar.</div>}
          {alertas.map((a, i) => (
            <div class="al" key={i}>
              <span class="ic">{a.tipo === 'faturar' ? '⏱' : '!'}</span>
              <span><b>{a.texto.forte}</b>{a.texto.resto}{a.irPara && <> <button class="lnk" style="display:inline;width:auto;margin:0;font-size:13px" onClick={() => ir(a.irPara!)}>Ver</button></>}</span>
            </div>
          ))}
          {p.alertas.length > 4 && <button class="lnk" onClick={() => setTodosAlertas(!todosAlertas)}>{todosAlertas ? 'Mostrar menos' : `Ver todos (${p.alertas.length})`}</button>}
        </div>
      </div>
    </>
  )
}

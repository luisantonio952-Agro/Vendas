import { useMemo, useState } from 'preact/hooks'
import { db, ANO } from '../db'
import { ir, useLive } from '../hooks'
import { Atalho, Barra, Seg, useCorDoTopo } from '../ui'
import { Icone, type NomeIcone } from '../icones'
import { Lavoura } from '../LavouraTela'
import { calcularPainel, type Alerta, type ItemBarra, type Painel } from '../painel'
import { MESES, MESES_CURTOS, difDias, fmtCurto, fmtDiaMes, fmtInt, fmtPct, hoje, partesValor } from '../lib'
import { situacaoBackup } from '../backup'
import { AvisoResumo } from './Resumo'

/** Colunas do ano: budget ao fundo, vendido na frente e um traço para 2026. Tocar no mês mostra os valores. */
function Grafico({ p }: { p: Painel }) {
  const [mes, setMes] = useState(p.mesRef)
  const W = 326, H = 190, E = 36, base = H - 24, passoX = (W - E) / 12
  const max = Math.max(1000, ...p.series.budget, ...p.series.h2026, ...p.series.real.map((v) => v ?? 0))
  const passo = [500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 250000, 500000, 1e6, 2e6].find((s) => max / s <= 3.2) ?? 5e6
  const h = (v: number) => (v / (max * 1.04)) * (base - 10)
  const coluna = (x: number, larg: number, v: number, cor: string, serie: string) => {
    const a = Math.max(0, h(v)), r = Math.min(4, a)
    return a > 0 && <path data-serie={serie} d={`M${x} ${base}v${-(a - r)}q0 ${-r} ${r} ${-r}h${larg - 2 * r}q${r} 0 ${r} ${r}v${a - r}z`} fill={cor} />
  }
  const m = mes - 1, real = p.series.real[m]
  return (
    <>
      <svg class="graf" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Vendido, budget e 2026, mês a mês. Toque em um mês para ver os valores.`}>
        {Array.from({ length: Math.floor(max / passo) + 1 }, (_, i) => i * passo).map((v) => (
          <g key={v}><line x1={E} x2={W} y1={base - h(v)} y2={base - h(v)} stroke="var(--grid)" /><text x={E - 5} y={base - h(v) + 4} text-anchor="end">{fmtInt(v / 1000)}</text></g>
        ))}
        {MESES.map((nome, i) => {
          const x = E + i * passoX, lg = passoX - 5
          return (
            <g key={nome} role="button" tabIndex={0} aria-label={nome} style="cursor:pointer;outline-offset:-2px" onClick={() => setMes(i + 1)} onKeyDown={(e) => { if (e.key === 'Enter') setMes(i + 1) }}>
              <rect x={x} y="0" width={passoX} height={H} rx="6" fill={i === m ? 'var(--soft)' : 'transparent'} opacity=".6" />
              {coluna(x + 2.5, lg, p.series.budget[i], 'var(--ghost)', 'budget')}
              {coluna(x + 2.5 + lg * 0.21, lg * 0.58, p.series.real[i] ?? 0, 'var(--vd)', 'real')}
              {p.series.h2026[i] > 0 && <line data-serie="2026" x1={x + 1.5} x2={x + passoX - 1.5} y1={base - h(p.series.h2026[i])} y2={base - h(p.series.h2026[i])} stroke="var(--mk)" stroke-width="2.4" />}
              <text x={x + passoX / 2} y={H - 7} text-anchor="middle" class={i === m ? 'sel' : ''}>{MESES_CURTOS[i][0]}</text>
            </g>
          )
        })}
      </svg>
      <div class="det" id="det-mes">
        <div style="grid-column:span 2"><b>{MESES[m]}</b></div>
        <div><span>Vendido</span><b>{real === null ? 'ainda não' : fmtCurto(real)}</b></div>
        <div><span>Budget</span><b>{fmtCurto(p.series.budget[m])}</b></div>
        <div><span>2026</span><b>{fmtCurto(p.series.h2026[m])}</b></div>
        <div><span>2025</span><b>{fmtCurto(p.series.h2025[m])}</b></div>
      </div>
    </>
  )
}

/** Linha de ranking: nome, barra com a marca do esperado e valores. */
export function LinhaRitmo({ i, onClick }: { i: ItemBarra; onClick?: () => void }) {
  const miolo = (
    <>
      <div class="n"><b>{i.nome}</b>{i.abaixo && <span class="tag a">Abaixo do ritmo</span>}<span>{i.budget > 0 ? fmtInt(i.pct) + '%' : ''}</span></div>
      <Barra pct={i.budget > 0 ? i.pct : 0} marca={i.esperadoPct} baixo={i.abaixo} />
      <small>{i.budget > 0 ? `${fmtCurto(i.realizado)} de ${fmtCurto(i.budget)}` : `${fmtCurto(i.realizado)}, sem budget`}</small>
    </>
  )
  return onClick ? <button type="button" class="lr" onClick={onClick}>{miolo}</button> : <div class="lr">{miolo}</div>
}

const ICONE_ALERTA: Record<Alerta['tipo'], NomeIcone> = { parceiro: 'phone-off', faturar: 'clock', campanha: 'trophy', linha: 'trending-down' }

export function PainelTela() {
  useCorDoTopo(true)
  const dados = useLive(async () => {
    const [vendas, budgetMensal, historico, parceiros, campanhas] = await Promise.all([db.vendas.toArray(), db.budgetMensal.toArray(), db.historico.toArray(), db.parceiros.toArray(), db.campanhas.toArray()])
    return { vendas, budgetMensal, historico, parceiros, campanhas }
  }, [])
  const bkp = useLive(() => situacaoBackup(), [])
  const [visao, setVisao] = useState<'parceiro' | 'linha'>('parceiro')
  const [todos, setTodos] = useState(false)
  const p = useMemo(() => dados && calcularPainel({ ...dados, hoje: hoje() }), [dados])
  if (!p || !dados) return <div class="main cheia"><div class="hero" style="height:420px" /></div>

  const [n, un] = partesValor(p.realizadoAno, 3)
  const dif = p.realizadoAno - p.esperadoAteHoje
  const vazio = p.semBudget && dados.vendas.length === 0
  const alertas = todos ? p.alertas : p.alertas.slice(0, 3)
  const itens = visao === 'linha' ? p.porLinha : [...p.porParceiro].sort((a, b) => Number(b.budget > 0) - Number(a.budget > 0) || a.pct - b.pct || b.budget - a.budget)

  return (
    <div class="main cheia">
      <div class="hero">
        <div class="hh"><span>Vendas {ANO}</span>
          {bkp && <button id="faixa-backup" onClick={() => ir(bkp.ok ? 'mais/backup-auto' : 'mais/backup')}><Icone n={bkp.ok ? 'shield-check' : 'shield-alert'} t={16} />{bkp.curto}</button>}
        </div>
        <div class="num" id="total-ano">R$ {n} {un && <em>{un}</em>}</div>
        <div class="sub">{p.semBudget ? 'vendidos no ano, ainda sem meta' : `${fmtInt(p.pctAno)}% da meta de ${fmtCurto(p.budgetAno)}`}</div>
        <div class="gap">{p.semBudget ? 'Carregue o budget para acompanhar o ritmo' : p.preInicio ? `O ano começa em ${difDias(hoje(), p.ref)} ${difDias(hoje(), p.ref) === 1 ? 'dia' : 'dias'}`
          : Math.abs(dif) < 500 ? 'No ritmo esperado até hoje' : <><b>{fmtCurto(Math.abs(dif))} {dif < 0 ? 'abaixo' : 'acima'}</b> do esperado até hoje</>}</div>
        <Lavoura pct={p.pctAno} esperado={p.preInicio || p.semBudget ? null : (p.esperadoAteHoje / p.budgetAno) * 100} />
      </div>
      <div class="corpo">
        <p class="cap">Cada fileira é 5% da meta.{!p.preInicio && !p.semBudget && ' A bandeira marca onde você deveria estar hoje.'}</p>
        <AvisoResumo />
        {p.semBudget && (
          <div class="card" style="margin-top:0">
            <h3>{vazio ? 'Comece carregando o seu budget' : 'Falta o budget neste aparelho'}</h3>
            <p class="mut" style="margin-top:3px">A planilha traz os parceiros, as metas por mês e o histórico.</p>
            <button class="btn" onClick={() => ir('mais/importar-budget')}>Carregar planilha de budget</button>
            {vazio && <button class="lnk" onClick={() => ir('mais/restaurar')}>Tenho um backup para restaurar</button>}
          </div>
        )}

        {!p.semBudget && (
          <section class="card" id="card-mes" style="margin-top:0">
            <div class="row"><h3>{MESES[p.mesRef - 1]}</h3><b class="big2">{fmtInt(p.pctMes)}%</b></div>
            <Barra pct={p.pctMes} marca={p.preInicio ? null : (p.diaRef / p.diasNoMes) * 100} />
            <div class="row s"><span>{fmtCurto(p.realizadoMes, 3)} de {fmtCurto(p.budgetMes, 3)}</span></div>
            {!p.preInicio && <div class="tip">{p.faltaMes <= 0 ? 'Meta do mês batida' : p.diasRestantes === 0 ? <>Faltam <b>{fmtCurto(p.faltaMes)}</b> e hoje é o último dia</>
              : <>Faltam <b>{fmtCurto(p.faltaMes)}</b> em {p.diasRestantes} {p.diasRestantes === 1 ? 'dia' : 'dias'}, ou {fmtCurto(p.porDiaParaFechar)} por dia</>}</div>}
          </section>
        )}

        {p.alertas.length > 0 && (
          <>
            <h2>Pede sua atenção <span class="cnt">{p.alertas.length}</span></h2>
            <section class="lista" id="alertas">
              {alertas.map((a, i) => <Atalho key={i} icone={ICONE_ALERTA[a.tipo]} titulo={a.titulo} sub={a.sub} onClick={a.irPara ? () => ir(a.irPara!) : undefined} />)}
              {p.alertas.length > 3 && <button style="justify-content:center;color:var(--vd);font-weight:660" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Ver todos (${p.alertas.length})`}</button>}
            </section>
          </>
        )}

        {!vazio && (
          <div class="tres">
            <div><small>Faturado</small><b>{fmtCurto(p.faturado)}</b></div>
            <button onClick={() => ir('vendas/a-faturar')}><small>A faturar</small><b>{fmtCurto(p.aFaturar)}</b></button>
            <div><small>Desconto</small><b>{fmtPct(p.descontoPct)}</b><small>{fmtCurto(p.descontoAno)}</small></div>
          </div>
        )}

        {!p.semBudget && (
          <section class="card">
            <h3>Mês a mês <small>R$ mil</small></h3>
            <div class="leg"><span><i style="background:var(--vd)" />Vendido {ANO}</span><span><i style="background:var(--ghost)" />Budget</span><span><i class="tr" style="background:var(--mk)" />2026</span></div>
            <Grafico key={p.mesRef} p={p} />
            {p.projecao !== null && p.realizadoAno > 0 && <div class="tip" id="projecao">No seu ritmo, o ano fecha em <b>{fmtCurto(p.projecao)}</b>, {fmtInt(p.projecaoPct ?? 0)}% da meta</div>}
            <button class="lnk" onClick={() => ir('mais/budget')}>Editar budget e histórico</button>
          </section>
        )}

        {itens.length > 0 && !vazio && (
          <>
            <div style="margin-top:14px"><Seg opcoes={[['parceiro', 'Parceiros'], ['linha', 'Linhas']]} valor={visao} onChange={setVisao} /></div>
            <section class="card" id="ranking" style="padding-top:6px;padding-bottom:8px">
              {itens.map((i) => <LinhaRitmo key={i.nome} i={i} onClick={i.id ? () => ir('parceiro/' + i.id) : undefined} />)}
            </section>
            {!p.preInicio && !p.semBudget && <p class="nota">O traço marca o esperado até {fmtDiaMes(p.ref)}. Abaixo do ritmo é quem está com menos de 70% do esperado.</p>}
          </>
        )}
      </div>
    </div>
  )
}

import { db, ANO, LINHAS, totalBudget } from '../db'
import { ir, useLive, voltar } from '../hooks'
import { Atalho, Cabecalho, useCorDoTopo } from '../ui'
import { Icone } from '../icones'
import { calcularPainel, FRACAO_RITMO } from '../painel'
import { calcCampanha, encerrada, nomeFaixa, pctMeta } from '../campanha'
import { calcVenda, fmtCurto, fmtDiaMes, fmtInt, fmtPct, hoje, porPedido, ritmoCompra } from '../lib'
import { guardarRascunho } from '../rascunho'
import { LinhaRitmo } from './PainelTela'

export function PaginaParceiro({ id }: { id: number }) {
  useCorDoTopo(false)
  const dados = useLive(async () => {
    const [vendas, budgetMensal, parceiros, campanhas] = await Promise.all([db.vendas.toArray(), db.budgetMensal.toArray(), db.parceiros.toArray(), db.campanhas.toArray()])
    return { vendas, budgetMensal, parceiros, campanhas }
  }, [])
  const parc = dados?.parceiros.find((p) => p.id === id)
  if (!dados) return <div class="main" />
  if (!parc) return <><Cabecalho titulo="Parceiro" voltarPara="painel" /><div class="main"><div class="vazio"><b>Parceiro não encontrado</b></div></div></>

  const h = hoje(), painel = calcularPainel({ ...dados, historico: [], hoje: h })
  const todas = dados.vendas.filter((v) => v.parceiroId === id), doAno = todas.filter((v) => v.data.startsWith(String(ANO)))
  const nTodas = porPedido(todas).length
  const soma = (vs: typeof todas) => vs.reduce((s, v) => s + calcVenda(v).valor, 0)
  const vendido = soma(doAno), meta = totalBudget(parc.budget), bruto = doAno.reduce((s, v) => s + calcVenda(v).bruto, 0)
  const pct = meta > 0 ? (vendido / meta) * 100 : 0
  const esperadoPct = painel.budgetAno > 0 ? (painel.esperadoAteHoje / painel.budgetAno) * 100 : 0
  const c = ritmoCompra(todas.map((v) => v.data), h)
  const linhas = LINHAS.map((l) => {
    const budget = parc.budget[l], realizado = soma(doAno.filter((v) => v.linha === l)), p = budget > 0 ? (realizado / budget) * 100 : 0
    const esp = painel.porLinha.find((x) => x.nome === l)?.esperadoPct ?? esperadoPct
    return { nome: l, budget, realizado, pct: p, esperadoPct: esp, abaixo: budget > 0 && esp >= 5 && p < FRACAO_RITMO * esp, falta: 0 }
  }).filter((x) => x.budget > 0 || x.realizado > 0)
  const camps = dados.campanhas.filter((x) => x.parceiroId === id && !encerrada(x, h))
  const ultima = c.diasSem === null ? 'Ainda não comprou' : c.diasSem === 0 ? 'Última compra hoje' : c.diasSem === 1 ? 'Última compra ontem' : `Última compra há ${c.diasSem} dias`

  return (
    <div class="main">
      <div class="hdr" style="padding-left:0;padding-right:0">
        <button class="back" aria-label="Voltar" onClick={() => voltar('painel')}><Icone n="arrow-left" t={25} /></button>
        <button class="d" onClick={() => ir('mais/relatorios/parceiro/' + id)}><Icone n="share-2" t={17} />Relatório PDF</button>
      </div>
      <h1 style="margin:0 4px">{parc.nome}</h1>
      <p class="mut" style="margin:4px 4px 0">{parc.canal}. {ultima}.</p>
      <div class="blk">
        <div class="row" style="align-items:flex-end"><div><span>Vendido em {ANO}</span><b class="num">{fmtCurto(vendido)}</b></div>{meta > 0 && <b class="num y">{fmtInt(pct)}%</b>}</div>
        {meta > 0 && <>
          <div class="bar w"><div style={{ width: Math.min(100, pct) + '%' }} />{esperadoPct > 0 && <span class="mk" style={{ left: Math.min(99, esperadoPct) + '%' }} />}</div>
          <div class="row s"><span>Meta de {fmtCurto(meta)}</span><span>{vendido >= meta ? 'Meta batida' : `Faltam ${fmtCurto(meta - vendido)}`}</span></div>
        </>}
      </div>
      <div class="tres">
        <div><small>A faturar</small><b>{fmtCurto(soma(doAno.filter((v) => !v.faturado)))}</b></div>
        <div><small>Desconto médio</small><b>{fmtPct(bruto > 0 ? ((bruto - vendido) / bruto) * 100 : 0)}</b></div>
        <div><small>Compra a cada</small><b>{c.intervalo === null ? 'sem média' : `${fmtInt(c.intervalo)} dias`}</b></div>
      </div>
      {linhas.length > 0 && <section class="card" style="padding-top:6px;padding-bottom:8px">{linhas.map((i) => <LinhaRitmo key={i.nome} i={i} />)}</section>}
      <section class="lista" style="margin-top:12px">
        {camps.map((x) => {
          const f = calcCampanha(x, dados.vendas).faturado
          return <Atalho key={x.id} icone="trophy" titulo={`${x.nome.trim() || 'Campanha'} em ${pctMeta(f.pct)}%`} sub={f.faltaProxima ? `Faltam ${fmtCurto(f.faltaProxima)} para o ${nomeFaixa(f.faixa + 1).toLowerCase()}, até ${fmtDiaMes(x.fim)}` : 'Última faixa atingida'} onClick={() => ir('mais/campanhas/' + x.id)} />
        })}
        {todas.length > 0 && <Atalho icone="list" titulo={nTodas === 1 ? 'Ver a venda' : `Ver as ${nTodas} vendas`} onClick={() => ir('vendas/parceiro/' + id)} />}
        <Atalho icone="user-pen" titulo="Editar cadastro e metas" onClick={() => ir('mais/parceiros/' + id)} />
      </section>
      {parc.ativo === 1 && <button class="btn" onClick={() => { guardarRascunho({ parceiroId: id }); ir('lancar') }}><Icone n="plus" t={20} />Lançar venda</button>}
    </div>
  )
}

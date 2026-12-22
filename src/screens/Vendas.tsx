import { useMemo, useState } from 'preact/hooks'
import { db, LINHAS, type Linha } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Folha } from '../ui'
import { Icone } from '../icones'
import { calcVenda, fmtDiaMes, fmtQtd, fmtR, hoje, mesDe, MESES, nomeMes, nomeProduto } from '../lib'

type Situacao = 'todas' | 'faturado' | 'a-faturar'

export function Vendas({ situacaoInicial, parceiroInicial }: { situacaoInicial?: Situacao; parceiroInicial?: number }) {
  const dados = useLive(async () => {
    const [vendas, parceiros, produtos] = await Promise.all([db.vendas.toArray(), db.parceiros.toArray(), db.produtos.toArray()])
    return { vendas, parceiros, produtos }
  }, [])
  const [busca, setBusca] = useState('')
  const [mesEscolhido, setMes] = useState<string | null>(situacaoInicial || parceiroInicial ? 'todos' : null) // null = automático
  const [parceiro, setParceiro] = useState<number | 'todos'>(parceiroInicial ?? 'todos')
  const [buscando, setBuscando] = useState(false)
  const [linha, setLinha] = useState<Linha | 'todas'>('todas')
  const [sit, setSit] = useState<Situacao>(situacaoInicial ?? 'todas')
  const [aberto, setAberto] = useState(false)

  const meses = useMemo(() => {
    const s = new Set<string>([mesDe(hoje())])
    for (const v of dados?.vendas ?? []) s.add(mesDe(v.data))
    return [...s].sort().reverse()
  }, [dados])

  // Automático: mês atual; se ele não tiver vendas, o mês da venda mais recente.
  const mes = mesEscolhido ?? (() => {
    const atual = mesDe(hoje())
    const vs = dados?.vendas ?? []
    if (vs.length === 0 || vs.some((v) => mesDe(v.data) === atual)) return atual
    return mesDe([...vs].sort((a, b) => (a.data < b.data ? 1 : -1))[0].data)
  })()

  if (!dados) return <><Cabecalho titulo="Vendas" /><div class="main"><div class="vazio">Carregando…</div></div></>
  const nomeP = (id: number) => dados.parceiros.find((p) => p.id === id)?.nome ?? '—'
  const nomeProd = (id: number) => nomeProduto(dados.produtos.find((p) => p.id === id))

  const filtradas = dados.vendas
    .filter((v) => (mes === 'todos' || mesDe(v.data) === mes)
      && (parceiro === 'todos' || v.parceiroId === parceiro)
      && (linha === 'todas' || v.linha === linha)
      && (sit === 'todas' || (sit === 'faturado' ? v.faturado === 1 : v.faturado === 0))
      && (busca === '' || (nomeP(v.parceiroId) + ' ' + nomeProd(v.produtoId)).toLowerCase().includes(busca.toLowerCase())))
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : (b.id ?? 0) - (a.id ?? 0)))

  const total = filtradas.reduce((s, v) => s + calcVenda(v).valor, 0)
  const aFaturar = filtradas.filter((v) => v.faturado === 0).reduce((s, v) => s + calcVenda(v).valor, 0)
  const ativos = [mes !== 'todos' ? nomeMes(mes) : null, parceiro !== 'todos' ? nomeP(parceiro) : null, linha !== 'todas' ? linha : null, sit !== 'todas' ? (sit === 'faturado' ? 'Faturado' : 'A faturar') : null]

  const alternarFaturado = async (id: number, atual: 1 | 0) => {
    await db.vendas.update(id, atual ? { faturado: 0, dataFaturamento: null, dataNotaBI: undefined } : { faturado: 1, dataFaturamento: hoje() })
  }
  const limpar = () => { setMes('todos'); setParceiro('todos'); setLinha('todas'); setSit('todas') }

  const mesAtual = mes.slice(0, 4) === hoje().slice(0, 4) || mes === 'todos' ? '' : ' de ' + mes.slice(0, 4)
  const quando = mes === 'todos' ? '' : ` em ${MESES[+mes.slice(5) - 1].toLowerCase()}${mesAtual}`
  const dias = [...new Set(filtradas.map((v) => v.data))]
  const rotuloDia = (d: string) => (d === hoje() ? 'Hoje, ' : '') + fmtDiaMes(d) + (d.slice(0, 4) !== hoje().slice(0, 4) ? ' ' + d.slice(0, 4) : '')

  return (
    <>
      <Cabecalho titulo="Vendas" direita={<button class="d" aria-label="Buscar" onClick={() => { setBuscando(!buscando); setBusca('') }}><Icone n={buscando ? 'x' : 'search'} t={19} /></button>} />
      <div class="main">
        {buscando && <input class="search" autoFocus ref={(e) => { if (e && !busca) e.focus() }} placeholder="Buscar parceiro ou produto" value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} />}
        <div class="fchips" id="filtros">
          <button class={'fc' + (mes !== 'todos' ? ' on' : '')} onClick={() => setAberto(true)}>{mes === 'todos' ? 'Todos os meses' : MESES[+mes.slice(5) - 1] + (mesAtual && ' ' + mes.slice(0, 4))}</button>
          <button class={'fc' + (parceiro !== 'todos' ? ' on' : '')} onClick={() => setAberto(true)}>{parceiro === 'todos' ? 'Parceiro' : nomeP(parceiro)}</button>
          <button class={'fc' + (linha !== 'todas' ? ' on' : '')} onClick={() => setAberto(true)}>{linha === 'todas' ? 'Linha' : linha}</button>
          {sit === 'faturado' ? <button class="fc on" onClick={() => setSit('todas')}>Só faturadas</button>
            : <button class={'fc' + (sit === 'a-faturar' ? ' on' : '')} aria-pressed={sit === 'a-faturar'} onClick={() => setSit(sit === 'a-faturar' ? 'todas' : 'a-faturar')}>Só a faturar</button>}
        </div>
        {filtradas.length > 0 && (
          <div class="sum" id="resumo">
            <div><small>{filtradas.length} {filtradas.length === 1 ? 'venda' : 'vendas'}{quando}</small><b>{fmtR(total)}</b></div>
            <div class="split"><i style={{ flex: total - aFaturar }} /><i class="p" style={{ flex: aFaturar }} /></div>
            <div class="row s"><span><u />Faturado {fmtR(total - aFaturar)}</span><span><u class="d2" />A faturar {fmtR(aFaturar)}</span></div>
          </div>
        )}
        {filtradas.length === 0 && (
          <div class="vazio">
            <b>{dados.vendas.length === 0 ? 'Nenhuma venda lançada ainda' : 'Nenhuma venda com esses filtros'}</b>
            {dados.vendas.length === 0 ? 'Toque em Lançar para registrar a primeira.' : ativos.filter(Boolean).join(', ')}
            {dados.vendas.length > 0 && <button class="lnk" onClick={limpar}>Limpar filtros</button>}
          </div>
        )}
        {dias.map((dia) => {
          const vs = filtradas.filter((v) => v.data === dia)
          return (
            <div key={dia}>
              <div class="dia"><span>{rotuloDia(dia)}</span><span>{fmtR(vs.reduce((s, v) => s + calcVenda(v).valor, 0))}</span></div>
              <section class="cartao">
                {vs.map((v) => (
                  <div class="vd" key={v.id}>
                    <button class={'chk' + (v.faturado ? ' on' : '')} role="checkbox" aria-checked={v.faturado === 1} aria-label="Faturada" onClick={() => alternarFaturado(v.id!, v.faturado)}>{v.faturado ? <Icone n="check" t={20} /> : null}</button>
                    <button class="ab" onClick={() => ir('lancar/editar/' + v.id)}>
                      <span style="min-width:0"><b>{nomeP(v.parceiroId)}</b><small>{fmtQtd(v.quantidade)} {v.unidade}, {nomeProd(v.produtoId)}</small></span>
                      <span class="v"><b>{fmtR(calcVenda(v).valor)}</b><small class={v.faturado ? '' : 'pend'}>{v.faturado ? `Faturada${v.dataFaturamento ? ' ' + fmtDiaMes(v.dataFaturamento) : ''}` : 'A faturar'}</small></span>
                    </button>
                  </div>
                ))}
              </section>
            </div>
          )
        })}
        {filtradas.length > 0 && <p class="nota">Toque no círculo para marcar como faturada e na venda para editar.</p>}
      </div>

      <Folha aberto={aberto} fechar={() => setAberto(false)}>
        <h2>Filtrar vendas</h2>
        <div class="lbl">Mês</div>
        <div class="chips">
          <button class={'fc' + (mes === 'todos' ? ' on' : '')} onClick={() => setMes('todos')}>Todos</button>
          {meses.map((m) => <button key={m} class={'fc' + (mes === m ? ' on' : '')} onClick={() => setMes(m)}>{nomeMes(m)}</button>)}
        </div>
        <div class="lbl">Parceiro</div>
        <div class="chips">
          <button class={'fc' + (parceiro === 'todos' ? ' on' : '')} onClick={() => setParceiro('todos')}>Todos</button>
          {dados.parceiros.filter((p) => p.ativo || dados.vendas.some((v) => v.parceiroId === p.id)).sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => (
            <button key={p.id} class={'fc' + (parceiro === p.id ? ' on' : '')} onClick={() => setParceiro(p.id!)}>{p.nome}</button>
          ))}
        </div>
        <div class="lbl">Linha</div>
        <div class="chips">
          <button class={'fc' + (linha === 'todas' ? ' on' : '')} onClick={() => setLinha('todas')}>Todas</button>
          {LINHAS.map((l) => <button key={l} class={'fc' + (linha === l ? ' on' : '')} onClick={() => setLinha(l)}>{l}</button>)}
        </div>
        <div class="lbl">Situação</div>
        <div class="chips">
          {([['todas', 'Todas'], ['faturado', 'Faturado'], ['a-faturar', 'A faturar']] as [Situacao, string][]).map(([k, n]) => (
            <button key={k} class={'fc' + (sit === k ? ' on' : '')} onClick={() => setSit(k)}>{n}</button>
          ))}
        </div>
        <button class="btn" onClick={() => setAberto(false)}>Mostrar {filtradas.length} {filtradas.length === 1 ? 'venda' : 'vendas'}</button>
        <button class="lnk" onClick={limpar}>Limpar filtros</button>
      </Folha>
    </>
  )
}

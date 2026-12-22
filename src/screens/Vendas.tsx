import { useMemo, useState } from 'preact/hooks'
import { db, LINHAS, type Linha, type Venda } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, CampoData, Folha } from '../ui'
import { Icone } from '../icones'
import { calcVenda, fmtDiaMes, fmtQtd, fmtR, hoje, mesDe, MESES, nomeMes, nomeProduto, porPedido } from '../lib'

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
  const [sel, setSel] = useState<Set<number> | null>(null) // null = lista normal
  const [sitAntes, setSitAntes] = useState<Situacao>('todas')
  const [dataNota, setDataNota] = useState(hoje())
  const [feitas, setFeitas] = useState<number[]>([])
  const [nFeitas, setNFeitas] = useState(0)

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

  const nVendas = porPedido(filtradas).length
  const total = filtradas.reduce((s, v) => s + calcVenda(v).valor, 0)
  const aFaturar = filtradas.filter((v) => v.faturado === 0).reduce((s, v) => s + calcVenda(v).valor, 0)
  const ativos = [mes !== 'todos' ? nomeMes(mes) : null, parceiro !== 'todos' ? nomeP(parceiro) : null, linha !== 'todas' ? linha : null, sit !== 'todas' ? (sit === 'faturado' ? 'Faturado' : 'A faturar') : null]

  const alternarFaturado = async (g: Venda[]) => {
    const desfaz = g.every((v) => v.faturado === 1)
    await db.vendas.bulkUpdate(g.filter((v) => desfaz || !v.faturado).map((v) => ({ key: v.id!, changes: desfaz ? { faturado: 0 as const, dataFaturamento: null, dataNotaBI: undefined } : { faturado: 1 as const, dataFaturamento: hoje() } })))
  }
  // Marcar várias: mostra só o que está a faturar; os filtros de mês, parceiro e linha continuam valendo.
  const abertas = filtradas.filter((v) => v.faturado === 0), escolhidas = abertas.filter((v) => sel?.has(v.id!))
  const marcar = (g: Venda[]) => { const n = new Set(sel), tem = g.every((v) => n.has(v.id!)); g.forEach((v) => (tem ? n.delete(v.id!) : n.add(v.id!))); setSel(n) }
  const comecar = () => { setSitAntes(sit); setSit('a-faturar'); setDataNota(hoje()); setFeitas([]); setSel(new Set()) }
  const parar = () => { setSel(null); setSit(sitAntes) }
  const darBaixa = async () => {
    const ids = escolhidas.map((v) => v.id!), n = porPedido(escolhidas).length
    await db.vendas.bulkUpdate(ids.map((key) => ({ key, changes: { faturado: 1 as const, dataFaturamento: dataNota || hoje() } })))
    setFeitas(ids); setNFeitas(n); parar()
  }
  const desfazer = async () => { await db.vendas.bulkUpdate(feitas.map((key) => ({ key, changes: { faturado: 0 as const, dataFaturamento: null } }))); setFeitas([]) }
  const limpar = () => { setMes('todos'); setParceiro('todos'); setLinha('todas'); if (!sel) setSit('todas') }

  const mesAtual = mes.slice(0, 4) === hoje().slice(0, 4) || mes === 'todos' ? '' : ' de ' + mes.slice(0, 4)
  const quando = mes === 'todos' ? '' : ` em ${MESES[+mes.slice(5) - 1].toLowerCase()}${mesAtual}`
  const dias = [...new Set(filtradas.map((v) => v.data))]
  const rotuloDia = (d: string) => (d === hoje() ? 'Hoje, ' : '') + fmtDiaMes(d) + (d.slice(0, 4) !== hoje().slice(0, 4) ? ' ' + d.slice(0, 4) : '')

  return (
    <>
      <Cabecalho titulo={sel ? 'Marcar várias' : 'Vendas'} direita={sel ? <button class="d" onClick={parar}>Cancelar</button>
        : <button class="d" aria-label="Buscar" onClick={() => { setBuscando(!buscando); setBusca('') }}><Icone n={buscando ? 'x' : 'search'} t={19} /></button>} />
      <div class="main">
        {buscando && <input class="search" autoFocus ref={(e) => { if (e && !busca) e.focus() }} placeholder="Buscar parceiro ou produto" value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} />}
        <div class="fchips" id="filtros">
          <button class={'fc' + (mes !== 'todos' ? ' on' : '')} onClick={() => setAberto(true)}>{mes === 'todos' ? 'Todos os meses' : MESES[+mes.slice(5) - 1] + (mesAtual && ' ' + mes.slice(0, 4))}</button>
          <button class={'fc' + (parceiro !== 'todos' ? ' on' : '')} onClick={() => setAberto(true)}>{parceiro === 'todos' ? 'Parceiro' : nomeP(parceiro)}</button>
          <button class={'fc' + (linha !== 'todas' ? ' on' : '')} onClick={() => setAberto(true)}>{linha === 'todas' ? 'Linha' : linha}</button>
          {sel ? null : sit === 'faturado' ? <button class="fc on" onClick={() => setSit('todas')}>Só faturadas</button>
            : <button class={'fc' + (sit === 'a-faturar' ? ' on' : '')} aria-pressed={sit === 'a-faturar'} onClick={() => setSit(sit === 'a-faturar' ? 'todas' : 'a-faturar')}>Só a faturar</button>}
        </div>
        {feitas.length > 0 && !sel && <div class="okb row" id="baixa-feita" style="margin:0 0 4px"><span>{nFeitas === 1 ? '1 venda marcada' : `${nFeitas} vendas marcadas`} como faturada{nFeitas === 1 ? '' : 's'}.</span><button class="lk2" onClick={desfazer}>Desfazer</button></div>}
        {sel && abertas.length > 0 && <div class="row" style="padding:8px 4px 0"><span class="mut">Toque nas que já faturaram.</span><button class="lk2" id="todas" onClick={() => setSel(new Set(escolhidas.length === abertas.length ? [] : abertas.map((v) => v.id!)))}>{escolhidas.length === abertas.length ? 'Limpar' : 'Escolher todas'}</button></div>}
        {filtradas.length > 0 && !sel && (
          <div class="sum" id="resumo">
            <div><small>{nVendas} {nVendas === 1 ? 'venda' : 'vendas'}{quando}</small><b>{fmtR(total)}</b></div>
            <div class="split"><i style={{ flex: total - aFaturar }} /><i class="p" style={{ flex: aFaturar }} /></div>
            <div class="row s"><span><u />Faturado {fmtR(total - aFaturar)}</span><span><u class="d2" />A faturar {fmtR(aFaturar)}</span></div>
            {porPedido(abertas).length > 1 && <button class="lk2" id="marcar-varias" onClick={comecar}><Icone n="list-checks" t={19} />Marcar várias como faturadas</button>}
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
                {porPedido(vs).map((g) => {
                  const v = g[0], fat = g.filter((x) => x.faturado === 1), todasFat = fat.length === g.length, on = sel ? g.every((x) => sel.has(x.id!)) : todasFat
                  const sit = todasFat ? `Faturada${v.dataFaturamento ? ' ' + fmtDiaMes(v.dataFaturamento) : ''}` : fat.length ? 'Faturada em parte' : 'A faturar'
                  return (
                    <div class="vd" key={v.id}>
                      <button class={'chk' + (sel ? ' q' : '') + (on ? ' on' : '')} role="checkbox" aria-checked={on} aria-label={sel ? 'Escolher' : 'Faturada'} onClick={() => (sel ? marcar(g) : alternarFaturado(g))}>{on ? <Icone n="check" t={20} /> : null}</button>
                      <button class="ab" onClick={() => (sel ? marcar(g) : ir('lancar/editar/' + v.id))}>
                        <span style="min-width:0"><b>{nomeP(v.parceiroId)}</b>{g.length === 1 ? <small>{fmtQtd(v.quantidade)} {v.unidade}, {nomeProd(v.produtoId)}</small> : g.map((x) => <small key={x.id}>{fmtQtd(x.quantidade)} {x.unidade}, {nomeProd(x.produtoId)}</small>)}</span>
                        <span class="v"><b>{fmtR(g.reduce((s, x) => s + calcVenda(x).valor, 0))}</b><small class={todasFat ? '' : 'pend'}>{sit}</small></span>
                      </button>
                    </div>
                  )
                })}
              </section>
            </div>
          )
        })}
        {filtradas.length > 0 && !sel && <p class="nota">Toque no círculo para marcar como faturada e na venda para editar.</p>}
      </div>

      {sel && (
        <div class="salvar" id="barra-baixa">
          <div><CampoData cabecalho valor={dataNota} onChange={setDataNota} rotulo="Data do faturamento" /><b>{fmtR(escolhidas.reduce((s, v) => s + calcVenda(v).valor, 0))}</b></div>
          <button class="btn" id="dar-baixa" disabled={!escolhidas.length} onClick={darBaixa}>{escolhidas.length ? `Faturar ${porPedido(escolhidas).length}` : 'Faturar'}</button>
        </div>
      )}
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
        {!sel && <div class="lbl">Situação</div>}
        {!sel && <div class="chips">
          {([['todas', 'Todas'], ['faturado', 'Faturado'], ['a-faturar', 'A faturar']] as [Situacao, string][]).map(([k, n]) => (
            <button key={k} class={'fc' + (sit === k ? ' on' : '')} onClick={() => setSit(k)}>{n}</button>
          ))}
        </div>}
        <button class="btn" onClick={() => setAberto(false)}>Mostrar {nVendas} {nVendas === 1 ? 'venda' : 'vendas'}</button>
        <button class="lnk" onClick={limpar}>Limpar filtros</button>
      </Folha>
    </>
  )
}

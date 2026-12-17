import { useMemo, useState } from 'preact/hooks'
import { db, LINHAS, type Linha } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Folha } from '../ui'
import { calcVenda, fmtBRL, fmtData, fmtPct, fmtQtd, hoje, mesDe, nomeMes, nomeProduto } from '../lib'

type Situacao = 'todas' | 'faturado' | 'a-faturar'

export function Vendas({ situacaoInicial }: { situacaoInicial?: Situacao }) {
  const dados = useLive(async () => {
    const [vendas, parceiros, produtos] = await Promise.all([db.vendas.toArray(), db.parceiros.toArray(), db.produtos.toArray()])
    return { vendas, parceiros, produtos }
  }, [])
  const [busca, setBusca] = useState('')
  const [mesEscolhido, setMes] = useState<string | null>(situacaoInicial ? 'todos' : null) // null = automático
  const [parceiro, setParceiro] = useState<number | 'todos'>('todos')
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
    await db.vendas.update(id, atual ? { faturado: 0, dataFaturamento: null } : { faturado: 1, dataFaturamento: hoje() })
  }
  const limpar = () => { setMes('todos'); setParceiro('todos'); setLinha('todas'); setSit('todas') }

  return (
    <>
      <Cabecalho titulo="Vendas" direita={<button class="d" onClick={() => setAberto(true)}>⚙ Filtros</button>} />
      <div class="main">
        <input class="search" placeholder="🔍 Buscar parceiro ou produto" value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} />
        <div class="fchips">
          <button class={'fc' + (mes !== 'todos' ? ' on' : '')} onClick={() => setAberto(true)}>{mes === 'todos' ? 'Todos os meses' : nomeMes(mes)}</button>
          <button class={'fc' + (parceiro !== 'todos' ? ' on' : '')} onClick={() => setAberto(true)}>{parceiro === 'todos' ? 'Parceiro ▾' : nomeP(parceiro)}</button>
          <button class={'fc' + (linha !== 'todas' ? ' on' : '')} onClick={() => setAberto(true)}>{linha === 'todas' ? 'Linha ▾' : linha}</button>
          <button class={'fc' + (sit !== 'todas' ? ' on' : '')} onClick={() => setAberto(true)}>{sit === 'todas' ? 'Situação ▾' : sit === 'faturado' ? 'Faturado' : 'A faturar'}</button>
        </div>
        <div class="tot">
          <div>Vendas<b>{filtradas.length}</b></div>
          <div>Total<b>{fmtBRL(total)}</b></div>
          <div>A faturar<b>{fmtBRL(aFaturar)}</b></div>
        </div>
        {filtradas.length === 0 && (
          <div class="vazio">
            <b>{dados.vendas.length === 0 ? 'Nenhuma venda lançada ainda' : 'Nenhuma venda com esses filtros'}</b>
            {dados.vendas.length === 0 ? 'Use a aba Lançar para registrar a primeira.' : ativos.filter(Boolean).join(' · ')}
            {dados.vendas.length > 0 && <button class="lnk" onClick={limpar}>Limpar filtros</button>}
          </div>
        )}
        {filtradas.map((v) => {
          const c = calcVenda(v)
          return (
            <div class="venda" key={v.id}>
              <div class="r1" onClick={() => ir('lancar/editar/' + v.id)}><span>{nomeP(v.parceiroId)}</span><span>{fmtBRL(c.valor)}</span></div>
              <div class="r2"><span>{fmtData(v.data)} · {nomeProd(v.produtoId)} · {fmtQtd(v.quantidade)} {v.unidade}</span><span>desc. {fmtPct(c.descontoPct)}</span></div>
              <div class="r3">
                {v.faturado ? <span class="tag f">✓ Faturado{v.dataFaturamento ? ' ' + fmtData(v.dataFaturamento).slice(0, 5) : ''}</span> : <span class="tag a">A faturar</span>}
                <button class={'chk' + (v.faturado ? ' on' : '')} aria-label="Marcar como faturado" onClick={() => alternarFaturado(v.id!, v.faturado)}>{v.faturado ? '✓' : ''}</button>
              </div>
            </div>
          )
        })}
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

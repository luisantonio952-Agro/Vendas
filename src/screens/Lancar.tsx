import { useEffect, useMemo, useState } from 'preact/hooks'
import { db, LINHAS, type Linha, type Unidade, type Venda } from '../db'
import { useLive } from '../hooks'
import { ir, voltar } from '../hooks'
import { Cabecalho, CampoData, Folha, Interruptor, Seg } from '../ui'
import { calcVenda, chaveVenda, fmtBRL, fmtData, fmtPct, fmtQtd, hoje, mesDe, nomeMes, nomeProduto, numParaCampo, parseNum } from '../lib'
import { EditorProduto } from './EditorProduto'

export function Lancar({ editarId }: { editarId?: number }) {
  const parceiros = useLive(() => db.parceiros.where('ativo').equals(1).sortBy('nome'), [])
  const produtos = useLive(() => db.produtos.where('ativo').equals(1).sortBy('nome'), [])
  const recentes = useLive(() => db.vendas.orderBy('id').reverse().limit(60).toArray(), [])
  const venda = useLive(() => (editarId ? db.vendas.get(editarId) : undefined), [editarId])

  const [data, setData] = useState(hoje())
  const [parceiroId, setParceiroId] = useState<number | null>(null)
  const [linha, setLinha] = useState<Linha>('TMF')
  const [produtoSel, setProdutoSel] = useState<number | null>(null)
  const [novoProduto, setNovoProduto] = useState(false)
  const [qtd, setQtd] = useState('')
  const [unidade, setUnidade] = useState<Unidade>('t')
  const [pn, setPn] = useState('')
  const [pd, setPd] = useState('')
  const [pdTocado, setPdTocado] = useState(false)
  const [faturado, setFaturado] = useState(false)
  const [dataFat, setDataFat] = useState(hoje())
  const [obs, setObs] = useState('')
  const [outros, setOutros] = useState(false)
  const [busca, setBusca] = useState('')
  const [confirmaExcluir, setConfirmaExcluir] = useState(false)
  const [salvando, setSalvando] = useState(false)

  // Ao editar, preenche o formulário com a venda existente (uma vez).
  const [carregou, setCarregou] = useState(false)
  useEffect(() => {
    if (!editarId || carregou || !venda) return
    setCarregou(true)
    setData(venda.data); setParceiroId(venda.parceiroId); setLinha(venda.linha); setProdutoSel(venda.produtoId)
    setQtd(numParaCampo(venda.quantidade)); setUnidade(venda.unidade)
    setPn(numParaCampo(venda.precoNormal)); setPd(numParaCampo(venda.precoDesconto)); setPdTocado(venda.precoDesconto !== venda.precoNormal)
    setFaturado(venda.faturado === 1); setDataFat(venda.dataFaturamento ?? hoje()); setObs(venda.obs)
  }, [editarId, venda, carregou])

  const ordemParceiros = useMemo(() => {
    const ativos = parceiros ?? []
    const vistos: number[] = []
    for (const v of recentes ?? []) if (!vistos.includes(v.parceiroId) && ativos.some((p) => p.id === v.parceiroId)) vistos.push(v.parceiroId)
    const rec = vistos.map((id) => ativos.find((p) => p.id === id)!)
    const resto = ativos.filter((p) => !vistos.includes(p.id!))
    return [...rec, ...resto]
  }, [parceiros, recentes])

  const produtosDaLinha = useMemo(() => {
    const lista = (produtos ?? []).filter((p) => p.linha === linha)
    const usados: number[] = []
    for (const v of recentes ?? []) if (!usados.includes(v.produtoId)) usados.push(v.produtoId)
    return [...lista].sort((a, b) => {
      const ia = usados.indexOf(a.id!), ib = usados.indexOf(b.id!)
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.nome.localeCompare(b.nome)
    })
  }, [produtos, linha, recentes])

  const q = parseNum(qtd), n = parseNum(pn)
  const d = pdTocado && pd.trim() !== '' ? parseNum(pd) : n
  const ok = Number.isFinite(q) && q > 0 && Number.isFinite(n) && n > 0 && Number.isFinite(d) && d > 0
  const calc = ok ? calcVenda({ quantidade: q, precoNormal: n, precoDesconto: d }) : null
  const temProduto = produtoSel !== null
  const pode = ok && parceiroId !== null && temProduto && !salvando
  const dMaior = ok && d > n

  const escolherProduto = (v: string) => {
    if (v === '') return setProdutoSel(null)
    if (v === 'novo') return setNovoProduto(true)
    const id = Number(v)
    setProdutoSel(id)
    const p = produtos?.find((x) => x.id === id)
    if (p) setUnidade(p.unidade)
  }

  const salvar = async () => {
    if (!pode || parceiroId === null) return
    setSalvando(true)
    try {
      const produtoId = produtoSel as number
      const base = {
        data, parceiroId, produtoId, linha, quantidade: q, unidade, precoNormal: n, precoDesconto: d,
        faturado: (faturado ? 1 : 0) as 1 | 0, dataFaturamento: faturado ? dataFat || hoje() : null, obs: obs.trim(),
      }
      if (editarId && venda) {
        await db.vendas.update(editarId, { ...base, chave: venda.origem === 'importada' ? venda.chave : chaveVenda(base) })
        voltar('vendas')
      } else {
        const nova: Venda = { ...base, origem: 'manual', chave: chaveVenda(base), criadoEm: Date.now() }
        const id = await db.vendas.add(nova)
        ir('lancar/ok/' + id)
      }
    } finally { setSalvando(false) }
  }

  const excluir = async () => { if (editarId) { await db.vendas.delete(editarId); voltar('vendas') } }

  const semParceiros = parceiros && parceiros.length === 0
  const listaBusca = ordemParceiros.filter((p) => p.nome.toLowerCase().includes(busca.toLowerCase()))

  return (
    <>
      <Cabecalho titulo={editarId ? 'Editar venda' : 'Nova venda'} voltarPara={editarId ? 'vendas' : undefined}
        direita={<CampoData cabecalho valor={data} onChange={setData} rotulo="Data do lançamento" />} />
      <div class="main">
        {semParceiros && (
          <div class="aviso">
            <b>Comece carregando o seu budget.</b> Os parceiros e as metas ainda não foram cadastrados neste aparelho.
            <button class="btn" style="margin-top:8px;padding:12px;font-size:16px" onClick={() => ir('mais/importar-budget')}>Carregar planilha de budget</button>
            <button class="lnk" onClick={() => ir('mais/parceiros/novo')}>ou cadastrar um parceiro</button>
          </div>
        )}
        <div class="lbl" style="margin-top:4px">Parceiro{ordemParceiros.length ? ' · recentes' : ''}</div>
        <div class="chips">
          {ordemParceiros.slice(0, 4).map((p) => (
            <button key={p.id} type="button" class={'chip' + (parceiroId === p.id ? ' on' : '')} onClick={() => setParceiroId(p.id!)}>{p.nome}</button>
          ))}
          {parceiroId !== null && !ordemParceiros.slice(0, 4).some((p) => p.id === parceiroId) && (
            <button type="button" class="chip on">{parceiros?.find((p) => p.id === parceiroId)?.nome}</button>
          )}
          {ordemParceiros.length > 4 && <button type="button" class="chip" onClick={() => { setBusca(''); setOutros(true) }}>+ outros</button>}
        </div>

        <div class="lbl">Linha</div>
        <Seg opcoes={LINHAS.map((l) => [l, l] as [Linha, string])} valor={linha} onChange={(l) => { setLinha(l); setProdutoSel(null) }} />

        <div class="lbl" style="display:flex;justify-content:space-between;align-items:center">Produto<button type="button" class="lnk" style="width:auto;margin:0;font-size:13px;text-transform:none;letter-spacing:0" onClick={() => setNovoProduto(true)}>＋ Novo produto</button></div>
        <select class="field" value={produtoSel === null ? '' : String(produtoSel)} onChange={(e) => escolherProduto((e.target as HTMLSelectElement).value)}>
          <option value="">Escolha o produto…</option>
          {produtosDaLinha.map((p) => <option key={p.id} value={p.id}>{nomeProduto(p)}</option>)}
          <option value="novo">＋ Cadastrar novo produto…</option>
        </select>

        <div class="lbl">Quantidade</div>
        <div class="two" style="gap:10px">
          <input class="field" style="flex:2" inputMode="decimal" placeholder="0" value={qtd} onInput={(e) => setQtd((e.target as HTMLInputElement).value)} />
          <div style="flex:2"><Seg opcoes={[['t', 't'], ['kg', 'kg'], ['L', 'L'], ['un', 'un']] as [Unidade, string][]} valor={unidade} onChange={setUnidade} /></div>
        </div>

        <div class="two">
          <div>
            <div class="lbl">Preço normal /{unidade}</div>
            <input class="field" inputMode="decimal" placeholder="R$ 0,00" value={pn} onInput={(e) => setPn((e.target as HTMLInputElement).value)} />
          </div>
          <div>
            <div class="lbl">Preço c/ desconto /{unidade}</div>
            <input class="field" inputMode="decimal" placeholder={pn || 'R$ 0,00'} value={pd} onInput={(e) => { setPd((e.target as HTMLInputElement).value); setPdTocado(true) }} />
          </div>
        </div>
        {dMaior && <div class="aviso">O preço com desconto está maior que o preço normal. Confira os valores.</div>}

        <div class="calc">
          <div><div class="k">Valor da venda</div><div class="v">{fmtBRL(calc?.valor ?? 0)}</div></div>
          <div style="text-align:right"><div class="k">Desconto</div><div class="v2">{fmtBRL(calc?.desconto ?? 0)} · {fmtPct(calc?.descontoPct ?? 0)}</div></div>
        </div>

        <Interruptor rotulo="Faturado" ligado={faturado} onChange={(v) => { setFaturado(v); if (v) setDataFat(hoje()) }} />
        {faturado && (
          <>
            <div class="lbl">Data do faturamento</div>
            <CampoData valor={dataFat} onChange={setDataFat} rotulo="Data do faturamento" />
          </>
        )}
        <input class="field" style="margin-top:12px" placeholder="Observação (opcional)" value={obs} onInput={(e) => setObs((e.target as HTMLInputElement).value)} />

        <button class="btn" disabled={!pode} onClick={salvar}>{editarId ? 'Salvar alterações' : 'Salvar venda'}</button>
        {editarId && <button class="lnk perigo" onClick={() => setConfirmaExcluir(true)}>Excluir esta venda</button>}
      </div>

      <Folha aberto={outros} fechar={() => setOutros(false)}>
        <h2>Escolher parceiro</h2>
        <input class="search" style="margin-top:8px" placeholder="🔍 Buscar" value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} />
        <div class="chips">
          {listaBusca.map((p) => (
            <button key={p.id} type="button" class={'chip' + (parceiroId === p.id ? ' on' : '')} onClick={() => { setParceiroId(p.id!); setOutros(false) }}>{p.nome}</button>
          ))}
        </div>
      </Folha>

      <Folha aberto={novoProduto} fechar={() => setNovoProduto(false)}>
        <h2>Cadastrar novo produto</h2>
        <EditorProduto id={null} linhaInicial={linha} onSalvo={async (pid) => {
          const p = await db.produtos.get(pid)
          if (p) { setLinha(p.linha); setProdutoSel(pid); setUnidade(p.unidade) }
          setNovoProduto(false)
        }} />
      </Folha>

      <Folha aberto={confirmaExcluir} fechar={() => setConfirmaExcluir(false)}>
        <h2>Excluir esta venda?</h2>
        <div style="color:#6b6460;margin-top:6px">Esta ação não pode ser desfeita.</div>
        <button class="btn" style="background:#9b2c2c" onClick={excluir}>Excluir</button>
        <button class="btn2" onClick={() => setConfirmaExcluir(false)}>Cancelar</button>
      </Folha>
    </>
  )
}

export function VendaLancada({ id }: { id: number }) {
  const dados = useLive(async () => {
    const v = await db.vendas.get(id)
    if (!v) return null
    const [parceiro, produto] = await Promise.all([db.parceiros.get(v.parceiroId), db.produtos.get(v.produtoId)])
    const ym = mesDe(v.data)
    const doMes = await db.vendas.where('data').between(ym + '-01', ym + '-32').toArray()
    const realizado = doMes.reduce((s, x) => s + calcVenda(x).valor, 0)
    const [a, m] = ym.split('-').map(Number)
    const budget = (await db.budgetMensal.toArray()).filter((b) => b.ano === a && b.mes === m).reduce((s, b) => s + b.valor, 0)
    return { v, parceiro, produto, ym, realizado, budget }
  }, [id])

  if (!dados) return <><Cabecalho titulo="Venda lançada" /><div class="main"><div class="vazio">Carregando…</div></div></>
  const { v, parceiro, produto, ym, realizado, budget } = dados
  const c = calcVenda(v)
  const p = budget > 0 ? (realizado / budget) * 100 : 0
  return (
    <>
      <Cabecalho titulo="Venda lançada" direita={<span class="d">{fmtData(v.data)}</span>} />
      <div class="main">
        <div class="ok">✓</div>
        <div style="text-align:center;font-size:20px;font-weight:700;color:#163C35">Venda salva no aparelho</div>
        <div class="card">
          <div class="ln"><span>Parceiro</span><b>{parceiro?.nome}</b></div>
          <div class="ln"><span>Produto</span><b>{nomeProduto(produto)} · {fmtQtd(v.quantidade)} {v.unidade}</b></div>
          <div class="ln"><span>Valor</span><b>{fmtBRL(c.valor)}</b></div>
          <div class="ln"><span>Desconto</span><b>{fmtBRL(c.desconto)} ({fmtPct(c.descontoPct)})</b></div>
          <div class="ln"><span>Situação</span>{v.faturado ? <span class="tag f">✓ Faturado</span> : <span class="tag a">A faturar</span>}</div>
        </div>
        <div class="card">
          <div class="k">{nomeMes(ym)} · realizado x budget</div>
          {budget > 0 ? (
            <>
              <div class="bar"><div style={{ width: Math.min(100, p) + '%' }} /></div>
              <div class="ln" style="padding:0"><span>{fmtBRL(realizado)} de {fmtBRL(budget)}</span><b>{fmtPct(p)}</b></div>
              <div class="ln" style="padding-top:4px"><span>Falta no mês</span><b>{fmtBRL(Math.max(0, budget - realizado))}</b></div>
            </>
          ) : (
            <div class="ln"><span>Realizado no mês</span><b>{fmtBRL(realizado)}</b></div>
          )}
        </div>
        <button class="btn" onClick={() => ir('lancar')}>Lançar outra venda</button>
        <button class="btn2" onClick={() => ir('painel')}>Ver painel</button>
        <button class="lnk" onClick={() => ir('lancar/editar/' + id)}>Editar esta venda</button>
      </div>
    </>
  )
}

import { useEffect, useMemo, useState } from 'preact/hooks'
import { db, ANO, LINHAS, totalBudget, type Produto, type Unidade, type Venda } from '../db'
import { ir, trocar, useLive, voltar } from '../hooks'
import { Cabecalho, CampoData, Folha, Interruptor, useCorDoTopo } from '../ui'
import { Icone } from '../icones'
import { Lavoura } from '../LavouraTela'
import { calcularPainel } from '../painel'
import { calcVenda, chaveVenda, fmtCurto, fmtDiaMes, fmtInt, fmtPct, fmtQtd, fmtR, hoje, mesDe, MESES, nomeMes, nomeProduto, numParaCampo, parseNum } from '../lib'
import { guardarRascunho, pegarRascunho, type Rascunho } from '../rascunho'
import { EditorProduto } from './EditorProduto'

const UNIDADES: Unidade[] = ['t', 'kg', 'L', 'un']
const NOME_UN: Record<Unidade, string> = { t: 'toneladas', kg: 'kg', L: 'litros', un: 'unidades' }
const passoDe = (u: Unidade) => (u === 't' || u === 'un' ? 1 : 10)
const texto = (e: Event) => (e.target as HTMLInputElement).value

export function Lancar({ editarId }: { editarId?: number }) {
  const parceiros = useLive(() => db.parceiros.where('ativo').equals(1).sortBy('nome'), [])
  const todosParceiros = useLive(() => db.parceiros.toArray(), [])
  const produtos = useLive(() => db.produtos.toArray(), [])
  const vendas = useLive(() => db.vendas.toArray(), [])
  const venda = useLive(() => (editarId ? db.vendas.get(editarId) : undefined), [editarId])

  const [rasc] = useState<Rascunho | null>(() => (editarId ? null : pegarRascunho()))
  const [data, setData] = useState(rasc?.data ?? hoje())
  const [parceiroId, setParceiroId] = useState<number | null>(rasc?.parceiroId ?? null)
  const [produtoId, setProdutoId] = useState<number | null>(rasc?.produtoId ?? null)
  const [qtd, setQtd] = useState(rasc?.quantidade ? numParaCampo(rasc.quantidade) : '')
  const [unidade, setUnidade] = useState<Unidade>(rasc?.unidade ?? 't')
  const [pn, setPn] = useState(rasc?.precoNormal ? numParaCampo(rasc.precoNormal) : '')
  const [pd, setPd] = useState(rasc?.precoDesconto && rasc.precoDesconto !== rasc.precoNormal ? numParaCampo(rasc.precoDesconto) : '')
  const [faturado, setFaturado] = useState(!!rasc?.faturado)
  const [dataFat, setDataFat] = useState(rasc?.dataFaturamento ?? hoje())
  const [obs, setObs] = useState(rasc?.obs ?? '')
  const [comObs, setComObs] = useState(!!rasc?.obs)
  const [folha, setFolha] = useState<'' | 'parceiro' | 'produto' | 'novo' | 'excluir'>('')
  const [busca, setBusca] = useState('')
  const [salvando, setSalvando] = useState(false)

  const preencher = (v: Venda) => {
    setParceiroId(v.parceiroId); setProdutoId(v.produtoId); setQtd(numParaCampo(v.quantidade)); setUnidade(v.unidade)
    setPn(numParaCampo(v.precoNormal)); setPd(v.precoDesconto !== v.precoNormal ? numParaCampo(v.precoDesconto) : '')
  }
  // Ao editar, preenche o formulário com a venda existente (uma vez).
  const [carregou, setCarregou] = useState(false)
  useEffect(() => {
    if (!editarId || carregou || !venda) return
    setCarregou(true); preencher(venda); setData(venda.data)
    setFaturado(venda.faturado === 1); setDataFat(venda.dataFaturamento ?? hoje()); setObs(venda.obs); setComObs(!!venda.obs)
  }, [editarId, venda, carregou])

  const recentes = useMemo(() => [...(vendas ?? [])].sort((a, b) => b.criadoEm - a.criadoEm || (b.id ?? 0) - (a.id ?? 0)), [vendas])
  const ordemParceiros = useMemo(() => {
    const vistos = [...new Set(recentes.map((v) => v.parceiroId))]
    const pos = (id: number) => { const i = vistos.indexOf(id); return i < 0 ? 9999 : i }
    return [...(parceiros ?? [])].sort((a, b) => pos(a.id!) - pos(b.id!))
  }, [parceiros, recentes])
  const produto = produtos?.find((p) => p.id === produtoId)
  const parceiro = todosParceiros?.find((p) => p.id === parceiroId)
  const ultima = editarId ? undefined : recentes.find((v) => v.origem === 'manual' && parceiros?.some((p) => p.id === v.parceiroId) && produtos?.some((p) => p.id === v.produtoId && p.ativo))
  const ultimoPreco = parceiroId === null || produtoId === null ? undefined
    : (vendas ?? []).filter((v) => v.parceiroId === parceiroId && v.produtoId === produtoId && v.unidade === unidade && v.id !== editarId).sort((a, b) => b.data.localeCompare(a.data) || (b.id ?? 0) - (a.id ?? 0))[0]

  const q = parseNum(qtd), n = parseNum(pn), d = pd.trim() !== '' ? parseNum(pd) : n
  const ok = q > 0 && n > 0 && d > 0
  const calc = ok ? calcVenda({ quantidade: q, precoNormal: n, precoDesconto: d }) : null
  const falta = parceiroId === null ? 'Escolha o parceiro' : produtoId === null ? 'Escolha o produto' : !(q > 0) ? 'Digite a quantidade' : !(n > 0) ? 'Digite o preço' : !(d > 0) ? 'Confira o preço com desconto' : !data ? 'Escolha a data' : ''
  const pode = !falta && !salvando

  const escolherProduto = (p: Produto) => { setProdutoId(p.id!); setUnidade(p.unidade); setFolha('') }
  const andar = (s: 1 | -1) => { const v = Math.max(0, (Number.isFinite(q) ? q : 0) + s * passoDe(unidade)); setQtd(v ? numParaCampo(Math.round(v * 1000) / 1000) : '') }

  const salvar = async () => {
    if (!pode || parceiroId === null || produtoId === null || !produto) return
    setSalvando(true)
    try {
      const base = {
        data, parceiroId, produtoId, linha: venda && venda.produtoId === produtoId ? venda.linha : produto.linha, quantidade: q, unidade, precoNormal: n, precoDesconto: d,
        faturado: (faturado ? 1 : 0) as 1 | 0, dataFaturamento: faturado ? dataFat || hoje() : null, obs: obs.trim(),
      }
      if (editarId && venda) {
        // Se deixou de ser faturada, a nota conferida no BI também não vale mais.
        await db.vendas.update(editarId, { ...base, chave: venda.origem === 'importada' ? venda.chave : chaveVenda(base), ...(faturado ? {} : { dataNotaBI: undefined }) })
        voltar('vendas')
      } else {
        const id = await db.vendas.add({ ...base, origem: 'manual', chave: chaveVenda(base), criadoEm: Date.now() })
        trocar('lancar/ok/' + id)
      }
    } finally { setSalvando(false) }
  }
  const excluir = async () => { if (editarId) { await db.vendas.delete(editarId); voltar('vendas') } }

  const acha = (s: string) => s.toLowerCase().includes(busca.trim().toLowerCase())
  const abrir = (f: typeof folha) => { setBusca(''); setFolha(f) }
  const visiveis = ordemParceiros.slice(0, 4)
  const usados = [...new Set(recentes.map((v) => v.produtoId))]
  const pos = (id: number) => { const i = usados.indexOf(id); return i < 0 ? 9999 : i }
  const listaProdutos = (produtos ?? []).filter((p) => p.ativo && acha(p.nome + ' ' + p.embalagem + ' ' + p.linha)).sort((a, b) => pos(a.id!) - pos(b.id!) || a.nome.localeCompare(b.nome))

  return (
    <>
      <Cabecalho titulo={editarId ? 'Editar venda' : 'Nova venda'} voltarPara={editarId ? 'vendas' : 'painel'}
        direita={<CampoData cabecalho valor={data} onChange={setData} rotulo="Data do lançamento" />} />
      <div class="main">
        {parceiros?.length === 0 && (
          <div class="aviso" style="margin-top:0">
            <b>Comece carregando o seu budget.</b> Os parceiros e as metas ainda não foram cadastrados neste aparelho.
            <button class="btn" onClick={() => ir('mais/importar-budget')}>Carregar planilha de budget</button>
            <button class="lnk" onClick={() => ir('mais/parceiros/novo')}>ou cadastrar um parceiro</button>
          </div>
        )}
        {ultima && parceiroId === null && produtoId === null && (
          <button type="button" class="rep" onClick={() => preencher(ultima)}>
            <Icone n="rotate-ccw" t={22} />
            <span><b>Repetir a última venda</b><small>{parceiros?.find((p) => p.id === ultima.parceiroId)?.nome}, {nomeProduto(produtos?.find((p) => p.id === ultima.produtoId))}, {fmtQtd(ultima.quantidade)} {ultima.unidade}</small></span>
          </button>
        )}
        {data && !data.startsWith(String(ANO)) && <p class="dica" style="margin:8px 4px 0">Com data de {data.slice(0, 4)}, esta venda não conta na meta de {ANO}.</p>}

        <div class="lbl">Parceiro</div>
        <div class="chips" id="parceiros">
          {visiveis.map((p) => <button key={p.id} type="button" class={'chip' + (parceiroId === p.id ? ' on' : '')} onClick={() => setParceiroId(p.id!)}>{p.nome}</button>)}
          {parceiroId !== null && parceiro && !visiveis.some((p) => p.id === parceiroId) && <button type="button" class="chip on">{parceiro.nome}</button>}
          {ordemParceiros.length > 4 && <button type="button" class="chip" onClick={() => abrir('parceiro')}>Outro</button>}
        </div>

        <div class="lbl">Produto</div>
        <button type="button" class="field" id="produto" onClick={() => abrir('produto')}>
          {produto ? <span class="tx"><b>{nomeProduto(produto)}</b><small>{produto.linha}</small></span> : <span style="color:var(--mut)">Escolher produto</span>}
          <Icone n="chevron-down" t={20} />
        </button>

        <div class="lbl">Quantidade</div>
        <div class="qty">
          <button type="button" aria-label="Diminuir" onClick={() => andar(-1)}><Icone n="minus" t={24} /></button>
          <div class="meio">
            <input id="qtd" inputMode="decimal" placeholder="0" aria-label="Quantidade" value={qtd} style={{ width: Math.max(1, qtd.length) * 0.62 + 0.3 + 'em' }} onFocus={(e) => (e.target as HTMLInputElement).select()} onInput={(e) => setQtd(texto(e))} />
            <select id="unidade" aria-label="Unidade" value={unidade} onChange={(e) => setUnidade((e.target as HTMLSelectElement).value as Unidade)}>{UNIDADES.map((u) => <option key={u} value={u} label={u}>{u}</option>)}</select>
          </div>
          <button type="button" aria-label="Aumentar" onClick={() => andar(1)}><Icone n="plus" t={24} /></button>
        </div>
        {produto && produto.unidade !== unidade && <p class="dica">Este produto costuma ser vendido em {NOME_UN[produto.unidade]}.</p>}

        <div class="two">
          <div><label class="lbl" for="pn">Preço normal por {unidade}</label><input id="pn" class="field n" inputMode="decimal" placeholder="0,00" value={pn} onInput={(e) => setPn(texto(e))} /></div>
          <div><label class="lbl" for="pd">Com desconto</label><input id="pd" class="field n" inputMode="decimal" placeholder={pn || '0,00'} value={pd} onInput={(e) => setPd(texto(e))} /></div>
        </div>
        {ultimoPreco && <p class="dica" id="ultimo-preco">Último preço para {parceiro?.nome}: <b>{fmtR(ultimoPreco.precoDesconto)}</b> em {fmtDiaMes(ultimoPreco.data)}</p>}
        {ok && d > n && <div class="aviso">O preço com desconto está maior que o preço normal. Confira os valores.</div>}

        <Interruptor rotulo="Já foi faturada" ligado={faturado} onChange={(v) => { setFaturado(v); if (v) setDataFat(hoje()) }} />
        {faturado && <CampoData valor={dataFat} onChange={setDataFat} rotulo="Data do faturamento" />}
        {comObs ? <input class="field" style="margin-top:10px" placeholder="Observação" value={obs} onInput={(e) => setObs(texto(e))} />
          : <button type="button" class="mais-obs" onClick={() => setComObs(true)}><Icone n="plus" t={18} />Observação</button>}
        {editarId && <button class="lnk perigo" onClick={() => abrir('excluir')}>Excluir esta venda</button>}
      </div>

      <div class="salvar">
        <div><small id="resumo">{falta || (calc && calc.desconto > 0 ? `Desconto de ${fmtPct(calc.descontoPct)} (${fmtR(calc.desconto)})` : 'Sem desconto')}</small><b id="total">{fmtR(calc?.valor ?? 0)}</b></div>
        <button class="btn" id="salvar" disabled={!pode} onClick={salvar}>Salvar</button>
      </div>

      <Folha aberto={folha === 'parceiro'} fechar={() => setFolha('')}>
        <h2>Escolher parceiro</h2>
        <input class="search" placeholder="Buscar" value={busca} onInput={(e) => setBusca(texto(e))} />
        <div class="lista">{ordemParceiros.filter((p) => acha(p.nome)).map((p) => <button key={p.id} type="button" onClick={() => { setParceiroId(p.id!); setFolha('') }}><span class="tx"><b>{p.nome}</b><small>{p.canal}</small></span>{p.id === parceiroId && <Icone n="check" t={20} />}</button>)}</div>
      </Folha>

      <Folha aberto={folha === 'produto'} fechar={() => setFolha('')}>
        <h2>Escolher produto</h2>
        <input class="search" placeholder="Buscar produto ou linha" value={busca} onInput={(e) => setBusca(texto(e))} />
        <button type="button" class="mais-obs" onClick={() => setFolha('novo')}><Icone n="plus" t={18} />Cadastrar novo produto</button>
        {LINHAS.map((l) => {
          const da = listaProdutos.filter((p) => p.linha === l)
          return da.length > 0 && (
            <div key={l}>
              <div class="sec">{l}</div>
              <div class="lista">{da.map((p) => <button key={p.id} type="button" data-produto={p.id} onClick={() => escolherProduto(p)}><span class="tx"><b>{p.nome}</b>{p.embalagem && <small>{p.embalagem}</small>}</span>{p.id === produtoId && <Icone n="check" t={20} />}</button>)}</div>
            </div>
          )
        })}
        {listaProdutos.length === 0 && <div class="vazio">{busca ? 'Nenhum produto com esse nome.' : 'Nenhum produto cadastrado ainda.'}</div>}
      </Folha>

      <Folha aberto={folha === 'novo'} fechar={() => setFolha('')}>
        <h2>Cadastrar novo produto</h2>
        <EditorProduto id={null} linhaInicial={produto?.linha} onSalvo={async (pid) => { const p = await db.produtos.get(pid); if (p) escolherProduto(p) }} />
      </Folha>

      <Folha aberto={folha === 'excluir'} fechar={() => setFolha('')}>
        <h2>Excluir esta venda?</h2>
        <p class="mut" style="margin:0 4px">Esta ação não pode ser desfeita.</p>
        <button class="btn" style="background:var(--perigo);color:#fff" onClick={excluir}>Excluir</button>
        <button class="btn2" onClick={() => setFolha('')}>Cancelar</button>
      </Folha>
    </>
  )
}

export function VendaLancada({ id }: { id: number }) {
  useCorDoTopo(true)
  const dados = useLive(async () => {
    const v = await db.vendas.get(id)
    if (!v) return null
    const [parceiro, produto, vendas, budgetMensal, parceiros] = await Promise.all([db.parceiros.get(v.parceiroId), db.produtos.get(v.produtoId), db.vendas.toArray(), db.budgetMensal.toArray(), db.parceiros.toArray()])
    return { v, parceiro, produto, vendas, budgetMensal, parceiros }
  }, [id])
  const [desfazendo, setDesfazendo] = useState(false)

  if (dados === null && !desfazendo) return <><Cabecalho titulo="Venda" voltarPara="painel" /><div class="main"><div class="vazio"><b>Esta venda não existe mais</b><button class="btn" onClick={() => trocar('lancar')}>Lançar outra</button></div></div></>
  if (!dados) return <div class="full hero" />
  const { v, parceiro, produto, vendas, budgetMensal } = dados
  const c = calcVenda(v), ym = mesDe(v.data), mes = +ym.slice(5), noAno = v.data.startsWith(String(ANO))
  const soma = (f: (x: Venda) => boolean) => vendas.filter(f).reduce((s, x) => s + calcVenda(x).valor, 0)
  const doMes = soma((x) => mesDe(x.data) === ym)
  const budget = budgetMensal.filter((b) => b.ano === +ym.slice(0, 4) && b.mes === mes).reduce((s, b) => s + b.valor, 0)
  const pct = budget > 0 ? (doMes / budget) * 100 : 0, antes = budget > 0 ? ((doMes - c.valor) / budget) * 100 : 0
  const doParceiro = soma((x) => x.parceiroId === v.parceiroId && x.data.slice(0, 4) === v.data.slice(0, 4))
  const metaP = parceiro && noAno ? totalBudget(parceiro.budget) : 0
  const p = calcularPainel({ vendas, budgetMensal, historico: [], parceiros: dados.parceiros, hoje: hoje() })

  const desfazer = async () => {
    setDesfazendo(true)
    guardarRascunho({ ...v, faturado: v.faturado === 1 })
    await db.vendas.delete(id)
    trocar('lancar')
  }
  return (
    <div class="full">
      <div class="hero" style="flex:1 0 auto;display:flex;flex-direction:column">
        <div class="done">
          <span class="tick"><Icone n="check" t={44} /></span>
          <h1>Venda salva</h1>
          <div class="num">{fmtR(c.valor)}</div>
          <div class="sub">{parceiro?.nome}, {fmtQtd(v.quantidade)} {v.unidade} de {nomeProduto(produto)}</div>
        </div>
        <div class="impact" id="impacto">
          {budget > 0 ? (
            <>
              <div class="row"><span>{fmtInt(antes) === fmtInt(pct) ? `${MESES[mes - 1]} está em` : `${MESES[mes - 1]} foi de ${fmtInt(antes)}% para`}</span><b>{fmtInt(pct)}%</b></div>
              <div class="bar w"><div style={{ width: Math.min(100, pct) + '%' }} />{antes < 100 && <s style={{ left: antes + '%', width: Math.min(100, pct) - antes + '%' }} />}</div>
              <div class="s">{doMes >= budget ? 'Meta do mês batida' : `Faltam ${fmtCurto(budget - doMes)} no mês`}</div>
            </>
          ) : <div class="row"><span>Vendido em {nomeMes(ym).toLowerCase()}</span><b>{fmtCurto(doMes)}</b></div>}
          <hr />
          <div class="row"><span>{parceiro?.nome} em {v.data.slice(0, 4)}</span><b>{metaP > 0 ? fmtInt((doParceiro / metaP) * 100) + '%' : fmtCurto(doParceiro)}</b></div>
          {metaP > 0 && <div class="s">{fmtCurto(doParceiro)} de {fmtCurto(metaP)}</div>}
        </div>
        <Lavoura pct={p.pctAno} esperado={p.preInicio || p.budgetAno === 0 ? null : (p.esperadoAteHoje / p.budgetAno) * 100} />
      </div>
      <div class="acts">
        <button class="btn" onClick={() => trocar('lancar')}>Lançar outra</button>
        <div class="two"><button class="btn2" onClick={() => trocar('painel')}>Ver início</button><button class="btn2" onClick={desfazer}><Icone n="undo-2" t={19} />Desfazer</button></div>
      </div>
    </div>
  )
}

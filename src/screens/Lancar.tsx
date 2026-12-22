import { useEffect, useMemo, useState } from 'preact/hooks'
import { db, ANO, LINHAS, totalBudget, type Produto, type Unidade, type Venda } from '../db'
import { ir, trocar, useLive, voltar } from '../hooks'
import { Cabecalho, CampoData, Folha, Interruptor, useCorDoTopo } from '../ui'
import { Icone } from '../icones'
import { Lavoura } from '../LavouraTela'
import { calcularPainel } from '../painel'
import { calcVenda, chaveVenda, doMesmoPedido, fmtCurto, fmtDiaMes, fmtInt, fmtPct, fmtQtd, fmtR, hoje, mesDe, MESES, nomeMes, nomeProduto, numParaCampo, parseNum } from '../lib'
import { guardarRascunho, pegarRascunho, type ItemRascunho, type Rascunho } from '../rascunho'
import { EditorProduto } from './EditorProduto'

const UNIDADES: Unidade[] = ['t', 'kg', 'L', 'un']
const NOME_UN: Record<Unidade, string> = { t: 'toneladas', kg: 'kg', L: 'litros', un: 'unidades' }
const passoDe = (u: Unidade) => (u === 't' || u === 'un' ? 1 : 10)
const texto = (e: Event) => (e.target as HTMLInputElement).value

/** Um produto dentro da venda, como está sendo digitado. */
interface Item { k: number; id?: number; produtoId: number | null; qtd: string; unidade: Unidade; pn: string; pd: string }
let seq = 0
const itemNovo = (): Item => ({ k: ++seq, produtoId: null, qtd: '', unidade: 't', pn: '', pd: '' })
const itemDe = (v: ItemRascunho, id?: number): Item => ({ k: ++seq, id, produtoId: v.produtoId, qtd: numParaCampo(v.quantidade), unidade: v.unidade, pn: numParaCampo(v.precoNormal), pd: v.precoDesconto !== v.precoNormal ? numParaCampo(v.precoDesconto) : '' })
function avaliar(i: Item) {
  const q = parseNum(i.qtd), n = parseNum(i.pn), d = i.pd.trim() !== '' ? parseNum(i.pd) : n
  const vazio = i.produtoId === null && !i.qtd.trim() && !i.pn.trim() && !i.pd.trim()
  const falta = i.produtoId === null ? 'Escolha o produto' : !(q > 0) ? 'Digite a quantidade' : !(n > 0) ? 'Digite o preço' : !(d > 0) ? 'Confira o preço com desconto' : ''
  const calc = q > 0 && n > 0 && d > 0 ? calcVenda({ quantidade: q, precoNormal: n, precoDesconto: d }) : null
  return { q, n, d, vazio, falta, calc }
}

export function Lancar({ editarId }: { editarId?: number }) {
  const parceiros = useLive(() => db.parceiros.where('ativo').equals(1).sortBy('nome'), [])
  const todosParceiros = useLive(() => db.parceiros.toArray(), [])
  const produtos = useLive(() => db.produtos.toArray(), [])
  const vendas = useLive(() => db.vendas.toArray(), [])
  const originais = useMemo(() => (editarId && vendas ? doMesmoPedido(vendas, editarId) : []), [editarId, vendas])

  const [rasc] = useState<Rascunho | null>(() => (editarId ? null : pegarRascunho()))
  const [data, setData] = useState(rasc?.data ?? hoje())
  const [parceiroId, setParceiroId] = useState<number | null>(rasc?.parceiroId ?? null)
  const [itens, setItens] = useState<Item[]>(() => (rasc?.itens?.length ? rasc.itens.map((i) => itemDe(i)) : [itemNovo()]))
  const [atual, setAtual] = useState(0)
  const [faturado, setFaturado] = useState(!!rasc?.faturado)
  const [dataFat, setDataFat] = useState(rasc?.dataFaturamento ?? hoje())
  const [mexeuFat, setMexeuFat] = useState(false)
  const [obs, setObs] = useState(rasc?.obs ?? '')
  const [comObs, setComObs] = useState(!!rasc?.obs)
  const [folha, setFolha] = useState<'' | 'parceiro' | 'produto' | 'novo' | 'excluir'>('')
  const [busca, setBusca] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Ao editar, preenche o formulário com a venda existente (uma vez).
  const [carregou, setCarregou] = useState(false)
  useEffect(() => {
    if (!editarId || carregou || !originais.length) return
    const v = originais[0]
    setCarregou(true); setParceiroId(v.parceiroId); setData(v.data); setItens(originais.map((x) => itemDe(x, x.id)))
    setAtual(Math.max(0, originais.findIndex((x) => x.id === editarId)))
    setFaturado(originais.every((x) => x.faturado === 1)); setDataFat(originais.find((x) => x.dataFaturamento)?.dataFaturamento ?? hoje())
    setObs(v.obs); setComObs(!!v.obs)
  }, [editarId, originais, carregou])
  const emParte = !mexeuFat && originais.some((x) => x.faturado === 1) && originais.some((x) => x.faturado === 0)

  const recentes = useMemo(() => [...(vendas ?? [])].sort((a, b) => b.criadoEm - a.criadoEm || (b.id ?? 0) - (a.id ?? 0)), [vendas])
  const ordemParceiros = useMemo(() => {
    const vistos = [...new Set(recentes.map((v) => v.parceiroId))]
    const pos = (id: number) => { const i = vistos.indexOf(id); return i < 0 ? 9999 : i }
    return [...(parceiros ?? [])].sort((a, b) => pos(a.id!) - pos(b.id!))
  }, [parceiros, recentes])

  const item = itens[atual] ?? itens[0], ii = itens.indexOf(item)
  const { produtoId, qtd, unidade, pn, pd } = item
  const mudar = (m: Partial<Item>) => setItens((l) => l.map((x) => (x.k === item.k ? { ...x, ...m } : x)))
  const produto = produtos?.find((p) => p.id === produtoId)
  const parceiro = todosParceiros?.find((p) => p.id === parceiroId)
  const ultima = editarId ? undefined : recentes.find((v) => v.origem === 'manual' && parceiros?.some((p) => p.id === v.parceiroId) && doMesmoPedido(recentes, v.id!).every((x) => produtos?.some((p) => p.id === x.produtoId && p.ativo)))
  const itensUltima = ultima ? doMesmoPedido(recentes, ultima.id!) : []
  const repetir = () => { setParceiroId(ultima!.parceiroId); setItens(itensUltima.map((v) => itemDe(v))); setAtual(0) }
  const ids = new Set(originais.map((x) => x.id))
  const ultimoPreco = parceiroId === null || produtoId === null ? undefined
    : (vendas ?? []).filter((v) => v.parceiroId === parceiroId && v.produtoId === produtoId && v.unidade === unidade && !ids.has(v.id)).sort((a, b) => b.data.localeCompare(a.data) || (b.id ?? 0) - (a.id ?? 0))[0]

  const { q, n, d, calc } = avaliar(item)
  const cheios = itens.filter((i, x) => x === 0 || !avaliar(i).vazio) // um produto a mais que ficou em branco não atrapalha
  const varios = itens.length > 1
  const pendente = cheios.find((i) => avaliar(i).falta)
  const faltaItem = pendente ? avaliar(pendente).falta + (varios ? ` (produto ${itens.indexOf(pendente) + 1})` : '') : ''
  const falta = parceiroId === null ? 'Escolha o parceiro' : faltaItem || (!data ? 'Escolha a data' : '')
  const tot = cheios.reduce((s, i) => { const c = avaliar(i).calc; return c ? { valor: s.valor + c.valor, bruto: s.bruto + c.bruto } : s }, { valor: 0, bruto: 0 })
  const desconto = tot.bruto - tot.valor
  const pode = !falta && !salvando

  const escolherProduto = (p: Produto) => { mudar({ produtoId: p.id!, unidade: p.unidade }); setFolha('') }
  const andar = (s: 1 | -1) => { const v = Math.max(0, (Number.isFinite(q) ? q : 0) + s * passoDe(unidade)); mudar({ qtd: v ? numParaCampo(Math.round(v * 1000) / 1000) : '' }) }
  const adicionar = () => {
    const branco = itens.findIndex((i, x) => x > 0 && avaliar(i).vazio)
    if (branco >= 0) setAtual(branco); else { setItens([...itens, itemNovo()]); setAtual(itens.length) }
    abrir('produto')
  }
  const tirar = (k: number) => {
    const resto = itens.filter((x) => x.k !== k), fica = resto.findIndex((x) => x.k === item.k)
    setItens(resto); setAtual(fica >= 0 ? fica : Math.max(0, Math.min(ii, resto.length - 1)))
  }

  const salvar = async () => {
    if (!pode || parceiroId === null) return
    setSalvando(true)
    try {
      const pedido = cheios.length > 1 ? originais.find((x) => x.pedido)?.pedido ?? Date.now() : undefined
      const criadoEm = Date.now()
      const primeiro = await db.transaction('rw', db.vendas, async () => {
        const antigas = new Map((editarId ? await db.vendas.bulkGet([...ids] as number[]) : []).filter((x): x is Venda => !!x).map((x) => [x.id!, x]))
        const sairam = [...antigas.keys()].filter((id) => !cheios.some((i) => i.id === id))
        if (sairam.length) await db.vendas.bulkDelete(sairam)
        let um = 0
        for (const i of cheios) {
          const v = i.id ? antigas.get(i.id) : undefined, a = avaliar(i)
          const linha = v && v.produtoId === i.produtoId ? v.linha : produtos!.find((p) => p.id === i.produtoId)!.linha
          // Sem mexer em "faturada", cada produto que já existia fica como estava (a planilha do BI pode ter dado baixa só em um).
          const fat = v && !mexeuFat ? { faturado: v.faturado, dataFaturamento: v.dataFaturamento } : { faturado: (faturado ? 1 : 0) as 1 | 0, dataFaturamento: faturado ? dataFat || hoje() : null }
          const base = { data, parceiroId, produtoId: i.produtoId!, linha, quantidade: a.q, unidade: i.unidade, precoNormal: a.n, precoDesconto: a.d, ...fat, obs: obs.trim(), pedido }
          // Se deixou de ser faturada, a nota conferida no BI também não vale mais.
          const id = v ? (await db.vendas.update(v.id!, { ...base, chave: v.origem === 'importada' ? v.chave : chaveVenda(base), ...(fat.faturado ? {} : { dataNotaBI: undefined }) }), v.id!)
            : ((await db.vendas.add({ ...base, origem: 'manual', chave: chaveVenda(base), criadoEm })) as number)
          um ||= id
        }
        return um
      })
      if (editarId) voltar('vendas'); else trocar('lancar/ok/' + primeiro)
    } finally { setSalvando(false) }
  }
  const excluir = async () => { if (editarId) { await db.vendas.bulkDelete([...ids] as number[]); voltar('vendas') } }

  const acha = (s: string) => s.toLowerCase().includes(busca.trim().toLowerCase())
  function abrir(f: typeof folha) { setBusca(''); setFolha(f) }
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
        {ultima && parceiroId === null && itens.every((i) => avaliar(i).vazio) && (
          <button type="button" class="rep" onClick={repetir}>
            <Icone n="rotate-ccw" t={22} />
            <span><b>Repetir a última venda</b><small>{parceiros?.find((p) => p.id === ultima.parceiroId)?.nome}, {itensUltima.length > 1 ? `${itensUltima.length} produtos` : `${nomeProduto(produtos?.find((p) => p.id === ultima.produtoId))}, ${fmtQtd(ultima.quantidade)} ${ultima.unidade}`}</small></span>
          </button>
        )}
        {data && !data.startsWith(String(ANO)) && <p class="dica" style="margin:8px 4px 0">Com data de {data.slice(0, 4)}, esta venda não conta na meta de {ANO}.</p>}

        <div class="lbl">Parceiro</div>
        <div class="chips" id="parceiros">
          {visiveis.map((p) => <button key={p.id} type="button" class={'chip' + (parceiroId === p.id ? ' on' : '')} onClick={() => setParceiroId(p.id!)}>{p.nome}</button>)}
          {parceiroId !== null && parceiro && !visiveis.some((p) => p.id === parceiroId) && <button type="button" class="chip on">{parceiro.nome}</button>}
          {ordemParceiros.length > 4 && <button type="button" class="chip" onClick={() => abrir('parceiro')}>Outro</button>}
        </div>

        {itens.map((i, x) => i.k !== item.k ? <Fechado key={i.k} i={i} n={x + 1} produtos={produtos} abrir={() => setAtual(x)} tirar={() => tirar(i.k)} /> : (
          <div key={i.k} class={varios ? 'aberto' : ''}>
            <div class="lbl row"><span>{varios ? `Produto ${x + 1}` : 'Produto'}</span>{varios && <button type="button" class="tirar" onClick={() => tirar(i.k)}>Tirar</button>}</div>
            <button type="button" class="field" id="produto" onClick={() => abrir('produto')}>
              {produto ? <span class="tx"><b>{nomeProduto(produto)}</b><small>{produto.linha}</small></span> : <span style="color:var(--mut)">Escolher produto</span>}
              <Icone n="chevron-down" t={20} />
            </button>

            <div class="lbl">Quantidade</div>
            <div class="qty">
              <button type="button" aria-label="Diminuir" onClick={() => andar(-1)}><Icone n="minus" t={24} /></button>
              <div class="meio">
                <input id="qtd" inputMode="decimal" placeholder="0" aria-label="Quantidade" value={qtd} style={{ width: Math.max(1, qtd.length) * 0.62 + 0.3 + 'em' }} onFocus={(e) => (e.target as HTMLInputElement).select()} onInput={(e) => mudar({ qtd: texto(e) })} />
                <select id="unidade" aria-label="Unidade" value={unidade} onChange={(e) => mudar({ unidade: (e.target as HTMLSelectElement).value as Unidade })}>{UNIDADES.map((u) => <option key={u} value={u} label={u}>{u}</option>)}</select>
              </div>
              <button type="button" aria-label="Aumentar" onClick={() => andar(1)}><Icone n="plus" t={24} /></button>
            </div>
            {produto && produto.unidade !== unidade && <p class="dica">Este produto costuma ser vendido em {NOME_UN[produto.unidade]}.</p>}

            <div class="two">
              <div><label class="lbl" for="pn">Preço normal por {unidade}</label><input id="pn" class="field n" inputMode="decimal" placeholder="0,00" value={pn} onInput={(e) => mudar({ pn: texto(e) })} /></div>
              <div><label class="lbl" for="pd">Com desconto</label><input id="pd" class="field n" inputMode="decimal" placeholder={pn || '0,00'} value={pd} onInput={(e) => mudar({ pd: texto(e) })} /></div>
            </div>
            {ultimoPreco && <p class="dica" id="ultimo-preco">Último preço para {parceiro?.nome}: <b>{fmtR(ultimoPreco.precoDesconto)}</b> em {fmtDiaMes(ultimoPreco.data)}</p>}
            {calc && d > n && <div class="aviso">O preço com desconto está maior que o preço normal. Confira os valores.</div>}
          </div>
        ))}
        <button type="button" class="btn2 mais-prod" id="mais-produto" disabled={!!avaliar(item).falta} onClick={adicionar}><Icone n="plus" t={20} />Adicionar produto</button>

        <Interruptor rotulo={emParte ? 'Faturada em parte. Marcar tudo' : 'Já foi faturada'} ligado={faturado} onChange={(v) => { setMexeuFat(true); setFaturado(v); if (v) setDataFat(hoje()) }} />
        {faturado && <CampoData valor={dataFat} onChange={(v) => { setMexeuFat(true); setDataFat(v) }} rotulo="Data do faturamento" />}
        {comObs ? <input class="field" style="margin-top:10px" placeholder="Observação" value={obs} onInput={(e) => setObs(texto(e))} />
          : <button type="button" class="mais-obs" onClick={() => setComObs(true)}><Icone n="plus" t={18} />Observação</button>}
        {editarId && <button class="lnk perigo" onClick={() => abrir('excluir')}>Excluir esta venda</button>}
      </div>

      <div class="salvar">
        <div><small id="resumo">{falta || (cheios.length > 1 ? `${cheios.length} produtos, ` : '') + (desconto > 0.004 ? `${cheios.length > 1 ? 'desconto' : 'Desconto'} de ${fmtPct((desconto / tot.bruto) * 100)} (${fmtR(desconto)})` : cheios.length > 1 ? 'sem desconto' : 'Sem desconto')}</small><b id="total">{fmtR(tot.valor)}</b></div>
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
        <p class="mut" style="margin:0 4px">{originais.length > 1 ? `Os ${originais.length} produtos desta venda saem juntos. ` : ''}Esta ação não pode ser desfeita.</p>
        <button class="btn" style="background:var(--perigo);color:#fff" onClick={excluir}>Excluir</button>
        <button class="btn2" onClick={() => setFolha('')}>Cancelar</button>
      </Folha>
    </>
  )
}

/** Produto já preenchido, recolhido em uma linha. */
function Fechado({ i, n, produtos, abrir, tirar }: { i: Item; n: number; produtos?: Produto[]; abrir: () => void; tirar: () => void }) {
  const p = produtos?.find((x) => x.id === i.produtoId), a = avaliar(i)
  return (
    <div class="fechado">
      <button type="button" class="ab" aria-label={`Abrir produto ${n}`} onClick={abrir}>
        <span style="min-width:0"><b>{p ? nomeProduto(p) : `Produto ${n}`}</b><small class={a.falta ? 'pend' : ''}>{a.falta || `${fmtQtd(a.q)} ${i.unidade} a ${fmtR(a.d)}`}</small></span>
        {a.calc && <b class="v">{fmtR(a.calc.valor)}</b>}
      </button>
      <button type="button" class="xis" aria-label={`Tirar produto ${n}`} onClick={tirar}><Icone n="x" t={19} /></button>
    </div>
  )
}

export function VendaLancada({ id }: { id: number }) {
  useCorDoTopo(true)
  const dados = useLive(async () => {
    const v = await db.vendas.get(id)
    if (!v) return null
    const [parceiro, produtos, vendas, budgetMensal, parceiros] = await Promise.all([db.parceiros.get(v.parceiroId), db.produtos.toArray(), db.vendas.toArray(), db.budgetMensal.toArray(), db.parceiros.toArray()])
    return { v, itens: doMesmoPedido(vendas, id), parceiro, produtos, vendas, budgetMensal, parceiros }
  }, [id])
  const [desfazendo, setDesfazendo] = useState(false)

  if (dados === null && !desfazendo) return <><Cabecalho titulo="Venda" voltarPara="painel" /><div class="main"><div class="vazio"><b>Esta venda não existe mais</b><button class="btn" onClick={() => trocar('lancar')}>Lançar outra</button></div></div></>
  if (!dados) return <div class="full hero" />
  const { v, itens, parceiro, produtos, vendas, budgetMensal } = dados
  const valor = itens.reduce((s, x) => s + calcVenda(x).valor, 0), ym = mesDe(v.data), mes = +ym.slice(5), noAno = v.data.startsWith(String(ANO))
  const soma = (f: (x: Venda) => boolean) => vendas.filter(f).reduce((s, x) => s + calcVenda(x).valor, 0)
  const doMes = soma((x) => mesDe(x.data) === ym)
  const budget = budgetMensal.filter((b) => b.ano === +ym.slice(0, 4) && b.mes === mes).reduce((s, b) => s + b.valor, 0)
  const pct = budget > 0 ? (doMes / budget) * 100 : 0, antes = budget > 0 ? ((doMes - valor) / budget) * 100 : 0
  const doParceiro = soma((x) => x.parceiroId === v.parceiroId && x.data.slice(0, 4) === v.data.slice(0, 4))
  const metaP = parceiro && noAno ? totalBudget(parceiro.budget) : 0
  const p = calcularPainel({ vendas, budgetMensal, historico: [], parceiros: dados.parceiros, hoje: hoje() })

  const desfazer = async () => {
    setDesfazendo(true)
    guardarRascunho({ data: v.data, parceiroId: v.parceiroId, faturado: v.faturado === 1, dataFaturamento: v.dataFaturamento, obs: v.obs, itens })
    await db.vendas.bulkDelete(itens.map((x) => x.id!))
    trocar('lancar')
  }
  return (
    <div class="full">
      <div class="hero" style="flex:1 0 auto;display:flex;flex-direction:column">
        <div class="done">
          <span class="tick"><Icone n="check" t={44} /></span>
          <h1>Venda salva</h1>
          <div class="num">{fmtR(valor)}</div>
          <div class="sub">{parceiro?.nome}, {itens.length > 1 ? `${itens.length} produtos` : `${fmtQtd(v.quantidade)} ${v.unidade} de ${nomeProduto(produtos.find((p) => p.id === v.produtoId))}`}</div>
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

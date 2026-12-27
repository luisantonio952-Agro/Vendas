import { useEffect, useState } from 'preact/hooks'
import { db, LINHAS, ANO, type Campanha, type FormaPag, type Linha } from '../db'
import { ir, useLive, voltar } from '../hooks'
import { Cabecalho, CampoData, Folha, Interruptor, Seg, useCorDoTopo } from '../ui'
import { Icone } from '../icones'
import { calcCampanha, encerrada, vendasDaCampanha, FORMA_ROTULO, FORMA_UN, nomeFaixa, NOMES_FAIXA, pctMeta, type Visao } from '../campanha'
import { cardCampanha, type FormatoCard } from '../cardCampanha'
import { EntregaArquivo } from './Dados'
import { difDias, fmtBRL, fmtCurto, fmtData, fmtDiaMes, fmtQtd, fmtR, hoje, nomeProduto, numParaCampo, parseNum } from '../lib'

const resumoLinhas = (c: Campanha) => (c.linhas.length === 0 || c.linhas.length === LINHAS.length ? 'todas as linhas' : 'só ' + c.linhas.join(' e '))
const unQ = (v: Visao, f: FormaPag) => `${fmtQtd(v.qtd)} ${FORMA_UN[f]}`

/** Barra da meta com as três faixas marcadas. */
export function Escala({ c, v }: { c: Campanha; v: Visao }) {
  const topo = Math.max(c.faixas[2].pct * 1.08, 100)
  const x = (p: number) => Math.min(100, (p / topo) * 100)
  // Afasta os rótulos que ficariam um em cima do outro.
  const rot = c.faixas.map((f) => x(f.pct))
  for (let i = 1; i < 3; i++) if (rot[i] - rot[i - 1] < 13) { const m = (13 - (rot[i] - rot[i - 1])) / 2; rot[i - 1] -= m; rot[i] += m }
  return (
    <div class="esc"><div style={{ width: x(v.pct) + '%' }} />{c.faixas.map((f, i) => <><u key={'u' + i} style={{ left: x(f.pct) + '%' }} /><em key={'e' + i} style={{ left: Math.min(95, rot[i]) + '%' }}>{fmtQtd(f.pct)}%</em></>)}</div>
  )
}

export function ListaCampanhas() {
  const dados = useLive(async () => ({ campanhas: await db.campanhas.toArray(), vendas: await db.vendas.toArray(), parceiros: await db.parceiros.toArray() }), [])
  const [filtro, setFiltro] = useState<'ativas' | 'encerradas' | 'todas'>('ativas')
  const h = hoje()
  const todas = dados?.campanhas ?? []
  const nomes = new Map((dados?.parceiros ?? []).map((p) => [p.id!, p.nome]))
  const ativas = todas.filter((c) => !encerrada(c, h))
  const exib = todas.filter((c) => filtro === 'todas' || (filtro === 'ativas') === !encerrada(c, h)).sort((a, b) => b.inicio.localeCompare(a.inicio))
  return (
    <>
      <Cabecalho titulo="Campanhas" direita={<button class="d" onClick={() => ir('mais/campanhas/novo')}><Icone n="plus" t={18} />Nova</button>} />
      <div class="main">
        <div class="fchips">
          <button class={'fc' + (filtro === 'ativas' ? ' on' : '')} onClick={() => setFiltro('ativas')}>Ativas ({ativas.length})</button>
          <button class={'fc' + (filtro === 'encerradas' ? ' on' : '')} onClick={() => setFiltro('encerradas')}>Encerradas ({todas.length - ativas.length})</button>
          <button class={'fc' + (filtro === 'todas' ? ' on' : '')} onClick={() => setFiltro('todas')}>Todas</button>
        </div>
        {dados && exib.length === 0 && <div class="vazio"><b>Nenhuma campanha aqui</b>Crie uma campanha para um parceiro, com meta e faixas de premiação.<button class="btn" onClick={() => ir('mais/campanhas/novo')}>Nova campanha</button></div>}
        {exib.map((c) => {
          const { faturado: f, lancado: l } = calcCampanha(c, dados!.vendas)
          return (
            <button key={c.id} class="card cpa" onClick={() => ir('mais/campanhas/' + c.id)}>
              <div class="row" style="align-items:flex-start">
                <div style="min-width:0"><h3>{nomes.get(c.parceiroId) ?? '—'}</h3><small class="mut">{c.nome.trim() ? c.nome.trim() + ', ' : ''}{resumoLinhas(c)}, até {fmtDiaMes(c.fim)}</small></div>
                <b class="big2">{pctMeta(f.pct)}%</b>
              </div>
              <Escala c={c} v={f} />
              <div class="row"><span>{f.faltaProxima ? <>Faltam <b>{fmtCurto(f.faltaProxima)}</b> para o {nomeFaixa(f.faixa + 1).toLowerCase()}</> : 'Última faixa atingida'}</span>{f.faixa >= 0 && <span class="tag" data-faixa={f.faixa}>{nomeFaixa(f.faixa)}</span>}</div>
              {(f.premio > 0 || l.premio > 0) && <div class="mut" style="margin-top:3px">{f.premio > 0 ? `Prêmio do parceiro hoje: ${fmtR(f.premio)}` : `Com o que já foi lançado: ${fmtR(l.premio)}`}</div>}
            </button>
          )
        })}
      </div>
    </>
  )
}

export function FormCampanha({ id }: { id: number | null }) {
  const atual = useLive(() => (id ? db.campanhas.get(id) : undefined), [id])
  const parceiros = useLive(() => db.parceiros.toArray(), [])
  const [parceiroId, setParceiroId] = useState<number | ''>('')
  const [nome, setNome] = useState('')
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [inicio, setInicio] = useState(`${ANO}-01-01`)
  const [fim, setFim] = useState(`${ANO}-12-31`)
  const [meta, setMeta] = useState('')
  const [forma, setForma] = useState<FormaPag>('t')
  const [pcts, setPcts] = useState(['90', '100', '120'])
  const [vals, setVals] = useState(['15', '30', '50'])
  const [carregou, setCarregou] = useState(false)
  const [erro, setErro] = useState('')
  const [excluir, setExcluir] = useState(false)

  useEffect(() => {
    if (!atual || carregou) return
    setCarregou(true); setParceiroId(atual.parceiroId); setNome(atual.nome); setLinhas(atual.linhas); setInicio(atual.inicio); setFim(atual.fim)
    setMeta(numParaCampo(atual.meta)); setForma(atual.forma); setPcts(atual.faixas.map((f) => numParaCampo(f.pct))); setVals(atual.faixas.map((f) => numParaCampo(f.valor)))
  }, [atual, carregou])

  const metaN = parseNum(meta)
  const nPct = pcts.map(parseNum), nVal = vals.map(parseNum)
  const alternar = (l: Linha) => setLinhas(linhas.includes(l) ? linhas.filter((x) => x !== l) : [...linhas, l])
  const todas = linhas.length === 0
  const un = FORMA_UN[forma]

  const salvar = async () => {
    if (parceiroId === '') return setErro('Escolha o parceiro.')
    if (!inicio || !fim) return setErro('Preencha as datas de início e fim.')
    if (fim < inicio) return setErro('O fim precisa ser depois do início.')
    if (!(metaN > 0)) return setErro('Digite a meta em R$.')
    if (nPct.some((n) => !(n > 0)) || nVal.some((n) => !Number.isFinite(n) || n < 0)) return setErro('Confira as faixas: % e valor por ' + un + '.')
    if (!(nPct[0] < nPct[1] && nPct[1] < nPct[2])) return setErro('As % das faixas precisam crescer: start, cheio, extra.')
    const reg = { parceiroId: Number(parceiroId), nome: nome.trim(), linhas: linhas.length === LINHAS.length ? [] : linhas, inicio, fim, meta: metaN, forma,
      faixas: [0, 1, 2].map((i) => ({ pct: nPct[i], valor: nVal[i] })) as Campanha['faixas'], criadoEm: atual?.criadoEm ?? Date.now() }
    if (id) await db.campanhas.update(id, reg); else await db.campanhas.add(reg)
    voltar('mais/campanhas')
  }
  const apagar = async () => { if (id) { await db.campanhas.delete(id); ir('mais/campanhas') } }
  const ativos = (parceiros ?? []).filter((p) => p.ativo || p.id === atual?.parceiroId).sort((a, b) => a.nome.localeCompare(b.nome))

  return (
    <>
      <Cabecalho titulo={id ? 'Editar campanha' : 'Nova campanha'} voltarPara="mais/campanhas" />
      <div class="main">
        <div class="lbl" style="margin-top:4px">Parceiro</div>
        <select class="field" value={String(parceiroId)} onChange={(e) => { setParceiroId(Number((e.target as HTMLSelectElement).value) || ''); setErro('') }}>
          <option value="">Escolher parceiro</option>
          {ativos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <div class="lbl">Nome (opcional)</div>
        <input class="field" value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} placeholder="Ex.: Campanha 2º semestre" />
        <div class="lbl">Linhas que contam</div>
        <div class="fchips" style="flex-wrap:wrap">
          <button class={'fc' + (todas ? ' on' : '')} onClick={() => setLinhas([])}>Todas</button>
          {LINHAS.map((l) => <button key={l} class={'fc' + (linhas.includes(l) ? ' on' : '')} onClick={() => alternar(l)}>{l}</button>)}
        </div>
        <div class="two" style="gap:8px">
          <div style="flex:1"><div class="lbl">Início</div><CampoData valor={inicio} onChange={setInicio} rotulo="Início" /></div>
          <div style="flex:1"><div class="lbl">Fim</div><CampoData valor={fim} onChange={setFim} rotulo="Fim" /></div>
        </div>
        <div class="lbl">Meta da campanha (R$ faturado)</div>
        <input class="field" inputMode="decimal" value={meta} onInput={(e) => setMeta((e.target as HTMLInputElement).value)} placeholder="Ex.: 600.000" />
        <div class="lbl">Forma de pagamento</div>
        <Seg opcoes={[['t', 'Por tonelada'], ['kg', 'Por kg'], ['L', 'Por litro']] as [FormaPag, string][]} valor={forma} onChange={setForma} />
        <div class="lbl">Faixas de premiação</div>
        {NOMES_FAIXA.map((n, i) => (
          <div key={n} style="display:grid;grid-template-columns:.85fr .8fr 1.15fr;gap:7px;align-items:center;margin-bottom:7px">
            <b style="font-size:14.5px;font-weight:640;padding-left:4px">{n}</b>
            <label class="field" style="padding:8px 10px;gap:4px"><input inputMode="decimal" aria-label={`${n} %`} value={pcts[i]} onInput={(e) => setPcts(pcts.map((p, k) => (k === i ? (e.target as HTMLInputElement).value : p)))} style="border:0;width:100%;min-width:0;font:inherit;background:transparent" /><small style="color:var(--mut)">%</small></label>
            <label class="field" style="padding:8px 10px;gap:4px"><input inputMode="decimal" aria-label={`${n} R$/${un}`} value={vals[i]} onInput={(e) => setVals(vals.map((p, k) => (k === i ? (e.target as HTMLInputElement).value : p)))} style="border:0;width:100%;min-width:0;font:inherit;background:transparent" /><small style="color:var(--mut)">R$/{un}</small></label>
          </div>
        ))}
        {metaN > 0 && <div class="okb">{NOMES_FAIXA.map((n, i) => `${i === 0 ? 'Start' : i === 1 ? 'Cheio' : 'Extra'}: `).map((t, i) => <span key={i}>{i > 0 ? ', ' : ''}{t}<b>{fmtBRL((metaN * (nPct[i] || 0)) / 100)}</b></span>)}
          <div class="mut" style="margin-top:4px">Meta em R$ faturado. O prêmio sai da quantidade real, em {un}.</div></div>}
        {erro && <div class="aviso">{erro}</div>}
        <button class="btn" onClick={salvar}>{id ? 'Salvar campanha' : 'Criar campanha'}</button>
        {id && <button class="lnk perigo" onClick={() => setExcluir(true)}>Excluir campanha</button>}
      </div>
      <Folha aberto={excluir} fechar={() => setExcluir(false)}>
        <h2>Excluir esta campanha?</h2>
        <div class="mut" style="margin:0 4px 8px">As vendas não são afetadas.</div>
        <button class="btn" style="background:var(--perigo);color:#fff" onClick={apagar}>Excluir</button>
        <button class="btn2" onClick={() => setExcluir(false)}>Cancelar</button>
      </Folha>
    </>
  )
}

export function DetalheCampanha({ id }: { id: number }) {
  useCorDoTopo(true)
  const dados = useLive(async () => ({ c: await db.campanhas.get(id), vendas: await db.vendas.toArray(), parceiros: await db.parceiros.toArray(), produtos: await db.produtos.toArray() }), [id])
  const [lista, setLista] = useState(false)
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null)
  const [mostrarNome, setMostrarNome] = useState(true)
  const [formato, setFormato] = useState<FormatoCard>('conversa')
  const [gerando, setGerando] = useState(false)
  if (!dados) return <div class="main cheia"><div class="hero" style="height:290px" /></div>
  const { c } = dados
  if (!c) return <><Cabecalho titulo="Campanha" voltarPara="mais/campanhas" /><div class="main"><div class="vazio"><b>Campanha não encontrada</b></div></div></>
  const nome = dados.parceiros.find((p) => p.id === c.parceiroId)?.nome ?? '—'
  const r = calcCampanha(c, dados.vendas)
  const un = FORMA_UN[c.forma]
  const vendasC = vendasDaCampanha(c, dados.vendas).sort((a, b) => b.data.localeCompare(a.data))
  const prod = new Map(dados.produtos.map((p) => [p.id!, p]))
  const fazerCard = async (mostrar: boolean, fm: FormatoCard = formato) => {
    setGerando(true)
    try { const blob = await cardCampanha(c, nome, r, mostrar, fm); setCard((ant) => { if (ant) URL.revokeObjectURL(ant.url); return { blob, url: URL.createObjectURL(blob) } }) } finally { setGerando(false) }
  }
  const abrirCard = () => fazerCard(mostrarNome)
  const nomeArq = `${formato === 'status' ? 'Status' : 'Card'} campanha ${nome}${c.nome.trim() ? ' ' + c.nome.trim() : ''}.png`
  const f = r.faturado, l = r.lancado, prox = c.faixas[f.faixa + 1], aFaturar = l.valor - f.valor
  const h = hoje(), dias = difDias(h, c.fim)
  // Estimativa do prêmio na próxima faixa: mantém o mesmo valor por unidade do que já foi faturado.
  const estimado = prox && f.valor > 0 && f.qtd > 0 && f.foraDaForma === 0 ? ((f.qtd * ((c.meta * prox.pct) / 100)) / f.valor) * prox.valor : null
  const curto = (i: number) => nomeFaixa(i).toLowerCase()
  return (
    <>
      <div class="main cheia">
        <div class="hero cp">
          <div class="topo"><button class="bk" aria-label="Voltar" onClick={() => voltar('mais/campanhas')}><Icone n="arrow-left" t={25} /></button><button class="pill" onClick={() => ir(`mais/campanhas/${id}/editar`)}>Editar</button></div>
          <div class="nm">{nome}</div>
          <div class="sub">{c.nome.trim() || 'Campanha'}, {resumoLinhas(c)}, de {fmtDiaMes(c.inicio)} a {fmtDiaMes(c.fim)}</div>
          <div class="pc"><div class="num">{pctMeta(f.pct)}%</div><div class="rt"><b>{fmtCurto(f.valor)}</b><small>faturados de {fmtCurto(c.meta)}</small></div></div>
          <Escala c={c} v={f} />
        </div>
        <div class="corpo">
          <section class="yel">
            {prox ? <b>Faltam {fmtCurto(f.faltaProxima ?? 0)} para o {curto(f.faixa + 1)}</b> : <b>Última faixa atingida</b>}
            <span>{f.faixa < 0 ? (estimado ? `Ao chegar lá, o prêmio do parceiro é de cerca de ${fmtR(Math.round(estimado / 10) * 10)}.` : `O prêmio começa em ${fmtQtd(c.faixas[0].pct)}% da meta.`)
              : prox && estimado ? `O prêmio do parceiro passa de ${fmtR(f.premio)} para cerca de ${fmtR(Math.round(estimado / 10) * 10)}.` : `Prêmio do parceiro hoje: ${fmtR(f.premio)}.`}
              {dias >= 0 && c.inicio <= h && dias <= 60 ? (dias === 0 ? ' Hoje é o último dia.' : dias === 1 ? ' Falta 1 dia.' : ` Faltam ${dias} dias.`) : dias < 0 ? ' Campanha encerrada.' : ''}</span>
          </section>
          <section class="cartao" id="faixas" style="margin-top:12px">
            {c.faixas.map((x, i) => {
              const ok = f.faixa >= i, nx = f.faixa + 1 === i
              return (
                <div class={'fx' + (ok ? ' ok' : nx ? ' nx' : '')} key={i}>
                  <span><Icone n={ok ? 'check' : nx ? 'target' : 'lock'} t={18} /></span>
                  <div><b>{NOMES_FAIXA[i]}</b><small>{fmtQtd(x.pct)}% da meta, {fmtCurto((c.meta * x.pct) / 100)}</small></div>
                  <div class="v"><b>{fmtR(x.valor)} por {un}</b><small>{f.faixa === i ? `Hoje: ${fmtR(f.premio)}` : ok ? 'Atingida' : `Faltam ${fmtCurto((c.meta * x.pct) / 100 - f.valor)}`}</small></div>
                </div>
              )
            })}
          </section>
          <section class="card">
            <div class="row"><h3>Faturado até agora</h3><b>{unQ(f, c.forma)}</b></div>
            <p class="mut" style="margin-top:3px">Sem média de preço: o prêmio é essa quantidade vezes o valor da faixa atingida. A faixa maior substitui a menor.</p>
          </section>
          {aFaturar > 0.005 && (
            <section class="card" id="a-faturar">
              <div class="row"><h3>Lançado e ainda não faturado</h3><b>{fmtCurto(aFaturar)}</b></div>
              <p class="mut" style="margin-top:3px">Se tudo faturar, a campanha chega a {pctMeta(l.pct)}%{l.premio > 0 ? ` e o prêmio vai a ${fmtR(l.premio)}` : ''}.</p>
            </section>
          )}
          {l.foraDaForma > 0 && <div class="aviso">{l.foraDaForma} {l.foraDaForma === 1 ? 'venda está' : 'vendas estão'} em unidade que não dá para somar em {un} (conta no valor em R$, mas não na quantidade).</div>}
          <div class="two"><button class="btn" id="btn-card" disabled={gerando} onClick={abrirCard}><Icone n="image" t={20} />{gerando ? 'Gerando…' : 'Card'}</button><button class="btn2" onClick={() => ir('mais/relatorios/campanha/' + id)}><Icone n="file-text" t={20} />PDF</button></div>
          <button class="lnk" onClick={() => setLista(!lista)}>{lista ? 'Esconder vendas' : `Ver vendas da campanha (${vendasC.length})`}</button>
          {lista && vendasC.length > 0 && <section class="cartao" id="vendas-campanha">{vendasC.map((v) => (
            <div class="vd" key={v.id}><button class="ab" onClick={() => ir('lancar/editar/' + v.id)}>
              <span style="min-width:0"><b>{nomeProduto(prod.get(v.produtoId))}</b><small>{fmtDiaMes(v.data)}, {fmtQtd(v.quantidade)} {v.unidade}</small></span>
              <span class="v"><b>{fmtR(v.quantidade * v.precoDesconto)}</b><small class={v.faturado ? '' : 'pend'}>{v.faturado ? 'Faturada' : 'A faturar'}</small></span></button></div>
          ))}</section>}
        </div>
      </div>
      <Folha aberto={!!card} fechar={() => { if (card) URL.revokeObjectURL(card.url); setCard(null) }}>
        <h2>Card para o WhatsApp</h2>
        <div class="mut" style="margin:0 4px 8px">Só percentuais e quantidade, sem valores em R$.</div>
        <Seg opcoes={[['conversa', 'Para conversa'], ['status', 'Em pé, para status']] as [FormatoCard, string][]} valor={formato} onChange={(x) => { setFormato(x); fazerCard(mostrarNome, x) }} />
        {card && <img id="card-img" src={card.url} alt="Card da campanha" style="display:block;margin:10px auto 0;max-width:100%;max-height:430px;border-radius:10px;border:1px solid var(--ln)" />}
        <Interruptor rotulo="Mostrar o nome do parceiro" ligado={mostrarNome} onChange={(v) => { setMostrarNome(v); fazerCard(v) }} />
        {card && <div style="margin-top:8px"><EntregaArquivo blob={card.blob} nome={nomeArq} tipo="image/png" /></div>}
        <button class="lnk" onClick={() => { if (card) URL.revokeObjectURL(card.url); setCard(null) }}>Fechar</button>
        {gerando && <div class="nota">Gerando…</div>}
      </Folha>
    </>
  )
}


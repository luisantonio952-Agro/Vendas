import { useEffect, useState } from 'preact/hooks'
import { db, LINHAS, ANO, type Campanha, type FormaPag, type Linha } from '../db'
import { ir, useLive, voltar } from '../hooks'
import { Cabecalho, CampoData, Folha, Interruptor, Seg } from '../ui'
import { calcCampanha, encerrada, FORMA_ROTULO, FORMA_UN, nomeFaixa, NOMES_FAIXA, type Visao } from '../campanha'
import { cardCampanha } from '../cardCampanha'
import { EntregaArquivo } from './Dados'
import { fmtBRL, fmtData, fmtPct, fmtQtd, hoje, nomeProduto, numParaCampo, parseNum } from '../lib'

const resumoLinhas = (c: Campanha) => (c.linhas.length === 0 || c.linhas.length === LINHAS.length ? 'Toda a linha' : 'Só ' + c.linhas.join(' + '))
const tituloCampanha = (c: Campanha, nomeParc: string) => (c.nome.trim() ? `${nomeParc} · ${c.nome.trim()}` : nomeParc)
const unQ = (v: Visao, f: FormaPag) => `${fmtQtd(v.qtd)} ${FORMA_UN[f]}`

export function Escala({ c, v }: { c: Campanha; v: Visao }) {
  const topo = Math.max(c.faixas[2].pct * 1.1, 100)
  const x = (p: number) => Math.min(100, (p / topo) * 100) + '%'
  return (
    <div class="esc" style="position:relative;height:12px;background:#eee7df;border-radius:6px;margin:12px 0 20px">
      <div style={{ height: '100%', width: x(v.pct), background: '#245D50', borderRadius: '6px' }} />
      {c.faixas.map((f, i) => (
        <span key={i}>
          <span style={{ position: 'absolute', top: '-3px', left: x(f.pct), width: '2px', height: '18px', background: '#512F2E' }} />
          <span style={{ position: 'absolute', top: '17px', left: x(f.pct), transform: i === 0 ? 'translateX(-85%)' : i === 1 ? 'translateX(-5%)' : 'translateX(-50%)', fontSize: '9.5px', color: '#512F2E', fontWeight: 700 }}>{f.pct}%</span>
        </span>
      ))}
    </div>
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
      <Cabecalho titulo="Campanhas" voltarPara="mais" direita={<button class="d" onClick={() => ir('mais/campanhas/novo')}>＋ Nova</button>} />
      <div class="main">
        <div class="fchips">
          <button class={'fc' + (filtro === 'ativas' ? ' on' : '')} onClick={() => setFiltro('ativas')}>Ativas ({ativas.length})</button>
          <button class={'fc' + (filtro === 'encerradas' ? ' on' : '')} onClick={() => setFiltro('encerradas')}>Encerradas ({todas.length - ativas.length})</button>
          <button class={'fc' + (filtro === 'todas' ? ' on' : '')} onClick={() => setFiltro('todas')}>Todas</button>
        </div>
        {dados && exib.length === 0 && <div class="vazio"><b>Nenhuma campanha aqui</b>Crie uma campanha para um parceiro, com meta e faixas de premiação.<button class="btn" onClick={() => ir('mais/campanhas/novo')}>＋ Nova campanha</button></div>}
        {exib.map((c) => {
          const r = calcCampanha(c, dados!.vendas)
          const f = r.faturado
          return (
            <button key={c.id} class="card cpa" style="width:100%;text-align:left;font:inherit;display:block" onClick={() => ir('mais/campanhas/' + c.id)}>
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
                <div><b style="font-size:16px;color:#163C35">{tituloCampanha(c, nomes.get(c.parceiroId) ?? '—')}</b>
                  <div style="font-size:12.5px;color:#6b6460">{resumoLinhas(c)} · pago {FORMA_ROTULO[c.forma]} · {fmtData(c.inicio)} a {fmtData(c.fim)}</div></div>
                <span class="tag" data-faixa={f.faixa}>{nomeFaixa(f.faixa)}</span>
              </div>
              <Escala c={c} v={f} />
              <div class="ln"><span>Faturado</span><b>{fmtBRL(f.valor)} · {fmtPct(f.pct)}</b></div>
              {f.faixa >= 0 ? <div class="ln"><span>A receber (faturado)</span><b style="color:#512F2E">{fmtBRL(f.premio)}</b></div>
                : <div class="ln"><span>Falta para o start</span><b style="color:#512F2E">{fmtBRL(f.faltaProxima ?? 0)}</b></div>}
              <div class="ln"><span>Previsão (lançado)</span><b>{fmtBRL(r.lancado.premio)}</b></div>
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
      <Cabecalho titulo={id ? 'Editar campanha' : 'Nova campanha'} voltarPara="mais/campanhas" direita={<button class="d" onClick={salvar}>Salvar</button>} />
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
          <div key={n} style="display:grid;grid-template-columns:1.1fr .9fr 1fr;gap:6px;align-items:center;margin-bottom:6px">
            <b style="font-size:13px;color:#163C35">{n}</b>
            <label class="field" style="padding:8px 10px;gap:4px"><input inputMode="decimal" aria-label={`${n} %`} value={pcts[i]} onInput={(e) => setPcts(pcts.map((p, k) => (k === i ? (e.target as HTMLInputElement).value : p)))} style="border:0;width:100%;min-width:0;font:inherit;background:transparent" /><small style="color:#8a817b">%</small></label>
            <label class="field" style="padding:8px 10px;gap:4px"><input inputMode="decimal" aria-label={`${n} R$/${un}`} value={vals[i]} onInput={(e) => setVals(vals.map((p, k) => (k === i ? (e.target as HTMLInputElement).value : p)))} style="border:0;width:100%;min-width:0;font:inherit;background:transparent" /><small style="color:#8a817b">R$/{un}</small></label>
          </div>
        ))}
        {metaN > 0 && <div class="okb">{NOMES_FAIXA.map((n, i) => `${i === 0 ? 'Start' : i === 1 ? 'Cheio' : 'Extra'}: `).map((t, i) => <span key={i}>{i > 0 ? ' · ' : ''}{t}<b>{fmtBRL((metaN * (nPct[i] || 0)) / 100)}</b></span>)}
          <div style="font-size:12px;color:#4b4541;margin-top:4px">Meta em R$ faturado. O prêmio sai da quantidade real, em {un}.</div></div>}
        {erro && <div class="aviso">{erro}</div>}
        <button class="btn" onClick={salvar}>{id ? 'Salvar campanha' : 'Criar campanha'}</button>
        {id && <button class="lnk perigo" onClick={() => setExcluir(true)}>Excluir campanha</button>}
      </div>
      <Folha aberto={excluir} fechar={() => setExcluir(false)}>
        <h2>Excluir esta campanha?</h2>
        <div style="font-size:13px;color:#6b6460;margin-bottom:8px">As vendas não são afetadas.</div>
        <button class="btn" style="background:#9b2c2c" onClick={apagar}>Excluir</button>
        <button class="btn2" onClick={() => setExcluir(false)}>Cancelar</button>
      </Folha>
    </>
  )
}

function Caixa({ titulo, v, c, tracejada }: { titulo: string; v: Visao; c: Campanha; tracejada?: boolean }) {
  return (
    <div style={{ flex: 1, minWidth: 0, borderRadius: '14px', padding: '10px 11px', background: tracejada ? '#fff' : '#EAF1EC', border: tracejada ? '1.5px dashed #BFAE9F' : '1.5px solid #6B977F' }}>
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#245D50">{titulo}</div>
      <div style="font-size:15px;font-weight:800;color:#163C35;margin:2px 0">{fmtBRL(v.valor)}</div>
      <div style="font-size:11.5px;color:#4b4541;line-height:1.35">{fmtPct(v.pct)} da meta<br />{unQ(v, c.forma)} · <b>{nomeFaixa(v.faixa)}</b></div>
      <div style="font-size:15px;font-weight:800;color:#512F2E;margin-top:4px">{tracejada ? 'Previsão' : 'A receber'}<br />{fmtBRL(v.premio)}</div>
    </div>
  )
}

export function DetalheCampanha({ id }: { id: number }) {
  const dados = useLive(async () => ({ c: await db.campanhas.get(id), vendas: await db.vendas.toArray(), parceiros: await db.parceiros.toArray(), produtos: await db.produtos.toArray() }), [id])
  const [lista, setLista] = useState(false)
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null)
  const [mostrarNome, setMostrarNome] = useState(true)
  const [gerando, setGerando] = useState(false)
  if (!dados) return <><Cabecalho titulo="Campanha" voltarPara="mais/campanhas" /><div class="main"><div class="vazio">Carregando…</div></div></>
  const { c } = dados
  if (!c) return <><Cabecalho titulo="Campanha" voltarPara="mais/campanhas" /><div class="main"><div class="vazio"><b>Campanha não encontrada</b></div></div></>
  const nome = dados.parceiros.find((p) => p.id === c.parceiroId)?.nome ?? '—'
  const r = calcCampanha(c, dados.vendas)
  const un = FORMA_UN[c.forma]
  const vendasC = dados.vendas.filter((v) => v.parceiroId === c.parceiroId && v.data >= c.inicio && v.data <= c.fim && (c.linhas.length === 0 || c.linhas.includes(v.linha))).sort((a, b) => b.data.localeCompare(a.data))
  const prod = new Map(dados.produtos.map((p) => [p.id!, p]))
  const fazerCard = async (mostrar: boolean) => {
    setGerando(true)
    try { const blob = await cardCampanha(c, nome, r, mostrar); setCard((ant) => { if (ant) URL.revokeObjectURL(ant.url); return { blob, url: URL.createObjectURL(blob) } }) } finally { setGerando(false) }
  }
  const abrirCard = () => fazerCard(mostrarNome)
  const nomeArq = `Card campanha ${nome}${c.nome.trim() ? ' ' + c.nome.trim() : ''}.png`
  return (
    <>
      <Cabecalho titulo="Campanha" voltarPara="mais/campanhas" direita={<button class="d" onClick={() => ir(`mais/campanhas/${id}/editar`)}>Editar</button>} />
      <div class="main">
        <div style="font-size:18px;font-weight:800;color:#163C35;margin-top:2px">{nome}</div>
        <div style="font-size:12.5px;color:#6b6460">{c.nome.trim() ? c.nome.trim() + ' · ' : ''}{resumoLinhas(c)} · pago {FORMA_ROTULO[c.forma]}<br />{fmtData(c.inicio)} a {fmtData(c.fim)} · meta {fmtBRL(c.meta)}</div>
        <Escala c={c} v={r.faturado} />
        <div style="display:flex;gap:8px">
          <Caixa titulo="Faturado · vale o prêmio" v={r.faturado} c={c} />
          <Caixa titulo="Lançado · previsão" v={r.lancado} c={c} tracejada />
        </div>
        <div class="card" style="padding:8px 10px">
          <table class="tb" style="width:100%;border-collapse:collapse;font-size:12.5px">
            <thead><tr style="font-size:10.5px;text-transform:uppercase;color:#245D50;text-align:right"><th style="text-align:left">Faixa</th><th>Valor</th><th>R$/{un}</th><th>Faturado</th></tr></thead>
            <tbody>
              {c.faixas.map((f, i) => {
                const alvo = (c.meta * f.pct) / 100
                return (
                  <tr key={i} style="text-align:right;border-top:1px solid #f0ebe5">
                    <td style="text-align:left;padding:5px 3px;font-weight:700;color:#163C35">{NOMES_FAIXA[i]} {f.pct}%</td>
                    <td>{fmtBRL(alvo)}</td><td>{fmtQtd(f.valor)}</td>
                    <td>{r.faturado.faixa >= i ? <span class="tag">✓ {r.faturado.faixa === i ? 'atual' : 'atingida'}</span> : <span class="tag" style="background:#F3E9DF;color:#512F2E">falta {fmtBRL(alvo - r.faturado.valor)}</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div class="nota">Sem média de preço: o prêmio é a quantidade real faturada ({unQ(r.faturado, c.forma)}) × o valor da faixa atingida ({r.faturado.faixa >= 0 ? `R$ ${fmtQtd(c.faixas[Math.max(0, r.faturado.faixa)].valor)}/${un}` : 'ainda abaixo do start'}). A faixa maior substitui a menor.</div>
        {(r.lancado.foraDaForma > 0) && <div class="aviso">{r.lancado.foraDaForma} {r.lancado.foraDaForma === 1 ? 'venda está' : 'vendas estão'} em unidade que não dá para somar em {un} (conta no valor em R$, mas não na quantidade).</div>}
        <button class="btn" id="btn-card" onClick={abrirCard}>📲 Card para WhatsApp</button>
        <button class="btn2" style="margin-top:8px" onClick={() => setLista(!lista)}>{lista ? 'Esconder vendas' : `Ver vendas da campanha (${vendasC.length})`}</button>
        {lista && vendasC.map((v) => (
          <div class="item" key={v.id} style="cursor:default">
            <div style="flex:1"><div style="display:flex;justify-content:space-between;gap:8px"><b>{nomeProduto(prod.get(v.produtoId))}</b><b>{fmtBRL(v.quantidade * v.precoDesconto)}</b></div>
              <span class="s">{fmtData(v.data)} · {fmtQtd(v.quantidade)} {v.unidade} · {v.faturado ? 'faturado' : 'a faturar'}</span></div>
          </div>
        ))}
      </div>
      <Folha aberto={!!card} fechar={() => { if (card) URL.revokeObjectURL(card.url); setCard(null) }}>
        <h2>Card para o WhatsApp</h2>
        <div style="font-size:12.5px;color:#6b6460;margin-bottom:8px">Só percentuais e quantidade, sem valores em R$.</div>
        {card && <img id="card-img" src={card.url} alt="Card da campanha" style="width:100%;border-radius:10px;border:1px solid #e2dbd3" />}
        <Interruptor rotulo="Mostrar o nome do parceiro" ligado={mostrarNome} onChange={(v) => { setMostrarNome(v); fazerCard(v) }} />
        {card && <div style="margin-top:8px"><EntregaArquivo blob={card.blob} nome={nomeArq} tipo="image/png" /></div>}
        <button class="lnk" onClick={() => { if (card) URL.revokeObjectURL(card.url); setCard(null) }}>Fechar</button>
        {gerando && <div class="nota">Gerando…</div>}
      </Folha>
    </>
  )
}

/** Card do Painel: campanhas em andamento. */
export function CardCampanhas() {
  const dados = useLive(async () => ({ campanhas: await db.campanhas.toArray(), vendas: await db.vendas.toArray(), parceiros: await db.parceiros.toArray() }), [])
  const h = hoje()
  const ativas = (dados?.campanhas ?? []).filter((c) => !encerrada(c, h))
  if (!dados || ativas.length === 0) return null
  const nomes = new Map(dados.parceiros.map((p) => [p.id!, p.nome]))
  return (
    <div class="card" id="card-campanhas" style="padding-top:9px">
      <div style="display:flex;justify-content:space-between;align-items:center"><span class="k">Campanhas ativas</span><button class="lnk" style="width:auto;margin:0;font-size:13px" onClick={() => ir('mais/campanhas')}>Ver todas ›</button></div>
      {ativas.map((c) => {
        const r = calcCampanha(c, dados.vendas)
        return (
          <button key={c.id} class="al" style="width:100%;text-align:left;font:inherit;background:none;border:0;display:flex;justify-content:space-between;gap:8px;align-items:flex-start" onClick={() => ir('mais/campanhas/' + c.id)}>
            <span><b style="display:block">{tituloCampanha(c, nomes.get(c.parceiroId) ?? '—')}</b>
              <span style="font-size:12.5px;color:#6b6460">{fmtPct(r.faturado.pct)} faturado · {fmtPct(r.lancado.pct)} lançado{r.faturado.faixa < 0 ? ` · faltam ${fmtBRL(r.faturado.faltaProxima ?? 0)}` : ''}</span></span>
            <span style="text-align:right"><span class="tag" style="display:inline-block">{nomeFaixa(r.faturado.faixa)}</span><b style="display:block;margin-top:2px">{fmtBRL(r.faturado.premio)}</b></span>
          </button>
        )
      })}
    </div>
  )
}

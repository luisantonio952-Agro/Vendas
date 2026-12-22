import { useMemo, useState } from 'preact/hooks'
import { db, LINHAS, type Linha } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Interruptor } from '../ui'
import { Icone } from '../icones'
import { fmtBRL, fmtData, fmtQtd } from '../lib'
import { aplicarBI, lerBI, listarProdutosBI, montarPrevia, unidadeDoBI, type BILido, type LinhaPrevia, type ProdutoBI, type ResultadoImport } from '../importBI'

const ROTULO = { nova: 'Nova', ja: 'Já lançada', baixa: 'Dar baixa', parcial: 'Dar baixa em parte', 'nao-considera': 'Não considerada', devolucao: 'Devolução', 'sem-produto': 'Produto fora' } as const

export function ImportarBI() {
  const base = useLive(async () => ({ produtos: await db.produtos.toArray(), parceiros: await db.parceiros.toArray(), vendas: await db.vendas.toArray() }), [])
  const [lido, setLido] = useState<BILido | null>(null)
  const [nomeArq, setNomeArq] = useState('')
  const [prods, setProds] = useState<ProdutoBI[]>([])
  const [passo, setPasso] = useState<1 | 2>(1)
  const [incluirNao, setIncluirNao] = useState(false)
  const [outras, setOutras] = useState<Set<number>>(new Set())
  const [fora, setFora] = useState<Set<number>>(new Set())
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState<ResultadoImport | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const escolher = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f || !base) return
    setErro(''); setFeito(null); setLido(null); setOutras(new Set()); setFora(new Set()); setNomeArq(f.name); setOcupado(true)
    try {
      const r = await lerBI(await f.arrayBuffer())
      if (r.linhas.length === 0) throw new Error('A planilha não tem linhas de vendas.')
      setLido(r); setProds(listarProdutosBI(r.linhas, base.produtos)); setPasso(1)
    } catch (x) { setErro((x as Error).message || 'Não consegui ler este arquivo. Ele precisa ser uma planilha Excel (.xlsx).') }
    finally { setOcupado(false) }
  }
  const mexer = (i: number, p: Partial<ProdutoBI>) => setProds(prods.map((x, k) => (k === i ? { ...x, ...p } : x)))

  const previa = useMemo(() => (lido && base ? montarPrevia(lido.linhas, prods, base.parceiros, base.vendas, incluirNao, outras) : []), [lido, prods, base, incluirNao, outras])
  const cont = (s: string) => previa.filter((p) => p.situacao === s).length
  const novas = previa.filter((p) => p.situacao === 'nova' && !fora.has(p.l.n))
  const baixas = previa.filter((p) => p.situacao === 'baixa' || p.situacao === 'parcial')
  const virar = (s: Set<number>, n: number) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x }
  const nomeProd = (p: LinhaPrevia) => p.produto?.novo?.nome ?? base?.produtos.find((x) => x.id === p.produto?.destinoId)?.nome ?? p.l.produto
  const parceirosNovos = new Set(novas.filter((p) => p.parceiro.novo).map((p) => p.parceiro.nome))
  const naoConsidera = useMemo(() => (lido && base ? montarPrevia(lido.linhas, prods, base.parceiros, base.vendas, false).filter((p) => p.situacao === 'nao-considera').length : 0), [lido, prods, base])

  const peso = (p: LinhaPrevia) => (p.suspeitas ? 0 : p.situacao === 'baixa' || p.situacao === 'parcial' ? 1 : p.situacao === 'nova' ? 2 : 3)
  const ordenada = [...previa].sort((a, b) => peso(a) - peso(b) || a.l.n - b.l.n)
  const pl = (n: number, um: string, v: string) => `${n} ${n === 1 ? um : v}`
  const rotuloImportar = baixas.length === 0 ? `Importar ${pl(novas.length, 'venda', 'vendas')}` : novas.length === 0 ? `Dar baixa em ${pl(baixas.length, 'venda', 'vendas')}` : `Importar ${pl(novas.length, 'nova', 'novas')} e dar baixa em ${baixas.length}`

  const importar = async () => {
    setOcupado(true)
    try { setFeito(await aplicarBI(previa.filter((p) => !fora.has(p.l.n)), prods)); setLido(null) } catch (x) { setErro('Não consegui importar: ' + (x as Error).message) } finally { setOcupado(false) }
  }

  return (
    <>
      <Cabecalho titulo="Importar" voltarPara="mais" direita={lido ? <span class="d">Passo {passo} de 2</span> : undefined} />
      <div class="main">
        {!lido && !feito && (
          <>
            <div class="mut" style="margin:0 4px">Escolha a planilha do BI (faturamento consolidado). O app lê só data, cliente, produto, unidade, volume e valor, aqui no aparelho. CPF/CNPJ, NF e nomes de pessoas não são guardados.</div>
            <label class="btn" style="cursor:pointer">Escolher planilha do BI<input type="file" accept=".xlsx,.xlsm,.xls" onChange={escolher} /></label>
          </>
        )}
        {ocupado && <div class="vazio">Lendo…</div>}
        {erro && <div class="aviso">{erro}</div>}
        {feito && (
          <>
            <div class="okb" id="msg-importado">Pronto! {feito.vendas} {feito.vendas === 1 ? 'venda importada' : 'vendas importadas'}{feito.baixas ? `, ${feito.baixas} ${feito.baixas === 1 ? 'baixa' : 'baixas'} em vendas já lançadas` : ''}{feito.parceiros ? `, ${feito.parceiros} parceiro(s) novo(s)` : ''}{feito.produtos ? `, ${feito.produtos} produto(s) novo(s)` : ''}.</div>
            <button class="btn" onClick={() => ir('vendas/todas')}>Ver vendas</button>
            <button class="btn2" onClick={() => { setFeito(null); setNomeArq('') }}>Importar outra planilha</button>
          </>
        )}
        {lido && passo === 1 && (
          <>
            <div class="okb"><b>{nomeArq}</b><br />{lido.total} linhas lidas, usei: data, cliente, produto, volume e valor</div>
            <div class="sec">Confirme os produtos</div>
            {prods.map((p, i) => {
              const dest = p.destinoId !== null ? base?.produtos.find((x) => x.id === p.destinoId) : null
              return (
                <div class="card" key={p.chave} style="margin-top:0;margin-bottom:8px;padding:10px 12px">
                  <div style="font-weight:700;font-size:14px;color:var(--ink);text-transform:uppercase">{p.texto}</div>
                  <div class="mut">FAMÍLIA: {p.familia}, {p.un}, {p.linhasQtd} linha(s)</div>
                  <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
                    <div style="flex:1;font-weight:650">{dest ? `${dest.linha}, ${dest.nome}${dest.embalagem ? ', ' + dest.embalagem : ''}` : <>NOVO, {p.novo!.nome}{p.novo!.embalagem ? ', ' + p.novo!.embalagem : ''}</>}</div>
                    <button class={'chk' + (p.incluir ? ' on' : '')} aria-label="Incluir produto" onClick={() => mexer(i, { incluir: !p.incluir })}>{p.incluir ? <Icone n="check" t={20} /> : null}</button>
                  </div>
                  {p.novo && <div style="margin-top:6px;display:flex;gap:6px;align-items:center;font-size:12.5px;color:var(--mut)">Linha do produto novo:
                    <select class="field" style="padding:5px 8px;font-size:13px;width:auto" value={p.novo.linha} onChange={(e) => mexer(i, { novo: { ...p.novo!, linha: (e.target as HTMLSelectElement).value as Linha, unidade: unidadeDoBI(p.un) } })}>{LINHAS.map((l) => <option key={l}>{l}</option>)}</select></div>}
                </div>
              )
            })}
            <button class="btn" onClick={() => setPasso(2)}>Continuar</button>
          </>
        )}
        {lido && passo === 2 && (
          <>
            <div class="tres">
              {([[novas.length, 'novas'], [baixas.length, 'para dar baixa'], [cont('ja'), 'já lançadas']] as [number, string][]).map(([n, t]) => <div key={t}><b>{n}</b><small>{t}</small></div>)}
            </div>
            {baixas.length > 0 && <div class="okb">Vendas que você já lançou não entram de novo. O app só marca como faturadas, com a data da nota.</div>}
            <div class="nota">{parceirosNovos.size ? `${[...parceirosNovos].join(', ')} será cadastrado como parceiro novo, sem budget (você pode editar depois). ` : ''}Nas vendas novas, o preço normal fica igual ao preço com desconto, porque o BI não traz desconto.</div>
            {naoConsidera > 0 && (
              <>
                <Interruptor rotulo={`Incluir as ${naoConsidera} linhas que o BI não considera faturamento (bonificação, conta e ordem)`} ligado={incluirNao} onChange={setIncluirNao} />
                <div class="nota">Por padrão ficam de fora, porque não são venda faturada.</div>
              </>
            )}
            <div class="sec">Prévia</div>
            {ordenada.map((p) => {
              const v = p.venda, un = unidadeDoBI(p.l.un), casou = v && (p.situacao === 'baixa' || p.situacao === 'parcial' || (p.situacao === 'ja' && v.origem === 'manual' && !v.dataNotaBI && v.data !== p.l.data))
              const difere = v && Math.abs(p.valor - p.quantidade! * v.precoDesconto) >= 1
              const deFora = fora.has(p.l.n)
              return (
                <div class="venda" key={p.l.n} style={{ opacity: (p.situacao === 'nova' || casou) && !deFora ? 1 : 0.6 }}>
                  <div class="r1" style="cursor:default"><span>{p.parceiro.nome}</span><span>{fmtBRL(p.valor)}</span></div>
                  <div class="r2"><span>Nota de {fmtData(p.l.data)}, {nomeProd(p)}, {fmtQtd(p.l.vol)} {un}</span></div>
                  <div class="r3"><span class={'tag ' + (p.situacao === 'nova' || casou ? 'f' : 'a')}>{deFora ? 'Não importar' : p.situacao === 'nova' && p.parceiro.novo ? (p.parceiro.canal === 'Revenda' ? 'Revenda nova' : p.parceiro.canal + ' nova') : ROTULO[p.situacao]}</span></div>
                  {casou && <div class="casa">
                    {p.situacao === 'parcial' ? `Parte da venda de ${fmtQtd(v.quantidade)} ${v.unidade} que você lançou em ${fmtData(v.data)}. O resto continua a faturar.` : `É a venda que você lançou em ${fmtData(v.data)}${p.situacao === 'ja' ? ' e já marcou como faturada' : ''}.`}
                    {difere && <> Valor lançado: {fmtBRL(p.quantidade! * v.precoDesconto)}. Ele não muda.</>}
                    <button class="lnk" onClick={() => setOutras(virar(outras, p.l.n))}>É outra venda</button>
                  </div>}
                  {outras.has(p.l.n) && p.situacao === 'nova' && <div class="casa">Vai entrar como venda nova.<button class="lnk" onClick={() => setOutras(virar(outras, p.l.n))}>Voltar atrás</button></div>}
                  {p.suspeitas && !outras.has(p.l.n) && <div class="casa alerta"><b>Confira para não contar em dobro.</b> Você tem {p.suspeitas.map((x) => `${fmtQtd(x.quantidade)} ${x.unidade} de ${fmtData(x.data)}`).join(', ')} a faturar deste parceiro e produto, com outra quantidade.
                    <button class="lnk" onClick={() => setFora(virar(fora, p.l.n))}>{deFora ? 'Importar como venda nova' : 'Não importar esta linha'}</button></div>}
                </div>
              )
            })}
            <button class="btn" disabled={ocupado || novas.length + baixas.length === 0} onClick={importar}>{rotuloImportar}</button>
            <button class="btn2" onClick={() => setPasso(1)}>Voltar</button>
          </>
        )}
      </div>
    </>
  )
}

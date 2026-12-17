import { useMemo, useState } from 'preact/hooks'
import { db, LINHAS, type Linha } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Interruptor } from '../ui'
import { fmtBRL, fmtData, fmtQtd } from '../lib'
import { aplicarBI, lerBI, listarProdutosBI, montarPrevia, unidadeDoBI, type BILido, type ProdutoBI, type ResultadoImport } from '../importBI'

const ROTULO = { nova: 'Nova', ja: 'Já lançada', 'nao-considera': 'Não considerada', devolucao: 'Devolução', 'sem-produto': 'Produto fora' } as const

export function ImportarBI() {
  const base = useLive(async () => ({ produtos: await db.produtos.toArray(), parceiros: await db.parceiros.toArray(), vendas: await db.vendas.toArray() }), [])
  const [lido, setLido] = useState<BILido | null>(null)
  const [nomeArq, setNomeArq] = useState('')
  const [prods, setProds] = useState<ProdutoBI[]>([])
  const [passo, setPasso] = useState<1 | 2>(1)
  const [incluirNao, setIncluirNao] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState<ResultadoImport | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const escolher = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f || !base) return
    setErro(''); setFeito(null); setLido(null); setNomeArq(f.name); setOcupado(true)
    try {
      const r = await lerBI(await f.arrayBuffer())
      if (r.linhas.length === 0) throw new Error('A planilha não tem linhas de vendas.')
      setLido(r); setProds(listarProdutosBI(r.linhas, base.produtos)); setPasso(1)
    } catch (x) { setErro((x as Error).message || 'Não consegui ler este arquivo. Ele precisa ser uma planilha Excel (.xlsx).') }
    finally { setOcupado(false) }
  }
  const mexer = (i: number, p: Partial<ProdutoBI>) => setProds(prods.map((x, k) => (k === i ? { ...x, ...p } : x)))

  const previa = useMemo(() => (lido && base ? montarPrevia(lido.linhas, prods, base.parceiros, base.vendas, incluirNao) : []), [lido, prods, base, incluirNao])
  const cont = (s: string) => previa.filter((p) => p.situacao === s).length
  const novas = previa.filter((p) => p.situacao === 'nova')
  const parceirosNovos = new Set(novas.filter((p) => p.parceiro.novo).map((p) => p.parceiro.nome))
  const naoConsidera = useMemo(() => (lido && base ? montarPrevia(lido.linhas, prods, base.parceiros, base.vendas, false).filter((p) => p.situacao === 'nao-considera').length : 0), [lido, prods, base])

  const importar = async () => {
    setOcupado(true)
    try { setFeito(await aplicarBI(previa, prods)); setLido(null) } catch (x) { setErro('Não consegui importar: ' + (x as Error).message) } finally { setOcupado(false) }
  }

  return (
    <>
      <Cabecalho titulo="Importar" voltarPara="mais" direita={lido ? <span class="d">Passo {passo} de 2</span> : undefined} />
      <div class="main">
        {!lido && !feito && (
          <>
            <div style="font-size:14px;color:#6b6460;line-height:1.5">Escolha a planilha do BI (faturamento consolidado). O app lê só data, cliente, produto, unidade, volume e valor, aqui no aparelho. CPF/CNPJ, NF e nomes de pessoas não são guardados.</div>
            <label class="btn" style="cursor:pointer">Escolher planilha do BI<input type="file" accept=".xlsx,.xlsm,.xls" onChange={escolher} /></label>
          </>
        )}
        {ocupado && <div class="vazio">Lendo…</div>}
        {erro && <div class="aviso">{erro}</div>}
        {feito && (
          <>
            <div class="okb" id="msg-importado">Pronto! {feito.vendas} vendas importadas{feito.parceiros ? `, ${feito.parceiros} parceiro(s) novo(s)` : ''}{feito.produtos ? `, ${feito.produtos} produto(s) novo(s)` : ''}.</div>
            <button class="btn" onClick={() => ir('vendas/todas')}>Ver vendas</button>
            <button class="btn2" onClick={() => { setFeito(null); setNomeArq('') }}>Importar outra planilha</button>
          </>
        )}
        {lido && passo === 1 && (
          <>
            <div class="okb">📄 <b>{nomeArq}</b><br />{lido.total} linhas lidas · usei: data, cliente, produto, volume e valor</div>
            <div class="sec">Confirme os produtos</div>
            {prods.map((p, i) => {
              const dest = p.destinoId !== null ? base?.produtos.find((x) => x.id === p.destinoId) : null
              return (
                <div class="card" key={p.chave} style="margin-top:0;margin-bottom:8px;padding:10px 12px">
                  <div style="font-weight:700;font-size:14px;color:#163C35;text-transform:uppercase">{p.texto}</div>
                  <div style="font-size:12px;color:#6b6460">FAMÍLIA: {p.familia} · {p.un} · {p.linhasQtd} linha(s)</div>
                  <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
                    <div style="flex:1;font-weight:700;font-size:15px;color:#163C35">→ {dest ? `${dest.linha} · ${dest.nome}${dest.embalagem ? ' · ' + dest.embalagem : ''}` : <>NOVO · {p.novo!.nome}{p.novo!.embalagem ? ' · ' + p.novo!.embalagem : ''}</>}</div>
                    <button class={'chk' + (p.incluir ? ' on' : '')} aria-label="Incluir produto" onClick={() => mexer(i, { incluir: !p.incluir })}>{p.incluir ? '✓' : ''}</button>
                  </div>
                  {p.novo && <div style="margin-top:6px;display:flex;gap:6px;align-items:center;font-size:12.5px;color:#6b6460">Linha do produto novo:
                    <select class="field" style="padding:5px 8px;font-size:13px;width:auto" value={p.novo.linha} onChange={(e) => mexer(i, { novo: { ...p.novo!, linha: (e.target as HTMLSelectElement).value as Linha, unidade: unidadeDoBI(p.un) } })}>{LINHAS.map((l) => <option key={l}>{l}</option>)}</select></div>}
                </div>
              )
            })}
            <button class="btn" onClick={() => setPasso(2)}>Continuar</button>
          </>
        )}
        {lido && passo === 2 && (
          <>
            <div style="display:flex;gap:8px;margin-top:2px">
              {[[cont('nova'), 'novas', '#EAF1EC'], [cont('ja'), 'já lançadas', '#F3E9DF'], [parceirosNovos.size, 'parceiro novo', '#F3E9DF']].map(([n, t, c]) => (
                <div key={String(t)} style={{ flex: 1, background: String(c), borderRadius: '12px', padding: '8px', textAlign: 'center' }}><b style="font-size:24px;display:block;color:#163C35">{n}</b><span style="font-size:12px;color:#4b4541">{t}</span></div>
              ))}
            </div>
            <div class="nota" style="margin-top:6px">Já lançadas ficam de fora (não duplica). {[...parceirosNovos].length ? `${[...parceirosNovos].join(', ')} será cadastrado como parceiro novo, sem budget (você pode editar depois). ` : ''}Preço normal = preço com desconto (o BI não traz desconto). Você pode ajustar depois.</div>
            {naoConsidera > 0 && (
              <>
                <Interruptor rotulo={`Incluir as ${naoConsidera} linhas que o BI não considera faturamento (bonificação, conta e ordem)`} ligado={incluirNao} onChange={setIncluirNao} />
                <div class="nota">Por padrão ficam de fora, porque não são venda faturada.</div>
              </>
            )}
            <div class="sec">Prévia</div>
            {previa.map((p) => (
              <div class="venda" key={p.l.n} style={{ opacity: p.situacao === 'nova' ? 1 : 0.6 }}>
                <div class="r1" style="cursor:default"><span>{p.parceiro.nome}</span><span>{fmtBRL(p.valor)}</span></div>
                <div class="r2"><span>{fmtData(p.l.data)} · {p.produto?.novo?.nome ?? base?.produtos.find((x) => x.id === p.produto?.destinoId)?.nome ?? p.l.produto} · {fmtQtd(p.l.vol)} {unidadeDoBI(p.l.un)}</span></div>
                <div class="r3"><span class={'tag ' + (p.situacao === 'nova' ? 'f' : 'a')}>{p.situacao === 'nova' && p.parceiro.novo ? (p.parceiro.canal === 'Revenda' ? 'Revenda nova' : p.parceiro.canal + ' nova') : ROTULO[p.situacao]}</span></div>
              </div>
            ))}
            <button class="btn" disabled={ocupado || novas.length === 0} onClick={importar}>Importar {novas.length} vendas</button>
            <button class="btn2" onClick={() => setPasso(1)}>Voltar</button>
          </>
        )}
      </div>
    </>
  )
}

import { useEffect, useState } from 'preact/hooks'
import { db, ANO } from '../db'
import { useLive } from '../hooks'
import { abrirArquivo, APK, guardarNoCelular, NOME_PASTA } from '../nativo'
import { Cabecalho, CampoData, Seg } from '../ui'
import { MESES, hoje } from '../lib'
import { calcFechamento, calcLinhaProduto, calcParceiro, calcRelCampanha, pdfCampanha, pdfFechamento, pdfLinhaProduto, pdfParceiro } from '../relatorios'

type Tipo = 'fechamento' | 'parceiro' | 'linha' | 'campanha'
interface Pronto { nome: string; blob: Blob; url: string }

export function Relatorios({ tipoInicial, idInicial }: { tipoInicial?: string; idInicial?: number }) {
  const dados = useLive(async () => {
    const [vendas, parceiros, produtos, budgetMensal, rod, campanhas] = await Promise.all([db.vendas.toArray(), db.parceiros.toArray(), db.produtos.toArray(), db.budgetMensal.toArray(), db.config.get('rodapeRelatorio'), db.campanhas.toArray()])
    return { vendas, parceiros, produtos, budgetMensal, campanhas, rodape: (rod?.valor as string) ?? '' }
  }, [])
  const h = hoje()
  const [tipo, setTipo] = useState<Tipo>(tipoInicial === 'parceiro' || tipoInicial === 'campanha' ? tipoInicial : 'fechamento')
  const [mes, setMes] = useState<number | null>(null)
  const [campanhaId, setCampanhaId] = useState<number | ''>(tipoInicial === 'campanha' ? (idInicial ?? '') : '')
  const [parceiroId, setParceiroId] = useState<number | ''>(tipoInicial === 'parceiro' ? (idInicial ?? '') : '')
  const [inicio, setInicio] = useState(`${ANO}-01-01`)
  const [fim, setFim] = useState(h.startsWith(String(ANO)) ? h : `${ANO}-12-31`)
  const [rodape, setRodape] = useState<string | null>(null)
  const [pronto, setPronto] = useState<Pronto | null>(null)
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState('')
  useEffect(() => () => { if (pronto) URL.revokeObjectURL(pronto.url) }, [pronto])

  if (!dados) return <><Cabecalho titulo="Relatórios" voltarPara="mais" /><div class="main"><div class="vazio">Carregando…</div></div></>
  const mesAuto = h.startsWith(String(ANO)) ? +h.slice(5, 7) : (dados.vendas.length ? +[...dados.vendas].sort((a, b) => (a.data < b.data ? 1 : -1))[0].data.slice(5, 7) : 1)
  const mesSel = mes ?? mesAuto
  const rod = rodape ?? dados.rodape
  const parcs = dados.parceiros.filter((p) => p.ativo || dados.vendas.some((v) => v.parceiroId === p.id)).sort((a, b) => a.nome.localeCompare(b.nome))

  const gerar = async () => {
    setErro(''); setPronto(null)
    if (tipo === 'parceiro') {
      if (parceiroId === '') return setErro('Escolha o parceiro.')
      if (!inicio || !fim || fim < inicio) return setErro('Confira as datas: o fim precisa ser depois do início.')
    }
    if (tipo === 'campanha' && campanhaId === '') return setErro('Escolha a campanha.')
    setGerando(true)
    try {
      await db.config.put({ chave: 'rodapeRelatorio', valor: rod })
      let blob: Blob, nome: string
      if (tipo === 'fechamento') { blob = await pdfFechamento(calcFechamento(dados, mesSel), rod, h); nome = `Fechamento ${MESES[mesSel - 1]} ${ANO}.pdf` }
      else if (tipo === 'parceiro') {
        const r = calcParceiro(dados, Number(parceiroId), inicio, fim)
        blob = await pdfParceiro(r, rod, h); nome = `Parceiro ${r.nome} ${inicio} a ${fim}.pdf`
      } else if (tipo === 'campanha') {
        const c = dados.campanhas.find((x) => x.id === Number(campanhaId))!
        const r = calcRelCampanha(dados, c)
        blob = await pdfCampanha(r, rod, h); nome = `Campanha ${r.nomeParceiro}${c.nome.trim() ? ' ' + c.nome.trim() : ''}.pdf`
      } else { blob = await pdfLinhaProduto(calcLinhaProduto(dados, mesSel), rod, h); nome = `Linha e produto ${mesSel === 0 ? 'Ano ' + ANO : MESES[mesSel - 1] + ' ' + ANO}.pdf` }
      const url = URL.createObjectURL(blob)
      ;(window as unknown as { __pdfs?: Blob[] }).__pdfs = [...((window as unknown as { __pdfs?: Blob[] }).__pdfs ?? []), blob]
      setPronto({ nome, blob, url })
    } catch (e) { setErro('Não consegui gerar o PDF: ' + (e as Error).message) } finally { setGerando(false) }
  }
  const arquivo = () => (pronto ? new File([pronto.blob], pronto.nome, { type: 'application/pdf' }) : null)
  const podeCompartilhar = !!pronto && typeof navigator.canShare === 'function' && navigator.canShare({ files: [arquivo()!] })
  const compartilhar = async () => { try { await navigator.share({ files: [arquivo()!], title: pronto!.nome }) } catch { /* cancelado */ } }
  const [guardou, setGuardou] = useState('')
  const baixar = async () => {
    if (APK) { try { await guardarNoCelular(pronto!.blob, pronto!.nome); setGuardou(pronto!.nome) } catch (e) { setErro('Não consegui guardar: ' + (e as Error).message) } return }
    const a = document.createElement('a'); a.href = pronto!.url; a.download = pronto!.nome; a.click() }

  return (
    <>
      <Cabecalho titulo="Relatórios" voltarPara="mais" />
      <div class="main">
        <div class="lbl" style="margin-top:4px">Relatório</div>
        <Seg opcoes={[['fechamento', 'Fechamento'], ['parceiro', 'Parceiro'], ['linha', 'Linha'], ['campanha', 'Campanha']] as [Tipo, string][]} valor={tipo} onChange={(t) => { setTipo(t); setPronto(null); setErro('') }} />
        {tipo === 'campanha' && <>
          <div class="lbl">Campanha</div>
          <select class="field" value={String(campanhaId)} onChange={(e) => { setCampanhaId(Number((e.target as HTMLSelectElement).value) || ''); setPronto(null); setErro('') }}>
            <option value="">Escolher campanha</option>
            {dados.campanhas.map((c) => <option key={c.id} value={c.id}>{(dados.parceiros.find((p) => p.id === c.parceiroId)?.nome ?? '—') + (c.nome.trim() ? ', ' + c.nome.trim() : '')}</option>)}
          </select>
        </>}
        {(tipo === 'fechamento' || tipo === 'linha') && <>
          <div class="lbl">Período</div>
          <select class="field" value={String(mesSel)} onChange={(e) => { setMes(Number((e.target as HTMLSelectElement).value)); setPronto(null) }}>
            {tipo === 'linha' && <option value="0">Ano {ANO} todo</option>}
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m}/{ANO}</option>)}
          </select>
        </>}
        {tipo === 'parceiro' && <>
          <div class="lbl">Parceiro</div>
          <select class="field" value={String(parceiroId)} onChange={(e) => { setParceiroId(Number((e.target as HTMLSelectElement).value) || ''); setPronto(null); setErro('') }}>
            <option value="">Escolher parceiro</option>
            {parcs.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <div class="two" style="gap:8px">
            <div style="flex:1"><div class="lbl">De</div><CampoData valor={inicio} onChange={(v) => { setInicio(v); setPronto(null) }} rotulo="De" /></div>
            <div style="flex:1"><div class="lbl">Até</div><CampoData valor={fim} onChange={(v) => { setFim(v); setPronto(null) }} rotulo="Até" /></div>
          </div>
        </>}
        <div class="lbl">Assinatura no rodapé (opcional)</div>
        <input class="field" value={rod} onInput={(e) => setRodape((e.target as HTMLInputElement).value)} placeholder="Ex.: seu nome e cargo" />
        {erro && <div class="aviso">{erro}</div>}
        <button class="btn" onClick={gerar} disabled={gerando}>{gerando ? 'Gerando…' : 'Gerar PDF'}</button>
        {pronto && (
          <div class="okb" id="pdf-pronto" style="margin-top:12px">
            <b>PDF pronto</b><div class="mut" style="margin:2px 0 8px;word-break:break-word">{pronto.nome}</div>
            {podeCompartilhar && <button class="btn" style="margin-top:0" onClick={compartilhar}>Compartilhar (WhatsApp, e-mail…)</button>}
            {APK ? <button class="btn2" onClick={() => abrirArquivo(pronto.blob, pronto.nome).catch(() => setErro('Não achei um leitor de PDF neste celular. Use Compartilhar.'))}>Abrir para ver</button>
              : <a class="btn2" href={pronto.url} target="_blank" rel="noopener">Abrir para ver</a>}
            <button class="btn2" onClick={baixar}>{APK ? 'Guardar no celular' : 'Baixar no aparelho'}</button>
            {guardou === pronto.nome && <p class="nota">Guardado em {NOME_PASTA}</p>}
          </div>
        )}
        <div class="nota" style="margin-top:10px">O PDF é gerado aqui no aparelho, sem internet. O vendido conta o valor com desconto na data do lançamento.</div>
      </div>
    </>
  )
}

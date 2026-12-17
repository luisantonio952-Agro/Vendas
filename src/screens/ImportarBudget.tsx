import { useState } from 'preact/hooks'
import { carregarProdutosSugeridos, db } from '../db'
import { ir } from '../hooks'
import { aplicarBudget, lerPlanilhaBudget, type BudgetLido } from '../importBudget'
import { Cabecalho, Interruptor } from '../ui'
import { fmtBRL, fmtMil } from '../lib'
import { LINHAS, totalBudget } from '../db'

export function ImportarBudget() {
  const [lido, setLido] = useState<BudgetLido | null>(null)
  const [nomeArq, setNomeArq] = useState('')
  const [erro, setErro] = useState('')
  const [prod, setProd] = useState(true)
  const [feito, setFeito] = useState<string>('')
  const [ocupado, setOcupado] = useState(false)

  const escolher = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f) return
    setErro(''); setFeito(''); setLido(null); setNomeArq(f.name); setOcupado(true)
    try {
      const r = await lerPlanilhaBudget(await f.arrayBuffer())
      if (!r.parceiros.length && !r.mensal.length) setErro('Não encontrei parceiros nem budget mensal neste arquivo. Use a planilha "Budget 2027".')
      else setLido(r)
    } catch { setErro('Não consegui ler este arquivo. Ele precisa ser uma planilha Excel (.xlsx).') }
    finally { setOcupado(false) }
  }
  const carregar = async () => {
    if (!lido) return
    setOcupado(true)
    const r = await aplicarBudget(lido)
    let np = 0
    if (prod) np = await carregarProdutosSugeridos()
    const nPar = await db.parceiros.count()
    setFeito(`Pronto! ${r.novos} parceiros novos, ${r.atualizados} atualizados (${nPar} no total)${np ? `, ${np} produtos adicionados` : ''}.`)
    setLido(null); setOcupado(false)
  }
  return (
    <>
      <Cabecalho titulo="Carregar budget" voltarPara="mais" />
      <div class="main">
        <div style="font-size:14px;color:#6b6460;line-height:1.5">Escolha a planilha <b>Budget 2027.xlsx</b>. O app lê as abas "Parceiros" e "Budget mensal" aqui no aparelho, sem internet, e guarda só neste aparelho. Parceiros com o mesmo nome são atualizados; as vendas já lançadas não mudam.</div>
        <label class="btn" style="cursor:pointer">Escolher planilha<input type="file" accept=".xlsx,.xlsm,.xls" onChange={escolher} /></label>
        {ocupado && <div class="vazio">Lendo…</div>}
        {erro && <div class="aviso">{erro}</div>}
        {feito && (<><div class="okb">{feito}</div><button class="btn" onClick={() => ir('mais/parceiros')}>Ver parceiros</button></>)}
        {lido && (
          <>
            <div class="okb">📄 <b>{nomeArq}</b></div>
            <div class="card">
              <div class="k">O que foi encontrado</div>
              <div class="ln"><span>Parceiros</span><b>{lido.parceiros.length}</b></div>
              <div class="ln"><span>Budget dos parceiros</span><b>{fmtBRL(lido.parceiros.reduce((s, p) => s + totalBudget(p.budget), 0))}</b></div>
              {LINHAS.map((l) => <div class="ln" key={l}><span>{l}</span><b>{fmtMil(lido.parceiros.reduce((s, p) => s + p.budget[l], 0))} mil</b></div>)}
              <div class="ln"><span>Budget mensal</span><b>{fmtBRL(lido.mensal.reduce((s, x) => s + x.valor, 0))}</b></div>
              <div class="ln"><span>Histórico 2025 / 2026</span><b>{lido.historico.length ? 'encontrado' : 'não encontrado'}</b></div>
            </div>
            {lido.avisos.length > 0 && <div class="aviso"><b>Atenção</b>{lido.avisos.map((a, i) => <div key={i}>• {a}</div>)}<div style="margin-top:4px">Você pode carregar assim mesmo e corrigir depois em Budget mensal.</div></div>}
            <Interruptor rotulo="Adicionar também os produtos sugeridos" ligado={prod} onChange={setProd} />
            <button class="btn" disabled={ocupado} onClick={carregar}>Carregar no aparelho</button>
          </>
        )}
      </div>
    </>
  )
}

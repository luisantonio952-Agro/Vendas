import { useEffect, useState } from 'preact/hooks'
import { db, CANAIS, LINHAS, budgetVazio, totalBudget, type Canal, type Linha } from '../db'
import { ir, useLive, voltar } from '../hooks'
import { Cabecalho, Folha, Interruptor, Seg } from '../ui'
import { Icone } from '../icones'
import { fmtBRL, fmtMil, numParaCampo, parseNum } from '../lib'

export function ListaParceiros() {
  const lista = useLive(() => db.parceiros.toArray(), [])
  const [filtro, setFiltro] = useState<'ativos' | 'inativos' | 'todos'>('ativos')
  const ativos = (lista ?? []).filter((p) => p.ativo)
  const soma = LINHAS.map((l) => [l, ativos.reduce((s, p) => s + p.budget[l], 0)] as [Linha, number])
  const total = soma.reduce((s, [, v]) => s + v, 0)
  const exib = (lista ?? []).filter((p) => filtro === 'todos' || (filtro === 'ativos' ? p.ativo : !p.ativo)).sort((a, b) => a.nome.localeCompare(b.nome))
  return (
    <>
      <Cabecalho titulo="Parceiros" voltarPara="mais" direita={<button class="d" onClick={() => ir('mais/parceiros/novo')}>Novo</button>} />
      <div class="main">
        {ativos.length > 0 && <div class="okb">Soma dos parceiros: <b>{fmtBRL(total)}</b><br /><span class="mut">{soma.map(([l, v]) => `${l} ${fmtMil(v)}`).join(', ')} (R$ mil)</span></div>}
        <div class="fchips" style="margin-top:10px">
          {(['ativos', 'inativos', 'todos'] as const).map((f) => <button key={f} class={'fc' + (filtro === f ? ' on' : '')} onClick={() => setFiltro(f)}>{f === 'ativos' ? `Ativos (${ativos.length})` : f === 'inativos' ? `Inativos (${(lista ?? []).length - ativos.length})` : 'Todos'}</button>)}
        </div>
        {exib.length === 0 && <div class="vazio"><b>Nenhum parceiro aqui</b>Cadastre um parceiro ou carregue a planilha de budget.<button class="lnk" onClick={() => ir('mais/importar-budget')}>Carregar planilha de budget</button></div>}
        {exib.map((p) => (
          <button key={p.id} class={'item' + (p.ativo ? '' : ' off')} onClick={() => ir('mais/parceiros/' + p.id)}>
            <div style="flex:1">
              <div style="display:flex;justify-content:space-between;gap:8px"><b>{p.nome}</b><b>{p.ativo ? fmtBRL(totalBudget(p.budget)) : 'Inativo'}</b></div>
              <span class="s">{p.canal}{LINHAS.filter((l) => p.budget[l] > 0).length ? ', ' + LINHAS.filter((l) => p.budget[l] > 0).map((l) => `${l} ${fmtMil(p.budget[l])}`).join(', ') : ', sem budget'}</span>
            </div>
            <span class="ar"><Icone n="chevron-right" t={18} /></span>
          </button>
        ))}
      </div>
    </>
  )
}

export function FormParceiro({ id }: { id: number | null }) {
  const atual = useLive(() => (id ? db.parceiros.get(id) : undefined), [id])
  const nVendas = useLive(() => (id ? db.vendas.where('parceiroId').equals(id).count() : 0), [id])
  const [nome, setNome] = useState('')
  const [canal, setCanal] = useState<Canal>('Revenda')
  const [bud, setBud] = useState<Record<Linha, string>>({ TMF: '', 'Linha Bio': '', Allcrop: '', Microgeo: '' })
  const [ativo, setAtivo] = useState(true)
  const [carregou, setCarregou] = useState(false)
  const [excluir, setExcluir] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!atual || carregou) return
    setCarregou(true); setNome(atual.nome); setCanal(atual.canal); setAtivo(atual.ativo === 1)
    setBud(Object.fromEntries(LINHAS.map((l) => [l, atual.budget[l] ? numParaCampo(atual.budget[l]) : ''])) as Record<Linha, string>)
  }, [atual, carregou])

  const valores = budgetVazio()
  for (const l of LINHAS) { const n = parseNum(bud[l]); valores[l] = Number.isFinite(n) ? n : 0 }

  const salvar = async () => {
    if (!nome.trim()) return setErro('Digite o nome do parceiro.')
    const dup = (await db.parceiros.toArray()).find((p) => p.id !== id && p.nome.trim().toLowerCase() === nome.trim().toLowerCase())
    if (dup) return setErro('Já existe um parceiro com esse nome.')
    const reg = { nome: nome.trim(), canal, ativo: (ativo ? 1 : 0) as 1 | 0, budget: valores }
    if (id) await db.parceiros.update(id, reg); else await db.parceiros.add(reg)
    voltar('mais/parceiros')
  }
  const apagar = async () => { if (id) { await db.parceiros.delete(id); voltar('mais/parceiros') } }

  return (
    <>
      <Cabecalho titulo={id ? 'Editar parceiro' : 'Novo parceiro'} voltarPara="mais/parceiros" />
      <div class="main">
        <div class="lbl" style="margin-top:4px">Nome da empresa</div>
        <input class="field" value={nome} onInput={(e) => { setNome((e.target as HTMLInputElement).value); setErro('') }} placeholder="Nome" />
        <div class="lbl">Canal</div>
        <Seg opcoes={CANAIS.map((c) => [c, c === 'Venda Direta' ? 'V. Direta' : c === 'À Prospectar' ? 'À Prosp.' : c] as [Canal, string])} valor={canal} onChange={setCanal} />
        <div class="lbl">Budget 2027 por linha (R$)</div>
        <div class="two" style="flex-wrap:wrap;gap:8px">
          {LINHAS.map((l) => (
            <label key={l} class="field" style="flex:1 1 44%;gap:6px"><small style="color:var(--mut);font-size:12px">{l}</small>
              <input inputMode="decimal" placeholder="0" value={bud[l]} onInput={(e) => setBud({ ...bud, [l]: (e.target as HTMLInputElement).value })} style="border:0;text-align:right;width:100%;font:inherit;background:transparent;min-width:0" />
            </label>
          ))}
        </div>
        <div class="calc" style="margin-top:10px"><div class="k" style="align-self:center">Budget total</div><div class="v">{fmtBRL(totalBudget(valores))}</div></div>
        <Interruptor rotulo="Ativo" ligado={ativo} onChange={setAtivo} />
        <div class="mut" style="margin-top:6px;line-height:1.4">Desativar tira o parceiro das listas de lançamento, mas mantém as vendas e o histórico.</div>
        {erro && <div class="aviso">{erro}</div>}
        <button class="btn" onClick={salvar}>Salvar</button>
        {id && (nVendas ?? 0) === 0 && <button class="lnk perigo" onClick={() => setExcluir(true)}>Excluir parceiro</button>}
        {id && (nVendas ?? 0) > 0 && <div class="mut" style="text-align:center;margin-top:12px">Este parceiro tem {nVendas} venda(s), por isso só pode ser desativado.</div>}
      </div>
      <Folha aberto={excluir} fechar={() => setExcluir(false)}>
        <h2>Excluir {nome}?</h2>
        <button class="btn" style="background:var(--perigo);color:#fff" onClick={apagar}>Excluir</button>
        <button class="btn2" onClick={() => setExcluir(false)}>Cancelar</button>
      </Folha>
    </>
  )
}

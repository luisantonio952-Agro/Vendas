import { useState } from 'preact/hooks'
import { db, LINHAS, carregarProdutosSugeridos } from '../db'
import { ir, useLive, voltar } from '../hooks'
import { Cabecalho, Folha } from '../ui'
import { Icone } from '../icones'
import { nomeProduto } from '../lib'
import { EditorProduto } from './EditorProduto'

export function ListaProdutos() {
  const lista = useLive(() => db.produtos.toArray(), [])
  const [msg, setMsg] = useState('')
  const [filtro, setFiltro] = useState<'ativos' | 'inativos' | 'todos'>('ativos')
  const sugerir = async () => { const n = await carregarProdutosSugeridos(); setMsg(n ? `${n} produtos adicionados.` : 'Todos os produtos sugeridos já estão na lista.') }
  const todos = lista ?? []
  const nAtivos = todos.filter((p) => p.ativo).length
  const exib = todos.filter((p) => filtro === 'todos' || (filtro === 'ativos' ? p.ativo : !p.ativo))
  return (
    <>
      <Cabecalho titulo="Produtos" voltarPara="mais" />
      <div class="main">
        <button class="btn" style="margin-top:2px" onClick={() => ir('mais/produtos/novo')}>Cadastrar novo produto</button>
        {todos.length > 0 && (
          <div class="fchips" style="margin-top:12px">
            {(['ativos', 'inativos', 'todos'] as const).map((f) => <button key={f} class={'fc' + (filtro === f ? ' on' : '')} onClick={() => setFiltro(f)}>{f === 'ativos' ? `Ativos (${nAtivos})` : f === 'inativos' ? `Inativos (${todos.length - nAtivos})` : 'Todos'}</button>)}
          </div>
        )}
        {todos.length === 0 && (
          <div class="vazio"><b>Nenhum produto cadastrado</b>Cadastre os seus produtos, ou carregue uma lista inicial e complete o que faltar.
            <button class="btn2" onClick={sugerir}>Carregar lista inicial de produtos</button></div>
        )}
        {msg && <div class="okb">{msg}</div>}
        {LINHAS.map((l) => {
          const itens = exib.filter((p) => p.linha === l).sort((a, b) => nomeProduto(a).localeCompare(nomeProduto(b)))
          if (!itens.length) return null
          return (
            <div key={l}>
              <div class="sec">{l}</div>
              {itens.map((p) => (
                <button key={p.id} class={'item' + (p.ativo ? '' : ' off')} onClick={() => ir('mais/produtos/' + p.id)}>
                  <div><b>{p.nome}</b><span class="s">{p.embalagem ? `Embalagem: ${p.embalagem}, ` : ''}Unidade: {p.unidade}{p.ativo ? '' : ', inativo'}</span></div>
                  <span class="ar"><Icone n="chevron-right" t={18} /></span>
                </button>
              ))}
            </div>
          )
        })}
        {todos.length > 0 && <button class="lnk" onClick={sugerir}>Adicionar os produtos da lista inicial que faltam</button>}
      </div>
    </>
  )
}

export function FormProduto({ id }: { id: number | null }) {
  const nome = useLive(async () => (id ? (await db.produtos.get(id))?.nome : ''), [id])
  const nVendas = useLive(() => (id ? db.vendas.where('produtoId').equals(id).count() : 0), [id])
  const [excluir, setExcluir] = useState(false)
  const apagar = async () => { if (id) { await db.produtos.delete(id); voltar('mais/produtos') } }
  return (
    <>
      <Cabecalho titulo={id ? 'Editar produto' : 'Novo produto'} voltarPara="mais/produtos" />
      <div class="main">
        <EditorProduto id={id} onSalvo={() => voltar('mais/produtos')} />
        {id && (nVendas ?? 0) === 0 && <button class="lnk perigo" onClick={() => setExcluir(true)}>Excluir produto</button>}
        {id && (nVendas ?? 0) > 0 && <div class="mut" style="text-align:center;margin-top:12px">Este produto tem {nVendas} venda(s), por isso só pode ser desativado.</div>}
      </div>
      <Folha aberto={excluir} fechar={() => setExcluir(false)}>
        <h2>Excluir {nome}?</h2>
        <button class="btn" style="background:var(--perigo);color:#fff" onClick={apagar}>Excluir</button>
        <button class="btn2" onClick={() => setExcluir(false)}>Cancelar</button>
      </Folha>
    </>
  )
}

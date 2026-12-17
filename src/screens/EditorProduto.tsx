import { useEffect, useState } from 'preact/hooks'
import { db, LINHAS, type Linha, type Unidade } from '../db'
import { useLive } from '../hooks'
import { Interruptor, Seg } from '../ui'

/** Campos do cadastro de produto: Nome, Embalagem, Linha e Unidade padrão. Usado na tela de produtos e no lançamento. */
export function EditorProduto({ id, linhaInicial, onSalvo }: { id: number | null; linhaInicial?: Linha; onSalvo: (id: number) => void }) {
  const atual = useLive(() => (id ? db.produtos.get(id) : undefined), [id])
  const [nome, setNome] = useState('')
  const [embalagem, setEmbalagem] = useState('')
  const [linha, setLinha] = useState<Linha>(linhaInicial ?? 'TMF')
  const [unidade, setUnidade] = useState<Unidade>('t')
  const [ativo, setAtivo] = useState(true)
  const [carregou, setCarregou] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!atual || carregou) return
    setCarregou(true); setNome(atual.nome); setEmbalagem(atual.embalagem ?? ''); setLinha(atual.linha); setUnidade(atual.unidade); setAtivo(atual.ativo === 1)
  }, [atual, carregou])

  const salvar = async () => {
    if (!nome.trim()) return setErro('Digite o nome do produto.')
    const emb = embalagem.trim()
    const dup = (await db.produtos.toArray()).find((p) => p.id !== id && p.linha === linha && p.nome.trim().toLowerCase() === nome.trim().toLowerCase() && (p.embalagem ?? '').trim().toLowerCase() === emb.toLowerCase())
    if (dup) return setErro('Já existe esse produto com essa embalagem nessa linha.')
    const reg = { nome: nome.trim(), embalagem: emb, linha, unidade, ativo: (ativo ? 1 : 0) as 1 | 0 }
    if (id) { await db.produtos.update(id, reg); onSalvo(id) } else onSalvo(await db.produtos.add(reg))
  }

  return (
    <>
      <div class="lbl" style="margin-top:4px">Nome do produto</div>
      <input class="field" value={nome} placeholder="Ex.: Force MG" onInput={(e) => { setNome((e.target as HTMLInputElement).value); setErro('') }} />
      <div class="lbl">Embalagem</div>
      <input class="field" value={embalagem} placeholder="Ex.: Bag 1000 kg (opcional)" onInput={(e) => { setEmbalagem((e.target as HTMLInputElement).value); setErro('') }} />
      <div class="lbl">Linha</div>
      <Seg opcoes={LINHAS.map((l) => [l, l] as [Linha, string])} valor={linha} onChange={setLinha} />
      <div class="lbl">Unidade padrão</div>
      <Seg opcoes={[['t', 't (tonelada)'], ['kg', 'kg'], ['L', 'L'], ['un', 'un']] as [Unidade, string][]} valor={unidade} onChange={setUnidade} />
      {id && <Interruptor rotulo="Ativo" ligado={ativo} onChange={setAtivo} />}
      {id && <div style="font-size:12.5px;color:#6b6460;margin-top:6px;line-height:1.4">Desativar tira o produto da lista de lançamento, mas mantém as vendas já lançadas.</div>}
      {erro && <div class="aviso">{erro}</div>}
      <button class="btn" onClick={salvar}>{id ? 'Salvar' : 'Cadastrar produto'}</button>
    </>
  )
}

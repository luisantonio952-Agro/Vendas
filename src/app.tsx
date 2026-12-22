import { useEffect, useState } from 'preact/hooks'
import { useRota } from './hooks'
import { Navegacao } from './ui'
import { Lancar, VendaLancada } from './screens/Lancar'
import { Vendas } from './screens/Vendas'
import { Mais } from './screens/Mais'
import { PainelTela } from './screens/PainelTela'
import { PaginaParceiro } from './screens/PaginaParceiro'
import { ListaParceiros, FormParceiro } from './screens/Parceiros'
import { ListaProdutos, FormProduto } from './screens/Produtos'
import { BudgetMensal } from './screens/Budget'
import { ListaCampanhas, FormCampanha, DetalheCampanha } from './screens/Campanhas'
import { Relatorios } from './screens/Relatorios'
import { BackupAuto, FazerBackup, Restaurar, ExportarExcel, AvisoBackup } from './screens/Dados'
import { ResumoSemana } from './screens/Resumo'
import { ImportarBI } from './screens/ImportarBI'
import { ImportarBudget } from './screens/ImportarBudget'

export function App({ atualizar }: { atualizar: { disponivel: boolean; aplicar: () => void } }) {
  const [rota] = useRota()
  const [aba, sub, extra] = rota
  const [dispensou, setDispensou] = useState(false)
  useEffect(() => { document.querySelector('.main')?.scrollTo(0, 0) }, [rota.join('/')])

  let tela
  if (aba === 'lancar') {
    if (sub === 'ok' && extra) tela = <VendaLancada key={extra} id={Number(extra)} />
    else if (sub === 'editar' && extra) tela = <Lancar key={'e' + extra} editarId={Number(extra)} />
    else tela = <Lancar key="novo" />
  } else if (aba === 'painel') tela = <PainelTela />
  else if (aba === 'vendas') tela = <Vendas key={rota.join('/')} situacaoInicial={sub === 'a-faturar' ? 'a-faturar' : undefined} parceiroInicial={sub === 'parceiro' && extra ? Number(extra) : undefined} />
  else if (aba === 'parceiro' && sub) tela = <PaginaParceiro key={sub} id={Number(sub)} />
  else if (aba === 'mais') {
    if (sub === 'parceiros') tela = extra ? <FormParceiro key={extra} id={extra === 'novo' ? null : Number(extra)} /> : <ListaParceiros />
    else if (sub === 'produtos') tela = extra ? <FormProduto key={extra} id={extra === 'novo' ? null : Number(extra)} /> : <ListaProdutos />
    else if (sub === 'campanhas') {
      if (extra === 'novo') tela = <FormCampanha key="novo" id={null} />
      else if (extra && rota[3] === 'editar') tela = <FormCampanha key={'e' + extra} id={Number(extra)} />
      else if (extra) tela = <DetalheCampanha key={extra} id={Number(extra)} />
      else tela = <ListaCampanhas />
    } else if (sub === 'relatorios') tela = <Relatorios key={rota.join('/')} tipoInicial={extra} idInicial={rota[3] ? Number(rota[3]) : undefined} />
    else if (sub === 'resumo') tela = <ResumoSemana />
    else if (sub === 'backup-auto') tela = <BackupAuto />
    else if (sub === 'backup') tela = <FazerBackup />
    else if (sub === 'restaurar') tela = <Restaurar />
    else if (sub === 'excel') tela = <ExportarExcel />
    else if (sub === 'importar-bi') tela = <ImportarBI />
    else if (sub === 'budget') tela = <BudgetMensal />
    else if (sub === 'importar-budget') tela = <ImportarBudget />
    else tela = <Mais />
  } else tela = <PainelTela />

  const noMenu = aba === 'mais' && sub === 'campanhas' ? 'campanhas' : ['vendas', 'mais'].includes(aba) ? aba : aba === 'parceiro' ? '' : 'painel'

  return (
    <>
      <AvisoBackup />
      {tela}
      {atualizar.disponivel && !dispensou && (
        <div class="banner"><span>Nova versão do app disponível.</span><button onClick={atualizar.aplicar}>Atualizar</button></div>
      )}
      {aba !== 'lancar' && <Navegacao aba={noMenu} />}
    </>
  )
}

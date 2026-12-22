import { useEffect, useState } from 'preact/hooks'
import { db, ANO } from '../db'
import { ir, useLive } from '../hooks'
import { Atalho, Cabecalho, Seg } from '../ui'
import { Icone } from '../icones'
import { fmtCurto } from '../lib'
import { DIAS_LONGOS, situacaoBackup, type BackupCfg } from '../backup'
import { APK } from '../nativo'
import { aplicarTema, lerTema, type Tema } from '../tema'

const hora = (h: string) => { const [a, b] = h.split(':'); return `${+a}h${b === '00' ? '' : b}` }
const agenda = (c: BackupCfg) => (!c.ligado ? 'Automático desligado' : c.freq === 'diario' ? `Automático, todo dia às ${hora(c.hora)}` : `Automático, ${c.freq === 'semanal' ? 'toda semana' : 'a cada 15 dias'}, ${DIAS_LONGOS[c.dia]} às ${hora(c.hora)}`)

export function Mais() {
  const n = useLive(async () => {
    const b = (await db.budgetMensal.toArray()).filter((x) => x.ano === ANO).reduce((s, x) => s + x.valor, 0)
    return { parceiros: await db.parceiros.where('ativo').equals(1).count(), produtos: await db.produtos.where('ativo').equals(1).count(), budget: b }
  }, [])
  const bkp = useLive(() => situacaoBackup(), [])
  const [tema, setTema] = useState<Tema>(lerTema())
  const [protegido, setProtegido] = useState<boolean | null>(null)
  useEffect(() => { navigator.storage?.persisted?.().then(setProtegido).catch(() => setProtegido(null)) }, [])
  return (
    <>
      <Cabecalho titulo="Mais" />
      <div class="main">
        {bkp && (
          <div class="blk" id="faixa-backup" style="margin-top:0">
            <button style="display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left" onClick={() => ir('mais/backup-auto')}>
              <span><small style="font-size:14px;display:block">{bkp.ok ? 'Seus dados estão protegidos' : 'Seus dados estão só neste celular'}</small><b style="display:block;font-size:20px;font-weight:700;margin-top:2px">{bkp.cfg.ultimoModo ? bkp.curto.replace('Backup', 'Último backup') : 'Nenhum backup feito ainda'}</b></span>
              <Icone n={bkp.ok ? 'shield-check' : 'shield-alert'} t={36} />
            </button>
            <div class="row" style="margin-top:8px;font-size:14px"><button onClick={() => ir('mais/backup-auto')} style="text-align:left;min-height:36px">{agenda(bkp.cfg)}</button><button class="lk" onClick={() => ir('mais/backup')}>Fazer agora</button></div>
          </div>
        )}
        <div class="sec">Relatórios</div>
        <section class="lista"><Atalho icone="file-text" titulo="Relatórios em PDF" sub="Fechamento, parceiro, linha e campanha" onClick={() => ir('mais/relatorios')} />
          <Atalho icone="send" titulo="Resumo da semana" sub="Texto pronto para o seu WhatsApp" onClick={() => ir('mais/resumo')} /></section>
        <div class="sec">Cadastros</div>
        <section class="lista">
          <Atalho icone="handshake" titulo="Parceiros" sub={`${n?.parceiros ?? 0} ativos`} onClick={() => ir('mais/parceiros')} />
          <Atalho icone="package" titulo="Produtos" sub={`${n?.produtos ?? 0} ativos`} onClick={() => ir('mais/produtos')} />
          <Atalho icone="plus" titulo="Cadastrar produto" onClick={() => ir('mais/produtos/novo')} />
          <Atalho icone="target" titulo="Budget e histórico" sub={n?.budget ? `${fmtCurto(n.budget)} em ${ANO}` : 'Ainda sem budget'} onClick={() => ir('mais/budget')} />
        </section>
        <div class="sec">Dados</div>
        <section class="lista">
          <Atalho icone="file-down" titulo="Importar planilha do BI" sub="Dá baixa no que faturou e traz vendas novas" onClick={() => ir('mais/importar-bi')} />
          <Atalho icone="file-down" titulo="Carregar planilha de budget" sub="Parceiros, metas e histórico" onClick={() => ir('mais/importar-budget')} />
          <Atalho icone="file-up" titulo="Exportar para Excel" sub="Todos os lançamentos" onClick={() => ir('mais/excel')} />
          <Atalho icone="archive-restore" titulo="Restaurar backup" onClick={() => ir('mais/restaurar')} />
        </section>
        <div class="sec">Aparência</div>
        <Seg opcoes={[['claro', 'Claro'], ['noturno', 'Noturno'], ['auto', 'Igual ao celular']] as [Tema, string][]} valor={tema} onChange={(t) => { setTema(t); aplicarTema(t) }} />
        <p class="nota" style="margin-top:16px">{APK || protegido === null ? '' : protegido ? 'O Android está protegendo o espaço do app neste celular. ' : 'O Android ainda não garantiu o espaço do app. Mantenha o backup em dia. '}Versão 2.2.1.</p>
      </div>
    </>
  )
}

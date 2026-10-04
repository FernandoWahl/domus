# -*- coding: utf-8 -*-
"""
Dados da Auditoria de Conformidade LGPD — Domus (atualizada em 04/10/2026; auditoria original de 14/09/2026).

Achados verificados no código real do repositório domus-recreate por 5
investigações paralelas (uma por categoria), cada uma lendo os arquivos
completos antes de reportar. Nenhum achado aqui é especulativo — todos têm
arquivo:linha e trecho de código real.

Este arquivo é só DADOS (sem lógica de PDF) — gerar_relatorio.py importa daqui.
Pra regerar o relatório depois de corrigir os achados, edite este arquivo
(mude o "status" do achado ou remova-o) e rode gerar_relatorio.py de novo.
"""

PROJETO = "Domus"
DATA_AUDITORIA = "4 de outubro de 2026"
DATA_AUDITORIA_ORIGINAL = "14 de setembro de 2026"

ESCOPO = (
    "Atualização de 04/10/2026 da auditoria de 14/09/2026: frontend Vue 3, app Android Flutter (com serviço Kotlin de "
    "leitura de notificações), 39 Edge Functions, 144 migrations, 2 Workers da Cloudflare, login Google e integrações "
    "(Pluggy, OpenRouter/9Router, Telegram em chat e grupo, Firebase, Google Agenda, Gravatar), mais a configuração "
    "real de produção (região, jobs, buckets, chaves estrangeiras). Os 19 achados originais foram reverificados; as "
    "funcionalidades novas foram auditadas pelas mesmas 5 categorias."
)

STACK = [
    ("Frontend", "Vue 3 + Vite + Tailwind (PWA) em Worker com assets na Cloudflare (antes: Vercel)"),
    ("App mobile", "Flutter/Kotlin (Android): login nativo, digital, push FCM, leitura de notificações"),
    ("Backend", "Supabase (Postgres + RLS), região us-west-2 (EUA); 39 Edge Functions (Deno)"),
    ("Proxy e e-mail", "Workers da Cloudflare: domus-proxy (api-domus.fwahl.me) e e-mail de streaming"),
    ("Auth", "Supabase Auth (e-mail/senha e Google), multi-tenant por workspace; PIN local no web"),
    ("Jobs agendados", "pg_cron: 17 rotinas ativas (16 de negócio, 1 de expurgo)"),
    ("Terceiros com dado pessoal", "Supabase, Cloudflare, Pluggy (desligado), OpenRouter/9Router, Telegram, "
                                    "Google (login, Agenda, FCM, App Distribution), Gravatar, OpenFoodFacts"),
    ("Analytics e pagamento", "Nenhum — sem ferramenta de analytics/marketing nem gateway de pagamento"),
]

NOTA_METODOLOGICA = (
    "As 5 categorias foram mapeadas para esta stack: base legal (Art. 7º/11º) em cadastro, convite, pareamento de "
    "integrações, leitura de notificações e textos legais; retenção (Art. 16º) em migrations, nos 17 jobs reais do "
    "banco e nos 3 buckets; minimização (Art. 6º, III) em queries, logs, contexto da IA e dados no aparelho; direitos "
    "(Art. 18º) em fluxos de retificação/exclusão/portabilidade e nas chaves estrangeiras reais; compartilhamento "
    "internacional (Art. 33º) em toda chamada a terceiro e na região do banco (agora verificável: us-west-2). Nenhum "
    "dos 19 achados originais foi corrigido; oito tiveram o texto atualizado."
)

RISCO_COR = {
    "crítico": "#B91C1C",
    "alto": "#EA580C",
    "médio": "#D97706",
    "baixo": "#2563EB",
    "ponto forte": "#059669",
}

CATEGORIAS = [
    "Ausência de Base Legal (Art. 7º/11º)",
    "Retenção Indefinida e Ausência de Expurgo (Art. 16º)",
    "Minimização de Dados (Art. 6º, III)",
    "Direitos dos Titulares (Art. 18º)",
    "Compartilhamento Internacional (Art. 33º)",
]

# ---------------------------------------------------------------------------
# ACHADOS (não conformidades) — cada um com id, categoria (0-4), risco,
# arquivo, trecho, descrição do impacto legal.
# ---------------------------------------------------------------------------

ACHADOS = [
    dict(
        id="1.2", categoria=0, risco="médio",
        arquivo="src/composables/useAuth.ts:30-44",
        trecho="signUp() nunca envia agreeToTerms ao backend — checagem existe só em Signup.vue:228-232 (client-side)",
        descricao=(
            "O checkbox de aceite de Termos/Privacidade (Signup.vue) é obrigatório na UI, mas o valor nunca é "
            "persistido no banco. grep em todas as migrations confirma: nenhuma coluna terms_accepted, "
            "accepted_at, consent ou privacy_policy_version existe. Não há registro auditável de quem aceitou, "
            "quando, e qual versão dos termos (legalContent.ts define LEGAL_LAST_UPDATED, mas isso não é gravado "
            "por usuário)."
        ),
        impacto="Viola o ônus da prova do consentimento (Art. 8º, §2º) — o controlador não consegue demonstrar o consentimento se auditado pela ANPD ou contestado judicialmente pelo titular.",
    ),
    dict(
        id="1.3", categoria=0, risco="alto",
        arquivo="supabase/functions/manage-members/index.ts (ação invite) + src/views/Auth/Invite.vue",
        trecho="admin.inviteUserByEmail(email, ...) + insert em workspace_members ANTES do convidado agir; Invite.vue sem checkbox de Termos/Privacidade",
        descricao=(
            "Ao convidar um e-mail de terceiro (que nunca interagiu com o Domus), a conta já é criada e o vínculo "
            "com workspace_members (acesso a dados financeiros da casa) já existe antes de qualquer ação do "
            "convidado — ele só define nome/senha depois. A tela de aceite (Invite.vue) não tem nenhum "
            "checkbox/link de Termos ou Política de Privacidade, diferente de Signup.vue."
        ),
        impacto="Tratamento do e-mail do convidado (criação de conta, vínculo a dados financeiros de terceiros) sem qualquer base legal capturada — o titular convidado não deu consentimento nem foi informado antes do tratamento iniciar.",
    ),
    dict(
        id="2.1", categoria=1, risco="crítico",
        arquivo="supabase/migrations/20260907020000_remove_chat_cleanup_cron.sql",
        trecho="select cron.unschedule('cleanup-chat'); drop function if exists \"public\".\"cleanup_old_chat_messages\"();",
        descricao=(
            "Decisão explícita e documentada no próprio comentário da migration: remover o cron que apagava "
            "chat_messages com mais de 48h, optando por reter o histórico de chat (que inclui dados financeiros "
            "discutidos com a IA Cato) para sempre, sem TTL."
        ),
        impacto="Contradição direta ao Art. 16º — dado deve ser eliminado após o término da finalidade que motivou o tratamento; aqui a retenção indefinida foi uma escolha deliberada de produto, sem avaliação de necessidade/finalidade documentada.",
    ),
    dict(
        id="2.2", categoria=1, risco="crítico",
        arquivo="supabase/migrations/*.sql (schema completo — grep deleted_at|anonymized_at|purged_at)",
        trecho="Nenhuma ocorrência de deleted_at/anonymized_at/purged_at em nenhuma tabela pessoal",
        descricao=(
            "Nenhuma das tabelas com dado pessoal (profiles, workspaces, workspace_members, transactions, "
            "chat_messages, chat_conversations, channel_links, estoque_items/lotes/movements, subscriptions, "
            "invoices, accounts, credit_cards, pluggy_items/credentials) tem qualquer campo de expurgo ou "
            "anonimização programada."
        ),
        impacto="Ausência estrutural de mecanismo de descarte — não existe COMO implementar expurgo automático hoje sem alterar o schema; é a causa raiz de praticamente todos os achados da categoria Retenção.",
    ),
    dict(
        id="2.3", categoria=1, risco="alto",
        arquivo="supabase/migrations/*.sql (grep cron.schedule)",
        trecho="17 jobs ativos em produção (cron.job): 16 de negócio + bank-notifications-purge (único de expurgo, só das notificações do celular já decididas)",
        descricao=(
            "O banco tem hoje 17 jobs pg_cron (eram 5 em 14/09), 16 deles de lógica de negócio (fechar fatura, gerar "
            "recorrência, notificar, sincronizar Google Agenda, resumo diário do Telegram etc.). O único de expurgo, "
            "criado depois da auditoria original (bank-notifications-purge), cobre apenas a tabela nova "
            "bank_notifications. Nenhum job expurga, anonimiza ou arquiva chat, transações, anexos, canais do "
            "Telegram ou qualquer outro dado pessoal antigo."
        ),
        impacto="Confirma que a ausência de rotina de expurgo (Art. 16º) não é uma lacuna pontual, mas a falta total de qualquer mecanismo automático de ciclo de vida do dado pessoal no produto.",
    ),
    dict(
        id="2.4", categoria=1, risco="crítico",
        arquivo="supabase/functions/manage-members/index.ts:35-67 (ação remove) — busca em src/ e supabase/functions/ por delete-account",
        trecho="await supabaseClient.from('workspace_members').delete().eq('workspace_id', workspace_id).eq('user_id', user_id)",
        descricao=(
            "Não existe, em lugar nenhum do projeto (nenhuma Edge Function, nenhum componente Vue), um fluxo de "
            "\"apagar minha conta\". A única ação de remoção existente apaga o vínculo com o workspace — a linha "
            "em profiles (nome, e-mail, avatar) e o usuário no Supabase Auth continuam existindo para sempre. "
            "Dados que o usuário removido gerou (transações, mensagens) ficam órfãos, ainda vinculados ao "
            "workspace indefinidamente."
        ),
        impacto="Ausência total de mecanismo de autoexclusão de dado pessoal — hoje só é possível via ação manual de um administrador no painel do Supabase, o que não é um canal de produto disponível ao titular.",
    ),
    dict(
        id="2.5", categoria=1, risco="médio",
        arquivo="supabase/functions/pluggy-disconnect-item/index.ts:84-108",
        trecho="chama DELETE /items na API da Pluggy (correto) + limpa campos pluggy_* de accounts/credit_cards — mas transactions sincronizadas permanecem",
        descricao=(
            "Ao desconectar uma conta bancária, o vínculo é apagado de verdade no terceiro (Pluggy) e os campos "
            "de referência local são limpos, mas todo o extrato bancário já sincronizado (linhas em transactions) "
            "permanece armazenado indefinidamente, agora sem qualquer origem/rastro de que veio de uma conexão "
            "bancária desfeita. Atualização 04/10/2026: o Open Finance passou a poder ser desligado por workspace "
            "(app_feature_flags, migration 20261005120000) e está desligado para todos; isso interrompe novas "
            "importações, mas os dados já importados continuam guardados."
        ),
        impacto="Retenção de dado financeiro sensível (extrato bancário) além do término da finalidade (a sincronização automática) — exclusão real depende de ação manual adicional do usuário (apagar a conta/cartão à parte).",
    ),
    dict(
        id="2.6", categoria=1, risco="médio",
        arquivo="supabase/migrations/20260903012708_initial_schema.sql:1319, 20260907000000_add_chat_attachments.sql:11, 20260911030000_add_estoque_storage.sql:7",
        trecho="3 buckets de Storage criados (comprovantes de transação, anexos de chat, imagens de item de estoque) sem rotina de limpeza",
        descricao=(
            "Nenhuma rotina (cron, trigger, ou Edge Function) limpa arquivos órfãos no Storage — se a linha que "
            "referencia um arquivo é apagada, o arquivo (que pode conter foto de documento/comprovante com dado "
            "pessoal) permanece armazenado indefinidamente."
        ),
        impacto="Mesmo princípio do Art. 16º aplicado a arquivo binário — retenção sem finalidade ativa, sem qualquer mecanismo de descarte.",
    ),
    dict(
        id="3.2", categoria=2, risco="baixo",
        arquivo="supabase/functions/manage-members/index.ts:209,234",
        trecho="console.error('Invite error:', inviteError) / console.error('Full error:', error)",
        descricao=(
            "Erros do GoTrue (admin.inviteUserByEmail) às vezes ecoam o e-mail do convidado na mensagem de erro "
            "(ex: \"user already registered\"). Esse texto vai para o painel de logs da Vercel/Supabase em texto "
            "claro."
        ),
        impacto="Exposição pontual de e-mail em canal de log operacional (baixo risco — acesso restrito à equipe técnica, mas ainda é dado pessoal fora do fluxo de negócio).",
    ),
    dict(
        id="3.4", categoria=2, risco="alto",
        arquivo="supabase/migrations/20260908020000_add_pluggy_credentials.sql:11-19",
        trecho="\"client_secret\" text not null — comentário da própria migration: \"Projeto não tem pgsodium/Vault configurado\"",
        descricao=(
            "A credencial de acesso à API da Pluggy (que dá acesso a dados bancários de todos os workspaces) é "
            "armazenada em texto puro no Postgres, por decisão deliberada documentada no código (reverificado em 04/10/2026: continua "
            "igual; o Open Finance está desligado por flag, mas as credenciais já gravadas permanecem em texto puro). Um dia depois "
            "(20260909020000_add_openrouter_credentials.sql), o mesmo projeto implementou Supabase Vault "
            "corretamente para outra credencial (OpenRouter) — a proteção adequada existe no projeto, mas não foi "
            "retroaplicada ao segredo mais sensível."
        ),
        impacto="Violação combinada de minimização/segurança (Art. 6º, III + Art. 46º) — vazamento do banco (ex: dump, backup mal configurado) exporia diretamente a chave de acesso a dados bancários de todos os usuários.",
    ),
    dict(
        id="3.6", categoria=2, risco="médio",
        arquivo="src/stores/workspace.ts:114,144 + src/components/common/WorkspaceSelector.vue:104-105 + src/views/Management/Settings/MySpaces.vue",
        trecho="localStorage.setItem('activeWorkspace', JSON.stringify(workspace)) — workspace vem de .select('workspace:workspaces(*)')",
        descricao=(
            "O seletor de workspace busca a linha completa da tabela workspaces via .select('*') (client "
            "autenticado), embora a tela só use nome/id/role/cato_mode — e grava esse objeto completo, incluindo "
            "a coluna financial_goals (texto livre com metas financeiras pessoais), no localStorage do navegador, "
            "sem expiração, sobrevivendo indefinidamente entre sessões."
        ),
        impacto="Violação de minimização (over-fetch client-side desnecessário) combinada com exposição de dado sensível em armazenamento do navegador — acessível a qualquer script/extensão com acesso ao mesmo domínio.",
    ),
    dict(
        id="4.1", categoria=3, risco="alto",
        arquivo="Busca completa em src/ e supabase/functions/ por delete-account/excluir-conta",
        trecho="Nenhum endpoint, função ou componente de UI encontrado",
        descricao=(
            "Mesma causa raiz do achado 2.4, sob o ângulo do direito de exclusão (Art. 18º, VI): o titular não "
            "tem, em produto, nenhum canal para exercer o direito de eliminação dos seus próprios dados. A única "
            "via hoje é intervenção manual de um administrador tecnico no painel do Supabase."
        ),
        impacto="Falha técnica direta no exercício do direito de exclusão previsto no Art. 18º, VI — o titular não pode confirmar nem executar a eliminação dos próprios dados.",
    ),
    dict(
        id="4.2", categoria=3, risco="alto",
        arquivo="supabase/migrations/20260903012708_initial_schema.sql:291,293,297,300,308,311,313,320,322,332,336,341",
        trecho="No banco de produção (04/10/2026): 9 tabelas com FK para workspaces sem cascade (accounts, budgets, categories, credit_cards, invoices, subscriptions, tags, transactions, transfers) e 7 FKs para profiles sem cascade (accounts, channel_links, channel_pairing_codes, estoque_items, estoque_movements, product_catalog, workspaces)",
        descricao=(
            "Mesmo que um fluxo de exclusão de conta/workspace seja implementado no futuro, o schema atual "
            "bloqueia essa exclusão: apagar um profile que é owner de um workspace falha (RESTRICT implícito), e "
            "apagar um workspace falha até que ~10 tabelas relacionadas sejam limpas manualmente uma a uma. Só "
            "chat_conversations/chat_messages e institutions cascadeiam corretamente."
        ),
        impacto="Impedimento técnico estrutural ao direito de exclusão (Art. 18º, VI) — mesmo com vontade de excluir, o banco de dados hoje não permite fazer isso de forma íntegra e completa.",
    ),
    dict(
        id="4.3", categoria=3, risco="médio",
        arquivo="supabase/functions/manage-members/index.ts (ação ban/unban)",
        trecho="admin.updateUserById(user_id, { ban_duration }) — suspende login da conta inteira",
        descricao=(
            "O banimento (já corrigido do ponto de vista de IDOR em auditoria de segurança anterior) suspende o "
            "login da conta inteira. Do ponto de vista de governança de dados: enquanto banido, o titular "
            "continua com todos os seus dados pessoais armazenados, sem qualquer canal alternativo (ex: e-mail "
            "de suporte) identificado no código para exercer direito de acesso/retificação/exclusão."
        ),
        impacto="Risco de governança (não é uma violação técnica direta de um artigo específico, mas compromete a efetividade do Art. 18º para titulares banidos — ficam sem meio de exercer direitos).",
    ),
    dict(
        id="5.1", categoria=4, risco="alto",
        arquivo="supabase/functions/_shared/cato-core.ts:1691 (fetch openrouter.ai) + buildStaticContext:23-121",
        trecho="fetch('https://openrouter.ai/api/v1/chat/completions', ...) — payload inclui saldo de conta e nome/4 últimos dígitos/limite/fatura de cartão; desde 25/09 também pode ir a um 9Router (servidor do próprio usuário)",
        descricao=(
            "O contexto financeiro do usuário (necessário pra IA Cato responder perguntas) é enviado para a API "
            "da OpenRouter, empresa americana que roteia para provedores de LLM (tipicamente infra nos EUA). "
            "Nenhuma menção, no código ou em qualquer configuração do projeto, a cláusula contratual padrão, DPA "
            "ou aviso de transferência internacional de dado."
        ),
        impacto="Transferência internacional de dado pessoal financeiro sem salvaguarda mapeada (Art. 33º) — mesmo sendo dado necessário à funcionalidade (execução de contrato pode justificar o tratamento em si), falta a governança formal exigida sobre ONDE e COMO esse dado é processado fora do país.",
    ),
    dict(
        id="5.2", categoria=4, risco="alto",
        arquivo="supabase/functions/chat/index.ts:282,287 + supabase/functions/telegram-webhook/index.ts:580",
        trecho="image_url: { url: `data:${mime};base64,${base64}` } — imagem de comprovante/recibo enviada inteira pra IA externa",
        descricao=(
            "Ao processar uma foto de comprovante/recibo (fluxo de captura de despesa via chat ou Telegram), a "
            "imagem completa é enviada em base64 no payload para a OpenRouter. Recibos/notas fiscais podem conter "
            "CPF, nome completo e endereço do estabelecimento ou do titular. Não há qualquer anonimização, blur "
            "ou recorte antes do envio."
        ),
        impacto="Compartilhamento internacional de imagem com dado pessoal potencialmente sensível (CPF), sem mapeamento nem salvaguarda — risco mais alto que o 5.1 por poder conter documento de identificação direta.",
    ),
    dict(
        id="5.3", categoria=4, risco="médio",
        arquivo="supabase/functions/_shared/ai-categorize.ts:69",
        trecho="prompt inclui r.description/r.notes de cada transação importada — pode conter nome de terceiro (ex: \"Transferência Maria Silva\")",
        descricao=(
            "Ao sugerir categoria para transações importadas via planilha, a descrição bruta da transação "
            "bancária (que frequentemente contém nome de pessoa física — quem pagou ou recebeu) é enviada para a "
            "OpenRouter sem qualquer tratamento."
        ),
        impacto="Compartilhamento internacional de dado pessoal de TERCEIRO que nunca é usuário do Domus e nunca deu consentimento nenhum — o titular dos dados (a pessoa nomeada na descrição) não tem qualquer relação com o controlador.",
    ),
    dict(
        id="5.4", categoria=4, risco="médio",
        arquivo="supabase/functions/telegram-notify/index.ts:53,56-59 + supabase/functions/telegram-digest/index.ts",
        trecho="text monta record.title/record.body (valores de fatura, orçamento, assinatura) e manda via api.telegram.org sem masking; desde 02/10 o envio é um resumo diário (telegram-digest), com o mesmo conteúdo financeiro em texto claro",
        descricao=(
            "Notificações financeiras (valor de fatura, orçamento excedido, assinatura renovando) são mandadas em "
            "texto claro para a API do Telegram (infraestrutura fora do Brasil), sem qualquer mascaramento de "
            "valor ou truncamento."
        ),
        impacto="Compartilhamento de dado financeiro com plataforma de mensageria internacional sem salvaguarda ou minimização do conteúdo enviado (Art. 33º combinado com Art. 6º, III).",
    ),
    dict(
        id="5.8", categoria=4, risco="médio",
        arquivo="src/composables/useProfile.ts:32-34",
        trecho="getGravatarUrl(user.email) — e-mail do usuário usado para buscar avatar no Gravatar (Automattic, EUA)",
        descricao=(
            "O e-mail do usuário é usado (tipicamente via hash MD5 do e-mail na URL, padrão do serviço Gravatar) "
            "para buscar uma imagem de avatar em serviço de terceiro americano, sem que isso seja mencionado no "
            "mapeamento de compartilhamento com terceiros do Signup.vue/legalContent.ts."
        ),
        impacto="Compartilhamento de e-mail com terceiro internacional não mapeado na política de privacidade do próprio produto — inconsistência entre o que é declarado ao titular e o que o código realmente faz.",
    ),

    # ----------------------------------------------------------------------
    # NOVOS ACHADOS (revisão de 04/10/2026) — funcionalidades criadas depois da auditoria original
    # ----------------------------------------------------------------------
    dict(
        id="1.6", categoria=0, risco="alto",
        arquivo="mobile/android/app/src/main/kotlin/me/fwahl/domus/BankNotificationListener.kt + mobile/lib/screens/shell_screen.dart:863 + supabase/functions/bank-notification-intake/index.ts",
        trecho="o serviço lê a notificação de QUALQUER app que contenha \"R$\" e envia título e texto ao servidor; o consentimento é um AlertDialog sem registro",
        descricao=(
            "O app Android lê as notificações do aparelho (permissão especial de acesso às notificações) e manda ao "
            "servidor o texto de toda notificação com valor em R$, de qualquer aplicativo, não só de bancos. O aviso de "
            "privacidade é um diálogo no momento de ligar a chave; o aceite não é gravado em lugar nenhum (nem data, nem "
            "versão do texto). Essas mensagens podem conter dado de TERCEIROS que nunca usaram o Domus (nome de quem "
            "enviou um Pix, trechos de conversa de outros apps) e, quando as regras não reconhecem o texto, ele vai "
            "também à IA externa (ver 5.10)."
        ),
        impacto="Tratamento de dado de terceiros sem base legal própria e sem prova do consentimento do titular do aparelho (Art. 7º e Art. 8º, §2º); a escolha de ler \"qualquer app\" amplia a coleta além do necessário para a finalidade (Art. 6º, III).",
    ),
    dict(
        id="1.7", categoria=0, risco="médio",
        arquivo="src/data/legalContent.ts:8,45-48,105-109",
        trecho="LEGAL_LAST_UPDATED = '11 de setembro de 2026' — lista OpenRouter, Pluggy, Telegram (só o chat), Supabase; não cita Google, Firebase, Cloudflare nem a leitura de notificações",
        descricao=(
            "Termos de Uso e Política de Privacidade foram escritos em 11/09 e não acompanharam o que o produto passou "
            "a fazer: login e Agenda do Google, push via Firebase (FCM) e distribuição pelo App Distribution, Cloudflare "
            "como hospedagem/proxy/roteador de e-mail, leitura de notificações do aparelho, Telegram em grupo (nome dos "
            "participantes vai à IA), resumo diário com IA e 9Router como provedor de IA alternativo."
        ),
        impacto="Falta de transparência sobre operadores e finalidades (Art. 6º, VI e Art. 9º): o titular aceita um texto que não descreve parte do tratamento real.",
    ),
    dict(
        id="2.7", categoria=1, risco="médio",
        arquivo="supabase/migrations/20261004120000_bank_notifications.sql:137-141",
        trecho="delete from bank_notifications where status <> 'pending' and decided_at < now() - interval '90 days'",
        descricao=(
            "O primeiro job de expurgo do produto cobre só notificações já decididas. As pendentes nunca expiram (texto "
            "cru, título, valor e estabelecimento ficam indefinidamente), e os aparelhos de leitura revogados "
            "(ingest_devices.revoked_at) também não são apagados. No aparelho, a fila de envio guarda até 200 avisos "
            "com o texto original."
        ),
        impacto="Retenção de texto de notificação (potencialmente com dado de terceiro) sem prazo para o que não foi decidido (Art. 16º).",
    ),
    dict(
        id="2.8", categoria=1, risco="médio",
        arquivo="supabase/migrations/20261003130000_channel_links_last_turn.sql + 20261003140000_channel_links_chat_info.sql + supabase/functions/telegram-webhook/index.ts:701,713",
        trecho="channel_links guarda external_id, chat_title, display_name e last_turn_telegram_user_id; mensagens de grupo são salvas com o nome do falante",
        descricao=(
            "Para atender grupos do Telegram, o Domus passou a guardar o id do usuário do Telegram de quem falou por último, "
            "o nome do grupo e, nas mensagens do chat, o nome de exibição de cada participante (labelSpeaker). Os "
            "participantes do grupo não são usuários do Domus, e nada disso é expurgado (soma-se ao achado 2.1)."
        ),
        impacto="Retenção indefinida de identificadores e nomes de terceiros (Art. 16º) sem base legal própria (Art. 7º).",
    ),
    dict(
        id="3.8", categoria=2, risco="médio",
        arquivo="cloudflare-email/src/index.ts:33",
        trecho="console.log(`[email] nada acionável | de=${fromAddress} | assunto: ${subject}`)",
        descricao=(
            "O Worker recebe TODO o e-mail do catch-all do domínio e, quando não há código de streaming para extrair, "
            "grava no log da Cloudflare o remetente e o assunto da mensagem. Remetente e assunto de e-mails pessoais ficam "
            "em log operacional sem necessidade."
        ),
        impacto="Coleta e retenção de dado pessoal além do necessário (Art. 6º, III): o log não serve à finalidade (extrair código), só à depuração.",
    ),
    dict(
        id="3.9", categoria=2, risco="baixo",
        arquivo="mobile/android/app/src/main/kotlin/me/fwahl/domus/NotificationStore.kt:42,83 + mobile/android/app/src/main/AndroidManifest.xml",
        trecho="SharedPreferences (token do aparelho + fila de notificações em texto) sem android:allowBackup=\"false\" nem regras de exclusão",
        descricao=(
            "O token do aparelho de leitura e a fila de notificações pendentes ficam em SharedPreferences, sem "
            "criptografia. O manifesto não desliga o Backup Automático do Android nem exclui esse arquivo, então ele pode "
            "ser incluído em backups do aparelho. O arquivo é privado ao app (sandbox), mas o texto de notificação "
            "(inclusive de terceiros) não precisaria sair do aparelho em backup."
        ),
        impacto="Risco residual de exposição do texto de notificação e do token por backup (Art. 46º).",
    ),
    dict(
        id="5.9", categoria=4, risco="médio",
        arquivo="supabase/functions/_shared/telegram-context.ts:23-49 + supabase/functions/telegram-webhook/index.ts:701",
        trecho="labelSpeaker(...) prefixa o texto com o nome do participante (@usuário ou nome e sobrenome) antes de mandar à IA",
        descricao=(
            "No grupo do Telegram, cada mensagem enviada à IA externa vai identificada pelo nome de exibição de quem "
            "falou, e respostas citadas incluem o texto da mensagem original. São nomes de pessoas que não são usuárias do "
            "Domus e não consentiram."
        ),
        impacto="Compartilhamento internacional de dado pessoal de terceiros identificáveis (Art. 33º) sem base legal nem minimização (um pseudônimo bastaria para a IA distinguir os falantes).",
    ),
    dict(
        id="5.10", categoria=4, risco="médio",
        arquivo="supabase/functions/telegram-digest/index.ts:41-57 + supabase/functions/bank-notification-intake/index.ts:39",
        trecho="aiChat(ai, 'short_text', ...) recebe títulos, valores e datas das notificações do dia / o texto de notificações do celular não reconhecidas",
        descricao=(
            "Duas funcionalidades novas enviam texto à IA externa: o resumo diário do Telegram manda os avisos financeiros do "
            "dia (valores, datas, nomes de contas e cartões) para reescrita, e a leitura de notificações usa a IA quando "
            "as regras não reconhecem o texto (que pode citar terceiros). O resumo final ainda vai em texto claro ao "
            "Telegram."
        ),
        impacto="Mais um fluxo de dado financeiro e de terceiros para operador no exterior (Art. 33º) sem salvaguarda mapeada, com conteúdo que não precisaria ir completo (Art. 6º, III).",
    ),
    dict(
        id="5.11", categoria=4, risco="médio",
        arquivo="supabase/functions/_shared/fcm.ts:45 + supabase/functions/web-push-notify/index.ts:79,88 + mobile/lib/services/push_service.dart",
        trecho="buildFcmBody: notification { title, body } em claro; token do aparelho gravado em push_subscriptions (kind='fcm')",
        descricao=(
            "As notificações push do Android passam pela infraestrutura do Google (Firebase Cloud Messaging) com título e "
            "corpo em texto claro — que trazem valores e nomes de contas, cartões e estabelecimentos — e o token do "
            "aparelho fica guardado no banco. O Firebase App Distribution também recebe o e-mail dos testadores. Nada "
            "disso está mapeado na política de privacidade."
        ),
        impacto="Compartilhamento internacional de conteúdo financeiro com operador não mapeado (Art. 33º), sem mascaramento (Art. 6º, III).",
    ),
    dict(
        id="5.12", categoria=4, risco="alto",
        arquivo="Projeto Supabase de produção (região us-west-2, EUA) — verificado via API do Supabase em 04/10/2026",
        trecho="region: us-west-2 (AWS, Oregon) — banco, autenticação e storage fora do Brasil",
        descricao=(
            "A auditoria anterior registrou a região como não verificável pelo repositório. Agora está verificada: todo o "
            "dado pessoal do Domus (contas, transações, conversas, anexos, tokens) reside na região AWS us-west-2 (EUA). "
            "Não há no repositório nem na documentação registro do mecanismo de transferência (cláusulas-padrão, DPA com o "
            "fornecedor) nem avaliação de região alternativa (sa-east-1)."
        ),
        impacto="Transferência internacional do conjunto inteiro dos dados pessoais (Art. 33º) sem mecanismo documentado — é a base sobre a qual os demais achados de compartilhamento se somam.",
    ),
    dict(
        id="5.13", categoria=4, risco="médio",
        arquivo="cloudflare-proxy/src/index.ts + wrangler.jsonc + cloudflare-email/",
        trecho="domus-proxy repassa Authorization, apikey e corpo de todas as chamadas; o domínio fwahl.me usa Email Routing (catch-all) e hospeda o front",
        descricao=(
            "A Cloudflare virou operador de fato em três pontos: hospeda o front, termina o TLS e repassa todo o tráfego da "
            "API (o Worker de proxy vê tokens e dados em trânsito, embora não registre o corpo) e recebe todo o e-mail do "
            "catch-all. Isso não consta no mapeamento de terceiros nem na política."
        ),
        impacto="Operador com acesso a dado em trânsito não mapeado (Art. 6º, VI e Art. 9º; Art. 33º se processado fora do Brasil).",
    ),
]

# ---------------------------------------------------------------------------
# PONTOS FORTES (conformidades verificadas)
# ---------------------------------------------------------------------------

PONTOS_FORTES = [
    dict(id="1.1", categoria=0, arquivo="src/views/Auth/Signup.vue:127-145 + src/data/legalContent.ts:83-155",
         descricao="Checkbox de aceite de Termos/Privacidade obrigatório no cadastro, com modal completo listando dados coletados, finalidade, terceiros e seção explícita \"Seus direitos (LGPD)\"."),
    dict(id="1.4", categoria=0, arquivo="supabase/functions/channel-pairing/index.ts:65-90,127-148",
         descricao="Pareamento do Telegram é opt-in duplo (gera código dentro do app + confirma com /start no bot) e pode ser desfeito a qualquer momento pelo próprio titular."),
    dict(id="1.5", categoria=0, arquivo="src/views/Management/Settings/PluggyConfig.vue:69-176",
         descricao="Conexão bancária via Pluggy é 100% self-service — consentimento formal de Open Finance ocorre no ambiente regulado da própria Pluggy, fora do código do Domus."),
    dict(id="3.1", categoria=2, arquivo="supabase/functions/*/index.ts (87 ocorrências de .select())",
         descricao="Nenhuma Edge Function usa .select('*') ou .select() vazio — toda query especifica exatamente as colunas necessárias."),
    dict(id="3.3", categoria=2, arquivo="supabase/functions/_shared/cato-core.ts:23-168 (buildStaticContext)",
         descricao="O contexto enviado à IA (OpenRouter) inclui só dado financeiro necessário à função de assistente — confirmado que não inclui e-mail, CPF, telefone ou endereço de ninguém."),
    dict(id="3.5", categoria=2, arquivo="supabase/functions/import-transactions/index.ts",
         descricao="Logs de erro nunca despejam o objeto de linha (row) inteiro da planilha importada — só a mensagem de erro."),
    dict(id="3.7", categoria=2, arquivo="supabase/functions/manage-members/index.ts (sanitizeAuthUser)",
         descricao="Endpoint de listagem de membros devolve só os campos que a UI usa (id/email/banned_until), correção já aplicada antes desta auditoria."),
    dict(id="4.4", categoria=3, arquivo="src/composables/useProfile.ts:68-78",
         descricao="updateProfile() implementa retificação (Art. 18º, III) de forma funcional, escopada ao próprio usuário via RLS."),
    dict(id="4.5", categoria=3, arquivo="supabase/functions/channel-pairing/index.ts:127-147",
         descricao="Ação unlink do Telegram apaga de vez (DELETE real) a linha de channel_links — não é soft-delete/flag."),
    dict(id="4.6", categoria=3, arquivo="supabase/functions/pluggy-disconnect-item/index.ts:84-108",
         descricao="Desconexão Pluggy é transparente sobre o que apaga (item no terceiro + campos locais) e documenta no próprio comentário o que não apaga e por quê."),
    dict(id="5.5", categoria=4, arquivo="supabase/functions/pluggy-connect-token/index.ts:61-100 + PluggyConfig.vue:140-177",
         descricao="Integração Pluggy não é compartilhamento oculto: só sai o UUID interno do usuário e credenciais próprias que ele mesmo cadastrou; a UI nomeia explicitamente o terceiro envolvido."),
    # --- revisão 04/10/2026 ---
    dict(id="1.8", categoria=0, arquivo="mobile/lib/screens/shell_screen.dart:863 + mobile/lib/services/bank_notification_service.dart",
         descricao="Leitura de notificações é opt-in explícito: desligada por padrão, com aviso de privacidade antes de ativar, exige liberar o acesso nas configurações do Android, é desligável a qualquer momento (revoga o token e apaga a fila) e cada app pode ser ignorado."),
    dict(id="2.9", categoria=1, arquivo="supabase/migrations/20261004120000_bank_notifications.sql:137-141",
         descricao="Primeiro job de expurgo automático do produto (bank-notifications-purge): apaga diariamente as notificações já decididas há mais de 90 dias."),
    dict(id="3.10", categoria=2, arquivo="supabase/functions/bank-notification-intake/index.ts + supabase/migrations/20261004120000_bank_notifications.sql",
         descricao="A leitura de notificações guarda só o hash (SHA-256) do token do aparelho, aplica RLS por workspace, limita corpo (4 KB) e frequência (60/min), deduplica, descarta propaganda e texto sem valor, e nunca registra o texto da notificação em log."),
    dict(id="3.11", categoria=2, arquivo="supabase/migrations/20260928010000_mcp_tokens.sql + 20260925050000_google_calendar.sql",
         descricao="Tokens do MCP são guardados só como hash e o refresh token do Google Agenda fica no Supabase Vault (só o id do segredo no schema)."),
    dict(id="3.12", categoria=2, arquivo="src/lib/pinLock.ts:5,37-40 + mobile/lib/services/app_lock_service.dart",
         descricao="Bloqueio por PIN no web (PBKDF2 com 150 mil iterações, sal por usuário, bloqueio progressivo após erros, nunca vai ao servidor) e por digital no Android; sair da conta apaga o PIN."),
    dict(id="4.7", categoria=3, arquivo="mobile/lib/services/push_service.dart + mobile/lib/services/bank_notification_service.dart",
         descricao="Sair da conta no app remove o token de push do banco, invalida o token no FCM e revoga o aparelho de leitura de notificações; tokens inválidos são apagados no primeiro envio recusado."),
    dict(id="5.14", categoria=4, arquivo="supabase/migrations/20261005120000_pluggy_workspace_flag.sql + supabase/functions/_shared/pluggy-flag.ts",
         descricao="Open Finance pode ser desligado por workspace na raiz do banco (RLS, RPCs, cron e Edge Functions, com falha fechada) e está desligado para todos — o compartilhamento com a Pluggy está interrompido."),
]

# ---------------------------------------------------------------------------
# NÃO APLICÁVEL / NÃO ENCONTRADO (categoria não se aplica ao escopo, ou
# investigação não achou nada — reportado explicitamente em vez de forçar).
# ---------------------------------------------------------------------------

NAO_APLICAVEL = [
    dict(categoria=0, texto="Coleta de CPF/telefone: não encontrado nenhum formulário real capturando esses dados — só strings de tradução de erro do Supabase Auth, sem uso prático (MFA não habilitado)."),
    dict(categoria=2, texto="Analytics/marketing/pixel de terceiro: não existe nenhuma ferramenta desse tipo no projeto — categoria de over-tracking não se aplica."),
    dict(categoria=3, texto="Portabilidade de dados (Art. 18º, V): não encontrado nenhum endpoint ou tela de exportação (\"baixar meus dados\") em todo o projeto."),
    dict(categoria=4, texto="Firebase App Distribution: recebe apenas o e-mail de testadores (hoje o próprio titular do projeto) e o APK de debug — nenhum dado de usuário final do Domus. Entra só no mapeamento de terceiros (achado 5.11)."),
    dict(categoria=4, texto="[Atualizado em 04/10/2026 — agora verificado, ver achado 5.12] Região de hospedagem (Supabase/Vercel): não verificável a partir do repositório — é configuração de dashboard, fora do código-fonte. Reportado como lacuna de mapeamento/documentação, não como violação confirmada."),
    dict(categoria=4, texto="URLs de terceiro (openrouter.ai, api.pluggy.ai, api.telegram.org) hardcoded nas Edge Functions: padrão normal de engenharia (base URL não é segredo) — não é achado de governança de dado."),
]

# ---------------------------------------------------------------------------
# PLANO DE AÇÃO PRIORIZADO
# ---------------------------------------------------------------------------

PLANO_ACAO = [
    dict(prioridade="P1", acao="Implementar rotina de expurgo/anonimização automática (chat, transações órfãs, storage)", achados=["2.1", "2.2", "2.3", "2.6", "2.7", "2.8"],
         motivo="Causa raiz de toda a categoria Retenção — sem campos deleted_at/anonymized_at e sem job de expurgo, nenhuma outra correção de retenção é sustentável.",
         correcao="Adicionar deleted_at/anonymized_at nas tabelas pessoais (migration); criar job pg_cron novo que anonimiza (não apenas apaga) chat_messages/transactions de workspaces inativos após prazo definido em política de retenção documentada; criar rotina de limpeza de arquivos órfãos nos 3 buckets de Storage (comparar referências no banco vs arquivos existentes).",
         criterios=["Existe política de retenção documentada (prazo por tipo de dado)", "Migration cria os campos de expurgo nas tabelas listadas", "Job pg_cron novo anonimiza/expurga dado após o prazo, com teste de integração cobrindo o caso", "Rotina de limpeza de Storage remove arquivo órfão e mantém arquivo referenciado"]),
    dict(prioridade="P1", acao="Implementar fluxo de autoexclusão de conta + corrigir cascade delete do schema", achados=["2.4", "4.1", "4.2"],
         motivo="Bloqueia hoje o exercício do direito de exclusão (Art. 18º, VI) — tanto por falta de produto quanto por impedimento técnico no banco.",
         correcao="Criar Edge Function delete-account (transfere/bloqueia ownership de workspace se for owner único, depois apaga/anonimiza profile + auth.users); migration adicionando ON DELETE CASCADE (ou SET NULL + rotina de anonimização) nas ~10 FKs de workspace_id listadas e em workspaces_owner_id_fkey; tela em Settings com confirmação explícita.",
         criterios=["Endpoint delete-account existe e requer confirmação explícita do titular", "Apagar um profile não falha mais por FK RESTRICT em nenhuma tabela listada", "Teste de integração cobre exclusão de titular owner de workspace com dados em todas as tabelas afetadas", "Dado do titular excluído não aparece mais em nenhuma consulta do produto"]),
    dict(prioridade="P1", acao="Mover pluggy_credentials.client_secret pro Supabase Vault", achados=["3.4"],
         motivo="Credencial de acesso a dado bancário de todos os workspaces em texto puro — maior risco de vazamento em massa do relatório.",
         correcao="Replicar o padrão já usado em openrouter_credentials (secret_id uuid + vault_read_secret/vault_write_secret) pra pluggy_credentials.client_secret; migration de dados pra mover segredos existentes pro Vault e dropar a coluna texto.",
         criterios=["client_secret não existe mais como coluna text no schema", "Leitura/escrita do secret passa pelas funções wrapper do Vault", "Segredos já cadastrados foram migrados sem perda de acesso à Pluggy"]),
    dict(prioridade="P1", acao="Coletar e persistir consentimento de convite de terceiro", achados=["1.3"],
         motivo="Tratamento de dado de pessoa que nunca interagiu com o produto, sem base legal capturada — risco jurídico imediato por envolver não-usuário.",
         correcao="Adicionar em Invite.vue o mesmo checkbox/modal de Termos/Privacidade de Signup.vue, bloqueando a criação efetiva da conta/workspace_members até o convidado aceitar (hoje a ordem é invertida — conta já existe antes do aceite).",
         criterios=["Invite.vue exige aceite de Termos/Privacidade antes de finalizar", "workspace_members só é inserido depois do aceite do convidado, não antes", "Teste cobre tentativa de pular a tela de aceite"]),
    dict(prioridade="P2", acao="Persistir consentimento de termos do cadastro (accepted_at + versão)", achados=["1.2"],
         motivo="Sem isso o controlador não tem como provar consentimento se auditado.",
         correcao="Migration adicionando terms_accepted_at timestamptz + terms_version text em profiles; useAuth.ts signUp() passa esses dois valores pro insert do profile junto da criação da conta.",
         criterios=["Toda conta nova tem terms_accepted_at preenchido", "Versão do termo aceito é rastreável (bate com LEGAL_LAST_UPDATED da época)", "Consulta simples no banco prova quando cada titular aceitou"]),
    dict(prioridade="P2", acao="Expurgar histórico bancário ao desconectar Pluggy", achados=["2.5"],
         motivo="Fecha o ciclo de vida do dado bancário sincronizado, hoje retido mesmo após desconexão.",
         correcao="Em pluggy-disconnect-item/index.ts, oferecer opção explícita (\"apagar também o histórico sincronizado\") que, se marcada, apaga as transactions com origem Pluggy daquela conta/cartão junto do disconnect, em vez de exigir ação manual separada depois.",
         criterios=["Usuário escolhe explicitamente se quer manter ou apagar o histórico ao desconectar", "Opção de apagar remove as transações sincronizadas daquela conexão", "Teste cobre os dois caminhos (manter vs apagar)"]),
    dict(prioridade="P2", acao="Minimizar payload salvo no localStorage do workspace (parar de usar select('*'))", achados=["3.6"],
         motivo="Reduz superfície de exposição de dado financeiro sensível no navegador do usuário.",
         correcao="Trocar .select('*') por .select('id, name, role, cato_mode') em WorkspaceSelector.vue:104 e MySpaces.vue:349; gravar no localStorage só os campos que a store realmente usa, sem financial_goals.",
         criterios=["Query de workspace não usa mais select('*') nesses dois arquivos", "localStorage.activeWorkspace não contém financial_goals", "Funcionalidade de troca de workspace continua funcionando igual"]),
    dict(prioridade="P2", acao="Mapear/documentar transferência internacional pro OpenRouter e evitar mandar imagem de recibo crua", achados=["5.1", "5.2"],
         motivo="Maior exposição de dado pessoal (inclusive potencialmente CPF em foto de recibo) a infraestrutura internacional sem qualquer salvaguarda hoje.",
         correcao="Documentar formalmente (política de privacidade + registro de operações de tratamento/ROPA) o fluxo de dado pro OpenRouter e a base legal (execução de contrato); avaliar com o DPO se cabe aviso específico ao usuário sobre foto de recibo ir pra IA externa, e se há como pré-processar (OCR local) extraindo só valor/data/estabelecimento antes de descartar a imagem.",
         criterios=["Política de privacidade/ROPA menciona explicitamente o envio de dado a provedor de IA internacional", "Decisão documentada sobre manter ou não o envio da imagem crua (com justificativa de necessidade)", "Se optar por manter, aviso específico é mostrado ao usuário antes do primeiro envio de foto"]),
    dict(prioridade="P3", acao="Filtrar nome de terceiro da descrição de transação antes de mandar pra IA", achados=["5.3"],
         motivo="Reduz exposição de dado de pessoa que nunca teve relação com o produto.",
         correcao="Em ai-categorize.ts:69, aplicar um filtro simples (regex de nome próprio, ou truncar description pra só o nome do estabelecimento) antes de montar o prompt — a categorização não depende do nome da pessoa envolvida na transação, só do tipo de estabelecimento/valor.",
         criterios=["Prompt mandado pro OpenRouter não inclui mais nome de pessoa física reconhecível na descrição", "Qualidade da sugestão de categoria não piora (teste comparativo antes/depois)"]),
    dict(prioridade="P3", acao="Mascarar valores financeiros nas notificações do Telegram, no resumo diário e no push (FCM)", achados=["5.4", "5.10", "5.11"],
         motivo="Reduz dado financeiro trafegando em texto claro por plataforma internacional.",
         correcao="Em telegram-notify/index.ts:53-59, oferecer preferência de notificação \"resumida\" (sem valor exato, ex: \"sua fatura fechou\" em vez de \"sua fatura de R$ 1.234,56 fechou\") como padrão, com opção de habilitar valor completo.",
         criterios=["Existe preferência de usuário pra nível de detalhe da notificação", "Padrão (opt-out) é a versão sem valor exato", "Usuário que quiser o valor completo pode habilitar explicitamente"]),
    dict(prioridade="P3", acao="Mapear uso do Gravatar na política de privacidade (ou substituir por avatar local)", achados=["5.8"],
         motivo="Fecha a lacuna entre o que é declarado ao titular e o que o código realmente compartilha.",
         correcao="Adicionar o Gravatar na lista de terceiros de legalContent.ts (PRIVACY_SECTIONS), ou trocar por upload de avatar próprio no Storage do Supabase pra eliminar o compartilhamento.",
         criterios=["Gravatar aparece na política de privacidade como terceiro, OU deixa de ser usado", "Se mantido, usuário pode optar por não usar avatar por e-mail (upload próprio)"]),
    dict(prioridade="P3", acao="Implementar canal de recurso para contas banidas + endpoint de portabilidade/exportação", achados=["4.3"],
         motivo="Fecha lacunas remanescentes de governança do Art. 18º sem risco imediato de sanção.",
         correcao="Adicionar e-mail/canal de contato do controlador na tela de erro de login por banimento; implementar endpoint export-my-data (Edge Function) que devolve JSON/planilha com todos os dados pessoais do titular logado, escopado por RLS.",
         criterios=["Tela de banimento mostra canal de contato pro titular recorrer", "Endpoint de exportação existe, requer autenticação do próprio titular, e devolve dado de todas as tabelas pessoais relevantes"]),

    dict(prioridade="P1", acao="Documentar o mecanismo de transferência internacional (DPA/cláusulas-padrão) e avaliar a região sa-east-1 do Supabase",
         achados=["5.12", "5.1", "5.11", "5.13"],
         motivo="Todo o dado pessoal está em us-west-2 (EUA) e os operadores (Supabase, Cloudflare, Google/Firebase, OpenRouter, Telegram) não têm o mecanismo de transferência registrado em lugar nenhum.",
         correcao="Registrar em docs/ o contrato/DPA e o mecanismo (cláusulas-padrão ou equivalente) de cada operador; decidir por escrito se o banco migra para sa-east-1 (Brasil) ou se a transferência é mantida e justificada; citar a região na Política de Privacidade.",
         criterios=["Existe documento com o mecanismo de transferência por operador", "Decisão sobre a região do banco registrada (migrar ou manter com justificativa)", "Política de Privacidade cita a região e os operadores"]),
    dict(prioridade="P1", acao="Registrar o consentimento da leitura de notificações (data e versão do texto) e restringir por padrão a apps financeiros",
         achados=["1.6"],
         motivo="A leitura captura qualquer app com R$, inclusive dado de terceiros, e o aceite do aviso de privacidade não é gravado em lugar nenhum.",
         correcao="Gravar consentimento (user_id, versão do texto, data) ao ligar a chave e revogar ao desligar; começar só com apps de bancos/carteiras e deixar \"qualquer app\" como escolha explícita; mostrar na tela quais apps estão sendo lidos.",
         criterios=["Tabela de consentimento com versão e data, preenchida ao ligar", "Padrão restringe a apps financeiros; ampliar exige confirmação extra", "Teste cobre ligar, desligar e reaceitar quando o texto muda"]),
    dict(prioridade="P2", acao="Atualizar Termos e Política de Privacidade (Google, Firebase, Cloudflare, leitura de notificações, grupos do Telegram, resumo com IA, 9Router)",
         achados=["1.7", "5.8", "5.13"],
         motivo="Os textos legais são de 11/09 e não descrevem operadores e finalidades criados depois.",
         correcao="Revisar src/data/legalContent.ts: incluir os operadores novos e a finalidade de cada um, a região do banco, a leitura de notificações, o tratamento de participantes de grupo e o Gravatar; atualizar LEGAL_LAST_UPDATED e pedir novo aceite.",
         criterios=["legalContent lista todos os operadores do mapeamento", "LEGAL_LAST_UPDATED atualizado e aceite reapresentado", "Termos descrevem a leitura de notificações e o grupo do Telegram"]),
    dict(prioridade="P2", acao="Não enviar nome de participantes de grupo à IA (usar pseudônimo) e expurgar ids e nomes do Telegram",
         achados=["5.9", "2.8"],
         motivo="Participantes do grupo são terceiros que nunca usaram o Domus e têm nome enviado à IA e id guardado sem prazo.",
         correcao="Trocar o nome de exibição por rótulo estável (\"Pessoa 1\", \"Pessoa 2\") no contexto da IA; guardar só o necessário do último turno e expirar last_turn_telegram_user_id; incluir o grupo no job de expurgo.",
         criterios=["O contexto enviado à IA não contém nome nem @usuário de participante", "last_turn_telegram_user_id expira após a janela de continuidade", "Job de expurgo cobre channel_links desvinculados"]),
    dict(prioridade="P2", acao="Expirar notificações pendentes e apagar aparelhos de leitura revogados",
         achados=["2.7"],
         motivo="O expurgo atual só alcança notificações já decididas; pendentes e tokens revogados ficam para sempre.",
         correcao="Estender bank-notifications-purge: pendentes com mais de 90 dias viram ignoradas e são apagadas junto; apagar ingest_devices com revoked_at antigo.",
         criterios=["Pendente com mais de 90 dias é removida", "Aparelho revogado é apagado após prazo definido", "Teste de migração cobre os dois casos"]),
    dict(prioridade="P3", acao="Parar de registrar dado pessoal em logs (remetente e assunto no Worker de e-mail; e-mail de convidado no manage-members)",
         achados=["3.8", "3.2"],
         motivo="O log guarda dado pessoal de e-mails que nem têm código de streaming.",
         correcao="Em cloudflare-email/src/index.ts, registrar só o motivo (\"nada acionável\") e o tamanho, sem remetente nem assunto; em manage-members, logar só o código do erro do convite, sem a mensagem que ecoa o e-mail.",
         criterios=["Nenhum console.log do Worker contém from ou subject", "Teste de parsers continua passando"]),
    dict(prioridade="P3", acao="Desligar o Backup Automático do Android para o arquivo do leitor de notificações",
         achados=["3.9"],
         motivo="Token e fila de notificações em SharedPreferences podem entrar em backup do aparelho.",
         correcao="No AndroidManifest, definir android:allowBackup=\"false\" (ou regras de exclusão do arquivo bank_notification_listener) e, se o backup for necessário, criptografar o conteúdo.",
         criterios=["Manifesto desliga o backup ou exclui o arquivo", "Reinstalação via backup não restaura token nem fila"]),
]


# ---------------------------------------------------------------------------
# REVISÃO DE 04/10/2026 — textos do resumo
# ---------------------------------------------------------------------------

MUDANCAS = [
    ("Situação dos 19 achados originais", "Nenhum foi corrigido. Oito tiveram a evidência atualizada: 2.3 (agora 17 jobs, 1 de expurgo), 2.5 e 3.4 (Open Finance desligável por flag), 3.2 e 3.6 (novas linhas de código), 4.2 (chaves estrangeiras reais do banco de produção), 5.1 (9Router como provedor alternativo) e 5.4 (resumo diário no lugar de uma mensagem por aviso)."),
    ("Novas funcionalidades auditadas", "Leitura de notificações do aparelho (Android), push nativo via Firebase, resumo diário do Telegram com IA, Telegram em grupo, login e Agenda do Google, bloqueio por PIN/digital, tokens do MCP, compartilhamento de streaming por e-mail, proxy e hospedagem na Cloudflare, App Distribution e a flag do Open Finance."),
    ("Melhorias reais", "Primeiro job de expurgo (notificações do celular decididas há mais de 90 dias), flag que desliga o Open Finance por workspace (hoje desligado para todos), bloqueio por PIN e digital, tokens só como hash, refresh token do Google no Vault, logout que revoga token de push e de leitura."),
    ("Novos riscos", "11 achados novos (2 altos): leitura de notificações de qualquer app sem registro de consentimento (1.6) e o banco inteiro na região us-west-2, antes não verificável (5.12). Os demais ampliam o compartilhamento com operadores não mapeados (Google/Firebase, Cloudflare, IA no resumo diário e no grupo do Telegram)."),
    ("Mudanças de infraestrutura", "O front saiu da Vercel para a Cloudflare; o app Android passou a falar com a API também por um Worker de proxy (api-domus.fwahl.me); a região do banco (us-west-2) foi confirmada."),
]

PONTOS_FRACOS = [
    "Um padrão único continua explicando a maioria dos achados críticos/altos: o produto nunca implementou um ciclo de "
    "vida do dado pessoal (retenção com prazo, expurgo automático, exclusão sob demanda) — os dados entram, mas não "
    "existe caminho estruturado para eles saírem. O primeiro job de expurgo (notificações do celular) é um bom começo, "
    "mas cobre uma tabela. Retenção (Art. 16º) e Direitos do Titular (Art. 18º) somam 11 das 30 não conformidades. O "
    "segundo padrão é a falta de mapeamento formal dos operadores e do compartilhamento internacional: IA externa, "
    "Telegram, Google/Firebase, Cloudflare e, agora, a própria região do banco (EUA) — os Termos e a Política de "
    "Privacidade não acompanharam nenhuma dessas mudanças.",
    "Do ponto de vista de exposição a sanção da ANPD, os achados 2.2 (nenhuma tabela pessoal tem campo de expurgo), "
    "2.4/4.1 (impossível excluir a própria conta), 3.4 (credencial bancária em texto puro), 5.12 (todo o dado em "
    "região fora do Brasil sem mecanismo documentado) e 1.6 (leitura de notificações de qualquer app, com dado de "
    "terceiros, sem registro de consentimento) são os de maior risco combinado, por afetarem direitos fundamentais do "
    "titular e dado financeiro sensível ao mesmo tempo. Diferente de 14/09, há agora um achado alto cuja correção é "
    "documental e rápida (5.12 e 1.7): registrar o mecanismo de transferência e atualizar os textos legais.",
]

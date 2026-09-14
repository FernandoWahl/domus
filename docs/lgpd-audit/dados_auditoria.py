# -*- coding: utf-8 -*-
"""
Dados da Auditoria de Conformidade LGPD — Domus (14/09/2026).

Achados verificados no código real do repositório domus-recreate por 5
investigações paralelas (uma por categoria), cada uma lendo os arquivos
completos antes de reportar. Nenhum achado aqui é especulativo — todos têm
arquivo:linha e trecho de código real.

Este arquivo é só DADOS (sem lógica de PDF) — gerar_relatorio.py importa daqui.
Pra regerar o relatório depois de corrigir os achados, edite este arquivo
(mude o "status" do achado ou remova-o) e rode gerar_relatorio.py de novo.
"""

PROJETO = "Domus"
DATA_AUDITORIA = "14 de setembro de 2026"

ESCOPO = (
    "Código-fonte completo do repositório domus-recreate — frontend Vue 3 "
    "(src/), 24 Supabase Edge Functions (Deno/TypeScript), 90+ migrations "
    "SQL (schema + RLS + cron), fluxos de autenticação/convite, integrações "
    "de terceiros (Pluggy, OpenRouter, Telegram Bot API, Gravatar) e "
    "documentação de arquitetura/fluxo de dados."
)

STACK = [
    ("Linguagem", "TypeScript (frontend Vue 3 + Vite) e TypeScript/Deno (Edge Functions)"),
    ("Frontend", "Vue 3 + Vite + Pinia + Tailwind, hospedado na Vercel"),
    ("Backend", "Supabase (Postgres + Row Level Security) — sem servidor Node/Express próprio"),
    ("Edge functions", "24 Supabase Edge Functions (Deno) em supabase/functions/*"),
    ("Auth", "Supabase Auth (JWT) — multi-tenant via tabela workspace_members (workspace = \"casa\"/família)"),
    ("Jobs agendados", "pg_cron (Postgres) — 5 rotinas ativas de negócio financeiro, nenhuma de expurgo"),
    ("Terceiros com dado pessoal", "Pluggy (open finance/dados bancários, BR), OpenRouter (gateway de LLM, EUA), "
                                    "Telegram Bot API (mensageria, infra fora do BR), Gravatar (avatar por e-mail)"),
    ("Analytics/marketing", "Nenhum — sem Google Analytics, Meta Pixel, Mixpanel ou similar no projeto"),
    ("Pagamento", "Nenhum gateway de pagamento no projeto (app de gestão financeira pessoal, não processa cobrança)"),
]

NOTA_METODOLOGICA = (
    "Os 5 princípios/categorias da auditoria foram mapeados para os equivalentes concretos desta stack: "
    "\"base legal\" (Art. 7º/11º) foi verificada nos fluxos de cadastro (Supabase Auth + Signup.vue), convite de "
    "membro (manage-members) e pareamento de integrações (Pluggy, Telegram); \"retenção/expurgo\" (Art. 16º) foi "
    "verificada em migrations SQL (colunas deleted_at/anonymized_at, jobs pg_cron) e nos buckets de Storage; "
    "\"minimização\" (Art. 6º, III) foi verificada em queries das Edge Functions, logs (console.*) e no contexto "
    "textual enviado à IA (OpenRouter); \"direitos do titular\" (Art. 18º) foi verificada nos fluxos de "
    "retificação/exclusão/portabilidade e nas constraints ON DELETE CASCADE do schema; \"compartilhamento "
    "internacional\" (Art. 33º) foi verificada em toda chamada fetch() para API de terceiro nas Edge Functions."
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
        trecho="process-subscriptions, close-overdue-invoices, generate-notifications, close-zero-balance-invoices — todos de negócio financeiro",
        descricao=(
            "5 jobs pg_cron ativos hoje no banco, todos de lógica de negócio (fechar fatura, gerar assinatura "
            "recorrente, notificar). Nenhum deles — nem qualquer outro job — implementa expurgo, anonimização ou "
            "arquivamento de dado pessoal antigo."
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
            "bancária desfeita."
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
        arquivo="supabase/functions/manage-members/index.ts:181,206",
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
            "armazenada em texto puro no Postgres, por decisão deliberada documentada no código. Um dia depois "
            "(20260909020000_add_openrouter_credentials.sql), o mesmo projeto implementou Supabase Vault "
            "corretamente para outra credencial (OpenRouter) — a proteção adequada existe no projeto, mas não foi "
            "retroaplicada ao segredo mais sensível."
        ),
        impacto="Violação combinada de minimização/segurança (Art. 6º, III + Art. 46º) — vazamento do banco (ex: dump, backup mal configurado) exporia diretamente a chave de acesso a dados bancários de todos os usuários.",
    ),
    dict(
        id="3.6", categoria=2, risco="médio",
        arquivo="src/stores/workspace.ts:41 + src/components/common/WorkspaceSelector.vue:104 + src/views/Management/Settings/MySpaces.vue:349",
        trecho="localStorage.setItem('activeWorkspace', JSON.stringify(workspace)) — workspace vem de .select('*') real",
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
        trecho="workspaces_owner_id_fkey e ~10 FKs de workspace_id (accounts/budgets/categories/credit_cards/invoices/memories/subscriptions/tags/transactions/transfers) SEM on delete cascade",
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
        trecho="fetch('https://openrouter.ai/api/v1/chat/completions', ...) — payload inclui saldo de conta e nome/4 últimos dígitos/limite/fatura de cartão",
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
        arquivo="supabase/functions/telegram-notify/index.ts:53,56-59",
        trecho="text monta record.title/record.body (valores de fatura, orçamento, assinatura) e manda via api.telegram.org sem masking",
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
]

# ---------------------------------------------------------------------------
# NÃO APLICÁVEL / NÃO ENCONTRADO (categoria não se aplica ao escopo, ou
# investigação não achou nada — reportado explicitamente em vez de forçar).
# ---------------------------------------------------------------------------

NAO_APLICAVEL = [
    dict(categoria=0, texto="Coleta de CPF/telefone: não encontrado nenhum formulário real capturando esses dados — só strings de tradução de erro do Supabase Auth, sem uso prático (MFA não habilitado)."),
    dict(categoria=2, texto="Analytics/marketing/pixel de terceiro: não existe nenhuma ferramenta desse tipo no projeto — categoria de over-tracking não se aplica."),
    dict(categoria=3, texto="Portabilidade de dados (Art. 18º, V): não encontrado nenhum endpoint ou tela de exportação (\"baixar meus dados\") em todo o projeto."),
    dict(categoria=4, texto="Região de hospedagem (Supabase/Vercel): não verificável a partir do repositório — é configuração de dashboard, fora do código-fonte. Reportado como lacuna de mapeamento/documentação, não como violação confirmada."),
    dict(categoria=4, texto="URLs de terceiro (openrouter.ai, api.pluggy.ai, api.telegram.org) hardcoded nas Edge Functions: padrão normal de engenharia (base URL não é segredo) — não é achado de governança de dado."),
]

# ---------------------------------------------------------------------------
# PLANO DE AÇÃO PRIORIZADO
# ---------------------------------------------------------------------------

PLANO_ACAO = [
    dict(prioridade="P1", acao="Implementar rotina de expurgo/anonimização automática (chat, transações órfãs, storage)", achados=["2.1", "2.2", "2.3", "2.6"],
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
    dict(prioridade="P3", acao="Mascarar valores financeiros nas notificações do Telegram", achados=["5.4"],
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
]

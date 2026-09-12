// Conteúdo dos Termos de Uso e Política de Privacidade — usado tanto no
// modal do fluxo de cadastro (TermsModal.vue) quanto nas páginas públicas
// standalone (/terms, /privacy — precisam de URL real, sem login, pra poder
// ser referenciadas fora do app: BotFather/setprivacypolicyurl, lojas de
// app, etc). Texto único aqui pra não duplicar/dessincronizar entre os dois
// lugares.

export const LEGAL_LAST_UPDATED = '11 de setembro de 2026';

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const TERMS_SECTIONS: LegalSection[] = [
  {
    title: '1. Aceitação dos termos',
    paragraphs: [
      'Ao criar uma conta ou usar o Domus (aplicativo web e, quando disponível, integrações como o bot do Telegram), você concorda com estes Termos de Uso e com a Política de Privacidade. Se você não concorda com algum ponto, não deve usar o serviço.',
    ],
  },
  {
    title: '2. O que é o Domus',
    paragraphs: [
      'Domus é uma ferramenta de gestão financeira e doméstica pessoal/familiar: controle de contas, cartões, transações, orçamentos, assinaturas, estoque de casa e um assistente conversacional (Cato) que ajuda a consultar e registrar essas informações, inclusive por canais externos como Telegram quando você vincula sua conta.',
      'O Domus é fornecido "como está". Não somos um banco, instituição financeira, corretora ou consultoria de investimentos — não custodiamos dinheiro nem executamos operações financeiras reais em seu nome.',
    ],
  },
  {
    title: '3. Sua conta',
    paragraphs: [
      'Você é responsável por manter a confidencialidade da sua senha e por qualquer atividade feita a partir da sua conta. Avise-nos imediatamente se suspeitar de uso não autorizado.',
      'Você pode compartilhar um "espaço" (workspace) do Domus com outras pessoas (ex: membros da mesma casa). Cada membro convidado tem acesso aos dados desse espaço de acordo com o papel atribuído (owner/admin/membro/visualizador).',
    ],
  },
  {
    title: '4. Uso aceitável',
    paragraphs: [
      'Você concorda em não usar o Domus para fins ilegais, para inserir dados de terceiros sem autorização, para tentar acessar dados de outros usuários/espaços sem permissão, ou para sobrecarregar/atacar a infraestrutura do serviço.',
    ],
  },
  {
    title: '5. Integrações e assistente de IA (Cato)',
    paragraphs: [
      'Funcionalidades de IA (Cato, categorização automática, sugestões, insights) dependem de provedores externos de modelos de linguagem (via OpenRouter), acessados com uma chave de API que você mesmo cadastra e controla — o custo dessas chamadas é seu.',
      'Respostas geradas por IA podem conter erros. Você é responsável por conferir qualquer informação financeira antes de tomar decisões com base nela.',
      'Se você vincular um canal externo (ex: Telegram) ao seu espaço, mensagens trocadas por esse canal são processadas do mesmo jeito que uma conversa no app — o vínculo pode ser desfeito a qualquer momento nas configurações.',
      'Integrações de Open Finance (ex: Pluggy) e o cadastro de código de barras (OpenFoodFacts) dependem da disponibilidade e correção dos dados fornecidos por esses terceiros — não garantimos exatidão total.',
    ],
  },
  {
    title: '6. Propriedade intelectual',
    paragraphs: [
      'O código, design e marca do Domus pertencem aos seus criadores. Os dados que você insere (transações, itens de estoque, notas etc.) continuam sendo seus — você pode exportá-los ou excluí-los a qualquer momento.',
    ],
  },
  {
    title: '7. Limitação de responsabilidade',
    paragraphs: [
      'Na máxima extensão permitida por lei, o Domus não se responsabiliza por perdas financeiras, decisões tomadas com base em dados ou respostas de IA do serviço, indisponibilidade temporária, ou por falhas de provedores terceiros (banco de dados, IA, Open Finance, Telegram).',
    ],
  },
  {
    title: '8. Cancelamento',
    paragraphs: [
      'Você pode parar de usar o serviço e solicitar a exclusão da sua conta e dos seus dados a qualquer momento. Podemos suspender contas que violem estes termos.',
    ],
  },
  {
    title: '9. Alterações nestes termos',
    paragraphs: [
      'Podemos atualizar estes termos eventualmente. Mudanças relevantes serão comunicadas dentro do próprio app. O uso continuado após uma atualização significa que você concorda com os novos termos.',
    ],
  },
  {
    title: '10. Lei aplicável',
    paragraphs: [
      'Estes termos são regidos pelas leis do Brasil.',
    ],
  },
];

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: '1. Quais dados coletamos',
    paragraphs: [
      'Dados de cadastro: nome, e-mail e senha (armazenada de forma criptografada pelo provedor de autenticação, nunca em texto puro).',
      'Dados financeiros que você insere: contas, cartões, transações, orçamentos, assinaturas, categorias, tags.',
      'Dados de estoque doméstico que você insere: itens, marcas, localizações, lotes, fotos de produtos.',
      'Conversas com o assistente Cato (texto das mensagens), incluindo, se você optar por vincular, mensagens trocadas via Telegram.',
      'Dados técnicos básicos de uso (logs de acesso, erros) para manutenção e segurança do serviço.',
    ],
  },
  {
    title: '2. Para que usamos seus dados',
    paragraphs: [
      'Para operar o serviço: mostrar seus saldos, gerar relatórios, calcular orçamentos, gerenciar seu estoque, responder pelo Cato.',
      'Para segurança: detectar acesso indevido, prevenir abuso.',
      'Não vendemos seus dados pessoais ou financeiros a terceiros.',
    ],
  },
  {
    title: '3. Com quem seus dados são compartilhados',
    paragraphs: [
      'Infraestrutura (Supabase): banco de dados, autenticação e armazenamento de arquivos (fotos de itens/recibos) rodam sobre a Supabase.',
      'IA (OpenRouter e o modelo escolhido): quando você configura uma chave de IA, o conteúdo relevante da sua pergunta/contexto financeiro necessário pra responder é enviado ao provedor de modelo escolhido através da OpenRouter. Esse envio só acontece se você configurou a chave — sem ela, os recursos de IA ficam desativados.',
      'Open Finance (Pluggy), quando você conecta uma instituição financeira, para importar transações automaticamente.',
      'OpenFoodFacts, ao buscar informações de um produto pelo código de barras (EAN) no módulo de Estoque — só o código consultado é enviado, nenhum dado pessoal seu.',
      'Telegram, se você vincular um chat: o identificador do chat fica associado ao seu espaço pra permitir a conversa com o Cato por esse canal.',
      'Podemos divulgar dados se exigido por lei ou ordem judicial.',
    ],
  },
  {
    title: '4. Compartilhamento dentro de um espaço (workspace)',
    paragraphs: [
      'Dados financeiros e de estoque inseridos num espaço compartilhado ficam visíveis a todos os membros desse espaço, de acordo com o papel de cada um. Isso é intencional (é o propósito de um espaço compartilhado entre pessoas da mesma casa) — não convide alguém pro seu espaço sem entender essa implicação.',
    ],
  },
  {
    title: '5. Retenção e exclusão',
    paragraphs: [
      'Seus dados ficam armazenados enquanto sua conta existir. Você pode solicitar exclusão total da conta e dos dados associados a qualquer momento — nesse caso removemos as informações pessoais identificáveis, ressalvado o que a lei exigir manter por período determinado.',
    ],
  },
  {
    title: '6. Seus direitos (LGPD)',
    paragraphs: [
      'Você pode solicitar a qualquer momento: confirmação de quais dados temos sobre você, correção de dados incompletos/incorretos, exclusão dos seus dados, portabilidade (exportação), e revogação de consentimento (ex: desligar a chave de IA, desvincular o Telegram).',
    ],
  },
  {
    title: '7. Segurança',
    paragraphs: [
      'Usamos controle de acesso por linha (RLS) no banco de dados, senhas/tokens/chaves sensíveis armazenados criptografados (Vault), e conexões criptografadas (HTTPS/TLS) em todo o tráfego.',
    ],
  },
  {
    title: '8. Cookies e armazenamento local',
    paragraphs: [
      'Usamos armazenamento local do navegador (localStorage/sessionStorage) essencialmente pra manter sua sessão logada e preferências de interface — não usamos cookies de rastreamento publicitário.',
    ],
  },
  {
    title: '9. Alterações nesta política',
    paragraphs: [
      'Podemos atualizar esta política eventualmente. Mudanças relevantes serão comunicadas dentro do próprio app.',
    ],
  },
  {
    title: '10. Contato',
    paragraphs: [
      'Dúvidas sobre privacidade ou para exercer seus direitos: entre em contato pelo e-mail informado no seu cadastro ou pelo suporte dentro do app.',
    ],
  },
];

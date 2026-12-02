import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// Os ids vêm do nome do arquivo sem o prefixo numérico (01-visao-geral.md -> visao-geral).
const sidebars: SidebarsConfig = {
  docs: [
    'visao-geral',
    {
      type: 'category',
      label: 'Começando',
      collapsed: false,
      items: ['instalacao', 'ambiente-local', 'dados-de-teste', 'stack'],
    },
    {
      type: 'category',
      label: 'Funcionalidades',
      collapsed: false,
      items: [
        {
          type: 'category',
          label: 'Visão geral',
          items: [
            'funcionalidades/painel',
            'funcionalidades/visao-geral/timeline',
            'funcionalidades/visao-geral/calendario',
            'funcionalidades/visao-geral/graficos',
            'funcionalidades/visao-geral/cato',
          ],
        },
        {
          type: 'category',
          label: 'Dinheiro',
          items: [
            'funcionalidades/dinheiro/extrato',
            'funcionalidades/dinheiro/a-conferir',
            'funcionalidades/dinheiro/lancamentos',
            'funcionalidades/dinheiro/contas',
            'funcionalidades/dinheiro/cartoes',
            'funcionalidades/dinheiro/parcelas',
            'funcionalidades/dinheiro/importar',
          ],
        },
        {
          type: 'category',
          label: 'Planejar',
          items: [
            'funcionalidades/planejar/orcamentos',
            'funcionalidades/planejar/gastos-fixos',
            'funcionalidades/planejar/assinaturas',
            'funcionalidades/planejar/objetivos',
            'funcionalidades/planejar/a-pagar',
            'funcionalidades/planejar/a-receber',
          ],
        },
        {
          type: 'category',
          label: 'Casa',
          items: [
            'funcionalidades/casa/estoque',
            'funcionalidades/casa/cozinha',
            'funcionalidades/casa/compras',
            'funcionalidades/casa/streaming',
          ],
        },
        {
          type: 'category',
          label: 'Ajustes',
          items: [
            'funcionalidades/ajustes/categorias',
            'funcionalidades/ajustes/tags',
            'funcionalidades/ajustes/regras',
            'funcionalidades/ajustes/locais-e-marcas',
            {
              type: 'category',
              label: 'Configurações',
              link: {type: 'doc', id: 'funcionalidades/configuracoes/index'},
              items: [
                'funcionalidades/configuracoes/perfil',
                'funcionalidades/configuracoes/notificacoes',
                'funcionalidades/configuracoes/membros',
                'funcionalidades/configuracoes/meus-espacos',
                'funcionalidades/configuracoes/instituicoes',
                'funcionalidades/configuracoes/inteligencia-artificial',
                'funcionalidades/configuracoes/memoria-do-cato',
                'funcionalidades/configuracoes/telegram',
                'funcionalidades/configuracoes/mcp',
                'funcionalidades/configuracoes/streaming',
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'category',
      label: 'Arquitetura',
      items: ['database', 'papeis-e-permissoes', 'cloudflare'],
    },
    {
      type: 'category',
      label: 'App Android',
      items: ['app/visao-geral', 'app/login-e-sessao', 'app/recursos-nativos', 'app/desenvolvimento'],
    },
    {
      type: 'category',
      label: 'Inteligência artificial',
      items: ['ia/visao-geral', 'ia/provedores', 'ia/cato', 'ia/telegram', 'ia/mcp'],
    },
  ],
};

export default sidebars;

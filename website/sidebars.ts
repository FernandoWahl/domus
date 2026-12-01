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
      label: 'Arquitetura',
      items: ['database', 'papeis-e-permissoes'],
    },
    {
      type: 'category',
      label: 'Inteligência artificial',
      items: ['ia/visao-geral', 'ia/provedores', 'ia/cato', 'ia/telegram', 'ia/mcp'],
    },
  ],
};

export default sidebars;

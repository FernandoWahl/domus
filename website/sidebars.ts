import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// Os ids vêm do nome do arquivo sem o prefixo numérico (01-visao-geral.md -> visao-geral).
const sidebars: SidebarsConfig = {
  docs: [
    'visao-geral',
    {
      type: 'category',
      label: 'Começando',
      collapsed: false,
      items: ['instalacao', 'ambiente-local', 'stack'],
    },
    {
      type: 'category',
      label: 'Arquitetura',
      items: ['database', 'papeis-e-permissoes', 'cato-ia', 'mcp'],
    },
  ],
};

export default sidebars;

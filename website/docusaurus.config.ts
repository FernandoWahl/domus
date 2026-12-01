import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// Publicado no GitHub Pages pelo workflow .github/workflows/docs.yml.
// Com domínio próprio (ex.: docs.fwahl.me): url = 'https://docs.fwahl.me', baseUrl = '/'.
const config: Config = {
  title: 'Domus',
  tagline: 'O seu lar, organizado.',
  favicon: 'img/favicon.svg',

  future: {
    v4: true,
  },

  url: 'https://fernandowahl.github.io',
  baseUrl: '/domus/',
  organizationName: 'FernandoWahl',
  projectName: 'domus',
  trailingSlash: false,

  onBrokenLinks: 'throw',

  markdown: {
    // .md como CommonMark (as notas usam <, { } etc. que quebrariam o MDX)
    format: 'detect',
    hooks: {onBrokenMarkdownLinks: 'throw'},
    mermaid: true,
  },

  themes: ['@docusaurus/theme-mermaid'],

  i18n: {
    defaultLocale: 'pt-BR',
    locales: ['pt-BR'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          routeBasePath: '/',
          sidebarPath: './sidebars.ts',
          editUrl: 'https://github.com/FernandoWahl/domus/tree/main/website/',
        },
        // Changelog: um post por entrega, em blog/AAAA-MM-DD-<slug>.md
        blog: {
          routeBasePath: 'changelog',
          path: 'blog',
          blogTitle: 'Novidades do Domus',
          blogDescription: 'O que mudou em cada versão do Domus',
          blogSidebarTitle: 'Todas as versões',
          blogSidebarCount: 'ALL',
          showReadingTime: false,
          onUntruncatedBlogPosts: 'ignore',
          feedOptions: {type: ['rss', 'atom'], title: 'Novidades do Domus', xslt: true},
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    colorMode: {
      defaultMode: 'dark',
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'Domus',
      logo: {alt: 'Domus', src: 'img/logo.svg'},
      items: [
        {type: 'docSidebar', sidebarId: 'docs', position: 'left', label: 'Documentação'},
        {to: '/changelog', label: 'Novidades', position: 'left'},
        {href: 'https://github.com/FernandoWahl/domus', label: 'GitHub', position: 'right'},
      ],
    },
    footer: {
      style: 'dark',
      copyright: `© ${new Date().getFullYear()} Fernando Wahl · PolyForm Noncommercial 1.0.0`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ['bash', 'sql', 'toml'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;

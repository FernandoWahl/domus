# Product

## Register

product

## Users

Uma família (e quem mais participar do mesmo workspace) organizando o dinheiro e a casa. Uso meio a meio: no celular Android (app que embrulha a web) para lançar e conferir gastos ao longo do dia, muitas vezes com uma mão só; no computador para revisar o mês, conciliar faturas, ajustar categorias e orçamentos. Não são especialistas em finanças; querem saber "quanto gastei, quanto falta, está tudo certo?" sem esforço.

## Product Purpose

Domus ("O seu lar, organizado") é um gestor financeiro e doméstico multi-workspace: contas, cartões e faturas, transações (inclusive parceladas e recorrentes), orçamentos, metas, estoque da casa e o Cato, assistente de IA com personalidade (austero, sarcástico ou mentor). O objetivo é eliminar entrada manual (importação, Open Finance, IA) e deixar o estado do mês legível de relance. Sucesso: abrir qualquer tela e entender a situação em segundos, lançar algo em poucos toques, e confiar nos números.

## Brand Personality

Acolhedor, claro, leve. Um lar organizado, não uma agência bancária. Tom em português do Brasil, direto e humano; números sempre em primeiro plano, mas cercados de respiro. O Cato traz a personalidade forte nas palavras; a interface fica tranquila e não compete com ele.

Referência de sensação: Organizze (planilha amigável, totais sempre visíveis, lista por dia fácil de escanear).

## Tema

**Somente escuro. Não existe modo claro.** O `ThemeProvider` força a classe `dark` no `<html>` e o toggle de tema não faz nada. Mockups, protótipos e telas novas devem ser desenhados só no tema escuro; não criar variante clara nem botão de alternar tema.

Paleta base (zinc, de `src/assets/main.css`):

| Papel | Token | Hex |
|---|---|---|
| Fundo da página | `gray-950` | `#09090b` |
| Cartões, header, sidebar | `gray-900` | `#18181b` |
| Bordas | `gray-800` | `#27272a` |
| Texto secundário | `gray-400` | `#a1a1aa` |
| Texto principal | `white/90` | — |
| Marca (âmbar) | `brand-400` | `#f59e0b` |

Fonte: Outfit.

As classes `dark:` do Tailwind são as que valem; as classes sem prefixo (claras) só existem por herança do template e não aparecem na tela.

## Anti-references

- Painel de banco corporativo: cinza, burocrático, tabelas frias, jargão.
- Dashboard de template ou "feito por IA": grades de cartões iguais, números gigantes com gradiente, tudo dentro de caixinhas, métricas decorativas.
- Poluído: muitos botões, badges e filtros disputando atenção ao mesmo tempo.

## Design Principles

1. **O mês de relance.** Toda tela financeira responde primeiro "quanto entrou, quanto saiu, o que falta" antes de mostrar detalhe.
2. **Leve por padrão, completo sob demanda.** O essencial aparece; o raro (datas técnicas, anexos, ações de lote, IA) fica a um toque, não na cara.
3. **Uma mão, um polegar.** Tudo que se faz no dia a dia funciona no celular com toques grandes e ações principais ao alcance; o computador ganha densidade, não outro produto.
4. **Confiança nos números.** Valores alinhados, sinais e cores consistentes (entrada, saída, transferência, pendente), nada de número ambíguo.
5. **Calmo, não frio.** Acolhedor sem ser infantil: cor com propósito, espaço para respirar, zero ruído decorativo.

## Accessibility & Inclusion

WCAG 2.2 AA: contraste 4.5:1 em texto, 3:1 em componentes; alvos de toque de 44px no celular; foco visível; cor nunca como único sinal (entrada/saída também por sinal e texto); respeitar `prefers-reduced-motion`. Idioma pt-BR, moeda BRL, datas dd/mm.

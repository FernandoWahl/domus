---
title: Estoque
sidebar_position: 1
---

# Estoque

Em **Casa › Estoque** (`/inventory/items`) fica o que a casa tem guardado: alimentos, bebidas, limpeza, higiene. Cada item mostra quanto tem, onde está, quando vence e quanto custou.

![Tela Estoque](/img/casa-estoque.png)

## Cartão de cada item

- **Foto, categoria, marca e localização** (Despensa, Geladeira…).
- **Saldo** e o **estoque mínimo**, quando definido.
- **Preço por unidade:** o último preço pago, comparado com a mediana do histórico ("igual à mediana" ou "+X% vs mediana").
- **Avisos** sobre a foto, que também mudam a cor da borda: **Vencido** ou zerado (vermelho), **Estoque baixo** (âmbar) e **Vence em Xd** (roxo).
- Botões **−** e **+** para ajustar o saldo sem abrir o item. Eles mexem sempre no lote que vence primeiro.

## Buscar e filtrar

- **Busca** por nome, marca ou código de barras (EAN).
- **Filtros** por categoria, tag e marca.
- **IA em lote:** com IA configurada no espaço, categoriza os itens pendentes e sugere tags.

## Cadastrar e repor

- **Escanear código** (ícone ao lado de **Novo item**): lê o código de barras pela câmera. Se o item já existe, abre para repor; se não existe, busca o produto no [Open Food Facts](https://world.openfoodfacts.org) e já preenche nome, marca e foto. No app Android, abre o leitor nativo.
- **Novo item:** EAN, nome, categoria, marca, localização, unidade, estoque mínimo, tags, foto e notas. Na criação já entra o primeiro lote.

## Detalhe do item

Clicar no cartão abre o item. As abas Gráficos e Open Food Facts só aparecem quando há dados.

![Detalhe de um item do estoque](/img/casa-estoque-item.png)

| Aba | Conteúdo |
|---|---|
| **Detalhes** | Saldo total, preço por unidade (atual, mediana, menor e maior), categoria, marca, localização, mínimo e EAN. |
| **Lotes** | Cada compra é um lote, com quantidade, preço e validade. O consumo sai primeiro do lote que vence antes. |
| **Gráficos** | Histórico do preço por unidade. |
| **Open Food Facts** | Dados de nutrição do produto (Nutri-Score, ingredientes, alérgenos), quando o EAN é encontrado. |

## Ligações com o resto do app

- **Lista de compras:** itens abaixo do mínimo ou perto de vencer aparecem como sugestão; ao concluir uma compra, os itens marcados entram no estoque como lote novo. Ver [Compras](./compras.md).
- **Cato:** dá entrada e baixa no estoque pela conversa, no app e no Telegram.
- **Notificações:** "Item de estoque vencendo" e "Estoque baixo". Ver [Notificações](../configuracoes/notificacoes.md).
- **Locais e marcas** são cadastrados em [Ajustes › Locais e marcas](../ajustes/locais-e-marcas.md), e as seções do estoque em [Categorias](../ajustes/categorias.md) (aba Estoque).

O estoque é liberado para todos os papéis do espaço, inclusive o visualizador.

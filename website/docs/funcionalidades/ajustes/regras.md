---
title: Regras de categorização
sidebar_label: Regras
sidebar_position: 3
---

# Regras de categorização

Em **Ajustes › Regras** (`/rules`) você cria regras do tipo "se a descrição contém X, então categoria Y e tags Z". Elas são aplicadas na hora, sem IA e sempre do mesmo jeito, então não custam nada e não erram por criatividade.

![Tela Regras](/img/ajustes-regras.png)

## Quando as regras rodam

Todo lançamento novo **sem categoria** passa pelas regras, venha de onde vier: cadastro manual, importação, Cato, Telegram, recorrência. A **primeira regra que bate vence**, por isso a ordem importa: arraste pela alça para reordenar. A IA só entra quando nenhuma regra bate.

## Montar uma regra

| Parte | Opções |
|---|---|
| **Quando a descrição** | contém, começa com ou é igual a um ou mais termos. Vários termos valem como "ou". Não diferencia maiúsculas nem acentos. |
| **Só se** (opcional) | Tipo do lançamento (despesa ou receita), valor entre um mínimo e um máximo, e conta ou cartão específicos. |
| **Então** | Categoria e, opcionalmente, tags. |
| **Só preencher quando estiver sem categoria** | Ligado por padrão. Desmarcado, o **Aplicar agora** também troca a categoria de lançamentos antigos que batem. |

Ao montar a regra, a **prévia** mostra quais lançamentos ela pegaria, avisa quando alguns já estão em outra categoria e quando uma regra acima já pega parte deles.

Também dá para **Criar com IA**: descreva a regra em texto e a IA monta os campos.

## Abas

- **Todas:** todas as regras do espaço.
- **Ativas:** as que estão rodando nos lançamentos novos.
- **Pausadas:** as desligadas temporariamente. Continuam salvas e voltam a valer ao reativar.

## Cobertura e sugestões

- O topo mostra a **cobertura**: quantos lançamentos dos últimos 90 dias seriam categorizados por regras, quantos já foram, quantos pela IA e quantos estão sem categoria.
- **Revisar sugestões:** o Domus procura descrições que se repetem e que você sempre categoriza igual (ou que estão sem categoria) e propõe regras prontas, que você aceita, edita ou descarta.
- Quando você corrige a categoria de um lançamento, o app oferece **Ajustar regra** para que a correção valha nos próximos.

## Selos de cada regra

| Selo | Significado |
|---|---|
| **Conflito** | Há lançamentos que a regra pega, mas que estão em outra categoria. Clique para escolher quais passam para a categoria da regra. |
| **Revisar** | Você corrigiu parte dos lançamentos que a regra categorizou. Talvez ela precise de ajuste. |
| **Parada** | Nenhum lançamento bateu com a regra nos últimos 90 dias. |
| **Pausada** | A categoria da regra está oculta no espaço. Restaure a categoria para a regra voltar a valer. |

Cada regra mostra quantas vezes foi aplicada e quando foi a última. O botão de cada linha **pausa** ou **ativa** a regra, e o menu `⋮` tem **Editar**, **Aplicar agora**, **Refinar com IA** e **Excluir**. Excluir não muda os lançamentos já categorizados por ela.

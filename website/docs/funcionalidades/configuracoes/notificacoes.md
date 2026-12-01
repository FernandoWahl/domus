---
title: Notificações
sidebar_position: 3
---

# Notificações

Em **Configurações › Notificações** (`/settings/notifications`) cada pessoa escolhe quais avisos quer receber e com quanta antecedência.

![Tela Notificações](/img/config-notificacoes.png)

## Onde os avisos chegam

- **Sino do app:** todos os avisos ligados aparecem no sino, no canto inferior do menu.
- **Push:** com o botão **Ativar** do topo, os avisos chegam também no aparelho, mesmo com o app fechado. Vale por aparelho e exige o Domus instalado na tela inicial (PWA). No app Android, o push é nativo.
- **Telegram:** com um chat vinculado, os avisos entram no [resumo diário](../../ia/telegram.md#resumo-diário) das 08:15.

## Central de notificações

O sino abre a central (`/notifications`), com duas abas:

- **Todas:** o histórico de avisos, do mais novo ao mais antigo.
- **Não lidas:** só as que ainda não foram abertas. O número na aba é o mesmo do sino.

Cada aviso pode ser aberto (leva à tela do assunto) ou excluído.

## Tipos de aviso

Cada tipo tem um botão para ligar ou desligar e, quando faz sentido, um ajuste (dias de antecedência, porcentagem ou valor).

| Aviso | Quando avisa |
|---|---|
| Fatura fechando | A fatura do cartão está perto de fechar (7, 3 ou 1 dia antes). |
| Fatura vencendo | A fatura está perto do vencimento ou já venceu. |
| Fatura paga | Uma fatura foi paga. |
| Assinatura cobrando em breve | A próxima cobrança de uma assinatura ativa está chegando. |
| Alertas de assinatura | Assinatura sem categoria ou com valor diferente da última cobrança. |
| Orçamento se aproximando | O gasto chegou perto do limite do orçamento ou passou dele. |
| Limite do cartão | A fatura aberta está usando boa parte do limite. |
| Saldo baixo | Uma conta ficou abaixo do valor escolhido. |
| Saldo das contas no vermelho | O saldo somado das contas vai ficar negativo em breve, contando pendentes, faturas e recorrências. |
| Transação pendente há muito tempo | Há lançamentos pendentes antigos para confirmar. |
| Gasto atípico | Uma despesa fugiu muito da média da categoria. |
| Objetivo atingido | Uma meta bateu o valor alvo. |
| Objetivo perto do prazo | O prazo de uma meta está chegando sem o valor batido. Desligado por padrão. |
| Item de estoque vencendo | Um lote do estoque está perto de vencer ou já venceu. |
| Estoque baixo | Um item ficou abaixo da quantidade mínima. |
| Lembrete de evento | Um compromisso da agenda está chegando, conforme o lembrete do evento. |
| Resumo do dia | Resumo diário da casa. |
| Google Agenda desconectada | A integração com o Google Agenda parou de funcionar. |
| A receber vencido | Um valor a receber passou da data. |
| A pagar vencendo | Um item do A pagar está perto do vencimento. |
| Relatório de gastos fixos | O relatório mensal de gastos fixos ficou pronto. |

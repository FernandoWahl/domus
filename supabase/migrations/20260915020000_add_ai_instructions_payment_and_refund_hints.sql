-- Dicas de IA (ai_instructions) pra categorização automática acertar 2
-- padrões que vieram errados em produção (transações reais sem categoria):
--   1) "Pagamento Cartão" — pagamento de fatura via Pix/transferência pra
--      processadora do próprio banco/fintech (CEA PAY = fatura C&A,
--      NU PAGAMENTOS SA = fatura/conta Nubank, PAGALEVE = BNPL) confundia
--      o modelo por não reconhecer essas fintechs de nicho.
--   2) "Reembolso" — receita pequena de app (Uber, 99, iFood) é estorno de
--      corrida/pedido, não uma transferência de terceiro de verdade nem
--      renda — o modelo deixava sem categoria.
--
-- Ambas categorias já existem via migration anterior (Pagamento Cartão em
-- 20260906100000, Reembolso em 20260915010000) — não depende de seed.sql,
-- funciona igual em reset local e em produção.

update public.categories
set ai_instructions = 'Descrição costuma ter "Pagamento" + nome de processadora de fatura/cartão — CEA PAY (fatura cartão C&A), NU PAGAMENTOS SA (fatura cartão/conta Nubank), PAGALEVE (parcelamento/BNPL), e qualquer outra "Pagamento com QR Pix <instituição financeira>" ou "Pagamento de conta <banco/fintech>" saindo da conta. Isso é o usuário pagando a fatura do cartão, nunca uma compra direta.'
where name = 'Pagamento Cartão' and type = 'expense' and workspace_id is null;

update public.categories
set ai_instructions = 'Receita pequena vinda de app/empresa que normalmente é despesa (ex: "Transferência enviada UBER DO BRASIL TECNOLOGIA LTDA", 99, iFood) — é estorno/reembolso de corrida ou pedido, não transferência de terceiro de verdade.'
where name = 'Reembolso' and type = 'income' and workspace_id is null;

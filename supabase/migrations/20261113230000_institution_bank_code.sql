-- Código do banco (COMPE, 3 dígitos) na instituição: fonte única pro número
-- do banco em transferência/depósito. A tela de Instituições mostra e deixa
-- editar nas personalizadas; os dados bancários da conta
-- (20261113220000_account_bank_details) puxam daqui pela instituição da conta.
--
-- Globais preenchidas só com código conferido. Ficam vazias as que as
-- fontes divergem (Neon: 536/356/735) ou que não são banco com COMPE próprio
-- (Dinheiro Físico, Outro Banco, Nomad, Lar, CrediSeara, Banco PAM,
-- Uniprime, VIACRED, CrediSIS). Marcas de outro banco usam o código dele
-- (Iti → Itaú 341, Next → Bradesco 237).

alter table public.institutions
  add column bank_code text check (bank_code is null or bank_code ~ '^[0-9]{3}$');

update public.institutions i
set bank_code = c.code
from (values
  ('banco-do-brasil', '001'),
  ('banco-do-nordeste', '004'),
  ('santander', '033'),
  ('banrisul', '041'),
  ('goldman-sachs', '064'),
  ('inter', '077'),
  ('sisprime', '084'),
  ('xp', '102'),
  ('caixa', '104'),
  ('agi', '121'),
  ('genial', '125'),
  ('cresol', '133'),
  ('unicred', '136'),
  ('stone', '197'),
  ('btg', '208'),
  ('banco-original', '212'),
  ('bs2', '218'),
  ('bradesco', '237'),
  ('next', '237'),
  ('parana-banco', '254'),
  ('nu', '260'),
  ('will', '280'),
  ('pagbank', '290'),
  ('banco-bmg', '318'),
  ('mercado-pago', '323'),
  ('digio', '335'),
  ('c6', '336'),
  ('itau', '341'),
  ('iti', '341'),
  ('efi', '364'),
  ('picpay', '380'),
  ('banco-mercantil', '389'),
  ('safra', '422'),
  ('bv', '655'),
  ('banco-deycoval', '707'),
  ('citi', '745'),
  ('modal', '746'),
  ('sicredi', '748'),
  ('bank-of-america', '755'),
  ('sicoob', '756')
) as c(slug, code)
where i.slug = c.slug
  and i.workspace_id is null;

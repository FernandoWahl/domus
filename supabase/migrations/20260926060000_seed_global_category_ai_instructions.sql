-- Instrução de IA pré-escrita pras categorias padrão (globais). Vai no prompt
-- de categorização (import, categorizar pendentes, sugestão por transação,
-- Cato) como "dica" ao lado do nome — ver _shared/ai-categorize.ts. Cada
-- workspace pode trocar a sua via category_overrides.ai_instructions.
--
-- Chave: tipo + pai (null = raiz) + nome. Só preenche onde está vazio, pra
-- não pisar em texto já definido.
update public.categories c set ai_instructions = v.hint
from (values
  -- ===================== DESPESAS =====================
  ('expense', null::text, 'Alimentação', 'Gastos com comida: mercado, restaurantes, padaria, delivery e lanches. Prefira a subcategoria mais específica.'),
  ('expense', 'Alimentação', 'Supermercado', 'Compras de mercado e atacado: Carrefour, Pão de Açúcar, Assaí, Atacadão, Dia, hortifrúti, açougue.'),
  ('expense', 'Alimentação', 'Restaurante', 'Refeições fora de casa: restaurantes, lanchonetes, bares, cafés, fast food no local (McDonald''s, Outback).'),
  ('expense', 'Alimentação', 'Delivery', 'Pedidos por aplicativo de entrega: iFood, Rappi, Zé Delivery, 99Food, Aiqfome.'),
  ('expense', 'Alimentação', 'Padaria', 'Padarias, confeitarias e docerias: pão, café da manhã, bolos e salgados.'),
  ('expense', 'Alimentação', 'Outros', 'Outros gastos com alimentação que não sejam mercado, restaurante, delivery ou padaria.'),

  ('expense', null, 'Moradia', 'Custos da casa: aluguel, condomínio, contas de consumo (água, luz, internet) e manutenção do lar.'),
  ('expense', 'Moradia', 'Aluguel', 'Pagamento de aluguel do imóvel, boleto de imobiliária ou QuintoAndar.'),
  ('expense', 'Moradia', 'Condomínio', 'Taxa de condomínio e boletos de administradora de condomínio.'),
  ('expense', 'Moradia', 'Energia', 'Conta de luz: Enel, CPFL, Cemig, Light, Copel, Neoenergia, Equatorial.'),
  ('expense', 'Moradia', 'Água', 'Conta de água e esgoto: Sabesp, Cedae, Copasa, Sanepar, Embasa.'),
  ('expense', 'Moradia', 'Internet', 'Internet residencial e TV por assinatura: Vivo Fibra, Claro/NET, TIM Live, Oi Fibra.'),
  ('expense', 'Moradia', 'Outros', 'Outros custos da casa: gás de cozinha, IPTU parcelado, móveis, utensílios e decoração.'),

  ('expense', null, 'Transporte', 'Deslocamento: combustível, apps de corrida, transporte público, pedágio, estacionamento e manutenção do veículo.'),
  ('expense', 'Transporte', 'Combustível', 'Postos de combustível: Shell, Ipiranga, BR/Petrobras, Ale; gasolina, etanol, diesel, GNV.'),
  ('expense', 'Transporte', 'Uber/Taxi', 'Corridas por aplicativo e táxi: Uber, 99, inDrive, Cabify.'),
  ('expense', 'Transporte', 'Transporte Público', 'Ônibus, metrô, trem e recargas de cartão: Bilhete Único, SPTrans, Riocard, BOM.'),
  ('expense', 'Transporte', 'Manutenção', 'Oficina, revisão, pneus, peças, lavagem e seguro do veículo.'),
  ('expense', 'Transporte', 'Outros', 'Outros gastos com transporte: pedágio (Sem Parar, ConectCar), estacionamento, licenciamento.'),

  ('expense', null, 'Saúde', 'Cuidados com a saúde: plano de saúde, consultas, exames, farmácia e academia.'),
  ('expense', 'Saúde', 'Plano de Saúde', 'Mensalidade de plano de saúde ou odontológico: Unimed, Amil, SulAmérica, Bradesco Saúde, Hapvida.'),
  ('expense', 'Saúde', 'Consultas', 'Consultas médicas, exames, dentista, psicólogo, fisioterapia e laboratórios (Fleury, Dasa).'),
  ('expense', 'Saúde', 'Medicamentos', 'Farmácias e drogarias: Drogasil, Raia, Pague Menos, Drogaria São Paulo; remédios.'),
  ('expense', 'Saúde', 'Academia', 'Academia e atividade física: Smart Fit, Bluefit, Gympass/Wellhub, pilates, crossfit.'),
  ('expense', 'Saúde', 'Outros', 'Outros gastos com saúde: óculos, aparelhos, vacinas e hospital.'),

  ('expense', null, 'Educação', 'Estudos: escola, faculdade, cursos, livros e material escolar.'),
  ('expense', 'Educação', 'Mensalidade/Escola', 'Mensalidade de escola, faculdade, pós-graduação ou creche.'),
  ('expense', 'Educação', 'Cursos', 'Cursos livres e online: Udemy, Alura, Coursera, idiomas, cursos profissionalizantes.'),
  ('expense', 'Educação', 'Material Didático', 'Livros, apostilas e material escolar: Amazon livros, papelarias, Kalunga.'),
  ('expense', 'Educação', 'Outros', 'Outros gastos com educação: taxas de matrícula, provas e certificações.'),

  ('expense', null, 'Lazer', 'Entretenimento e diversão: streaming, cinema, jogos, passeios e viagens.'),
  ('expense', 'Lazer', 'Streaming', 'Assinaturas de streaming: Netflix, Spotify, Disney+, Max, Prime Video, Globoplay, YouTube Premium.'),
  ('expense', 'Lazer', 'Cinema', 'Cinema, teatro, shows e eventos: Cinemark, Cinépolis, Ingresso.com, Sympla.'),
  ('expense', 'Lazer', 'Jogos', 'Jogos e games: Steam, PlayStation Store, Xbox, Nintendo, compras dentro de jogos.'),
  ('expense', 'Lazer', 'Viagem', 'Viagens: passagens aéreas (LATAM, GOL, Azul), hotéis, Airbnb, Booking, Decolar.'),
  ('expense', 'Lazer', 'Outros', 'Outros lazeres: passeios, parques, bares com amigos, hobbies.'),

  ('expense', null, 'Vestuário', 'Roupas, calçados e acessórios.'),
  ('expense', 'Vestuário', 'Roupas', 'Lojas de roupa: Renner, C&A, Riachuelo, Zara, Shein, Hering.'),
  ('expense', 'Vestuário', 'Calçados', 'Calçados e tênis: Centauro, Netshoes, Arezzo, lojas de sapato.'),
  ('expense', 'Vestuário', 'Acessórios', 'Bolsas, relógios, óculos de sol, bijuterias e joias.'),
  ('expense', 'Vestuário', 'Outros', 'Outros gastos com vestuário: costureira, lavanderia de roupas.'),

  ('expense', null, 'Contas Fixas', 'Contas recorrentes que não são da moradia: celular, seguros e mensalidades fixas.'),
  ('expense', 'Contas Fixas', 'Telefone/Celular', 'Plano de celular e telefone: Vivo, Claro, TIM, Oi; recargas.'),
  ('expense', 'Contas Fixas', 'Seguros', 'Seguros de vida, residencial ou outros: Porto Seguro, Mapfre, Tokio Marine.'),
  ('expense', 'Contas Fixas', 'Outros', 'Outras contas fixas mensais que não se encaixam nas demais.'),

  ('expense', null, 'Cuidados Pessoais', 'Higiene, beleza e estética pessoal.'),
  ('expense', 'Cuidados Pessoais', 'Cabelo/Estética', 'Salão, barbearia, manicure, depilação, estética: Beleza na Web, barbearias.'),
  ('expense', 'Cuidados Pessoais', 'Higiene Pessoal', 'Produtos de higiene e beleza: O Boticário, Natura, Sephora, perfumaria.'),
  ('expense', 'Cuidados Pessoais', 'Outros', 'Outros cuidados pessoais.'),

  ('expense', null, 'Pets', 'Gastos com animais de estimação.'),
  ('expense', 'Pets', 'Ração e Petshop', 'Ração, petiscos, banho e tosa: Petz, Cobasi, Petlove.'),
  ('expense', 'Pets', 'Veterinário', 'Consultas, vacinas, exames e remédios veterinários.'),
  ('expense', 'Pets', 'Outros', 'Outros gastos com pets: brinquedos, acessórios, hospedagem.'),

  ('expense', null, 'Tecnologia', 'Eletrônicos, aplicativos e serviços digitais.'),
  ('expense', 'Tecnologia', 'Eletrônicos', 'Celulares, computadores, periféricos: Kabum, Magalu, Fast Shop, Apple Store.'),
  ('expense', 'Tecnologia', 'Software/Apps', 'Assinaturas de software e apps: Google One, iCloud, Microsoft 365, ChatGPT, Adobe.'),
  ('expense', 'Tecnologia', 'Outros', 'Outros gastos com tecnologia: consertos, acessórios, domínio e hospedagem.'),

  ('expense', null, 'Serviços', 'Serviços contratados para a casa ou pessoais.'),
  ('expense', 'Serviços', 'Limpeza', 'Diarista, faxina, lavanderia e dedetização.'),
  ('expense', 'Serviços', 'Manutenção/Reparos', 'Encanador, eletricista, pedreiro, chaveiro, assistência técnica, material de construção.'),
  ('expense', 'Serviços', 'Outros', 'Outros serviços: cartório, despachante, correios, frete.'),

  ('expense', null, 'Impostos', 'Tributos e taxas do governo.'),
  ('expense', 'Impostos', 'IPVA', 'IPVA e licenciamento do veículo pagos ao Detran/Sefaz.'),
  ('expense', 'Impostos', 'IRPF', 'Imposto de renda pessoa física: DARF, restituição a pagar, carnê-leão.'),
  ('expense', 'Impostos', 'Outros', 'Outros impostos e taxas: IPTU, IOF, taxas municipais, DAS do MEI.'),

  ('expense', null, 'Dívidas e Empréstimos', 'Pagamento de dívidas, parcelas de empréstimo, financiamento, juros e multas.'),
  ('expense', 'Dívidas e Empréstimos', 'Empréstimo Pessoal', 'Parcela de empréstimo pessoal ou consignado com banco ou financeira.'),
  ('expense', 'Dívidas e Empréstimos', 'Financiamento', 'Parcela de financiamento de imóvel ou veículo: Caixa, CDC, consórcio.'),
  ('expense', 'Dívidas e Empréstimos', 'Juros/Multas', 'Juros, multas, encargos de atraso, IOF de cheque especial e tarifas bancárias.'),
  ('expense', 'Dívidas e Empréstimos', 'Outros', 'Outros pagamentos de dívidas e acordos.'),

  ('expense', null, 'Presentes e Doações', 'Presentes para outras pessoas e doações.'),
  ('expense', 'Presentes e Doações', 'Presentes', 'Compras de presente: aniversários, Natal, datas comemorativas.'),
  ('expense', 'Presentes e Doações', 'Doações', 'Doações a ONGs, igrejas, vaquinhas e campanhas solidárias.'),
  ('expense', 'Presentes e Doações', 'Outros', 'Outros presentes e doações.'),

  ('expense', null, 'Cartão de Crédito', 'Movimentações de fatura do cartão (sistema). Não use para compras feitas no cartão — categorize a compra pelo que foi comprado.'),
  ('expense', 'Cartão de Crédito', 'Pagamento Cartão', 'Pagamento da fatura do cartão de crédito saindo da conta (sistema). Não é gasto novo; as compras já estão na fatura.'),
  ('expense', 'Cartão de Crédito', 'Outros', 'Outros lançamentos de cartão: anuidade, tarifas e encargos da fatura.'),

  ('expense', null, 'Transferência', 'Transferência saindo para outra conta (sistema). Não é gasto: dinheiro movido entre contas ou enviado a terceiros.'),
  ('expense', 'Transferência', 'Pix/TED Enviado', 'Pix, TED ou DOC enviado para outra pessoa ou conta, sem ser compra identificável.'),
  ('expense', 'Transferência', 'Empréstimo Concedido', 'Dinheiro emprestado a outra pessoa, que deve voltar depois.'),
  ('expense', 'Transferência', 'Outros', 'Outras transferências de saída.'),

  ('expense', null, 'Ajuste de Saldo', 'Correção manual de saldo (sistema). Nunca sugerir para transações reais.'),
  ('expense', 'Ajuste de Saldo', 'Outros', 'Ajuste manual de saldo para baixo. Nunca sugerir para transações reais.'),

  ('expense', null, 'Outros', 'Despesas que não se encaixam em nenhuma outra categoria. Use só como último recurso.'),

  -- ===================== RECEITAS =====================
  ('income', null, 'Salário', 'Salário, pró-labore, 13º, férias e adiantamentos pagos pelo empregador.'),
  ('income', 'Salário', 'Outros', 'Outros recebimentos do trabalho: bônus, PLR, vale-refeição em dinheiro.'),

  ('income', null, 'Freelance', 'Trabalhos avulsos e prestação de serviços: pagamentos de clientes, notas fiscais emitidas.'),
  ('income', 'Freelance', 'Outros', 'Outros recebimentos de trabalho autônomo.'),

  ('income', null, 'Investimentos', 'Rendimentos e resgates de investimentos.'),
  ('income', 'Investimentos', 'Renda Fixa', 'Rendimento ou resgate de CDB, Tesouro Direto, LCI, LCA, debêntures.'),
  ('income', 'Investimentos', 'Poupança', 'Rendimento ou resgate da poupança.'),
  ('income', 'Investimentos', 'Dividendos', 'Dividendos, JCP e proventos de ações.'),
  ('income', 'Investimentos', 'Bolsa de Valores', 'Venda de ações, ETFs ou BDRs na corretora (XP, Rico, Clear, BTG).'),
  ('income', 'Investimentos', 'Fundos Imobiliários', 'Rendimentos mensais e vendas de cotas de FIIs.'),
  ('income', 'Investimentos', 'Criptomoedas', 'Venda ou rendimento de criptomoedas: Binance, Mercado Bitcoin, Foxbit.'),
  ('income', 'Investimentos', 'Outros', 'Outros rendimentos de investimento: fundos, previdência, cashback de investimento.'),

  ('income', null, 'Vendas', 'Dinheiro recebido pela venda de produtos ou bens: OLX, Mercado Livre, Enjoei.'),
  ('income', 'Vendas', 'Outros', 'Outras vendas.'),

  ('income', null, 'Cartão de Crédito', 'Créditos na fatura do cartão (sistema): estornos, pagamentos antecipados e crédito de benefício.'),
  ('income', 'Cartão de Crédito', 'Estorno', 'Estorno ou cancelamento de compra devolvido na fatura do cartão.'),
  ('income', 'Cartão de Crédito', 'Pagamento Antecipado', 'Pagamento antecipado da fatura do cartão (sistema). Não é receita nova.'),
  ('income', 'Cartão de Crédito', 'Crédito de Benefício', 'Recarga mensal de cartão benefício (VR, VA, Alelo, Sodexo/Pluxee, Ticket, Flash, Caju) (sistema).'),
  ('income', 'Cartão de Crédito', 'Outros', 'Outros créditos na fatura: cashback e ajustes do emissor.'),

  ('income', null, 'Transferência', 'Transferência recebida de outra conta (sistema). Não é receita: dinheiro movido entre contas ou recebido de terceiros.'),
  ('income', 'Transferência', 'Pix/TED Recebido', 'Pix, TED ou DOC recebido de outra pessoa ou conta, sem ser salário ou venda.'),
  ('income', 'Transferência', 'Reembolso', 'Reembolso de despesa: empresa, amigos dividindo conta, plano de saúde.'),
  ('income', 'Transferência', 'Empréstimo Devolvido', 'Devolução de dinheiro emprestado a outra pessoa.'),
  ('income', 'Transferência', 'Outros', 'Outras transferências de entrada.'),

  ('income', null, 'Ajuste de Saldo', 'Correção manual de saldo (sistema). Nunca sugerir para transações reais.'),
  ('income', 'Ajuste de Saldo', 'Outros', 'Ajuste manual de saldo para cima. Nunca sugerir para transações reais.'),

  ('income', null, 'Outros', 'Receitas que não se encaixam em nenhuma outra categoria. Use só como último recurso.'),

  -- ===================== ESTOQUE =====================
  ('estoque', null, 'Alimentos', 'Comida da despensa e geladeira: grãos, massas, enlatados, laticínios, carnes, frutas, temperos.'),
  ('estoque', null, 'Bebidas', 'Bebidas: água, refrigerante, suco, café, chá, cerveja, vinho.'),
  ('estoque', null, 'Higiene', 'Higiene pessoal: sabonete, shampoo, pasta de dente, papel higiênico, desodorante, absorvente.'),
  ('estoque', null, 'Limpeza', 'Produtos de limpeza da casa: detergente, sabão em pó, amaciante, água sanitária, esponja.'),
  ('estoque', null, 'Outros', 'Itens de casa que não são alimento, bebida, higiene ou limpeza: pilhas, lâmpadas, descartáveis.')
) as v(type, parent_name, name, hint)
where c.workspace_id is null
  and c.type = v.type
  and c.name = v.name
  and coalesce(trim(c.ai_instructions), '') = ''
  and (
    (v.parent_name is null and c.parent_id is null)
    or c.parent_id = (select p.id from public.categories p where p.workspace_id is null and p.parent_id is null and p.type = v.type and p.name = v.parent_name)
  );

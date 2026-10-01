import { identifyService, extractCode, extractForwardedSender, stripForwardedHeaderBlock } from "../src/parsers";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? "ok" : "FALHOU"} — ${label}`);
  if (!ok) {
    console.log(`  esperado: ${JSON.stringify(expected)}`);
    console.log(`  recebido: ${JSON.stringify(actual)}`);
    failures++;
  }
}

// identifyService
check("identifyService: netflix.com", identifyService("info@mailer.netflix.com"), "netflix");
check("identifyService: disneyplus.com", identifyService("noreply@disneyplus.com"), "disney");
check("identifyService: amazon.com.br (prime)", identifyService("noreply@amazon.com.br"), "prime");
check("identifyService: max.com (hbomax)", identifyService("hello@max.com"), "hbomax");
check("identifyService: remetente desconhecido", identifyService("alguem@gmail.com"), null);

// extractCode — com contexto ganha do genérico
check(
  "extractCode: código com contexto 'código'",
  extractCode("Seu código de verificação", "Use o código 482917 pra continuar."),
  { code: "482917", type: "code" },
);
check(
  "extractCode: genérico quando não tem palavra-contexto",
  extractCode("Verificação", "Aqui está: 123456 obrigado."),
  { code: "123456", type: "code" },
);
check(
  "extractCode: link quando não acha dígito",
  extractCode("Confirme por aqui", "Clique em https://netflix.com/verify/abc pra confirmar."),
  { code: "https://netflix.com/verify/abc", type: "link" },
);
check("extractCode: nada encontrado", extractCode("Oi", "sem nada relevante aqui"), null);
check(
  "extractCode: caso real — número dentro de query string de link não vira o código (confirmação Gmail)",
  extractCode(
    "Confirmação de encaminhamento do Gmail",
    `fulano@gmail.com pediu para encaminhar e-mails automaticamente para seu endereço.

Clique no link abaixo para confirmar o pedido:

https://mail.google.com/mail/vf-%5BABC123%5D-xyz

Para saber por que você recebeu este e-mail, acesse:
http://support.google.com/mail/bin/answer.py?answer=184973.`,
  ),
  { code: "https://mail.google.com/mail/vf-%5BABC123%5D-xyz", type: "link" },
);

check(
  "extractCode: link entre colchetes (texto puro de ESP, ex: Netflix 'Receber código') não leva o ']' junto",
  extractCode(
    "Seu código de acesso temporário da Netflix",
    `Receber código
[https://www.netflix.com/account/travel/verify?nftoken=abc123&messageGuid=1e0c7a40-f417-409a-8d03-83fbef489092]

* O link expira em 15 minutos.`,
  ),
  { code: "https://www.netflix.com/account/travel/verify?nftoken=abc123&messageGuid=1e0c7a40-f417-409a-8d03-83fbef489092", type: "link" },
);

// extractForwardedSender
check(
  "extractForwardedSender: formato 'From: Nome <email>'",
  extractForwardedSender("---------- Forwarded message ---------\nFrom: Netflix <info@mailer.netflix.com>\nDate: Mon, 1 Jan 2026"),
  "info@mailer.netflix.com",
);
check(
  "extractForwardedSender: formato 'De: email' sem nome",
  extractForwardedSender("De: noreply@disneyplus.com\nData: ..."),
  "noreply@disneyplus.com",
);
check("extractForwardedSender: nenhum bloco de forward", extractForwardedSender("corpo qualquer, sem forward"), null);

// stripForwardedHeaderBlock — não deve sobrar o "Date: ... 2026" que engana o
// regex genérico de dígito (ano de 4 dígitos parece um código).
const forwardedBody = `---------- Forwarded message ---------
From: Netflix <info@mailer.netflix.com>
Date: Mon, 1 Jan 2026 at 10:00
Subject: Seu código

Use o código 482917 pra continuar.`;
const cleaned = stripForwardedHeaderBlock(forwardedBody);
check("stripForwardedHeaderBlock: remove o bloco de cabeçalho do forward", cleaned.includes("2026"), false);
check("stripForwardedHeaderBlock: mantém o corpo real", cleaned.includes("482917"), true);
check(
  "stripForwardedHeaderBlock: código certo depois de limpar (não pega o ano)",
  extractCode("Seu código", cleaned),
  { code: "482917", type: "code" },
);

if (failures > 0) {
  console.error(`\n${failures} teste(s) falharam.`);
  process.exit(1);
}
console.log("\nTodos os testes de parsers OK.");

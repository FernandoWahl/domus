import PostalMime from "postal-mime";
import type { Env, Service } from "./types";
import { identifyService, extractCode, extractForwardedSender, stripForwardedHeaderBlock } from "./parsers";
import { stripTags } from "./text";

function stripHtml(html: string): string {
  return stripTags(html, " ");
}

async function handleEmail(message: ForwardableEmailMessage, env: Env): Promise<void> {
  const rawBuffer = await new Response(message.raw).arrayBuffer();
  const email = await PostalMime.parse(rawBuffer);

  const fromAddress = email.from?.address ?? message.from;
  // Normaliza CRLF pra LF antes de qualquer regex — emails reais vêm com \r\n
  // e os detectores de "linha em branco" (fim de bloco forwarded) só olhavam \n.
  const bodyText = (email.text ?? stripHtml(email.html ?? "")).replace(/\r\n/g, "\n");
  const subject = email.subject ?? "";

  let service: Service | "other" | null = identifyService(fromAddress);
  if (!service) {
    // From direto não bateu — pode ser forward manual (Gmail reescreve o
    // From pro endereço de quem encaminhou). Tenta achar o remetente
    // original no bloco "De:"/"From:" que o Gmail injeta no corpo do forward.
    const forwardedSender = extractForwardedSender(bodyText);
    if (forwardedSender) service = identifyService(forwardedSender);
  }

  const cleanedBody = stripForwardedHeaderBlock(bodyText);
  const extracted = extractCode(subject, cleanedBody);
  if (!extracted) {
    // Nem serviço reconhecido, nem código/link extraível — nada acionável,
    // só log (debug).
    console.log(`[email] nada acionável | de=${fromAddress} | assunto: ${subject}`);
    return;
  }

  // Remetente não bate com nenhum serviço conhecido, mas tem código/link no
  // corpo — casos reais: confirmação "Adicionar um endereço de
  // encaminhamento" do próprio Gmail (forwarding-noreply@google.com), ou
  // serviço de streaming novo ainda não mapeado em parsers.ts. Grava como
  // "other" (com from_address) pra aparecer na tela de Configurações do
  // Domus — o dono resolve sem precisar olhar log de Worker. Nunca aparece
  // pro amigo nem na tela de Casa (só o dono vê "other").
  if (!service) service = "other";

  // O local-part do destinatário É o inbound_slug gerado pelo Domus
  // (Configurações > Compartilhar streaming) — identifica o workspace.
  const inboundSlug = (message.to || "").split("@")[0]?.toLowerCase();
  if (!inboundSlug) {
    console.log(`[email] destinatário sem local-part: "${message.to}"`);
    return;
  }

  const response = await fetch(env.STREAMING_INTAKE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Streaming-Intake-Secret": env.STREAMING_INTAKE_SECRET,
    },
    body: JSON.stringify({
      inbound_slug: inboundSlug,
      service,
      code: extracted.code,
      code_type: extracted.type,
      raw_subject: subject || null,
      from_address: fromAddress || null,
    }),
  });
  if (!response.ok) {
    console.log(`[email] Domus respondeu ${response.status} pro slug ${inboundSlug}`);
  }
}

export default {
  async fetch(): Promise<Response> {
    // Worker não serve front nenhum — só o handler de email. Qualquer HTTP
    // direto é só pra health-check manual.
    return new Response("domus-streaming-email: ok", { status: 200 });
  },

  async email(message: ForwardableEmailMessage, env: Env, _ctx: ExecutionContext): Promise<void> {
    await handleEmail(message, env);
  },
};

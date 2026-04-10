import "dotenv/config";
import nodemailer from "nodemailer";

interface Endpoint {
  host: string;
  port: number;
  mode: "ssl" | "starttls";
}

const ENDPOINTS: Endpoint[] = [
  { host: "email-ssl.com.br", port: 465, mode: "ssl" },
  { host: "email-ssl.com.br", port: 587, mode: "starttls" },
];

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 2; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, "");
    const value = argv[i + 1];
    if (!key || !value || value.startsWith("--")) continue;
    args[key] = value;
  }

  const user = (args.user || process.env.SMTP_USER || "").trim();
  const password = (args.password || process.env.SMTP_PASS || "").trim();
  const to = (args.to || process.env.SMTP_TO || "").trim();

  if (!user || !password || !to) {
    throw new Error("Defina SMTP_USER/SMTP_PASS/SMTP_TO no .env ou use --user --password --to.");
  }

  return { user, password, to };
}

function htmlTemplate(endpoint: Endpoint): string {
  return `
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Teste SMTP HTML</title>
</head>
<body style="margin:0;padding:0;background:#eef2ff;font-family:Verdana,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dbeafe;">
          <tr>
            <td style="padding:26px;background:linear-gradient(120deg,#0891b2,#1d4ed8);color:#fff;">
              <h1 style="margin:0;font-size:26px;">Teste HTML no SMTP</h1>
              <p style="margin:8px 0 0 0;font-size:14px;opacity:.95;">Entrega e renderização validadas</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;color:#0f172a;">
              <p style="margin:0 0 12px 0;">Mensagem enviada com sucesso pelo endpoint:</p>
              <p style="margin:0 0 18px 0;padding:12px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;color:#1e3a8a;">
                <strong>${endpoint.host}:${endpoint.port}</strong> (${endpoint.mode.toUpperCase()})
              </p>
              <p style="margin:0;color:#334155;line-height:1.6;">
                Checklist técnico:
                <br />1) TLS ativo
                <br />2) Autenticação SMTP OK
                <br />3) Envio aceito pelo servidor
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

async function sendHtml(endpoint: Endpoint, user: string, password: string, to: string): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: endpoint.host,
    port: endpoint.port,
    secure: endpoint.mode === "ssl",
    requireTLS: endpoint.mode === "starttls",
    auth: { user, pass: password },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 12000,
    tls: { minVersion: "TLSv1.2" },
  });

  await transporter.verify();
  const info = await transporter.sendMail({
    from: user,
    to,
    subject: `Teste HTML SMTP - ${endpoint.host}:${endpoint.port} (${endpoint.mode})`,
    text: `Teste HTML enviado via ${endpoint.host}:${endpoint.port} (${endpoint.mode})`,
    html: htmlTemplate(endpoint),
  });

  console.log(`[OK] ${endpoint.host}:${endpoint.port} (${endpoint.mode}) messageId=${info.messageId}`);
}

async function main() {
  const { user, password, to } = parseArgs(process.argv);
  for (const endpoint of ENDPOINTS) {
    try {
      await sendHtml(endpoint, user, password, to);
    } catch (err) {
      console.log(`[FAIL] ${endpoint.host}:${endpoint.port} (${endpoint.mode}) ${String(err)}`);
    }
  }
}

main().catch((err) => {
  console.error(`Erro fatal: ${String(err)}`);
  process.exitCode = 1;
});



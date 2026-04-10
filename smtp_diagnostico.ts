import dns from "node:dns/promises";
import net from "node:net";
import "dotenv/config";
import nodemailer from "nodemailer";

interface Endpoint {
  host: string;
  port: number;
  mode: "ssl" | "starttls";
}

interface AttemptResult {
  host: string;
  port: number;
  mode: Endpoint["mode"];
  dnsOk: boolean;
  tcpOk: boolean;
  stage: string;
  status: "success" | "failed";
  errorType: string;
  errorMessage: string;
  elapsedMs: number;
}

const ENDPOINTS: Endpoint[] = [
  { host: "email-ssl.com.br", port: 465, mode: "ssl" },
  { host: "email-ssl.com.br", port: 587, mode: "starttls" },
];

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
      continue;
    }
    args[key] = next;
    i += 1;
  }

  const user = String(args.user ?? process.env.SMTP_USER ?? "").trim();
  const password = String(args.password ?? process.env.SMTP_PASS ?? "").trim();
  const to = String(args.to ?? process.env.SMTP_TO ?? "").trim();
  const timeoutMs = Number(args.timeoutMs ?? process.env.SMTP_TIMEOUT_MS ?? 12000);
  const debugEnv = String(process.env.SMTP_DEBUG ?? "").toLowerCase();
  const debug = Boolean(args.debug ?? (debugEnv === "1" || debugEnv === "true"));

  if (!user || !password || !to) {
    throw new Error("Defina SMTP_USER/SMTP_PASS/SMTP_TO no .env ou use --user --password --to [--timeoutMs 12000] [--debug]");
  }

  return { user, password, to, timeoutMs, debug };
}

function classifyError(error: unknown): { type: string; detail: string } {
  if (error instanceof Error) {
    const msg = `${error.name}: ${error.message}`;

    if (error.message.includes("Invalid login") || error.message.includes("authentication")) {
      return { type: "authentication_failed", detail: msg };
    }
    if (error.message.includes("ECONNREFUSED")) {
      return { type: "connection_refused", detail: msg };
    }
    if (error.message.includes("ETIMEDOUT") || error.message.includes("timed out")) {
      return { type: "timeout", detail: msg };
    }
    if (error.message.includes("SSL") || error.message.includes("TLS") || error.message.includes("certificate")) {
      return { type: "ssl_error", detail: msg };
    }
    if (error.message.includes("EHOSTUNREACH") || error.message.includes("ENOTFOUND")) {
      return { type: "network_error", detail: msg };
    }

    return { type: "unknown_error", detail: msg };
  }

  return { type: "unknown_error", detail: String(error) };
}

async function dnsProbe(host: string): Promise<void> {
  await dns.lookup(host);
}

async function tcpProbe(host: string, port: number, timeoutMs: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = net.createConnection({ host, port });

    const onError = (err: Error) => {
      socket.destroy();
      reject(err);
    };

    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      reject(new Error("TCP probe timed out"));
    });

    socket.once("error", onError);
    socket.once("connect", () => {
      socket.end();
      resolve();
    });
  });
}

async function attemptSend(
  endpoint: Endpoint,
  user: string,
  password: string,
  to: string,
  timeoutMs: number,
  debug: boolean,
): Promise<AttemptResult> {
  const start = Date.now();
  let stage = "dns_probe";
  let dnsOk = false;
  let tcpOk = false;

  try {
    await dnsProbe(endpoint.host);
    dnsOk = true;

    stage = "tcp_probe";
    await tcpProbe(endpoint.host, endpoint.port, timeoutMs);
    tcpOk = true;

    stage = "smtp_flow";
    const transporter = nodemailer.createTransport({
      host: endpoint.host,
      port: endpoint.port,
      secure: endpoint.mode === "ssl",
      requireTLS: endpoint.mode === "starttls",
      auth: { user, pass: password },
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
      logger: debug,
      debug,
      tls: {
        minVersion: "TLSv1.2",
      },
    });

    await transporter.verify();

    stage = "send_mail";
    await transporter.sendMail({
      from: user,
      to,
      subject: `Diagnostico SMTP ${endpoint.host}:${endpoint.port} (${endpoint.mode})`,
      text: `Diagnostico SMTP concluido com sucesso via ${endpoint.host}:${endpoint.port} (${endpoint.mode}).`,
      html: `<h2>Diagnostico SMTP</h2><p>Host: ${endpoint.host}</p><p>Porta: ${endpoint.port}</p><p>Modo: ${endpoint.mode}</p><p>Status: sucesso no fluxo completo.</p>`,
    });

    return {
      host: endpoint.host,
      port: endpoint.port,
      mode: endpoint.mode,
      dnsOk,
      tcpOk,
      stage: "completed",
      status: "success",
      errorType: "",
      errorMessage: "",
      elapsedMs: Date.now() - start,
    };
  } catch (error) {
    const classified = classifyError(error);
    return {
      host: endpoint.host,
      port: endpoint.port,
      mode: endpoint.mode,
      dnsOk,
      tcpOk,
      stage,
      status: "failed",
      errorType: classified.type,
      errorMessage: classified.detail,
      elapsedMs: Date.now() - start,
    };
  }
}

function printSummary(results: AttemptResult[]): void {
  console.log("\n=== RESUMO DAS TENTATIVAS ===");
  for (const r of results) {
    const status = r.status === "success" ? "OK" : "FAIL";
    console.log(
      `[${status}] ${r.host}:${r.port} mode=${r.mode} dns=${r.dnsOk} tcp=${r.tcpOk} stage=${r.stage} elapsed=${(r.elapsedMs / 1000).toFixed(2)}s`,
    );
    if (r.errorMessage) {
      console.log(`      type=${r.errorType} | ${r.errorMessage}`);
    }
  }

  const ok = results.filter((r) => r.status === "success");
  console.log("\n=== COMBINACOES FUNCIONAIS ===");
  if (ok.length === 0) {
    console.log("- Nenhuma combinacao funcionou.");
    return;
  }

  for (const r of ok) {
    console.log(`- ${r.host}:${r.port} (${r.mode})`);
  }
}

async function main(): Promise<void> {
  const { user, password, to, timeoutMs, debug } = parseArgs(process.argv);
  console.log("Iniciando diagnostico SMTP em TypeScript (2 combinacoes validadas)...");
  console.log(`Usuario: ${user}`);
  console.log(`Destino de teste: ${to}`);
  console.log("Senha: [REDACTED]");

  const results: AttemptResult[] = [];
  for (const endpoint of ENDPOINTS) {
    console.log(`\n--- Testando ${endpoint.host}:${endpoint.port} com modo=${endpoint.mode} ---`);
    const result = await attemptSend(endpoint, user, password, to, timeoutMs, debug);
    results.push(result);
  }

  printSummary(results);
}

main().catch((error) => {
  const classified = classifyError(error);
  console.error(`Erro fatal: ${classified.type} | ${classified.detail}`);
  process.exitCode = 1;
});



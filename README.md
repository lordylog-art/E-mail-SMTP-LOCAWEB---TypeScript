# SMTP Locaweb Diagnostic (TypeScript)

Diagnostico e teste de envio SMTP com Locaweb usando TypeScript + Nodemailer.

## O que este repo faz

- Testa os dois endpoints validados:
  - `email-ssl.com.br:465` com SSL
  - `email-ssl.com.br:587` com STARTTLS
- Faz validacao de DNS, TCP, autenticacao e envio real.
- Inclui teste de envio HTML com template visual.

## Requisitos

- Node.js 20+
- npm

## Configuracao

Crie/edite o arquivo `.env`:

```env
SMTP_USER=seu-email@dominio.com
SMTP_PASS=sua-senha
SMTP_TO=destino@dominio.com
SMTP_TIMEOUT_MS=12000
SMTP_DEBUG=false
```

## Instalacao

```bash
npm install
```

## Scripts

- Diagnostico completo:

```bash
npm run smtp:diag
```

- Envio HTML de teste:

```bash
npm run smtp:html
```

- Build TypeScript:

```bash
npm run build
```

## Observacoes de seguranca

- Nunca commitar `.env`.
- Evite passar senha em argumentos de linha de comando.
- Se credenciais ja foram expostas, troque a senha no painel da Locaweb.

## Licenca

MIT

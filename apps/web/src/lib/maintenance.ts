import { NextResponse } from "next/server";

const headers = { "Retry-After": "300", "Cache-Control": "no-store" };

const page = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Em manutenção · Clube do Jogo</title>
</head>
<body style="background:#101014;color:#eee;font:18px system-ui;max-width:36rem;margin:12vh auto;padding:24px">
<h1>Estamos em manutenção</h1>
<p>O Clube do Jogo volta em alguns minutos. Seus dados estão guardados e você não precisa fazer nada.</p>
<p><a href="" style="color:inherit">Tentar novamente</a></p>
</body>
</html>
`;

export function maintenanceResponse(path: string): NextResponse | null {
  if (process.env.MAINTENANCE_MODE !== "true" || path === "/api/health") return null;
  if (path.startsWith("/api/"))
    return NextResponse.json(
      { error: "O Clube do Jogo está em manutenção. Tente novamente em alguns minutos." },
      { status: 503, headers },
    );
  return new NextResponse(page, {
    status: 503,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

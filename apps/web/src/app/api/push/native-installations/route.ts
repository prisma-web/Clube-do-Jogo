import { NextResponse } from "next/server";
import { identityRoute } from "@/lib/api-route";
import {
  parseNativeInstallationInput,
  parseNativeUnlinkInput,
  registerNativePushInstallation,
  unlinkNativePushInstallation,
} from "@/lib/push-native";
import { createClient } from "@/lib/supabase/server";
import { databaseErrorResponse, requestUserId } from "@/lib/request-user";

async function authenticatedClient() {
  const client = await createClient();
  const userId = await requestUserId(client);
  const user = userId ? { id: userId } : null;
  return user ? client : null;
}

export const POST = identityRoute(async function POST(request: Request) {
  const client = await authenticatedClient();
  if (!client)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  let input: ReturnType<typeof parseNativeInstallationInput>;
  try {
    input = parseNativeInstallationInput(
      await request.json(),
      process.env.EXPO_PROJECT_ID,
    );
  } catch (error) {
    const unavailable =
      error instanceof Error &&
      error.message === "Native push is not configured.";
    return NextResponse.json(
      {
        error: unavailable
          ? "Push nativo não configurado."
          : "Dados inválidos.",
      },
      { status: unavailable ? 503 : 400 },
    );
  }
  try {
    return NextResponse.json(
      await registerNativePushInstallation(client, input),
    );
  } catch (error) {
    return databaseErrorResponse(
      error,
      "Não foi possível registrar esta instalação.",
    );
  }
});

export const DELETE = identityRoute(async function DELETE(request: Request) {
  const client = await authenticatedClient();
  if (!client)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  let input: ReturnType<typeof parseNativeUnlinkInput>;
  try {
    input = parseNativeUnlinkInput(await request.json());
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  try {
    const unlinked = await unlinkNativePushInstallation(
      client,
      input.installationId,
      input.expoPushToken,
    );
    return NextResponse.json({ unlinked });
  } catch (error) {
    return databaseErrorResponse(
      error,
      "Não foi possível desassociar esta instalação.",
    );
  }
});

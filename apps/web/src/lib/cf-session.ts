import type { AuthChangeEvent, AuthSession, CfAuthPort } from "@clube-do-jogo/data";

export type CfSessionChange =
  | { status: "known"; event: AuthChangeEvent; session: AuthSession | null }
  | { status: "unavailable"; error: unknown };

export function watchCfSession(
  auth: Pick<CfAuthPort, "onChange" | "session" | "retry">,
  listener: (change: CfSessionChange) => void,
): () => void {
  let stopped = false;
  let restoring = false;
  let waiting = false;
  let changes = 0;
  let shown: string | null | undefined;

  const restoreWhenVisible = () => {
    if (document.visibilityState === "visible") restore();
  };
  const wait = (next: boolean) => {
    if (waiting === next) return;
    waiting = next;
    if (next) {
      window.addEventListener("online", restore);
      window.addEventListener("focus", restore);
      document.addEventListener("visibilitychange", restoreWhenVisible);
    } else {
      window.removeEventListener("online", restore);
      window.removeEventListener("focus", restore);
      document.removeEventListener("visibilitychange", restoreWhenVisible);
    }
  };

  const known = (event: AuthChangeEvent, session: AuthSession | null) => {
    changes += 1;
    wait(false);
    const userId = session?.userId ?? null;
    if (event === "INITIAL_SESSION" && userId === shown) return;
    shown = userId;
    listener({ status: "known", event, session });
  };

  function restore() {
    ask(auth.retry);
  }

  function ask(session: CfAuthPort["session"]) {
    if (stopped || restoring) return;
    restoring = true;
    const since = changes;
    session().then(
      (session) => {
        restoring = false;
        if (!stopped && since === changes) known("INITIAL_SESSION", session);
      },
      (error: unknown) => {
        restoring = false;
        if (stopped || since !== changes || waiting) return;
        wait(true);
        listener({ status: "unavailable", error });
      },
    );
  }

  const unsubscribe = auth.onChange((event, session) => {
    if (event === "INITIAL_SESSION" && !session) return;
    known(event, session);
  });
  ask(auth.session);
  return () => {
    stopped = true;
    wait(false);
    unsubscribe();
  };
}

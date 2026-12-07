"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { DecisionState } from "@/lib/requests/decide";

type Action = (state: DecisionState, data: FormData) => Promise<DecisionState>;

const initialState: DecisionState = { attempt: 0 };
const MAX_REASON = 500;
const TEXT_AREA =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border px-3 py-2 text-base outline-none focus-visible:ring-3 md:text-sm";

function Answer({ state }: { state: DecisionState }) {
  return (
    <>
      {state.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state.done && (
        <p role="status" className="text-sm">
          {state.done}
        </p>
      )}
    </>
  );
}

// What operations does with a sent request: approve it, or reject it saying why. The database
// decides what is allowed; this only asks. Once decided, the page is refreshed and these go away.
export function RequestDecision({
  requestId,
  approve,
  reject,
}: {
  requestId: string;
  approve: Action;
  reject: Action;
}) {
  const reasonId = useId();
  const [approved, approveAction, approving] = useActionState(approve, initialState);
  const [rejected, rejectAction, rejecting] = useActionState(reject, initialState);
  const busy = approving || rejecting;

  return (
    <section aria-label="Decidir la solicitud" className="flex flex-col gap-4 border-t pt-4">
      <form action={approveAction} className="flex flex-col gap-2">
        <input type="hidden" name="requestId" value={requestId} />
        <Answer state={approved} />
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {approving ? "Aprobando…" : "Aprobar"}
        </Button>
      </form>
      <form action={rejectAction} className="flex flex-col gap-2">
        <input type="hidden" name="requestId" value={requestId} />
        <Label htmlFor={reasonId}>Motivo del rechazo</Label>
        <textarea
          key={rejected.attempt}
          id={reasonId}
          name="reason"
          rows={3}
          maxLength={MAX_REASON}
          className={TEXT_AREA}
          defaultValue={rejected.reason}
          required
        />
        <Answer state={rejected} />
        <Button type="submit" variant="destructive" className="h-11 w-full" disabled={busy}>
          {rejecting ? "Rechazando…" : "Rechazar"}
        </Button>
      </form>
    </section>
  );
}

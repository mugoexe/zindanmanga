"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import {
  revokeOtherSessionsAction,
  revokeSessionAction,
} from "@/app/hesap/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";
import type { ActionResult } from "@/server/result";

const t = tr.account.sessions;

export interface DeviceSession {
  id: string;
  device: string;
  lastSeen: string;
  current: boolean;
}

export function SessionList({ sessions }: { sessions: DeviceSession[] }) {
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>, message: string) {
    startTransition(async () => {
      try {
        const { error } = await action();
        if (error) toast.error(tr.auth.errors.generic);
        else toast.success(message);
      } catch {
        toast.error(tr.auth.errors.generic);
      }
    });
  }

  return (
    <>
      <ul className="divide-y divide-border">
        {sessions.map(({ id, device, lastSeen, current }) => (
          <li
            key={id}
            className="flex min-h-18 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
          >
            <div>
              <p className="font-medium">{device}</p>
              <p className="text-sm text-muted-foreground">
                {t.lastSeen.replace("{date}", () => lastSeen)}
              </p>
            </div>
            {current ? (
              <Badge variant="secondary">{t.current}</Badge>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                aria-label={t.revokeLabel.replace("{device}", () => device)}
                onClick={() => run(() => revokeSessionAction(id), t.revoked)}
              >
                {t.revoke}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {sessions.length > 1 && (
        <Button
          variant="outline"
          className="mt-4"
          disabled={pending}
          onClick={() => run(revokeOtherSessionsAction, t.revokedOthers)}
        >
          {t.revokeOthers}
        </Button>
      )}
    </>
  );
}

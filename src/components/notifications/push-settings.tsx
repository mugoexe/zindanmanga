"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  deletePushSubscriptionAction,
  savePushSubscriptionAction,
} from "@/app/(public)/bildirimler/actions";
import { SettingsSection } from "@/components/account/settings-section";
import { Button } from "@/components/ui/button";
import {
  applicationServerKey,
  currentPushSubscription,
  pushRegistration,
} from "@/lib/push-client";
import tr from "@/messages/tr.json";

const t = tr.notifications.push;

type State = "loading" | "unsupported" | "denied" | "off" | "on";

/** Bu tarayıcıda yeni bölüm bildirimini açar ya da kapatır. */
export function PushSettings({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const registration = publicKey ? await pushRegistration() : null;
      let next: State;
      if (!registration) next = "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else {
        const subscription = await registration.pushManager.getSubscription();
        // Anahtarlar ya da hesap değişmiş olabilir: sunucudaki kayıt tazelenir.
        if (subscription)
          await savePushSubscriptionAction(subscription.toJSON()).catch(
            () => {},
          );
        next = subscription ? "on" : "off";
      }
      if (live) setState(next);
    })().catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, [publicKey]);

  async function turnOn() {
    if (!publicKey || !(await pushRegistration())) return;
    const registration = await navigator.serviceWorker.ready;
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setState(permission === "denied" ? "denied" : "off");
      return;
    }
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey(publicKey),
    });
    const { error } = await savePushSubscriptionAction(subscription.toJSON());
    if (error) {
      await subscription.unsubscribe();
      throw new Error("save failed");
    }
    setState("on");
    toast.success(t.turnedOn);
  }

  async function turnOff() {
    const subscription = await currentPushSubscription();
    if (subscription) {
      await deletePushSubscriptionAction(subscription.endpoint);
      await subscription.unsubscribe();
    }
    setState("off");
    toast.success(t.turnedOff);
  }

  async function run(action: () => Promise<void>) {
    setPending(true);
    try {
      await action();
    } catch {
      toast.error(tr.auth.errors.generic);
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsSection title={t.title} lead={t.lead}>
      {state === "on" || state === "off" ? (
        <div className="grid gap-3">
          <p aria-live="polite">{state === "on" ? t.on : t.off}</p>
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => run(state === "on" ? turnOff : turnOn)}
            >
              {pending
                ? tr.auth.working
                : state === "on"
                  ? t.turnOff
                  : t.turnOn}
            </Button>
          </div>
        </div>
      ) : (
        state !== "loading" && (
          <p className="text-muted-foreground">
            {state === "denied" ? t.denied : t.unsupported}
          </p>
        )
      )}
    </SettingsSection>
  );
}

"use client";

import { useState } from "react";
import { useStudioAction } from "@/components/studio/use-studio-action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import tr from "@/messages/tr.json";
import type { ActionResult } from "@/server/result";

export function ConfirmDelete({
  trigger,
  title,
  text,
  confirm,
  action,
  onDeleted,
}: {
  /** Pencereyi açan düğme, içeriğiyle birlikte. */
  trigger: React.ReactElement;
  title: string;
  text: string;
  confirm: string;
  action: () => Promise<ActionResult>;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useStudioAction();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug wrap-break-word">
            {title}
          </DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {tr.studio.delete.cancel}
          </DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              run(action, () => {
                setOpen(false);
                onDeleted();
              })
            }
          >
            {pending ? tr.auth.working : confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

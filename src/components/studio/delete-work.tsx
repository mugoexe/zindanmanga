"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteWorkAction } from "@/app/studyo/actions";
import { formErrorMessage } from "@/components/forms/form-error";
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

const t = tr.studio.delete;

export function DeleteWork({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      try {
        const { error } = await deleteWorkAction(id);
        if (error) {
          toast.error(formErrorMessage(error));
          return;
        }
        toast.success(t.deleted);
        router.push("/studyo");
      } catch {
        toast.error(tr.auth.errors.generic);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="destructive" />}>
        {t.button}
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="leading-snug wrap-break-word">
            {t.confirmTitle.replace("{title}", () => title)}
          </DialogTitle>
          <DialogDescription>
            {t.lead} {t.confirmText}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {t.cancel}
          </DialogClose>
          <Button variant="destructive" disabled={pending} onClick={remove}>
            {pending ? tr.auth.working : t.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

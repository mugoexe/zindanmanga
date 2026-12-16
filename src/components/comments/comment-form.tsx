"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";
import { addCommentAction } from "@/app/yorumlar/actions";
import {
  CheckboxField,
  FormError,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import {
  commentSchema,
  type CommentInput,
  type CommentTarget,
} from "@/lib/validators/comment";
import tr from "@/messages/tr.json";
import type { ActionResult } from "@/server/result";

const t = tr.comments;

export function CommentForm({
  label,
  submit,
  defaultValues,
  send,
  onSuccess,
  onCancel,
}: {
  label: string;
  submit: string;
  defaultValues?: CommentInput;
  send: (values: CommentInput) => Promise<ActionResult>;
  onSuccess: () => void;
  /** Verilirse form sonradan açılmıştır, yazı alanına odaklanır. */
  onCancel?: () => void;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    commentSchema,
    send,
    () => {
      ref.current?.reset();
      onSuccess();
    },
  );
  return (
    <form ref={ref} onSubmit={onSubmit} noValidate className="grid gap-3">
      <TextareaField
        name="body"
        label={label}
        error={errors.body}
        defaultValue={defaultValues?.body}
        autoFocus={Boolean(onCancel)}
        className="max-h-96"
      />
      <CheckboxField
        name="isSpoiler"
        label={t.spoilerBox}
        defaultChecked={defaultValues?.isSpoiler}
      />
      <FormError message={formError} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled}>
          {pending ? tr.auth.working : submit}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}

export function NewComment({
  target,
  firstPage,
}: {
  target: CommentTarget;
  /** Eski yorumlara bakılıyorsa, yeni yorumun görüneceği adres. */
  firstPage?: string;
}) {
  const router = useRouter();
  return (
    <CommentForm
      label={t.label}
      submit={t.send}
      send={(values) => addCommentAction(target, values)}
      onSuccess={() => {
        toast.success(t.sent);
        if (firstPage) router.push(firstPage);
      }}
    />
  );
}

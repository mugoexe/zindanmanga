"use client";

import { useRef } from "react";
import { toast } from "sonner";
import {
  createPromoAction,
  endPromoAction,
} from "@/app/admin/tanitimlar/actions";
import {
  FormError,
  FormField,
  SelectField,
} from "@/components/forms/form-field";
import { useAction } from "@/components/forms/use-action";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { promoSchema } from "@/lib/validators/admin";
import tr from "@/messages/tr.json";

const t = tr.promos.admin;

export function PromoForm() {
  const form = useRef<HTMLFormElement>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    promoSchema,
    createPromoAction,
    () => {
      form.current?.reset();
      toast.success(t.created);
    },
  );
  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField
        name="title"
        label={t.title}
        maxLength={80}
        error={errors.title}
      />
      <FormField
        name="body"
        label={t.body}
        maxLength={200}
        error={errors.body}
      />
      <FormField
        name="href"
        label={t.href}
        hint={t.hrefHint}
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.href}
      />
      <SelectField
        name="placement"
        label={t.placement}
        error={errors.placement}
        defaultValue="WORK_PAGE"
      >
        <option value="WORK_PAGE">{t.placements.WORK_PAGE}</option>
        <option value="CHAPTER_END">{t.placements.CHAPTER_END}</option>
      </SelectField>
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.create}
      </Button>
    </form>
  );
}

export function EndPromoButton({ id }: { id: string }) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={() =>
        run(
          () => endPromoAction(id),
          () => toast(t.endedToast),
        )
      }
    >
      {t.end}
    </Button>
  );
}

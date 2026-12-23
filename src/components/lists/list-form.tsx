"use client";

import { useRef } from "react";
import { toast } from "sonner";
import {
  createListAction,
  updateListAction,
} from "@/app/hesap/listeler/actions";
import {
  CheckboxField,
  FormError,
  FormField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { readingListSchema } from "@/lib/validators/reading-list";
import tr from "@/messages/tr.json";

const t = tr.lists;

/** Yeni liste ya da var olanın düzenlenmesi. */
export function ListForm({
  list,
}: {
  list?: {
    id: string;
    title: string;
    description: string | null;
    isPublic: boolean;
  };
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    readingListSchema,
    (values) =>
      list ? updateListAction(list.id, values) : createListAction(values),
    () => {
      toast.success(list ? t.saved : t.created);
      // Yeni liste formu bir sonraki liste için boşalır.
      if (!list) formRef.current?.reset();
    },
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="title"
        label={t.fields.title}
        defaultValue={list?.title}
        maxLength={80}
        error={errors.title}
      />
      <TextareaField
        name="description"
        label={t.fields.description}
        hint={t.fields.descriptionHint}
        defaultValue={list?.description ?? ""}
        rows={3}
        error={errors.description}
      />
      <CheckboxField
        name="isPublic"
        label={t.fields.isPublic}
        defaultChecked={list?.isPublic ?? false}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : list ? tr.account.save : t.createButton}
      </Button>
    </form>
  );
}

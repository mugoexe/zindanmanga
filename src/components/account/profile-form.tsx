"use client";

import { toast } from "sonner";
import { updateProfileAction } from "@/app/hesap/actions";
import {
  FormError,
  FormField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { profileSchema } from "@/lib/validators/account";
import tr from "@/messages/tr.json";

const t = tr.account.profile;

export function ProfileForm({
  name,
  bio,
  links,
}: {
  name: string;
  bio: string;
  links: string[];
}) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    profileSchema,
    (values) =>
      // Sunucu aynı şemayla ham metni yeniden doğrular.
      updateProfileAction({ ...values, links: values.links.join("\n") }),
    () => toast.success(tr.account.saved),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <FormField
        name="name"
        label={t.name}
        defaultValue={name}
        autoComplete="nickname"
        error={errors.name}
      />
      <TextareaField
        name="bio"
        label={t.bio}
        hint={t.bioHint}
        defaultValue={bio}
        rows={5}
        error={errors.bio}
      />
      <TextareaField
        name="links"
        label={t.links}
        hint={t.linksHint}
        defaultValue={links.join("\n")}
        rows={3}
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.links}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : tr.account.save}
      </Button>
    </form>
  );
}

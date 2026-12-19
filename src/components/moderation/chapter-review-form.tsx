"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { reviewChapterAction } from "@/app/moderasyon/actions";
import {
  FormError,
  SelectField,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { chapterReviewSchema } from "@/lib/validators/moderation";
import tr from "@/messages/tr.json";

const t = tr.moderation.review;

export function ChapterReviewForm({ chapterId }: { chapterId: string }) {
  const router = useRouter();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    chapterReviewSchema,
    (values) => reviewChapterAction(chapterId, values),
    ({ decision }) => {
      toast.success(decision === "approve" ? t.approved : t.declined);
      router.push("/moderasyon/onay");
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-xl gap-5">
      <SelectField
        name="decision"
        label={t.decision}
        defaultValue=""
        error={errors.decision}
      >
        <option value="" disabled>
          {t.decision}
        </option>
        <option value="approve">{t.approve}</option>
        <option value="decline">{t.decline}</option>
      </SelectField>
      <TextareaField
        name="note"
        label={t.note}
        hint={t.noteHint}
        rows={3}
        error={errors.note}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : tr.moderation.decision.send}
      </Button>
    </form>
  );
}

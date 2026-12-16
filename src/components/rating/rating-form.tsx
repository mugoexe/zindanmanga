"use client";

import { cn } from "cn";
import { StarIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  deleteRatingAction,
  saveRatingAction,
} from "@/app/(public)/eser/[slug]/actions";
import { SpoilerText } from "@/components/comments/spoiler-text";
import { ConfirmDelete } from "@/components/forms/confirm-delete";
import {
  CheckboxField,
  FormError,
  TextareaField,
} from "@/components/forms/form-field";
import { useForm } from "@/components/forms/use-form";
import { Stars } from "@/components/rating/stars";
import { Button } from "@/components/ui/button";
import { ratingSchema, type RatingInput } from "@/lib/validators/rating";
import tr from "@/messages/tr.json";

const t = tr.rating;

/** Yıldızlar birer seçenek düğmesidir: ok tuşlarıyla da gezilir. */
function StarField({
  defaultValue,
  error,
}: {
  defaultValue?: number;
  error?: string;
}) {
  const id = useId();
  const [score, setScore] = useState(defaultValue ?? 0);
  return (
    <fieldset aria-describedby={error ? id : undefined}>
      <legend className="text-sm font-medium">{t.yours}</legend>
      <div className="mt-2 -ml-1.5 flex">
        {[1, 2, 3, 4, 5].map((star) => (
          <label
            key={star}
            className="cursor-pointer rounded-md p-1.5 text-primary transition-transform hover:scale-110 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-reduce:transition-none"
          >
            <input
              type="radio"
              name="score"
              value={star}
              defaultChecked={star === defaultValue}
              onChange={() => setScore(star)}
              className="sr-only"
            />
            <StarIcon
              aria-hidden
              className={cn("size-7", star <= score && "fill-current")}
            />
            <span className="sr-only">
              {t.stars.replace("{score}", String(star))}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={id} className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function RatingForm({
  workId,
  rating,
  onSaved,
  onCancel,
}: {
  workId: string;
  rating: RatingInput | null;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    ratingSchema,
    (values) => saveRatingAction(workId, values),
    () => {
      toast.success(t.saved);
      onSaved();
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <StarField defaultValue={rating?.score} error={errors.score} />
      <TextareaField
        name="review"
        label={t.review}
        error={errors.review}
        defaultValue={rating?.review}
        className="max-h-96"
      />
      <CheckboxField
        name="isSpoiler"
        label={tr.comments.spoilerBox}
        defaultChecked={rating?.isSpoiler}
      />
      <FormError message={formError} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled}>
          {pending ? tr.auth.working : rating ? t.save : t.send}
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

/** Puan verilmediyse form, verildiyse puan ve değiştirme düğmeleri. */
export function OwnRating({
  workId,
  rating,
}: {
  workId: string;
  rating: RatingInput | null;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const close = () => setIsEditing(false);
  if (!rating || isEditing) {
    return (
      <RatingForm
        workId={workId}
        rating={rating}
        onSaved={close}
        onCancel={rating ? close : undefined}
      />
    );
  }
  return (
    <div>
      <h3 className="text-sm font-medium">{t.yours}</h3>
      <Stars score={rating.score} className="mt-2 [&_svg]:size-6" />
      {rating.review && (
        <SpoilerText body={rating.review} isSpoiler={rating.isSpoiler} />
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setIsEditing(true)}>
          {t.edit}
        </Button>
        <ConfirmDelete
          trigger={<Button variant="ghost">{t.delete}</Button>}
          title={t.confirmTitle}
          text={t.confirmText}
          confirm={t.delete}
          action={() => deleteRatingAction(workId)}
          onDeleted={() => toast(t.deleted)}
        />
      </div>
    </div>
  );
}

"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  createAnnouncementAction,
  createGenreAction,
  endAnnouncementAction,
  moveGenreAction,
  removePickAction,
  renameGenreAction,
  renameTagAction,
  setRoleAction,
  setStatusAction,
  addTermAction,
  removeTermAction,
  saveSettingsAction,
} from "@/app/admin/actions";
import {
  CheckboxField,
  FormError,
  FormField,
  SelectField,
} from "@/components/forms/form-field";
import { useAction } from "@/components/forms/use-action";
import { useForm } from "@/components/forms/use-form";
import { Button } from "@/components/ui/button";
import { FilterAction, Role, UserStatus } from "@/generated/prisma/enums";
import {
  announcementSchema,
  genreSchema,
  roleSchema,
  settingsSchema,
  statusSchema,
  termSchema,
  tagSchema,
} from "@/lib/validators/admin";
import tr from "@/messages/tr.json";

const t = tr.admin;

export function RoleForm({ userId, role }: { userId: string; role: Role }) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    roleSchema,
    (values) => setRoleAction(userId, values),
    () => toast.success(t.user.roleSaved),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-sm gap-4">
      <SelectField
        name="role"
        label={t.user.role}
        defaultValue={role}
        error={errors.role}
      >
        {Object.values(Role).map((value) => (
          <option key={value} value={value}>
            {tr.roles[value]}
          </option>
        ))}
      </SelectField>
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.user.saveRole}
      </Button>
    </form>
  );
}

export function StatusForm({
  userId,
  status,
}: {
  userId: string;
  status: UserStatus;
}) {
  const form = useRef<HTMLFormElement>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    statusSchema,
    (values) => setStatusAction(userId, values),
    () => {
      form.current?.reset();
      toast.success(t.user.statusSaved);
    },
  );
  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      noValidate
      className="grid max-w-sm gap-4"
    >
      <SelectField
        name="status"
        label={t.user.status}
        defaultValue={status}
        error={errors.status}
      >
        {Object.values(UserStatus).map((value) => (
          <option key={value} value={value}>
            {t.user.statuses[value]}
          </option>
        ))}
      </SelectField>
      <FormField name="note" label={t.user.note} error={errors.note} />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.user.saveStatus}
      </Button>
    </form>
  );
}

export function NewGenreForm() {
  const form = useRef<HTMLFormElement>(null);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    genreSchema,
    createGenreAction,
    () => {
      form.current?.reset();
      toast.success(t.content.saved);
    },
  );
  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      noValidate
      className="flex flex-wrap items-end gap-3"
    >
      <div className="min-w-48 flex-1">
        <FormField name="name" label={t.content.addGenre} error={errors.name} />
      </div>
      <Button type="submit" disabled={disabled}>
        {pending ? tr.auth.working : t.content.add}
      </Button>
      <FormError message={formError} />
    </form>
  );
}

/** Satır içi yeniden adlandırma: tür ve etiket için. */
function RenameForm({
  isTag = false,
  label,
  name,
  hint,
  send,
}: {
  isTag?: boolean;
  label: string;
  name: string;
  hint?: string;
  send: (values: { name: string }) => ReturnType<typeof renameTagAction>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    isTag ? tagSchema : genreSchema,
    send,
    () => {
      setIsOpen(false);
      toast.success(t.content.saved);
    },
  );
  if (!isOpen) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setIsOpen(true)}>
        {t.content.rename}
      </Button>
    );
  }
  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-wrap items-end gap-2"
    >
      <div className="min-w-48 flex-1">
        <FormField
          name="name"
          label={label}
          hint={hint}
          defaultValue={name}
          autoFocus
          error={errors.name}
        />
      </div>
      <Button type="submit" size="sm" disabled={disabled}>
        {pending ? tr.auth.working : t.content.save}
      </Button>
      <FormError message={formError} />
    </form>
  );
}

export function GenreRow({
  slug,
  name,
  count,
}: {
  slug: string;
  name: string;
  count: number;
}) {
  const { disabled, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2 py-2">
      <span className="min-w-40 flex-1 font-medium">{name}</span>
      <span className="text-sm text-muted-foreground">
        {t.content.worksCount.replace("{count}", String(count))}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={disabled}
        aria-label={t.content.up.replace("{name}", name)}
        onClick={() => run(() => moveGenreAction(slug, "up"))}
      >
        <ArrowUpIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={disabled}
        aria-label={t.content.down.replace("{name}", name)}
        onClick={() => run(() => moveGenreAction(slug, "down"))}
      >
        <ArrowDownIcon />
      </Button>
      <RenameForm
        label={t.content.genreName}
        name={name}
        send={(values) => renameGenreAction(slug, values)}
      />
    </div>
  );
}

export function TagRow({
  id,
  name,
  count,
}: {
  id: string;
  name: string;
  count: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-2">
      <span className="min-w-40 flex-1 font-medium">{name}</span>
      <span className="text-sm text-muted-foreground">
        {t.content.worksCount.replace("{count}", String(count))}
      </span>
      <RenameForm
        isTag
        label={t.content.tagName}
        name={name}
        hint={t.content.tagHint}
        send={(values) => renameTagAction(id, values)}
      />
    </div>
  );
}

export function RemovePickButton({
  workId,
  title,
}: {
  workId: string;
  title: string;
}) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={disabled}
      onClick={() => run(() => removePickAction(workId))}
    >
      {t.content.removePick.replace("{title}", () => title)}
    </Button>
  );
}

export function AnnouncementForm() {
  const form = useRef<HTMLFormElement>(null);
  const a = t.announcements;
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    announcementSchema,
    createAnnouncementAction,
    () => {
      form.current?.reset();
      toast.success(a.published);
    },
  );
  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField
        name="text"
        label={a.text}
        hint={a.textHint}
        maxLength={300}
        error={errors.text}
      />
      <FormField
        name="href"
        label={a.href}
        hint={a.hrefHint}
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.href}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : a.publish}
      </Button>
    </form>
  );
}

export function EndAnnouncementButton({ id }: { id: string }) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={() =>
        run(
          () => endAnnouncementAction(id),
          () => toast(t.announcements.endedToast),
        )
      }
    >
      {t.announcements.end}
    </Button>
  );
}

export function TermForm() {
  const form = useRef<HTMLFormElement>(null);
  const f = t.filter;
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    termSchema,
    addTermAction,
    () => {
      form.current?.reset();
      toast.success(f.added);
    },
  );
  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      noValidate
      className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
    >
      <FormField
        name="term"
        label={f.term}
        autoComplete="off"
        error={errors.term}
      />
      <SelectField
        name="action"
        label={f.action}
        defaultValue={FilterAction.BLOCK}
        error={errors.action}
      >
        {Object.values(FilterAction).map((value) => (
          <option key={value} value={value}>
            {f.actions[value]}
          </option>
        ))}
      </SelectField>
      <Button type="submit" disabled={disabled}>
        {pending ? tr.auth.working : f.add}
      </Button>
      <div className="sm:col-span-3">
        <FormError message={formError} />
      </div>
    </form>
  );
}

export function RemoveTermButton({ id, term }: { id: string; term: string }) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={disabled}
      onClick={() =>
        run(
          () => removeTermAction(id),
          () => toast(t.filter.removed),
        )
      }
    >
      {t.filter.remove.replace("{term}", () => term)}
    </Button>
  );
}

export function SettingsForm({
  firstChapterReview,
  platformFeePercent,
}: {
  firstChapterReview: boolean;
  platformFeePercent: number;
}) {
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    settingsSchema,
    saveSettingsAction,
    () => toast.success(t.settings.saved),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <CheckboxField
        name="firstChapterReview"
        label={t.settings.firstChapterReview}
        defaultChecked={firstChapterReview}
      />
      <FormField
        name="platformFeePercent"
        label={t.settings.fee}
        hint={t.settings.feeHint}
        error={errors.platformFeePercent}
        type="number"
        inputMode="numeric"
        min={0}
        max={50}
        step={1}
        defaultValue={platformFeePercent}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : t.settings.save}
      </Button>
    </form>
  );
}

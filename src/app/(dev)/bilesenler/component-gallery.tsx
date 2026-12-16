"use client";

import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import messages from "@/messages/tr.json";

const t = messages.devComponents;

const workTypes = [
  { value: "novel", label: t.typeNovel },
  { value: "webtoon", label: t.typeWebtoon },
  { value: "manhua", label: t.typeManhua },
  { value: "manga", label: t.typeManga },
];

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10 border-t border-border pt-8">
      <h2 className="mb-5 text-2xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export function ComponentGallery() {
  return (
    <>
      <Section title={t.buttons}>
        <div className="flex flex-wrap gap-3">
          <Button>{t.primary}</Button>
          <Button variant="secondary">{t.secondary}</Button>
          <Button variant="outline">{t.outline}</Button>
          <Button variant="ghost">{t.ghost}</Button>
          <Button variant="destructive">{t.destructive}</Button>
          <Button disabled>{t.disabled}</Button>
        </div>
      </Section>

      <Section title={t.chips}>
        <div className="flex flex-wrap gap-2">
          <Badge>{t.chipNew}</Badge>
          <Badge variant="secondary">{t.chipGenre}</Badge>
          <Badge variant="outline">{t.chipStatus}</Badge>
        </div>
      </Section>

      <Section title={t.form}>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="grid content-start gap-2">
            <Label htmlFor="eser-adi">{t.workTitle}</Label>
            <Input
              id="eser-adi"
              placeholder={t.workTitlePlaceholder}
              aria-invalid
              aria-describedby="eser-adi-hata"
            />
            <p id="eser-adi-hata" className="text-sm text-destructive">
              {t.workTitleError}
            </p>
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="eser-turu">{t.type}</Label>
            <Select items={workTypes}>
              <SelectTrigger id="eser-turu" className="w-full">
                <SelectValue placeholder={t.typePlaceholder} />
              </SelectTrigger>
              <SelectContent>
                {workTypes.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="ozet">{t.synopsis}</Label>
            <Textarea id="ozet" />
          </div>
        </div>
      </Section>

      <Section title={t.cards}>
        <div className="grid gap-6 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>{t.cardTitle}</CardTitle>
              <CardDescription>{t.cardDescription}</CardDescription>
            </CardHeader>
            <CardContent>{t.cardBody}</CardContent>
          </Card>
          <div role="status" aria-label={t.loading} className="grid gap-3">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      </Section>

      <Section title={t.overlays}>
        <div className="flex flex-wrap gap-3">
          <Dialog>
            <DialogTrigger render={<Button variant="outline" />}>
              {t.openDialog}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.dialogTitle}</DialogTitle>
                <DialogDescription>{t.dialogDescription}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="ghost" />}>
                  {t.ghost}
                </DialogClose>
                <DialogClose render={<Button variant="destructive" />}>
                  {t.destructive}
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button variant="outline" onClick={() => toast.success(t.toast)}>
            {t.showToast}
          </Button>
        </div>
      </Section>

      <Section title={t.reading}>
        <p className="max-w-prose font-reading text-lg leading-relaxed">
          {t.readingSample}
        </p>
      </Section>
    </>
  );
}

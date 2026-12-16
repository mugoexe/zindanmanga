import { ageOn } from "@/lib/age";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.ageGate;

// Cevap bir kez verilir. Takvimde yılı seçmeyi unutan kişi kilitlenmesin diye
// inandırıcı olmayan tarihler cevap sayılmaz.
export const birthDateSchema = z.object({
  birthDate: z.iso.date(t.invalid).refine((value) => {
    const age = ageOn(value);
    return age >= 5 && age <= 120;
  }, t.invalid),
});

export const progressSchema = z.object({
  chapterId: z.uuid(),
  /** Bölümün binde kaçı okundu. */
  position: z.int().min(0).max(1000),
});

export type ProgressInput = z.output<typeof progressSchema>;

export const mergeSchema = z.object({
  places: z
    .array(progressSchema.extend({ savedAt: z.int().min(0) }))
    .min(1)
    .max(100),
});

export type MergeInput = z.output<typeof mergeSchema>;

export const viewSchema = progressSchema.pick({ chapterId: true });

"use client";

import { removeCoverAction, setCoverAction } from "@/app/studyo/actions";
import { ImageForm } from "@/components/forms/image-form";
import { WorkCover } from "@/components/work/work-cover";
import tr from "@/messages/tr.json";

export function CoverForm({
  workId,
  title,
  coverKey,
}: {
  workId: string;
  title: string;
  coverKey: string | null;
}) {
  return (
    <ImageForm
      preview={
        <WorkCover
          title={title}
          coverKey={coverKey}
          sizes="160px"
          className="w-40"
        />
      }
      hasImage={coverKey !== null}
      upload={(data) => setCoverAction(workId, data)}
      remove={() => removeCoverAction(workId)}
      text={tr.studio.cover}
    />
  );
}

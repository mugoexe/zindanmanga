"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.comments;

/** Spoiler işaretli metin kapalı gelir, düğmeyle açılır. */
export function SpoilerText({
  body,
  isSpoiler,
}: {
  body: string;
  isSpoiler: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      {isSpoiler && (
        <Button
          variant="outline"
          size="sm"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="mt-2"
        >
          {isOpen ? t.hideSpoiler : t.showSpoiler}
        </Button>
      )}
      {(!isSpoiler || isOpen) && (
        <p dir="auto" className="mt-2 wrap-anywhere whitespace-pre-line">
          {body}
        </p>
      )}
    </>
  );
}

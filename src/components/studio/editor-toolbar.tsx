"use client";

import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
  Bold,
  Heading,
  Italic,
  Redo2,
  SeparatorHorizontal,
  TextQuote,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import tr from "@/messages/tr.json";

const t = tr.chapter.toolbar;

export function EditorToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      heading: current.isActive("heading"),
      quote: current.isActive("blockquote"),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  const buttons = [
    {
      label: t.bold,
      icon: Bold,
      pressed: state.bold,
      run: () => chain().toggleBold().run(),
    },
    {
      label: t.italic,
      icon: Italic,
      pressed: state.italic,
      run: () => chain().toggleItalic().run(),
    },
    {
      label: t.heading,
      icon: Heading,
      pressed: state.heading,
      run: () => chain().toggleHeading({ level: 2 }).run(),
    },
    {
      label: t.quote,
      icon: TextQuote,
      pressed: state.quote,
      run: () => chain().toggleBlockquote().run(),
    },
    {
      label: t.sceneBreak,
      icon: SeparatorHorizontal,
      run: () => chain().setHorizontalRule().run(),
    },
    {
      label: t.undo,
      icon: Undo2,
      disabled: !state.canUndo,
      run: () => chain().undo().run(),
    },
    {
      label: t.redo,
      icon: Redo2,
      disabled: !state.canRedo,
      run: () => chain().redo().run(),
    },
  ];

  return (
    <div role="group" aria-label={t.label} className="flex flex-wrap">
      {buttons.map(({ label, icon: Icon, pressed, disabled, run }) => (
        <Button
          key={label}
          variant="ghost"
          size="icon"
          title={label}
          aria-label={label}
          aria-pressed={pressed}
          disabled={disabled}
          className="aria-pressed:bg-accent"
          // Tıklama metindeki seçimi bozmasın.
          onMouseDown={(event) => event.preventDefault()}
          onClick={run}
        >
          <Icon />
        </Button>
      ))}
    </div>
  );
}

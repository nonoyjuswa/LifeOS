import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { SectionHintsExtension } from "./SectionHintsExtension";

const extensions = [
  StarterKit,
  Markdown,
  SectionHintsExtension,
  TaskList,
  TaskItem.configure({ nested: true }),
  Placeholder.configure({ placeholder: "Start writing…" }),
];

export function NoteEditor({ markdown, dirty = false, onChange, onReady }: {
  markdown: string;
  dirty?: boolean;
  onChange: (md: string) => void;
  onReady?: (editor: Editor) => void;
}) {
  const initialMarkdown = useRef(markdown).current;
  const editor = useEditor({
    extensions,
    ...(initialMarkdown
      ? { content: initialMarkdown, contentType: "markdown" as const }
      : {}),
    onUpdate: ({ editor: currentEditor }) => onChange(currentEditor.getMarkdown()),
    onCreate: ({ editor: currentEditor }) => onReady?.(currentEditor),
  });

  useEffect(() => {
    if (!editor || dirty) return;
    if (editor.getMarkdown() !== markdown) {
      editor.commands.setContent(markdown, { contentType: "markdown" });
    }
  }, [editor, markdown, dirty]);

  return <EditorContent editor={editor} className="note-editor" />;
}

import { useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import type { KeyboardEvent, MouseEvent } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { Markdown } from "@tiptap/markdown";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import type { Item } from "@lifeos/core";
import { SectionHintsExtension } from "./SectionHintsExtension";

export const noteExtensions = [
  StarterKit.configure({
    link: {
      openOnClick: false,
      isAllowedUri: (url, { defaultValidate }) => url.startsWith("#task/") || defaultValidate(url),
      HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" },
    },
  }),
  Markdown,
  SectionHintsExtension,
  TaskList,
  TaskItem.configure({ nested: true }),
  Placeholder.configure({ placeholder: "Start writing…" }),
];

type LinkPicker = {
  from: number;
  to: number;
  query: string;
  search: string;
  selected: number;
  top: number;
  left: number;
};

export function NoteEditor({
  markdown, dirty = false, itemId, items, onChange, onReady, onOpenTask,
}: {
  markdown: string;
  dirty?: boolean;
  itemId: string;
  items: Item[];
  onChange: (md: string) => void;
  onReady?: (editor: Editor) => void;
  onOpenTask: (id: string) => void;
}) {
  const initialMarkdown = useRef(markdown).current;
  const [picker, setPicker] = useState<LinkPicker | null>(null);
  const editor = useEditor({
    extensions: noteExtensions,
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

  useEffect(() => {
    if (!editor) return;
    const updatePicker = () => {
      const { selection } = editor.state;
      if (!selection.empty || selection.$from.parent.type.name === "codeBlock") {
        setPicker(null);
        return;
      }
      const parent = selection.$from.parent;
      if (parent.type.name === "text" || selection.$from.marks().some((mark) => mark.type.name === "code")) {
        setPicker(null);
        return;
      }
      const before = parent.textBetween(0, selection.$from.parentOffset, "\n");
      const trigger = /\[\[([^\]]*)$/.exec(before);
      if (!trigger) {
        setPicker(null);
        return;
      }
      const from = selection.$from.pos - trigger[0].length;
      const caret = editor.view.coordsAtPos(selection.$from.pos);
      setPicker({
        from,
        to: selection.$from.pos,
        query: trigger[1]!,
        search: trigger[1]!,
        selected: 0,
        top: caret.bottom + 4,
        left: caret.left,
      });
    };
    editor.on("selectionUpdate", updatePicker);
    editor.on("update", updatePicker);
    return () => {
      editor.off("selectionUpdate", updatePicker);
      editor.off("update", updatePicker);
    };
  }, [editor]);

  const matches = useMemo(() => {
    const query = picker?.search.trim().toLocaleLowerCase() ?? "";
    return items
      .filter((item) => item.id !== itemId && item.status !== "archived" && !item.deletedAt)
      .filter((item) => item.text.toLocaleLowerCase().includes(query))
      .sort((a, b) => a.text.localeCompare(b.text));
  }, [items, itemId, picker?.search]);

  useEffect(() => {
    if (!editor) return;
    for (const anchor of editor.view.dom.querySelectorAll<HTMLAnchorElement>('a[href^="#task/"]')) {
      const id = anchor.getAttribute("href")!.slice("#task/".length);
      const available = items.some((item) => item.id === id && !item.deletedAt && item.status !== "archived");
      if (available) anchor.removeAttribute("data-unavailable");
      else anchor.setAttribute("data-unavailable", "");
    }
  }, [editor, items, markdown]);

  function insertTaskLink(item: Item) {
    if (!editor || !picker) return;
    editor.chain()
      .focus()
      .setTextSelection({ from: picker.from, to: picker.to })
      .deleteSelection()
      .insertContent({
        type: "text",
        text: item.text,
        marks: [{ type: "link", attrs: { href: `#task/${item.id}` } }],
      })
      .insertContent(" ")
      .run();
    setPicker(null);
  }

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    const taskLink = /^#task\/([^/?#]+)$/.exec(href);
    if (taskLink) {
      event.preventDefault();
      const target = items.find((item) =>
        item.id === taskLink[1] && !item.deletedAt && item.status !== "archived"
      );
      if (target) onOpenTask(target.id);
      return;
    }
    event.preventDefault();
    window.open(anchor.href, "_blank", "noopener,noreferrer");
  }

  return (
    <div
      className="note-editor-shell"
      onClickCapture={handleClick}
      onKeyDownCapture={(event: KeyboardEvent<HTMLDivElement>) => {
        if (!picker) return;
        if (event.key === "Escape") {
          event.preventDefault();
          setPicker(null);
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const direction = event.key === "ArrowDown" ? 1 : -1;
          setPicker((current) => current && matches.length
            ? { ...current, selected: (current.selected + direction + matches.length) % matches.length }
            : current);
        } else if (event.key === "Enter" && matches[picker.selected]) {
          event.preventDefault();
          insertTaskLink(matches[picker.selected]!);
        }
      }}
    >
      <EditorContent
        editor={editor}
        className="note-editor"
      />
      {picker && (
        <div
          className="task-link-picker"
          role="listbox"
          aria-label="Link to a task or thought"
          style={{ top: picker.top, left: picker.left }}
        >
          <input
            type="search"
            aria-label="Search tasks and thoughts"
            placeholder="Search tasks and thoughts"
            value={picker.search}
            onChange={(event) => setPicker((current) => current
              ? { ...current, search: event.target.value, selected: 0 }
              : current)}
          />
          {matches.length ? matches.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={index === picker.selected}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => insertTaskLink(item)}
            >
              {item.text}
            </button>
          )) : <p>No matching tasks or thoughts</p>}
        </div>
      )}
    </div>
  );
}

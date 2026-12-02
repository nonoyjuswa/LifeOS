import { Extension } from "@tiptap/core";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { SECTION_HINTS } from "./sectionHints";

export const SectionHintsExtension = Extension.create({
  name: "sectionHints",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            state.doc.forEach((node, position, index) => {
              if (node.type.name !== "heading") return;
              const hint = SECTION_HINTS[node.textContent.trim().toLowerCase()];
              if (!hint) return;

              const insertPosition = position + node.nodeSize;
              const next = state.doc.maybeChild(index + 1);
              if (!next || next.type.name === "heading") {
                decorations.push(Decoration.widget(
                  insertPosition,
                  (view) => {
                    const element = view.dom.ownerDocument.createElement("p");
                    element.className = "section-hint";
                    element.contentEditable = "false";
                    element.textContent = hint;
                    element.addEventListener("mousedown", (event) => {
                      event.preventDefault();
                      const paragraphType = view.state.schema.nodes.paragraph;
                      if (!paragraphType) throw new Error("SectionHints requires the paragraph node.");
                      const paragraph = paragraphType.create();
                      const transaction = view.state.tr.insert(insertPosition, paragraph);
                      transaction.setSelection(TextSelection.create(transaction.doc, insertPosition + 1));
                      view.dispatch(transaction);
                      view.focus();
                    });
                    return element;
                  },
                  { key: `section-hint-${insertPosition}-${hint}`, side: 1 }
                ));
              } else if (next.type.name === "paragraph" && next.content.size === 0) {
                decorations.push(Decoration.node(insertPosition, insertPosition + next.nodeSize, {
                  class: "has-hint",
                  "data-hint": hint,
                }));
              }
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

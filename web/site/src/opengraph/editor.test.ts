import { describe, expect, test } from "bun:test";

import { Edit, applyEdit, openEditor } from "./editor.ts";
import type { Editor } from "./editor.ts";
import { newProject } from "./model.ts";

/** Applies edits in order, naming added layers `<prefix>-1`, `<prefix>-2` and so on. */
const edit = (editor: Editor, ...edits: ReadonlyArray<Edit>) => {
  let count = 0;
  const createId = (prefix: string) => {
    count += 1;
    return `${prefix}-${count}`;
  };
  return edits.reduce((current, next) => applyEdit(current, next, createId), editor);
};

const start = () => openEditor(newProject("canvas", "Card"));
const idsOf = ({ project }: Editor) => project.layers.map((layer) => layer.id);
const headline = (editor: Editor) => {
  const layer = editor.project.layers.find((each) => each.id === "headline");
  if (layer?.type !== "text") {
    throw new Error("The canvas has no headline");
  }
  return layer;
};
const typed = (text: string) => Edit.Patched({ id: "headline", patch: { text }, isRunning: true });

describe("undo", () => {
  test("takes back a run of typing as one step, and a later run as another", () => {
    const first = edit(start(), typed("a"), typed("ab"), Edit.Settled(), typed("abc"));
    const once = edit(first, Edit.Undid());
    expect(headline(once).text).toBe("ab");
    expect(headline(edit(once, Edit.Undid())).text).toBe("Make it\nunmistakable.");
    expect(headline(edit(once, Edit.Redid())).text).toBe("abc");
  });

  test("keeps the selection while its layer is there", () => {
    const added = edit(start(), Edit.AddedText(), Edit.Selected({ id: "accent" }));
    expect(edit(added, Edit.Undid()).selected).toBe("accent");
    const selected = edit(start(), Edit.AddedText());
    expect(selected.selected).toBe("text-1");
    expect(edit(selected, Edit.Undid()).selected).toBeNull();
  });

  test("goes back 50 steps", () => {
    const moves = Array.from({ length: 60 }, (_, index) =>
      Edit.Patched({ id: "headline", patch: { x: index }, isRunning: false }),
    );
    const undone = edit(edit(start(), ...moves), ...moves.map(() => Edit.Undid()));
    expect(headline(undone).x).toBe(9);
  });

  test("ignores an edit that changes nothing or that its layer can't hold", () => {
    const editor = start();
    const { x } = headline(editor);
    for (const patch of [{ x }, { width: 0 }, { opacity: 2 }, { name: "" }]) {
      expect(edit(editor, Edit.Patched({ id: "headline", patch, isRunning: false }))).toBe(editor);
    }
  });
});

describe("layers", () => {
  test("move over the background, never under it", () => {
    const editor = start();
    const under = edit(editor, Edit.Reordered({ id: "headline", to: 0 }));
    expect(idsOf(under)).toEqual(["background", "headline", "accent", "supporting-copy"]);
    const top = edit(editor, Edit.Reordered({ id: "accent", to: 3 }));
    expect(idsOf(top)).toEqual(["background", "headline", "supporting-copy", "accent"]);
    expect(edit(editor, Edit.Reordered({ id: "background", to: 2 }))).toBe(editor);
  });

  test("a locked layer is neither removed nor duplicated", () => {
    const editor = start();
    expect(edit(editor, Edit.Removed({ id: "background" }))).toBe(editor);
    expect(edit(editor, Edit.Duplicated({ id: "background" }))).toBe(editor);
  });

  test("bulk edits spare the background", () => {
    const hidden = edit(start(), Edit.ShowedAll({ isVisible: false }));
    expect(hidden.project.layers.map((layer) => layer.visible)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(idsOf(edit(hidden, Edit.RemovedHidden()))).toEqual(["background"]);
  });
});

describe("the canvas", () => {
  test("keeps its size within bounds, and its background fills it", () => {
    const { project } = edit(start(), Edit.Resized({ width: 20, height: 9000.4 }));
    expect([project.width, project.height]).toEqual([100, 8000]);
    expect(project.layers[0]).toMatchObject({ x: 0, y: 0, width: 100, height: 8000 });
  });

  test("scales a large image down to fit, centered", () => {
    const asset = { id: "photo", name: "photo.png", mime: "image/png", width: 1440, height: 400 };
    const added = edit(start(), Edit.AddedImage({ asset }));
    expect(added.project.layers.at(-1)).toMatchObject({
      assetId: "photo",
      x: 240,
      y: 215,
      width: 720,
      height: 200,
    });
    expect(added.project.assets).toEqual([asset]);
  });
});

import assert from "node:assert/strict";
import test from "node:test";
import { preserveEditorLineEndings } from "../src-v2/helpers/file-editor.js";

test("opening a narrative with normalized line endings keeps the saved text", () => {
  for (const saved of [
    "# Story\r\n\r\nBody\r\n",
    "Header\rBody",
    "A\r\nB\nC",
  ]) {
    assert.equal(
      preserveEditorLineEndings(saved.replace(/\r\n?/g, "\n"), saved),
      saved,
    );
  }
});

test("real edits preserve uniform line endings and trailing newline changes", () => {
  const saved = "A\r\nB\r\n";
  assert.equal(preserveEditorLineEndings("A\nC\n", saved), "A\r\nC\r\n");
  assert.equal(preserveEditorLineEndings("A\nB", saved), "A\r\nB");
  assert.equal(preserveEditorLineEndings("A\nB\n", "A\n"), "A\nB\n");
});

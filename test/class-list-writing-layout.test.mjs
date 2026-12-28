import assert from "node:assert/strict";
import { test } from "node:test";
import { groupWritingSubjects, primaryNoteWidth, writingPageSize } from "../src/lib/class-list-writing-layout.ts";

test("large curricula: each subject occurs exactly once, in order, with at least 11.5 mm per note", () => {
  for (let count = 0; count <= 48; count++) for (const resultColumns of [0, 1, 2]) {
    const all = Array.from({length: count}, (_, n) => n);
    const groups = groupWritingSubjects(all, resultColumns);
    assert.deepEqual(groups.flat(), all);
    assert.ok(groups.length >= 1);
    for (const group of groups) {
      if (count) assert.ok(group.length > 0);
      assert.ok(parseFloat(primaryNoteWidth(group.length, resultColumns)) * 285 / 100 >= 11.5);
    }
  }
});

test("writing rows never exceed 16 per sheet; no empty trailing pages", () => {
  for (let count = 0; count < 100; count++) {
    const size = writingPageSize(count);
    assert.ok(size >= 1 && size <= 16);
    const rows = Array.from({length: count}, (_, i) => i);
    const pages = Array.from({length: Math.max(1, Math.ceil(count / size))}, (_, i) => rows.slice(i * size, (i + 1) * size));
    assert.deepEqual(pages.flat(), rows);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  "migrations/20261213_fix_normal_bulletin_reprints.sql",
  "utf8",
);
const bulletinPage = readFileSync("src/app/admin/bulletins/page.tsx", "utf8");

test("normal bulletin reprints do not create duplicate print events", () => {
  assert.match(migration, /IF v_force_duplicate THEN[\s\S]*?INSERT INTO public\.official_document_print_events[\s\S]*?'duplicate'/);
  assert.match(migration, /ELSE[\s\S]*?SELECT e\.\*[\s\S]*?e\.print_kind = 'original'/);
  assert.doesNotMatch(
    migration,
    /IF v_force_duplicate OR v_has_original THEN/,
  );
});

test("only the dedicated duplicata mode explicitly requests a duplicate", () => {
  assert.match(
    bulletinPage,
    /const liveDuplicateMode = searchParams\.get\("duplicata_live"\) === "1"/,
  );
  assert.match(
    bulletinPage,
    /force_duplicate:\s*liveDuplicateMode/,
  );
  assert.match(migration, /v_force_duplicate boolean := COALESCE\(\(p_metadata->>'force_duplicate'\)::boolean, false\)/);
  assert.match(migration, /Le statut « duplicata » dépend exclusivement du parcours dédié/);
});

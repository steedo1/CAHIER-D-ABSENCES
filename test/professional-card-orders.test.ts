import test from "node:test";
import assert from "node:assert/strict";
import { orderDigest,sameProfessionalSelection } from "../src/lib/server/professional-card-orders";
test("same selection is independent of order and cannot contain duplicate IDs",()=>{
 assert.equal(orderDigest(["a","b"]),orderDigest(["b","a"]));
 assert.equal(sameProfessionalSelection(["a","b"],["b","a"]),true);
 assert.equal(sameProfessionalSelection(["a","a"],["a","a"]),false);
 assert.equal(sameProfessionalSelection(["a","b"],["a","c"]),false);
 assert.equal(sameProfessionalSelection(["a"],null),false);
 assert.equal(sameProfessionalSelection(["a"],[1]),false);
});

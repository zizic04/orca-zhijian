import { assert, test } from "orca/testing";
import { packInfo, packURL, unpackFont } from "./font-cache";
import packs from "./font-packs.json" with { type: "json" };

test("Only the 19 optional fonts have release links", () => {
  assert.equal(Object.keys(packs).length, 19);
  for (const id of ["hand", "marker", "hei", "__proto__", "constructor", "kai/../x", "https://example.com"]) {
    assert.equal(packURL(id), "");
    assert.equal(packInfo(id), undefined);
  }
  for (const [id, info] of Object.entries(packs)) {
    assert.equal(packURL(id), "https://github.com/zizic04/orca-zhijian/releases/download/v1.3.0/" + id + ".zjfont");
    assert.ok(info.size > 0 && info.size < 4 * 1024 * 1024);
    assert.ok(/^[0-9a-f]{64}$/.test(info.sha256));
  }
});

test("Reject incomplete and same-size invalid data before parsing or storing", async () => {
  await assert.rejects(unpackFont("kai", new ArrayBuffer(3)), /大小不匹配/);
  await assert.rejects(unpackFont("kai", new ArrayBuffer(packs.kai.size)), /校验失败/);
});

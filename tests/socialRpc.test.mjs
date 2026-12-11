import { test } from "node:test";
import assert from "node:assert/strict";
import { feed, activityFor } from "@/lib/social";
import { tripByShareLink, shareLinkUrl } from "@/lib/shareLinks";

const rpcClient = (results) => {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push([name, args]);
      return { data: results[name] ?? null, error: null };
    },
  };
};

test("feed() is one call with the filters passed through", async () => {
  const sb = rpcClient({ feed_page: [{ id: "p1", author: { id: "u1" }, likes: [], comments: [] }] });
  const posts = await feed(sb, { tag: "food", destination: "Lisbon", limit: 10 });
  assert.equal(posts[0].id, "p1");
  assert.deepEqual(sb.calls, [["feed_page", { p_tag: "food", p_destination: "Lisbon", p_author_ids: null, p_before: null, p_limit: 10 }]]);
});

test("activityFor() keeps the shape the notifications page uses", async () => {
  const long = "x".repeat(80);
  const sb = rpcClient({
    my_activity: [
      { kind: "comment", at: "2026-12-10T10:00:00Z", post_id: "p1", body: "Nice!", post: long, who: { id: "u2" } },
      { kind: "follow", at: "2026-12-09T10:00:00Z", post_id: null, body: null, post: null, who: { id: "u3" } },
    ],
  });
  const [c, f] = await activityFor(sb, "me");
  assert.equal(c.kind, "comment");
  assert.equal(c.body, "Nice!");
  assert.equal(c.post.length, 58);
  assert.equal(c.who.id, "u2");
  assert.equal("post" in f, false);
  assert.notEqual(c.id, f.id);
});

test("share links: bad tokens never reach the database", async () => {
  const sb = rpcClient({});
  assert.equal(await tripByShareLink(sb, "../../etc"), null);
  assert.equal(sb.calls.length, 0);
  assert.equal(shareLinkUrl("a".repeat(32), "https://exploretime.app"), `https://exploretime.app/t/${"a".repeat(32)}`);
});

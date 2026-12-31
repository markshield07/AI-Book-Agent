import { it } from "vitest";
import assert from "node:assert/strict";
import { campaignBrief, facebookSalesCopy, dailyPick, salesTest } from "../../src/lib/social/campaign";
import { readBufferSnapshot, scheduleBufferPost } from "../../src/lib/social/buffer";

const now = new Date("2026-12-31T12:00:00Z");
const rows = [1, 2, 4, 5].map((clicks,i) => ({
  clicks, views: 100, platform: "facebook", goal: "sales", status: "posted", id: String(i), boostStatus: "",
  postedAt: new Date(+now - (5 - i) * 86400000),
}));

it("holds cash on missing history, small audiences, recent or paid posts and low remaining budget", () => {
  assert.equal(salesTest(rows, 20, now).pick?.amount, 5);
  assert.equal(salesTest(rows, 3, now).pick?.median, 0.02);
  assert.equal(salesTest(rows, 2, now).pick, null);
  assert.equal(salesTest(rows.slice(1), 10, now).pick, null);
  for (const change of [{ platform: "tiktok" }, { views: 99 }, { clicks: null }, { postedAt: now }, { boostStatus: "approved" }, { clicks: 2 }]) {
    assert.equal(salesTest([...rows.slice(0,3), { ...rows[3], ...change }], 10, now).pick, null);
  }
});
it("adds the configured Amazon URL once and rotates daily prompts", () => {
  const url = "https://www.amazon.com/dp/EXAMPLE";
  const caption = facebookSalesCopy("Read it. Link in the comments.", url);
  assert.equal(caption, "Read it.\n\n" + url);
  assert.equal(facebookSalesCopy(caption, url), caption);
  assert.equal(facebookSalesCopy("Read it.", ""), "Read it.");
  assert.notEqual(campaignBrief("2026-12-31"), campaignBrief("2027-01-01"));
});
it("skips past slots, other platforms and unfinished drafts, honors existing approvals", () => {
  const p = { platform: "tiktok", headline: "A", caption: "B", status: "draft", time: "18:00", kind: "Poll", goal: "followers", quote: "", beats: "[]" };
  const options = [{ ...p, time: "09:00" }, { ...p, headline: "{{fill}}" }, { ...p, platform: "facebook" }];
  const pick = (xs: typeof p[]) => dailyPick(xs, "tiktok", "followers", "Poll", "12:00");
  assert.equal(pick(options), undefined);
  assert.equal(pick([...options, p]), p);
  assert.equal(pick([p, { ...p, status: "approved" }])?.status, "approved");
});
it("uploads a photo for automatic TikTok scheduling and only imports verified sent metrics", async () => {
  const orig = globalThis.fetch;
  const oldKey = process.env.BUFFER_API_KEY;
  process.env.BUFFER_API_KEY = "test-only";
  const requests: string[] = [];
  let status = "sent";
  try {
    globalThis.fetch = async (url, init) => {
      if (String(url).includes("uploads.buffer.com")) return Response.json({ id: "upload1" });
      const q = JSON.parse(String(init?.body)).query as string;
      requests.push(q);
      return Response.json({ data: q.includes("createPost") ? { createPost: { post: { id: "photo123" } } }
        : q.includes("organizationId") ? { channel: { organizationId: "org" } }
        : { post: { id: "photo123", channelId: "channel1", status, sentAt: rows[3].postedAt.toISOString(),
          metrics: [{ type: "views", value: 120 }, { type: "clicks", value: 90 }] } } });
    };
    const input = { channelId: "channel1", text: "Caption", date: "2027-01-05", time: "19:00", tiktokPhoto: { aiGenerated: false } };
    await assert.rejects(scheduleBufferPost(input, now));
    const result = await scheduleBufferPost({ ...input, image: { data: Buffer.from("jpeg"), filename: "card.jpg" } }, now);
    assert.equal(result.mode, "scheduled");
    assert.match(requests[1], /schedulingType: automatic.*upload1.*tiktok: .*isBrandOrganic: true.*isAiGenerated: false/);
    const snap = await readBufferSnapshot("photo123", "channel1", now);
    assert.equal(snap?.views, 120);
    assert.equal("clicks" in (snap ?? {}), false);
    assert.equal(await readBufferSnapshot("photo123", "other", now), null);
    status = "scheduled";
    assert.equal(await readBufferSnapshot("photo123", "channel1", now), null);
  } finally {
    globalThis.fetch = orig;
    if (oldKey === undefined) delete process.env.BUFFER_API_KEY;
    else process.env.BUFFER_API_KEY = oldKey;
  }
});

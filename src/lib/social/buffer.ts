// Hand-off to Buffer (buffer.com), the scheduler that actually posts to TikTok and Facebook.
// Uses Buffer's API with a personal API key. Approving a post in the app is the go-ahead:
// Facebook posts are scheduled to publish with their graphic; TikTok posts (which need a video
// she films) become Buffer phone reminders at their time. The manual "Send to Buffer" button
// still makes a draft. The key lives only in the environment (BUFFER_API_KEY), never the repo.
import { localInstant } from "./dates";

const ENDPOINT = "https://api.buffer.com";

export class BufferError extends Error {}

export const bufferConfigured = () => Boolean(process.env.BUFFER_API_KEY?.trim());

async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const key = process.env.BUFFER_API_KEY?.trim();
  if (!key) throw new BufferError("Add your Buffer API key to the .env file as BUFFER_API_KEY, then restart the app.");
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new BufferError(`Couldn't reach Buffer: ${(e as Error).message}`);
  }
  if (res.status === 401 || res.status === 403) throw new BufferError("Buffer rejected the API key. Create a new one in Buffer (Settings, API) and update BUFFER_API_KEY.");
  if (res.status === 429) throw new BufferError("Buffer's API limit was reached. Try again later.");
  const body = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
  if (!res.ok || !body || body.errors?.length || !body.data)
    throw new BufferError(`Buffer error: ${body?.errors?.map((e) => e.message).join("; ") || `HTTP ${res.status}`}`.slice(0, 300));
  return body.data;
}

const str = (s: string) => JSON.stringify(s); // GraphQL string literals accept JSON escapes

export interface BufferChannel {
  id: string;
  name: string;
  service: string;
}

export async function listBufferChannels(): Promise<BufferChannel[]> {
  const orgs = await gql<{ account: { organizations: { id: string; name: string }[] } }>(`query { account { organizations { id name } } }`);
  const out: BufferChannel[] = [];
  for (const o of orgs.account.organizations) {
    const r = await gql<{ channels: { id: string; name: string; service: string }[] }>(
      `query { channels(input: { organizationId: ${str(o.id)} }) { id name service } }`
    );
    out.push(...r.channels.map((c) => ({ id: c.id, name: c.name, service: c.service })));
  }
  return out;
}

export interface BufferPostInput {
  channelId: string;
  text: string;
  date: string;
  time: string;
}

type CreateResult = { createPost: { post?: { id: string }; message?: string } };

/** Creates a Buffer draft for the planned time; falls back to a queued draft if Buffer won't take the time. */
export async function createBufferDraft(p: BufferPostInput, now = new Date()): Promise<string> {
  if (!/^[\w-]{6,64}$/.test(p.channelId)) throw new BufferError("Pick the Buffer channel for this platform in Library first.");
  const due = localInstant(p.date, p.time);
  const select = `{ ... on PostActionSuccess { post { id } } ... on MutationError { message } }`;
  const attempts = [
    ...(+due > +now + 60_000
      ? [`mutation { createPost(input: { channelId: ${str(p.channelId)}, text: ${str(p.text)}, schedulingType: automatic, mode: customScheduled, dueAt: ${str(due.toISOString())}, saveToDraft: true }) ${select} }`]
      : []),
    `mutation { createPost(input: { channelId: ${str(p.channelId)}, text: ${str(p.text)}, schedulingType: automatic, mode: addToQueue, saveToDraft: true }) ${select} }`,
  ];
  let last = "";
  for (const q of attempts) {
    try {
      const r = await gql<CreateResult>(q);
      if (r.createPost.post?.id) return r.createPost.post.id;
      last = r.createPost.message || "Buffer didn't accept the post.";
    } catch (e) {
      if (!(e instanceof BufferError) || /API key|limit/.test(e.message)) throw e;
      last = e.message;
    }
  }
  throw new BufferError(last.startsWith("Buffer") ? last : `Buffer: ${last}`);
}

// ---------- Publishing through Buffer (approve = schedule) ----------

const UPLOADS = "https://uploads.buffer.com/uploads";
const SELECT = `{ ... on PostActionSuccess { post { id } } ... on MutationError { message } }`;

/** The organization a channel belongs to (needed to upload media for it). */
export async function bufferChannelOrg(channelId: string): Promise<string> {
  if (!/^[\w-]{6,64}$/.test(channelId)) throw new BufferError("Pick the Buffer channel for this platform in Library first.");
  const r = await gql<{ channel: { organizationId: string } }>(`query { channel(input: { id: ${str(channelId)} }) { organizationId } }`);
  if (!r.channel?.organizationId) throw new BufferError("Buffer couldn't find that channel. Pick it again in Library.");
  return r.channel.organizationId;
}

/** Uploads a JPEG/PNG to Buffer's media storage (single tus request) and returns the asset id. */
export async function uploadBufferImage(organizationId: string, data: Buffer, filename: string): Promise<string> {
  const key = process.env.BUFFER_API_KEY?.trim();
  if (!key) throw new BufferError("Add your Buffer API key as BUFFER_API_KEY, then restart the app.");
  const b64 = (s: string) => Buffer.from(s).toString("base64");
  let res: Response;
  try {
    res = await fetch(UPLOADS, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Tus-Resumable": "1.0.0",
        "Content-Type": "application/offset+octet-stream",
        "Upload-Length": String(data.length),
        "Upload-Metadata": `filename ${b64(filename)},organizationId ${b64(organizationId)}`,
      },
      body: new Uint8Array(data),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw new BufferError(`Couldn't upload the graphic to Buffer: ${(e as Error).message}`);
  }
  if (res.status === 401 || res.status === 403) throw new BufferError("Buffer rejected the API key. Create a new one in Buffer (Settings, API) and update BUFFER_API_KEY.");
  const body = (await res.json().catch(() => null)) as { id?: string; status?: string; message?: string } | null;
  if (!res.ok || !body?.id) throw new BufferError(`Buffer didn't take the graphic: ${body?.message || `HTTP ${res.status}`}`.slice(0, 300));
  return body.id;
}

export interface BufferScheduleInput extends BufferPostInput {
  /** Image to attach (the Facebook graphic). */
  image?: { data: Buffer; filename: string };
  /** true = Buffer sends a phone reminder at the time instead of publishing (TikTok without a video). */
  reminder?: boolean;
  tiktokPhoto?: { aiGenerated: boolean };
}

export type BufferMode = "scheduled" | "reminder" | "draft";

/**
 * Hands an approved post to Buffer for its day and time:
 * - scheduled: Buffer publishes it by itself (Facebook, with the graphic)
 * - reminder: Buffer notifies the phone at that time to finish and post it (TikTok)
 * If Buffer won't take it that way, it falls back to a Buffer draft and says why.
 */
export async function scheduleBufferPost(p: BufferScheduleInput, now = new Date()): Promise<{ id: string; mode: BufferMode; note: string }> {
  if (!/^[\w-]{6,64}$/.test(p.channelId)) throw new BufferError("Pick the Buffer channel for this platform in Library first.");
  if (p.tiktokPhoto && (!p.image || p.reminder)) throw new BufferError("A TikTok photo needs a graphic and automatic scheduling.");
  let assets = "";
  if (p.image) {
    const org = await bufferChannelOrg(p.channelId);
    const assetId = await uploadBufferImage(org, p.image.data, p.image.filename);
    assets = `, assets: [{ image: { id: ${str(assetId)} } }]`;
  }
  const due = localInstant(p.date, p.time);
  const when = +due > +now + 5 * 60_000 ? `mode: customScheduled, dueAt: ${str(due.toISOString())}` : `mode: addToQueue`;
  const type = p.reminder ? "notification" : "automatic";
  const base = `channelId: ${str(p.channelId)}, text: ${str(p.text)}, schedulingType: ${type}, ${when}${assets}`;
  if (p.tiktokPhoto) {
    // A failed response may mean an accepted post. Don't retry as a different post type.
    if (+due <= +now + 5 * 60_000) throw new BufferError("Choose a later time for this photo.");
    const metadata = `metadata: { tiktok: { isBrandOrganic: true, isAiGenerated: ${p.tiktokPhoto.aiGenerated} } }`;
    const r = await gql<CreateResult>(`mutation { createPost(input: { ${base}, ${metadata} }) ${SELECT} }`);
    if (!r.createPost.post?.id) throw new BufferError(r.createPost.message || "Check the TikTok queue in Buffer.");
    return { id: r.createPost.post.id, mode: "scheduled", note: "" };
  }
  // Some Facebook channels insist on a post type; try plain first, then with it.
  const attempts = [base, `${base}, metadata: { facebook: { type: post } }`];
  let last = "";
  for (const input of attempts) {
    try {
      const r = await gql<CreateResult>(`mutation { createPost(input: { ${input} }) ${SELECT} }`);
      if (r.createPost.post?.id) return { id: r.createPost.post.id, mode: p.reminder ? "reminder" : "scheduled", note: "" };
      last = r.createPost.message || "Buffer didn't accept the post.";
    } catch (e) {
      if (!(e instanceof BufferError) || /API key|limit/.test(e.message)) throw e;
      last = e.message;
    }
    if (p.reminder || !/metadata|type/i.test(last)) break;
  }
  // Last resort: a draft in Buffer, so nothing is lost.
  const id = await createBufferDraft(p, now);
  return { id, mode: "draft", note: `Buffer wouldn't schedule it (${last.replace(/^Buffer( error)?:\s*/i, "")}), so it was saved as a draft in Buffer.`.slice(0, 300) };
}

/** Removes a post from Buffer (after Undo or Reject). */
export async function deleteBufferPost(id: string): Promise<void> {
  if (!/^[\w-]{6,64}$/.test(id)) return;
  const r = await gql<{ deletePost: { id?: string; message?: string } }>(
    `mutation { deletePost(input: { id: ${str(id)} }) { ... on DeletePostSuccess { id } ... on MutationError { message } } }`
  );
  if (r.deletePost?.message) throw new BufferError(`Buffer: ${r.deletePost.message}`);
}

// Experimental personal-key metrics. Generic "clicks" may include expanding a post,
// so never write them into the outbound link-click field used for ad decisions.
export async function readBufferSnapshot(id: string, channel: string, now: Date) {
  if (!channel || !/^[\w-]{6,64}$/.test(id)) return null;
  const { post } = await gql<{ post: {
    id: string; channelId: string; status: string; sentAt?: string;
    metrics?: { type: string; value: number }[];
  } | null }>(`query { post(input: { id: ${str(id)} }) { id channelId status sentAt metrics { type value } } }`);
  if (!post || post.id !== id || post.channelId !== channel || post.status !== "sent" || !post.sentAt) return null;
  const postedAt = new Date(post.sentAt);
  const age = +now - +postedAt;
  if (!(age >= 86_400_000 && age <= 7 * 86_400_000) || !Array.isArray(post.metrics)) return null;
  const count = (type: string) => {
    const v = post.metrics?.find(m => m.type === type)?.value;
    return v != null && Number.isInteger(v) && v >= 0 && v <= 2147483647 ? v : null;
  };
  const views = count("views");
  if (!views) return null;
  return { postedAt, views, likes: count("reactions"), comments: count("comments"), shares: count("shares") };
}

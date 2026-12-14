// Hand-off to Buffer (buffer.com), the scheduler that actually posts to TikTok and Facebook.
// Uses Buffer's API with a personal API key (free plan: 1 key). Posts are sent as Buffer
// drafts at the planned time, so the person attaches the video or graphic in Buffer and
// nothing goes live without a second look. The key lives only in .env (BUFFER_API_KEY).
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

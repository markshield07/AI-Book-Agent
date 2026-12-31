// Background worker: claims editing jobs from the database and runs them, and (in a second,
// independent loop) writes the social media drafts. Run alongside the web server
// (`npm run dev` starts both). Safe to run several copies.
import { claimJob, runJob } from "../lib/editor/pipeline";
import { collectSocialSnapshots } from "../lib/social/snapshots";
import { claimDraftRun, queueDailyDrafts, runDraftRun } from "../lib/social/generate";
import { db, enableWal } from "../lib/db";

let stopping = false;
let current: string | null = null;
const POLL_MS = Number(process.env.WORKER_POLL_MS || 2000);

async function loop() {
  await enableWal().catch((e) => console.error("[worker] could not enable WAL", e));
  console.log("[worker] started; polling for editing jobs");
  while (!stopping) {
    try {
      const id = await claimJob();
      if (id) {
        console.log(`[worker] running job ${id}`);
        current = id;
        await runJob(id);
        current = null;
        console.log(`[worker] finished job ${id}`);
        continue;
      }
    } catch (err) {
      console.error("[worker] error", err);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

// Social drafts run beside editing jobs so a long book edit never holds up the day's posts.
const DAILY_CHECK_MS = 10 * 60_000;
let currentDesk: string | null = null;
async function socialLoop() {
  let lastDaily = 0;
  while (!stopping) {
    try {
      if (Date.now() - lastDaily > DAILY_CHECK_MS) {
        lastDaily = Date.now();
        await queueDailyDrafts();
      }
      const deskId = await claimDraftRun();
      if (deskId) {
        console.log(`[worker] drafting social posts for desk ${deskId}`);
        currentDesk = deskId;
        await runDraftRun(deskId);
        currentDesk = null;
        continue;
      }
    } catch (err) {
      console.error("[worker] social error", err);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    // Release the current job's lock so the next start resumes it straight away from the
    // last finished chapter, instead of waiting for the lock to go stale.
    stopping = true;
    setTimeout(() => process.exit(0), 5000).unref();
    if (currentDesk)
      db.socialDesk.updateMany({ where: { id: currentDesk }, data: { genLockedAt: null, genStatus: "idle" } }).catch(() => {});
    const id = current;
    if (id)
      db.job
        .updateMany({ where: { id, status: "RUNNING" }, data: { lockedAt: new Date(0) } })
        .catch(() => {})
        .finally(() => process.exit(0));
  });
}

async function metricsLoop() {
  if (process.env.SOCIAL_BUFFER_METRICS !== "1") return;
  while (!stopping) {
    await collectSocialSnapshots().catch(() => console.warn("[social] Metrics collection failed."));
    const next = Date.now() + 6 * 3_600_000;
    while (!stopping && Date.now() < next) await new Promise(r => setTimeout(r, 2000));
  }
}

Promise.all([loop(), socialLoop(), metricsLoop()]).finally(() => db.$disconnect());

// Browser test of the Social Media workspace on a phone-sized screen, against a running app
// (default http://localhost:3100, started with AI_PROVIDER=rules so drafts use offline templates):
// switch workspace -> set up the book, voice and a spoiler zone -> add a style image -> draft a day
// (each idea for TikTok and Facebook) -> approve / reject / edit -> make a graphic -> mark posted
// -> enter numbers -> approve a boost under the cap -> results -> starter week.
import { chromium, devices } from "playwright";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3100";
const OUT = process.env.E2E_OUT || "test-results";
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL || "file:./studio.db" });

function check(cond: unknown, msg: string) {
  if (!cond) throw new Error(`E2E check failed: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

const PNG_1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const img = path.join(OUT, "style.png");
  await fs.writeFile(img, PNG_1x1);
  // Start from a clean desk so the test is repeatable.
  await db.socialDesk.deleteMany({ where: { user: { email: "owner@editorial-studio.local" } } });
  const owner = await db.user.upsert({ where: { email: "owner@editorial-studio.local" }, update: {}, create: { email: "owner@editorial-studio.local", name: "Author", passwordHash: "" } });
  const book = await db.project.findFirst({ where: { userId: owner.id, chapters: { some: {} } }, orderBy: { updatedAt: "desc" } });

  const browser = await chromium.launch();
  const page = await browser.newPage({ ...devices["iPhone 13"] });
  const shot = (n: string) => page.screenshot({ path: path.join(OUT, `social-${n}.png`), fullPage: true });

  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("link", { name: "Social Media" }).first().click();
  await page.waitForURL(/\/social$/);
  check(await page.getByRole("navigation", { name: "Social media tabs" }).isVisible(), "phone gets the bottom tab bar");
  await shot("01-approve-empty");

  await page.getByRole("navigation", { name: "Social media tabs" }).getByRole("link", { name: "Library" }).click();
  await page.waitForURL(/\/social\/library$/);
  check((await page.getByLabel("Brand voice (the most important setting)").inputValue()).startsWith("Proudly pro-Black"), "brand voice starts with the pro-Black default");
  if (book) await page.getByLabel("Manuscript (from the Editor)").selectOption(book.id);
  await page.getByLabel("Book title").fill("Collateral Hearts");
  await page.getByLabel("Author or pen name").fill("Mark");
  await page.getByLabel("Amazon link").fill("https://www.amazon.com/dp/B000000000");
  await page.getByLabel("Spoiler-free pitch").fill("An early-2000s Los Angeles love story about Nia and Tate.");
  const consent = page.getByText("I'm happy for excerpts of the linked book");
  if (await consent.count()) await consent.click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Saved.").waitFor();
  check(true, "book, link and pitch saved");
  await page.getByLabel("Amazon link").fill("https://evil.example/book");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("should be an Amazon link").waitFor();
  check(true, "non-Amazon link refused");
  await page.getByLabel("Amazon link").fill("https://www.amazon.com/dp/B000000000");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Saved.").waitFor();

  await page.getByLabel("What it is").fill("The ending");
  await page.getByLabel("From chapter").fill("99");
  await page.getByLabel("Words a post may never contain (comma separated)").fill("secret twin");
  await page.getByRole("button", { name: "Add spoiler zone" }).click();
  await page.getByText("Spoiler zone added.").waitFor();
  check(await page.getByText("The ending").isVisible(), "spoiler zone listed");
  await page.getByLabel("Add style images").setInputFiles(img);
  await page.locator('img[alt="style.png"]').waitFor();
  check(true, "style image uploaded and shown");
  await page.getByLabel("Upload the manuscript").setInputFiles({
    name: "Collateral Hearts.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Chapter One\n\n\u201cYou don't get to page me at two in the morning and act like nothing happened,\u201d Nia said.\n\nChapter Two\n\nThe block was quiet on Sundays, burned CDs spinning in every other car.\n"),
  });
  await page.getByText(/Uploaded and linked: 2 chapters/).waitFor({ timeout: 30_000 });
  await page.getByText(/2 chapters, \d+ words\. Quotes are checked/).waitFor();
  check(true, "manuscript uploaded from the Social desk and linked");
  await shot("02-library");

  // Draft today's posts (the worker writes them in the background).
  await page.getByRole("navigation", { name: "Social media tabs" }).getByRole("link", { name: "Approve" }).click();
  await page.waitForURL(/\/social$/);
  // Work on tomorrow, so approving never runs into a time that has already passed today.
  const tmr = new Date();
  tmr.setDate(tmr.getDate() + 1);
  const tomorrow = `${tmr.getFullYear()}-${String(tmr.getMonth() + 1).padStart(2, "0")}-${String(tmr.getDate()).padStart(2, "0")}`;
  await page.goto(`${BASE}/social?day=${tomorrow}`);
  const draftBtn = page.getByRole("button", { name: "Draft posts for this day" });
  if (await draftBtn.count()) await draftBtn.click();
  await page.locator("article").first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  const cards = page.locator("article");
  const n = await cards.count();
  check(n >= 2 && n % 2 === 0, `drafts appeared, each idea for TikTok and Facebook (${n} posts)`);
  check(await page.getByText("One idea, drafted for TikTok and Facebook").first().isVisible(), "versions of an idea are grouped");
  await shot("03-drafts");

  // Previews: tap a post to see it as it would look on TikTok (playing) and on Facebook.
  await cards.nth(0).getByRole("button", { name: /Preview the TikTok post/ }).click();
  const ttDialog = page.getByRole("dialog", { name: "TikTok preview" });
  await ttDialog.waitFor();
  const clock = ttDialog.getByText(/original sound · \d+:\d\d \/ \d+:\d\d/);
  const t0 = await clock.textContent();
  await page.waitForTimeout(2200);
  check(t0 !== (await clock.textContent()), "TikTok preview plays (the clock moves)");
  check(await ttDialog.getByText(/Shot \d+ of \d+/).isVisible(), "TikTok preview shows the current shot");
  await shot("03b-tiktok-preview");
  await page.keyboard.press("Escape");
  await ttDialog.waitFor({ state: "detached" });
  await cards.nth(1).getByRole("button", { name: "Preview", exact: true }).click();
  const fbDialog = page.getByRole("dialog", { name: "Facebook preview" });
  await fbDialog.waitFor();
  const fbImg = fbDialog.locator("img").first();
  await fbImg.waitFor();
  check(((await fbImg.getAttribute("src")) ?? "").startsWith("data:image/png"), "Facebook preview shows the graphic");
  check(await fbDialog.getByText("Like", { exact: true }).isVisible(), "Facebook preview looks like a feed post");
  await shot("03c-facebook-preview");
  await fbDialog.getByRole("button", { name: "Close" }).click();
  await fbDialog.waitFor({ state: "detached" });

  // Approve the first TikTok version, reject the next post, edit one.
  const first = cards.nth(0);
  await first.getByRole("button", { name: "Approve" }).click();
  await first.getByText(/^Approved ·/).waitFor();
  check(await first.getByRole("button", { name: "Copy script" }).isVisible(), "approved TikTok post offers Copy script");
  const fb = cards.nth(1);
  await fb.getByRole("button", { name: "Edit" }).click();
  await fb.getByLabel("Caption").fill("Edited caption. Link in the comments. #BlackBookTok");
  await fb.getByRole("button", { name: "Save" }).click();
  await fb.getByText("· edited").waitFor();
  check(true, "edit saved and marked edited");
  await fb.getByRole("button", { name: "Edit" }).click();
  await fb.getByLabel("Caption").fill("This one mentions the secret twin.");
  await fb.getByRole("button", { name: "Save" }).click();
  await fb.getByText("· edited").waitFor();
  await fb.getByRole("button", { name: "Approve" }).click();
  await fb.getByText(/spoiler zone/).waitFor();
  check(true, "approval blocked when an edit adds a spoiler word");
  await fb.getByRole("button", { name: "Reject" }).click();
  await fb.getByText("Rejected").waitFor();
  check(true, "post rejected");
  // Facebook graphic for the next Facebook post.
  const fb2 = cards.nth(3);
  await fb2.getByRole("button", { name: "Make graphic" }).click();
  const dl = fb2.getByRole("link", { name: "Download graphic" });
  await dl.waitFor();
  check(((await dl.getAttribute("href")) ?? "").startsWith("data:image/png"), "graphic rendered as a PNG to download");
  await shot("04-graphic");
  await fb2.getByRole("button", { name: "Approve" }).click();
  await fb2.getByText(/^Approved ·/).waitFor();
  await fb2.getByRole("button", { name: "Mark posted" }).click();
  await fb2.getByText("Posted", { exact: true }).waitFor();
  await fb2.getByRole("button", { name: "Enter numbers" }).click();
  await fb2.getByLabel("Views").fill("400");
  await fb2.getByLabel("Likes").fill("40");
  await fb2.getByLabel("Comments").fill("6");
  await fb2.getByRole("button", { name: "Save numbers" }).click();
  await fb2.getByRole("button", { name: "Update numbers" }).waitFor();
  check(true, "posted and numbers entered");

  // State survives a reload (saved on the server, not the phone).
  await page.reload();
  check((await page.locator("article").nth(0).getByText(/^Approved ·/).count()) === 1, "approval saved on the server");

  // Approved posts wait in the posting queue for their day and time.
  await page.getByRole("navigation", { name: "Social media tabs" }).getByRole("link", { name: "Queue" }).click();
  await page.waitForURL(/\/social\/queue$/);
  check((await page.locator("article").count()) >= 1, "approved post is in the posting queue");
  check(await page.getByRole("heading", { level: 2 }).first().isVisible(), "queue is grouped by day");
  await shot("04b-queue");

  await page.getByRole("navigation", { name: "Social media tabs" }).getByRole("link", { name: "Ads" }).click();
  await page.waitForURL(/\/social\/ads$/);
  await page.getByRole("button", { name: "Approve" }).first().click();
  await page.getByRole("button", { name: /^Approved \$\d/ }).waitFor();
  check(true, "boost approved for a live Facebook post");
  await page.reload();
  check(await page.getByText(/of \$20 approved this week/).isVisible(), "weekly budget meter shown");
  await shot("05-ads");

  await page.getByRole("navigation", { name: "Social media tabs" }).getByRole("link", { name: "Results" }).click();
  await page.waitForURL(/\/social\/results$/);
  await page.getByLabel("KU royalties a day ($)").fill("1.50");
  await page.getByLabel("Sales (total)").fill("0");
  await page.getByRole("button", { name: "Save numbers" }).click();
  await page.getByText("Numbers saved.").waitFor();
  check(await page.getByText("$1.5").first().isVisible(), "baseline numbers saved");
  await shot("06-results");

  // Starter week on an empty future week.
  const nextMonday = new Date();
  nextMonday.setDate(nextMonday.getDate() + ((8 - nextMonday.getDay()) % 7 || 7) + 14);
  const key = `${nextMonday.getFullYear()}-${String(nextMonday.getMonth() + 1).padStart(2, "0")}-${String(nextMonday.getDate()).padStart(2, "0")}`;
  await page.goto(`${BASE}/social?day=${key}`);
  await page.getByRole("button", { name: /Load the starter week/ }).click();
  await page.locator("article").first().waitFor();
  check((await db.socialPost.count({ where: { source: "starter", desk: { userId: owner.id } } })) === 30, "starter week loaded (30 posts)");
  await page.goto(`${BASE}/social?day=${key}`);
  const blank = page.locator("article").filter({ has: page.locator("mark.blank") }).first();
  if (await blank.count()) {
    await blank.getByRole("button", { name: "Approve" }).click();
    await blank.getByText(/Fill in the highlighted blanks first/).waitFor();
    check(true, "a post with blanks can't be approved");
  }

  // Local trailer creation needs no provider keys. Exercise the actual phone-sized browser encoder.
  await page.goto(BASE + "/social/studio");
  await page.getByRole("heading", { name: "Animation Studio" }).waitFor();
  check(await page.getByLabel("Author or pen name",{exact:true}).inputValue()==="Ashlei Moore", "trailer uses the book credit");
  check(await page.getByLabel("payoff",{exact:true}).inputValue()==="Some people are worth the consequences.", "connected payoff");
  check(await page.getByLabel("Astra reasoning").inputValue()==="high","defaults to High");
  await page.getByRole("button",{name:"+ Nia",exact:true}).click();
  await page.getByLabel("Reference portraits").setInputFiles([img,img]);
  await page.getByLabel("Signature details").fill("Silver hoops");
  await page.getByRole("button",{name:"Save character"}).click();
  await page.getByRole("button",{name:"✓ Nia",exact:true}).waitFor();
  await page.reload();
  await page.getByRole("button",{name:"✓ Nia",exact:true}).waitFor();
  check(true,"saved Nia is automatically selected after reopening her story");
  await page.getByLabel("Front cover",{exact:true}).setInputFiles(img);
  await page.getByText("Check the cover and author before posting.").waitFor();
  await page.getByLabel("Choose a photo or video",{exact:true}).setInputFiles(img);
  await page.getByRole("button", {name:/^motion$/i}).click();
  await page.getByLabel(/^hook$/i).fill("What would you risk for love?");
  await page.getByLabel(/^turn$/i).fill("Pick a side.");
  await page.getByRole("button",{name:"Copy full post"}).waitFor();
  await shot("06b-studio");
  const exportBtn = page.getByRole("button",{ name:/^Export (MP4|WebM)$/ });
  await exportBtn.click({timeout:15000});
  const saveLink = page.getByRole("link",{ name:/^Download (MP4|WEBM)$/ });
  await saveLink.waitFor({ timeout: 45000 });
  const [download] = await Promise.all([page.waitForEvent("download"),saveLink.click()]);
  const file = await download.path();
  check(file && (await fs.stat(file)).size > 1000, "teaser downloaded");
  const player = page.getByLabel("Finished video");
  await page.waitForFunction(()=>document.querySelector("video")?.readyState! >= 1);
  check(await player.evaluate(v=>(v as HTMLVideoElement).videoWidth===1080 && (v as HTMLVideoElement).videoHeight===1920), "vertical HD video decodes");
  check(await player.evaluate(v=>{const d=(v as HTMLVideoElement).duration;return d>9&&d<11;}),"finite 10-second movie duration");
  check(await player.evaluate(async v=>{
    const data=await (await fetch((v as HTMLVideoElement).src)).arrayBuffer();
    const ctx=new AudioContext();
    try {
      const decoded=await ctx.decodeAudioData(data);
      return decoded.duration>9 && decoded.getChannelData(0).some(value=>Math.abs(value)>.01);
    } finally { await ctx.close(); }
  }), "download includes audible trailer effects");
  await page.getByRole("button",{name:"Return to editing"}).click();
  await page.getByRole("button",{name:/^character$/i}).click();
  await page.getByText("Use a character clip", {exact:false}).waitFor();
  check(await exportBtn.isDisabled(),"a still alone cannot masquerade as a character performance");
  await page.getByLabel("Choose a photo or video",{exact:true}).setInputFiles({name:download.suggestedFilename(),mimeType:download.suggestedFilename().endsWith(".mp4")?"video/mp4":"video/webm",buffer:await fs.readFile(file!)});
  await page.getByRole("button",{name:"Play cut"}).click({timeout:15000});
  await page.getByRole("button",{name:"Stop",exact:true}).click();
  check(true, "character footage preview works without a provider");

  // Desktop: the switcher returns to the editor untouched.
  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await desk.goto(`${BASE}/social`);
  await desk.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Editor" }).click();
  await desk.waitForURL(/\/dashboard$/);
  check(await desk.getByRole("heading", { name: /Welcome back/ }).isVisible(), "Editor workspace unchanged");
  await desk.goto(`${BASE}/social`);
  await desk.screenshot({ path: path.join(OUT, "social-07-desktop.png") });

  await browser.close();
  await db.$disconnect();
  console.log("Social E2E workflow passed");
}

main().catch(async (e) => {
  console.error(e);
  await db.$disconnect();
  process.exit(1);
});

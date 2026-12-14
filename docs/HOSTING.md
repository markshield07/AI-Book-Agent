# Hosting on Render

Run The Editorial Studio on the internet so it opens from any phone, anywhere, behind a password.

**Cost:** a Starter web service ($7/month) plus a 1 GB disk ($0.25/month). The free plan can't be used: it has no disk, so books and posts would be wiped on every restart. Each Render app is its own service, so this is separate from any other service on your account.

## What's different when hosted
- **Password login.** Set `APP_PASSWORD` and every page and API needs it (sessions last 30 days, "Sign out" in the sidebar). On Render the app refuses to serve anything until `APP_PASSWORD` is set. 10 wrong tries from one address, or 50 overall, lock sign-in for 15 minutes.
- **Data on the disk** at `/var/data` (database, uploads, exports, style images). Render snapshots disks daily.
- **Claude on your subscription.** Render can't open a browser to sign in, so you create a one-year token on your PC with `claude setup-token` and paste it into `CLAUDE_CODE_OAUTH_TOKEN`. No API key, no per-use billing; usage counts against your normal Claude plan limits.
- The home-network rules still apply to everything except the app's own `*.onrender.com` name.

## Steps
1. **Merge to main** (done) and make sure the repo is connected to Render (Render dashboard → Account settings → GitHub → allow the `AI-Book-Agent` repo).
2. **Create the token on your PC.** In Command Prompt: `claude setup-token`. Approve in the browser, then copy the long token it prints (it's shown once).
3. **Pick a password** for you and your wife (long is good: a short sentence works).
4. In Render: **New → Blueprint**, choose the `AI-Book-Agent` repo, branch `main`. Render reads `render.yaml` and shows one web service, `editorial-studio`, with a disk.
5. Fill in the secret values it asks for:
   - `APP_PASSWORD`: the password from step 3
   - `CLAUDE_CODE_OAUTH_TOKEN`: the token from step 2
   - `BUFFER_API_KEY`: leave empty unless you use Buffer
6. Click **Apply**. The first build takes about 5 minutes. When it says **Live**, open the `https://editorial-studio-xxxx.onrender.com` link, sign in, and add it to your phone's home screen (Share → Add to Home Screen).
7. **Move your books (optional).** The hosted app starts empty. Re-upload the manuscript in the Editor there, or keep editing at home and use the hosted one for social.

## Good to know
- **Memory:** Starter has 512 MB. Editing and drafting run one at a time and fit, but if Render shows "out of memory" restarts during a big book edit, the next size up has 2 GB (costs more, so ask first).
- **Updates:** every merge to `main` redeploys automatically (about 5 minutes, the app is briefly unavailable).
- **Token renewal:** the Claude token lasts a year. If drafts start failing with "isn't signed in", run `claude setup-token` again and replace the value in Render → Environment.
- **Never** share the password or the token. Changing `APP_PASSWORD` signs everyone out.

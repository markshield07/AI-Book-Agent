# Creative companion

The companion runs on one trusted computer. Requests start in Studio on any device. Each one uses Codex signed in with ChatGPT to request one illustrated sequence. The companion asks for GPT-6.3 Astra at High or Medium and the built-in image tool. Model and tool access depend on your account. It never switches to API keys or Runway.

## Start

1. Install Node.js 22 or later and Google Chrome. Unzip the project and open the companion folder.
2. On Windows double-click Start-Windows.cmd. On macOS or Linux, run `npm ci` in this folder once, then `npm start` each time.
3. Enter only the trusted HTTPS address of your own Studio. Complete Codex login with your own ChatGPT account on this computer. In the separate Chrome window, sign in to Studio. Only run on a machine and workspace you trust. Anyone who can queue a job on that workspace can consume your plan allowance while this companion runs.
4. Keep that Chrome window visible and the computer awake during rendering. Close the window and stop the terminal to stop processing. To switch accounts, stop the worker and remove its local profile folder `.hearts-companion` under your home directory. This also removes cached generated images and saved Studio sessions.

## Send a request

Open Studio from an active TikTok or Facebook post. Select the story, confirm the cast, direction, effort, main reference and cover. Choose Send to companion. Local files used as the setting or cover are sent as JPEG frames to your Studio queue. Codex receives the story lines, shot direction, style, setting and selected character portraits and notes. The cover is used during local rendering. No manuscript, ChatGPT login or Studio password is included in the art prompt.

The built-in image tool must return one portrait sheet of nine consecutive panels. Studio crops those panels, adds camera movement, typography and optional built-in effects, then assembles a 10-second motion comic. Review for inconsistent faces, panel boundaries, unwanted text and timing. The result is stylized limited animation. It does not synthesize continuous video. Uploaded audio and secondary shots remain local to the manual editor.

A successful upload adds a JPG poster and MP4 to the original draft. Refresh the social page or check Studio. Download them for manual posting. Approving a scheduled Facebook graphic still uses the existing scheduling workflow. It does not publish these attachments automatically. Requests never approve, post, boost or edit captions.

## Recovery and storage

One job per draft. Duplicate claims and uploads after cancellation are rejected. If a computer disconnects while working, clear the job in Studio before retrying. Removing a job deletes its server copy. A retry can use additional plan allowance. If generation fails, confirm Codex model and image access before starting again. A missing, unexpected or ambiguous image fails closed. Only the current thread's new generated image is read. Local Codex sessions and generated art can remain in the dedicated profile folder.

The hosted SQLite database retains the output until removal or draft deletion. Download and remove finished jobs periodically to conserve disk space. A non-empty request requires three short lines and a direction. Video uploads are limited to 20 MB and the poster to 2 MB.

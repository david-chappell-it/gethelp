# gethelp

Get Help page for davidforutah.com.

Edit `gethelp.html` and commit. GitHub Pages republishes it and the Squarespace page pulls the new version on the next load (usually a minute or two).

`squarespace-loader.html` is what sits in the Squarespace code block. You shouldn't need to touch it again.

`ideas-loader.html` is the same loader with `data-type="bill"`, for the /ideas page. It opens the bill idea section on load. Links also work: `/contact#bill` (or `#help`, `#weigh`, `#meet`, `#other`).

## !billidea (Discord)

`worker/index.js` is a Cloudflare Worker (settings in `wrangler.toml`). Typing `!billidea` or `!billidea Better title` in a #constituent-tickets thread copies the ticket to the Bill Ideas sheet, sends the usual bill idea email, tags the ticket Complete and archives it. The sheet work happens in Apps Script (`{action: 'billidea'}`). It needs two Worker secrets: `DISCORD_BOT_TOKEN` and `CMD_SECRET`.

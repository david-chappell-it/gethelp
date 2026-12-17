// !billidea for #constituent-tickets.
//
// Type "!billidea" (or "!billidea Better title") in a ticket thread. Within a minute:
//   - Apps Script copies the ticket into the Bill Ideas sheet and marks it moved
//   - the idea gets a post in #bill-ideas (no contact info, that stays in the sheet)
//   - the ticket gets a reply, its Open/Pending tag becomes Complete, and it's archived
//
// Runs on Cloudflare because Discord blocks bot calls from Apps Script.
// Secrets (Cloudflare > this Worker > Settings > Variables and Secrets):
//   DISCORD_BOT_TOKEN, CMD_SECRET (same as the Apps Script property)
// APPS_SCRIPT_URL and the every-minute cron are in wrangler.toml.
//
// Nothing is stored between runs. Each run looks at ticket threads with a message
// in the last few minutes, and skips a command the bot has already answered.

const GUILD_ID = '1568745412142039202';
const TICKET_FORUM = '1568848883520507914';
const BILL_IDEAS_NAME = 'bill-ideas'; // forum the idea gets posted in
const STATUS = {
  open: '1574600862028931182',
  pending: '1574600935588499536',
  complete: '1574600977544118484'
};
const COLOR = 0x59841b;
const API = 'https://discord.com/api/v10';
const COMMAND = /^[!/]billidea\b\s*(.*)$/is;

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env));
  },
  async fetch() {
    return new Response('ok');
  }
};

const LOOKBACK_MS = 5 * 60 * 1000;

async function run(env) {
  const cutoff = snowflakeAt(Date.now() - LOOKBACK_MS);
  const active = await discord(env, 'GET', `/guilds/${GUILD_ID}/threads/active`);
  if (!active) return;

  const recent = active.threads.filter(t =>
    t.parent_id === TICKET_FORUM && t.last_message_id && newer(t.last_message_id, cutoff));

  for (const t of recent) {
    const msgs = (await discord(env, 'GET', `/channels/${t.id}/messages?limit=20`)) || [];
    // newest first: stop at the bot's last word, act on a command typed after it
    for (const m of msgs) {
      if (m.author?.bot) break;
      if (!newer(m.id, cutoff)) break;
      const hit = COMMAND.exec((m.content || '').trim());
      if (hit) {
        await moveToBillIdea(env, t, hit[1].trim(), m.author);
        break;
      }
    }
  }
}

async function moveToBillIdea(env, thread, title, who) {
  const ticketId = (thread.name.match(/^T-\d+/) || [])[0];
  if (!ticketId) return say(env, thread.id, "Can't find a ticket number in this thread's title.");

  let res;
  try {
    const r = await fetch(env.APPS_SCRIPT_URL, {
      method: 'POST',
      headers: {'Content-Type': 'text/plain'},
      body: JSON.stringify({
        action: 'billidea',
        secret: env.CMD_SECRET,
        ticketId,
        title,
        by: who?.global_name || who?.username || ''
      })
    });
    res = await r.json();
  } catch (err) {
    console.error(err);
    return say(env, thread.id, "Couldn't reach the sheet. Try `!billidea` again in a minute.");
  }
  if (res.already) return; // another run got it first
  if (!res.ok) return say(env, thread.id, res.error || 'Something went wrong.');
  if (!res.billId) {
    // an older Apps Script version treats this as a new help ticket
    return say(env, thread.id, "The sheet didn't answer like it should. Deploy the newest Apps Script version, then try again.");
  }

  const channels = (await discord(env, 'GET', `/guilds/${GUILD_ID}/channels`)) || [];
  const forum = channels.find(c => c.type === 15 && c.name === BILL_IDEAS_NAME);
  let post = null;
  if (forum) {
    post = await discord(env, 'POST', `/channels/${forum.id}/threads`, {
      name: `${res.billId} · ${res.idea}`.slice(0, 100),
      message: {
        allowed_mentions: {parse: []},
        embeds: [{
          title: res.idea.slice(0, 256),
          description: (res.details || 'None given').slice(0, 4000),
          color: COLOR,
          fields: [
            {name: 'From', value: `${ticketId} (<#${thread.id}>)`, inline: true},
            {name: 'District', value: res.district || 'Unknown', inline: true},
            {name: 'Topics', value: res.topics || 'None', inline: true}
          ],
          footer: {text: 'Contact info is in the Bill Ideas sheet'}
        }]
      }
    });
  }

  await say(env, thread.id, `Moved to Bill Ideas as **${res.billId}**` +
    (post?.id ? `: <#${post.id}>` : '') + '. Closing this ticket.');

  const tags = (thread.applied_tags || [])
    .filter(x => x !== STATUS.open && x !== STATUS.pending && x !== STATUS.complete)
    .concat(STATUS.complete)
    .slice(-5);
  await discord(env, 'PATCH', `/channels/${thread.id}`, {applied_tags: tags, archived: true});
}

function say(env, channelId, content) {
  return discord(env, 'POST', `/channels/${channelId}/messages`, {content, allowed_mentions: {parse: []}});
}

async function discord(env, method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
      'User-Agent': 'DiscordBot (https://davidforutah.com, 1.0)',
      ...(body ? {'Content-Type': 'application/json'} : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) {
    console.error(`Discord ${method} ${path} ${r.status}: ${await r.text()}`);
    return null;
  }
  return r.status === 204 ? {} : r.json();
}

function newer(a, b) {
  return BigInt(a) > BigInt(b);
}

function snowflakeAt(ms) {
  return String((BigInt(ms) - 1420070400000n) << 22n);
}

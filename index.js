require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
} = require('discord.js');

// ---------- الإعدادات ----------
const TOKEN = process.env.DISCORD_TOKEN;
const OWNER_ID = process.env.OWNER_ID;
const PREFIX = process.env.PREFIX || '!';
const DATA_FILE = path.join(__dirname, 'data.json');

if (!TOKEN) {
  console.error('DISCORD_TOKEN غير موجود في ملف .env');
  process.exit(1);
}

const LANGS = {
  ar: require('./lang/ar.json'),
  en: require('./lang/en.json'),
};

const LANG_ALIASES = {
  ar: 'ar',
  عربي: 'ar',
  عربى: 'ar',
  en: 'en',
  english: 'en',
  انجليزي: 'en',
  إنجليزي: 'en',
};

// ---------- تخزين البيانات ----------
function loadData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return { guilds: {} };
  }
}

let data = loadData();

function saveData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function guildCfg(guildId) {
  if (!data.guilds[guildId]) {
    data.guilds[guildId] = {
      lang: 'ar',
      ticketCategory: null,
      suggestions: null,
      tickets: {}, // userId -> channelId
    };
  }
  return data.guilds[guildId];
}

// ---------- الترجمة ----------
function t(guildId, key, vars = {}) {
  const lang = (guildId && data.guilds[guildId]?.lang) || 'ar';
  let text = LANGS[lang][key] ?? LANGS.ar[key] ?? key;
  const all = { prefix: PREFIX, ...vars };
  for (const [k, v] of Object.entries(all)) {
    text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}

// ---------- العميل ----------
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

// ---------- مساعدات ----------
const isOwner = (userId) => OWNER_ID && userId === OWNER_ID;
const hasPerm = (message, perm) => message.member?.permissions.has(perm) ?? false;

function isTicketChannel(guildId, channelId) {
  return Object.values(guildCfg(guildId).tickets).includes(channelId);
}

async function deleteTicket(channel) {
  const cfg = guildCfg(channel.guild.id);
  for (const [userId, chId] of Object.entries(cfg.tickets)) {
    if (chId === channel.id) delete cfg.tickets[userId];
  }
  saveData();
  await channel.delete().catch(() => {});
}

// ---------- الأوامر ----------
async function cmdHelp(message, args, gid) {
  const lines = COMMANDS.map((c) => `• \`${PREFIX}${c.name}\` — ${t(gid, 'desc.' + c.id)}`);
  const embed = new EmbedBuilder()
    .setTitle(t(gid, 'helpTitle'))
    .setDescription(lines.join('\n'))
    .setColor(0x5865f2);
  return message.reply({ embeds: [embed] });
}

async function cmdTicket(message, args, gid) {
  const guild = message.guild;
  const cfg = guildCfg(gid);

  const old = cfg.tickets[message.author.id];
  if (old && guild.channels.cache.has(old)) {
    return message.reply(t(gid, 'ticketExists', { channel: `<#${old}>` }));
  }

  const channel = await guild.channels.create({
    name: `ticket-${message.author.id.slice(-6)}`,
    type: ChannelType.GuildText,
    parent: cfg.ticketCategory || null,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: message.author.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
        ],
      },
      {
        id: client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
    ],
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket_close')
      .setLabel(t(gid, 'btnClose'))
      .setStyle(ButtonStyle.Danger)
  );

  await channel.send({
    content: t(gid, 'ticketWelcome', { user: `<@${message.author.id}>` }),
    components: [row],
  });

  cfg.tickets[message.author.id] = channel.id;
  saveData();
  return message.reply(t(gid, 'ticketOpened', { channel: `<#${channel.id}>` }));
}

async function cmdClose(message, args, gid) {
  if (!isTicketChannel(gid, message.channel.id)) {
    return message.reply(t(gid, 'notTicket'));
  }
  await message.reply(t(gid, 'ticketClosing'));
  setTimeout(() => deleteTicket(message.channel), 3000);
}

async function cmdAdd(message, args, gid) {
  if (!isTicketChannel(gid, message.channel.id)) {
    return message.reply(t(gid, 'notTicket'));
  }
  const user = message.mentions.users.first();
  if (!user) return message.reply(t(gid, 'mentionUser'));

  await message.channel.permissionOverwrites.edit(user.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
  });
  return message.reply(t(gid, 'memberAdded', { user: `<@${user.id}>` }));
}

async function cmdRemove(message, args, gid) {
  if (!isTicketChannel(gid, message.channel.id)) {
    return message.reply(t(gid, 'notTicket'));
  }
  const user = message.mentions.users.first();
  if (!user) return message.reply(t(gid, 'mentionUser'));

  await message.channel.permissionOverwrites.delete(user.id);
  return message.reply(t(gid, 'memberRemoved', { user: `<@${user.id}>` }));
}

async function cmdSuggest(message, args, gid) {
  const text = args.join(' ').trim();
  if (!text) return message.reply(t(gid, 'suggestNoText'));

  const target = (gid && guildCfg(gid).suggestions) || { mode: 'dm' };

  const embed = new EmbedBuilder()
    .setTitle(t(gid, 'suggestTitle'))
    .setDescription(text)
    .addFields(
      {
        name: t(gid, 'suggestFrom'),
        value: `${message.author.tag} (<@${message.author.id}>)`,
        inline: true,
      },
      { name: t(gid, 'suggestServer'), value: message.guild?.name ?? '—', inline: true }
    )
    .setColor(0xfaa61a)
    .setTimestamp();

  let sent = false;
  if (target.mode === 'channel') {
    const ch = await client.channels.fetch(target.channelId).catch(() => null);
    if (ch?.isTextBased()) {
      await ch.send({ embeds: [embed] });
      sent = true;
    }
  }
  if (!sent) {
    const owner = await client.users.fetch(OWNER_ID);
    await owner.send({ embeds: [embed] });
  }

  return message.reply(t(gid, 'suggestSent'));
}

async function cmdSetSuggest(message, args, gid) {
  const cfg = guildCfg(gid);
  const channel = message.mentions.channels.first();

  if (args[0] === 'خاص' || args[0] === 'dm') {
    cfg.suggestions = { mode: 'dm' };
  } else if (channel) {
    cfg.suggestions = { mode: 'channel', channelId: channel.id };
  } else {
    return message.reply(t(gid, 'suggestSetUsage'));
  }

  saveData();
  const target =
    cfg.suggestions.mode === 'dm'
      ? t(gid, 'suggestDmTarget')
      : `<#${cfg.suggestions.channelId}>`;
  return message.reply(t(gid, 'suggestSetDone', { target }));
}

async function cmdSetCategory(message, args, gid) {
  const parent = message.channel.parentId;
  if (!parent) return message.reply(t(gid, 'categoryUsage'));

  guildCfg(gid).ticketCategory = parent;
  saveData();
  return message.reply(t(gid, 'categorySet'));
}

async function cmdLang(message, args, gid) {
  const code = LANG_ALIASES[args[0]?.toLowerCase()];
  if (!code) return message.reply(t(gid, 'langUsage'));

  guildCfg(gid).lang = code;
  saveData();
  return message.reply(t(gid, 'langSet', { lang: LANGS[code].langName }));
}

async function cmdServer(message, args, gid) {
  const g = message.guild;
  const embed = new EmbedBuilder()
    .setTitle(g.name)
    .setThumbnail(g.iconURL())
    .addFields(
      { name: t(gid, 'infoMembers'), value: String(g.memberCount), inline: true },
      { name: t(gid, 'infoChannels'), value: String(g.channels.cache.size), inline: true },
      { name: t(gid, 'infoRoles'), value: String(g.roles.cache.size), inline: true },
      {
        name: t(gid, 'infoCreated'),
        value: `<t:${Math.floor(g.createdTimestamp / 1000)}:D>`,
        inline: true,
      }
    )
    .setColor(0x57f287);
  return message.reply({ embeds: [embed] });
}

async function cmdUser(message, args, gid) {
  const user = message.mentions.users.first() ?? message.author;
  const member = await message.guild.members.fetch(user.id).catch(() => null);

  const embed = new EmbedBuilder()
    .setTitle(t(gid, 'userTitle', { tag: user.tag }))
    .setThumbnail(user.displayAvatarURL())
    .addFields(
      { name: t(gid, 'infoId'), value: user.id, inline: true },
      {
        name: t(gid, 'infoCreated'),
        value: `<t:${Math.floor(user.createdTimestamp / 1000)}:D>`,
        inline: true,
      },
      {
        name: t(gid, 'infoJoined'),
        value: member?.joinedTimestamp
          ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:D>`
          : '—',
        inline: true,
      }
    )
    .setColor(0x5865f2);
  return message.reply({ embeds: [embed] });
}

async function cmdClear(message, args, gid) {
  const count = parseInt(args[0], 10);
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    return message.reply(t(gid, 'clearUsage'));
  }

  const deleted = await message.channel.bulkDelete(count + 1, true);
  const note = await message.channel.send(
    t(gid, 'clearDone', { count: Math.max(deleted.size - 1, 0) })
  );
  setTimeout(() => note.delete().catch(() => {}), 4000);
}

async function cmdPing(message, args, gid) {
  const sent = await message.reply(t(gid, 'pingWait'));
  const roundTrip = sent.createdTimestamp - message.createdTimestamp;
  return sent.edit(t(gid, 'pingResult', { ms: roundTrip, ws: client.ws.ping }));
}

// ---------- جدول الأوامر ----------
// access: owner | admin (ManageGuild) | manageMessages
const COMMANDS = [
  { name: 'مساعدة', id: 'help', run: cmdHelp },
  { name: 'تذكرة', aliases: ['تكت'], id: 'ticket', guildOnly: true, run: cmdTicket },
  { name: 'اغلاق', aliases: ['إغلاق'], id: 'close', guildOnly: true, run: cmdClose },
  { name: 'اضافة', aliases: ['إضافة'], id: 'add', guildOnly: true, run: cmdAdd },
  { name: 'ازالة', aliases: ['إزالة'], id: 'remove', guildOnly: true, run: cmdRemove },
  { name: 'اقتراح', id: 'suggest', run: cmdSuggest },
  {
    name: 'تعيين_الاقتراحات',
    id: 'setsuggest',
    guildOnly: true,
    access: 'owner',
    run: cmdSetSuggest,
  },
  {
    name: 'تعيين_التذاكر',
    id: 'setcategory',
    guildOnly: true,
    access: 'admin',
    run: cmdSetCategory,
  },
  { name: 'لغة', id: 'lang', guildOnly: true, run: cmdLang },
  { name: 'سيرفر', id: 'server', guildOnly: true, run: cmdServer },
  { name: 'عضو', id: 'user', guildOnly: true, run: cmdUser },
  { name: 'مسح', id: 'clear', guildOnly: true, access: 'manageMessages', run: cmdClear },
  { name: 'بنق', id: 'ping', run: cmdPing },
];

const byName = new Map();
for (const c of COMMANDS) {
  byName.set(c.name, c);
  for (const a of c.aliases ?? []) byName.set(a, c);
}

// ---------- معالجة الرسائل ----------
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.content.startsWith(PREFIX)) return;

  const [rawName, ...args] = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const cmd = byName.get(rawName);
  if (!cmd) return;

  const gid = message.guild?.id ?? null;

  try {
    if (cmd.guildOnly && !message.guild) {
      return message.reply(t(gid, 'guildOnly'));
    }
    if (cmd.access === 'owner' && !isOwner(message.author.id)) {
      return message.reply(t(gid, 'ownerOnly'));
    }
    if (cmd.access === 'admin' && !hasPerm(message, PermissionFlagsBits.ManageGuild)) {
      return message.reply(t(gid, 'noPerm'));
    }
    if (cmd.access === 'manageMessages' && !hasPerm(message, PermissionFlagsBits.ManageMessages)) {
      return message.reply(t(gid, 'noPerm'));
    }

    await cmd.run(message, args, gid);
  } catch (err) {
    console.error(`[${cmd.id}]`, err);
    message.reply(t(gid, 'error')).catch(() => {});
  }
});

// ---------- زر إغلاق التذكرة ----------
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton() || interaction.customId !== 'ticket_close') return;

  const gid = interaction.guild?.id ?? null;
  if (!gid || !isTicketChannel(gid, interaction.channelId)) {
    return interaction.reply({ content: t(gid, 'notTicket'), ephemeral: true });
  }

  await interaction.reply(t(gid, 'ticketClosing'));
  setTimeout(() => deleteTicket(interaction.channel), 3000);
});

// ---------- التشغيل ----------
client.once(Events.ClientReady, (c) => {
  console.log(`✅ البوت شغال: ${c.user.tag}`);
  if (!OWNER_ID) {
    console.warn('⚠️ OWNER_ID غير مضبوط: الاقتراحات وأوامر المالك ما راح تشتغل');
  }
});

client.login(TOKEN);

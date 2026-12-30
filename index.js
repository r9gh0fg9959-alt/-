
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits
} = require("discord.js");

const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  StreamType,
  entersState
} = require("@discordjs/voice");

const ffmpegPath = require("ffmpeg-static");

// جعل مكتبة الصوت تستخدم FFmpeg المرفق مع المشروع
if (ffmpegPath) {
  process.env.FFMPEG_PATH = ffmpegPath;
}

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error("❌ تأكد من إضافة DISCORD_TOKEN و CLIENT_ID و GUILD_ID");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const API = "https://mp3quran.net/api/v3";

const sessions = new Map();
const selectedReciters = new Map();
const reciterCache = new Map();
const tasbeehCounts = new Map();
const istighfarCounts = new Map();

const surahs = [
  "الفاتحة", "البقرة", "آل عمران", "النساء", "المائدة",
  "الأنعام", "الأعراف", "الأنفال", "التوبة", "يونس",
  "هود", "يوسف", "الرعد", "إبراهيم", "الحجر",
  "النحل", "الإسراء", "الكهف", "مريم", "طه",
  "الأنبياء", "الحج", "المؤمنون", "النور", "الفرقان",
  "الشعراء", "النمل", "القصص", "العنكبوت", "الروم",
  "لقمان", "السجدة", "الأحزاب", "سبأ", "فاطر",
  "يس", "الصافات", "ص", "الزمر", "غافر",
  "فصلت", "الشورى", "الزخرف", "الدخان", "الجاثية",
  "الأحقاف", "محمد", "الفتح", "الحجرات", "ق",
  "الذاريات", "الطور", "النجم", "القمر", "الرحمن",
  "الواقعة", "الحديد", "المجادلة", "الحشر", "الممتحنة",
  "الصف", "الجمعة", "المنافقون", "التغابن", "الطلاق",
  "التحريم", "الملك", "القلم", "الحاقة", "المعارج",
  "نوح", "الجن", "المزمل", "المدثر", "القيامة",
  "الإنسان", "المرسلات", "النبأ", "النازعات", "عبس",
  "التكوير", "الانفطار", "المطففين", "الانشقاق", "البروج",
  "الطارق", "الأعلى", "الغاشية", "الفجر", "البلد",
  "الشمس", "الليل", "الضحى", "الشرح", "التين",
  "العلق", "القدر", "البينة", "الزلزلة", "العاديات",
  "القارعة", "التكاثر", "العصر", "الهمزة", "الفيل",
  "قريش", "الماعون", "الكوثر", "الكافرون", "النصر",
  "المسد", "الإخلاص", "الفلق", "الناس"
];

const duas = [
  "اللهم إنك عفو تحب العفو فاعفُ عني.",
  "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار.",
  "اللهم اغفر لي ولوالدي وللمؤمنين والمؤمنات.",
  "يا مقلب القلوب ثبت قلبي على دينك.",
  "اللهم إني أسألك الهدى والتقى والعفاف والغنى.",
  "رب اشرح لي صدري ويسر لي أمري.",
  "اللهم اجعل القرآن ربيع قلبي ونور صدري."
];

const azkar = {
  morning: [
    "أصبحنا وأصبح الملك لله، والحمد لله.",
    "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور.",
    "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً.",
    "سبحان الله وبحمده (100 مرة).",
    "أستغفر الله وأتوب إليه."
  ],
  evening: [
    "أمسينا وأمسى الملك لله، والحمد لله.",
    "اللهم بك أمسينا وبك أصبحنا وبك نحيا وبك نموت وإليك المصير.",
    "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً.",
    "سبحان الله وبحمده (100 مرة).",
    "أستغفر الله وأتوب إليه."
  ],
  sleep: [
    "باسمك اللهم أموت وأحيا.",
    "اللهم قني عذابك يوم تبعث عبادك.",
    "سبحان الله 33 مرة، والحمد لله 33 مرة، والله أكبر 34 مرة."
  ],
  prayer: [
    "أستغفر الله (ثلاثاً).",
    "اللهم أنت السلام ومنك السلام تباركت يا ذا الجلال والإكرام.",
    "سبحان الله 33 مرة، والحمد لله 33 مرة، والله أكبر 33 مرة."
  ]
};

const azkarNames = {
  morning: "أذكار الصباح",
  evening: "أذكار المساء",
  sleep: "أذكار النوم",
  prayer: "أذكار بعد الصلاة"
};

function getAzkarEmbed(type) {
  const list = azkar[type];

  if (!list) return null;

  return new EmbedBuilder()
    .setColor(0xDCC174)
    .setTitle(`🌙 ${azkarNames[type]}`)
    .setDescription(list.map((item, i) => `**${i + 1}.** ${item}`).join("\n\n"))
    .setFooter({ text: "J2B | القرآن والأذكار" });
}

async function getReciters() {
  const response = await fetch(`${API}/reciters?language=ar`);

  if (!response.ok) {
    throw new Error(`تعذر جلب القراء: HTTP ${response.status}`);
  }

  const data = await response.json();
  const reciters = [];

  for (const reciter of data.reciters || []) {
    for (const moshaf of reciter.moshaf || []) {
      if (!moshaf.server) continue;

      const available = String(
        moshaf.surah_list || moshaf.surahList || ""
      )
        .split(",")
        .map(Number)
        .filter(n => n >= 1 && n <= 114);

      reciters.push({
        id: String(moshaf.id),
        name: `${reciter.name} - ${moshaf.name || "رواية"}`,
        server: moshaf.server,
        surahList: available
      });
    }
  }

  if (!reciters.length) {
    throw new Error("لم يتم العثور على قراء في مصدر التلاوات.");
  }

  return reciters;
}

async function getCachedReciters() {
  const now = Date.now();

  if (
    reciterCache.has("list") &&
    now - reciterCache.get("time") < 10 * 60 * 1000
  ) {
    return reciterCache.get("list");
  }

  const list = await getReciters();

  reciterCache.set("list", list);
  reciterCache.set("time", now);

  return list;
}

function getSession(guildId) {
  return sessions.get(guildId);
}

async function joinUserVoice(interaction) {
  const channel = interaction.member.voice?.channel;

  if (!channel) {
    throw new Error("ادخل روم صوتي أولاً.");
  }

  if (!channel.joinable || !channel.speakable) {
    throw new Error("لا أملك صلاحية الدخول أو التحدث في هذا الروم.");
  }

  const old = getSession(interaction.guildId);

  if (old) {
    try {
      old.player.stop(true);
      old.connection.destroy();
    } catch {}
    sessions.delete(interaction.guildId);
  }

  const player = createAudioPlayer();

  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: interaction.guildId,
    adapterCreator: interaction.guild.voiceAdapterCreator,
    selfDeaf: true
  });

  connection.subscribe(player);

  const session = {
    connection,
    player,
    channelId: channel.id
  };

  sessions.set(interaction.guildId, session);

  player.on("error", error => {
    console.error("خطأ مشغل الصوت:", error);
  });

  player.on("stateChange", (oldState, newState) => {
    console.log(
      `حالة الصوت: ${oldState.status} => ${newState.status}`
    );
  });

  connection.on("stateChange", (oldState, newState) => {
    console.log(
      `حالة الاتصال: ${oldState.status} => ${newState.status}`
    );
  });

  connection.on("error", error => {
    console.error("خطأ الاتصال الصوتي:", error);
  });

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch (error) {
    connection.destroy();
    sessions.delete(interaction.guildId);
    throw new Error("لم أستطع الاتصال بالروم الصوتي. تأكد من صلاحياتي.");
  }

  return session;
}

async function playSurah(guildId, number) {
  const session = getSession(guildId);
  const reciter = selectedReciters.get(guildId);

  if (!session) {
    throw new Error("استخدم أمر /دخول أولاً.");
  }

  if (!reciter) {
    throw new Error("اختر قارئاً باستخدام أمر /قارئ أولاً.");
  }

  if (!Number.isInteger(number) || number < 1 || number > 114) {
    throw new Error("رقم السورة يجب أن يكون من 1 إلى 114.");
  }

  if (
    reciter.surahList.length &&
    !reciter.surahList.includes(number)
  ) {
    throw new Error("هذه السورة غير متوفرة لدى القارئ المختار.");
  }

  const base = reciter.server.endsWith("/")
    ? reciter.server
    : `${reciter.server}/`;

  const url = `${base}${String(number).padStart(3, "0")}.mp3`;

  console.log("رابط التلاوة:", url);

  session.player.stop(true);

  const resource = createAudioResource(url, {
    inputType: StreamType.Arbitrary
  });

  session.player.play(resource);

  try {
    await entersState(session.player, AudioPlayerStatus.Playing, 20_000);
  } catch (error) {
    console.error("تعذر بدء التلاوة:", error);
    throw new Error(
      "لم يبدأ الصوت. راجع سجل الاستضافة وتأكد من توفر رابط التلاوة."
    );
  }

  return surahs[number - 1];
}

function panelEmbed() {
  return new EmbedBuilder()
    .setColor(0xDCC174)
    .setTitle("📖 J2B | القرآن والأذكار")
    .setDescription(
      [
        "مرحباً بك في لوحة التحكم الإسلامية.",
        "",
        "🎙️ اختر قارئاً ثم اختر سورة.",
        "▶️ شغّل التلاوة داخل الروم الصوتي.",
        "⏸️ أوقف أو استكمل التلاوة.",
        "🚪 يمكنك الخروج من الروم متى أردت."
      ].join("\n")
    )
    .setFooter({ text: "J2B | جعلنا الله وإياكم من أهل القرآن" });
}

async function sendPanel(interaction) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("j2b_join")
      .setLabel("دخول الروم")
      .setEmoji("🎙️")
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId("j2b_pause")
      .setLabel("إيقاف مؤقت")
      .setEmoji("⏸️")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("j2b_resume")
      .setLabel("استكمال")
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("j2b_stop")
      .setLabel("إنهاء")
      .setEmoji("⏹️")
      .setStyle(ButtonStyle.Danger)
  );

  await interaction.reply({
    embeds: [panelEmbed()],
    components: [row],
    ephemeral: true
  });
}

async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName("لوحة")
      .setDescription("عرض لوحة التحكم"),

    new SlashCommandBuilder()
      .setName("دعاء")
      .setDescription("عرض دعاء"),

    new SlashCommandBuilder()
      .setName("اذكار")
      .setDescription("عرض الأذكار")
      .addStringOption(option =>
        option
          .setName("النوع")
          .setDescription("اختر نوع الأذكار")
          .setRequired(true)
          .addChoices(
            { name: "أذكار الصباح", value: "morning" },
            { name: "أذكار المساء", value: "evening" },
            { name: "أذكار النوم", value: "sleep" },
            { name: "أذكار بعد الصلاة", value: "prayer" }
          )
      ),

    new SlashCommandBuilder()
      .setName("دخول")
      .setDescription("دخول الروم الصوتي"),

    new SlashCommandBuilder()
      .setName("خروج")
      .setDescription("الخروج من الروم الصوتي"),

    new SlashCommandBuilder()
      .setName("قارئ")
      .setDescription("اختيار قارئ القرآن"),

    new SlashCommandBuilder()
      .setName("سورة")
      .setDescription("تشغيل سورة")
      .addIntegerOption(option =>
        option
          .setName("الرقم")
          .setDescription("رقم السورة من 1 إلى 114")
          .setRequired(true)
          .setMinValue(1)
          .setMaxValue(114)
      ),

    new SlashCommandBuilder()
      .setName("إيقاف")
      .setDescription("إيقاف التلاوة مؤقتاً"),

    new SlashCommandBuilder()
      .setName("استكمال")
      .setDescription("استكمال التلاوة"),

    new SlashCommandBuilder()
      .setName("إنهاء")
      .setDescription("إنهاء التلاوة"),

    new SlashCommandBuilder()
      .setName("تسبيح")
      .setDescription("عداد التسبيح"),

    new SlashCommandBuilder()
      .setName("استغفار")
      .setDescription("عداد الاستغفار")
  ].map(command => command.toJSON());

  const rest = new REST({ version: "10" }).setToken(TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
    { body: commands }
  );

  console.log("✅ تم تسجيل الأوامر العربية.");
}

client.once("ready", async () => {
  console.log(`✅ البوت يعمل باسم ${client.user.tag}`);

  try {
    await registerCommands();
  } catch (error) {
    console.error("خطأ تسجيل الأوامر:", error);
  }
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isButton()) {
      const id = interaction.customId;

      if (id === "j2b_join") {
        await interaction.deferReply({ ephemeral: true });
        await joinUserVoice(interaction);
        return interaction.editReply("✅ دخلت الروم الصوتي.");
      }

      const session = getSession(interaction.guildId);

      if (id === "j2b_pause") {
        if (!session) {
          return interaction.reply({
            content: "❌ البوت غير موجود في روم صوتي.",
            ephemeral: true
          });
        }

        session.player.pause();
        return interaction.reply({
          content: "⏸️ تم إيقاف التلاوة مؤقتاً.",
          ephemeral: true
        });
      }

      if (id === "j2b_resume") {
        if (!session) {
          return interaction.reply({
            content: "❌ البوت غير موجود في روم صوتي.",
            ephemeral: true
          });
        }

        session.player.unpause();
        return interaction.reply({
          content: "▶️ تم استكمال التلاوة.",
          ephemeral: true
        });
      }

      if (id === "j2b_stop") {
        if (!session) {
          return interaction.reply({
            content: "❌ لا توجد جلسة صوتية.",
            ephemeral: true
          });
        }

        session.player.stop(true);
        return interaction.reply({
          content: "⏹️ تم إنهاء التلاوة.",
          ephemeral: true
        });
      }
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === "j2b_reciter_select") {
        const list = await getCachedReciters();
        const selected = list.find(r => r.id === interaction.values[0]);

        if (!selected) {
          return interaction.reply({
            content: "تعذر العثور على القارئ.",
            ephemeral: true
          });
        }

        selectedReciters.set(interaction.guildId, selected);

        return interaction.update({
          content: `✅ تم اختيار القارئ: **${selected.name}**`,
          components: [],
          embeds: []
        });
      }
    }

    if (!interaction.isChatInputCommand()) return;

    const command = interaction.commandName;

    if (command === "لوحة") {
      return sendPanel(interaction);
    }

    if (command === "دعاء") {
      const dua = duas[Math.floor(Math.random() * duas.length)];

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xDCC174)
            .setTitle("🤲 دعاء")
            .setDescription(dua)
            .setFooter({ text: "J2B | القرآن والأذكار" })
        ]
      });
    }

    if (command === "اذكار") {
      const type = interaction.options.getString("النوع");
      const embed = getAzkarEmbed(type);

      if (!embed) {
        return interaction.reply({
          content: "نوع الأذكار غير معروف.",
          ephemeral: true
        });
      }

      return interaction.reply({ embeds: [embed] });
    }

    if (command === "دخول") {
      await interaction.deferReply({ ephemeral: true });
      await joinUserVoice(interaction);
      return interaction.editReply("✅ دخلت الروم الصوتي بنجاح.");
    }

    if (command === "خروج") {
      const session = getSession(interaction.guildId);

      if (!session) {
        return interaction.reply({
          content: "❌ البوت ليس في روم صوتي.",
          ephemeral: true
        });
      }

      session.player.stop(true);
      session.connection.destroy();
      sessions.delete(interaction.guildId);

      return interaction.reply("🚪 خرجت من الروم الصوتي.");
    }

    if (command === "قارئ") {
      await interaction.deferReply({ ephemeral: true });

      const list = await getCachedReciters();

      const options = list.slice(0, 25).map(reciter => ({
        label: reciter.name.slice(0, 100),
        value: reciter.id
      }));

      const menu = new StringSelectMenuBuilder()
        .setCustomId("j2b_reciter_select")
        .setPlaceholder("اختر القارئ")
        .addOptions(options);

      const row = new ActionRowBuilder().addComponents(menu);

      return interaction.editReply({
        content: "🎙️ اختر القارئ من القائمة:",
        components: [row]
      });
    }

    if (command === "سورة") {
      await interaction.deferReply();

      const number = interaction.options.getInteger("الرقم");
      const name = await playSurah(interaction.guildId, number);

      return interaction.editReply(`▶️ بدأ تشغيل سورة **${name}**.`);
    }

    if (command === "إيقاف") {
      const session = getSession(interaction.guildId);

      if (!session) {
        return interaction.reply({
          content: "❌ البوت غير موجود في روم صوتي.",
          ephemeral: true
        });
      }

      session.player.pause();

      return interaction.reply("⏸️ تم إيقاف التلاوة مؤقتاً.");
    }

    if (command === "استكمال") {
      const session = getSession(interaction.guildId);

      if (!session) {
        return interaction.reply({
          content: "❌ البوت غير موجود في روم صوتي.",
          ephemeral: true
        });
      }

      session.player.unpause();

      return interaction.reply("▶️ تم استكمال التلاوة.");
    }

    if (command === "إنهاء") {
      const session = getSession(interaction.guildId);

      if (!session) {
        return interaction.reply({
          content: "❌ لا توجد جلسة صوتية.",
          ephemeral: true
        });
      }

      session.player.stop(true);

      return interaction.reply("⏹️ تم إنهاء التلاوة.");
    }

    if (command === "تسبيح") {
      const key = `${interaction.guildId}:${interaction.user.id}`;
      const count = (tasbeehCounts.get(key) || 0) + 1;

      tasbeehCounts.set(key, count);

      return interaction.reply({
        content: `📿 سبحان الله وبحمده\nعدد تسبيحاتك: **${count}**`,
        ephemeral: true
      });
    }

    if (command === "استغفار") {
      const key = `${interaction.guildId}:${interaction.user.id}`;
      const count = (istighfarCounts.get(key) || 0) + 1;

      istighfarCounts.set(key, count);

      return interaction.reply({
        content: `🤲 أستغفر الله وأتوب إليه\nعدد استغفاراتك: **${count}**`,
        ephemeral: true
      });
    }

  } catch (error) {
    console.error("خطأ في الأمر:", error);

    const message = error.message || "حدث خطأ غير معروف.";

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(`❌ ${message}`).catch(() => {});
    } else {
      await interaction.reply({
        content: `❌ ${message}`,
        ephemeral: true
      }).catch(() => {});
    }
  }
});

process.on("unhandledRejection", error => {
  console.error("Unhandled Rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("Uncaught Exception:", error);
});

client.login(TOKEN);

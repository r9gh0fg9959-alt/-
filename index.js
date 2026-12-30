
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder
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

const { spawn } = require("child_process");
const ffmpeg = require("ffmpeg-static");

// =============================
// الإعدادات
// =============================

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const VOICE_CHANNEL_ID = "1560126971059380354";

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error("❌ تأكد من متغيرات DISCORD_TOKEN و CLIENT_ID و GUILD_ID");
  process.exit(1);
}

if (!ffmpeg) {
  console.error("❌ FFmpeg غير متوفر في الاستضافة.");
  process.exit(1);
}

// =============================
// البوت
// =============================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const API = "https://mp3quran.net/api/v3";

const sessions = new Map();
const selectedReciters = new Map();
const reciterLists = new Map();
const counters = new Map();

let autoJoinBusy = false;

// =============================
// أسماء السور
// =============================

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

// =============================
// الأدعية والأذكار
// =============================

const duas = [
  "اللهم إنك عفو تحب العفو فاعف عني.",
  "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار.",
  "اللهم اغفر لي ولوالدي وللمؤمنين والمؤمنات.",
  "يا مقلب القلوب ثبت قلبي على دينك.",
  "اللهم إني أسألك الهدى والتقى والعفاف والغنى.",
  "رب اشرح لي صدري ويسر لي أمري.",
  "اللهم اجعل القرآن ربيع قلبي ونور صدري."
];

const azkar = {
  morning: {
    name: "أذكار الصباح",
    items: [
      "أصبحنا وأصبح الملك لله والحمد لله.",
      "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور.",
      "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً.",
      "سبحان الله وبحمده (100 مرة).",
      "أستغفر الله وأتوب إليه."
    ]
  },
  evening: {
    name: "أذكار المساء",
    items: [
      "أمسينا وأمسى الملك لله والحمد لله.",
      "اللهم بك أمسينا وبك أصبحنا وبك نحيا وبك نموت وإليك المصير.",
      "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً.",
      "سبحان الله وبحمده (100 مرة).",
      "أستغفر الله وأتوب إليه."
    ]
  },
  sleep: {
    name: "أذكار النوم",
    items: [
      "باسمك اللهم أموت وأحيا.",
      "اللهم قني عذابك يوم تبعث عبادك.",
      "سبحان الله 33 مرة، والحمد لله 33 مرة، والله أكبر 34 مرة."
    ]
  },
  prayer: {
    name: "أذكار بعد الصلاة",
    items: [
      "أستغفر الله (ثلاثاً).",
      "اللهم أنت السلام ومنك السلام تباركت يا ذا الجلال والإكرام.",
      "سبحان الله 33 مرة، والحمد لله 33 مرة، والله أكبر 33 مرة."
    ]
  }
};

// =============================
// أدوات مساعدة
// =============================

function makeEmbed(title, description) {
  return new EmbedBuilder()
    .setColor(0xDCC174)
    .setTitle(title)
    .setDescription(description)
    .setFooter({ text: "J2B | القرآن والأذكار" });
}

async function getReciters() {
  const response = await fetch(
    `${API}/reciters?language=ar`,
    { signal: AbortSignal.timeout(15000) }
  );

  if (!response.ok) {
    throw new Error(`تعذر تحميل القراء: ${response.status}`);
  }

  const data = await response.json();
  const list = [];

  for (const reciter of data.reciters || []) {
    for (const moshaf of reciter.moshaf || []) {
      if (!moshaf.server) continue;

      const surahList = String(
        moshaf.surah_list || moshaf.surahList || ""
      )
        .split(",")
        .map(Number)
        .filter(n => n >= 1 && n <= 114);

      list.push({
        id: `${list.length}`,
        name: `${reciter.name} - ${moshaf.name || "رواية"}`,
        server: moshaf.server,
        surahList
      });
    }
  }

  if (!list.length) {
    throw new Error("لم يتم العثور على قراء.");
  }

  reciterLists.set(GUILD_ID, list);
  return list;
}

function stopAudio(session) {
  if (!session) return;

  if (session.process) {
    try {
      session.process.kill("SIGKILL");
    } catch {}
    session.process = null;
  }

  session.player.stop(true);
}

async function connectVoice() {
  const guild = await client.guilds.fetch(GUILD_ID);
  const channel = await guild.channels.fetch(VOICE_CHANNEL_ID);

  if (!channel || !channel.isVoiceBased()) {
    throw new Error("روم الصوت غير موجود أو ليس روم صوتياً.");
  }

  if (!channel.joinable || !channel.speakable) {
    throw new Error("البوت يحتاج صلاحيات Connect و Speak.");
  }

  const existing = sessions.get(GUILD_ID);

  if (
    existing &&
    existing.connection.state.status !== VoiceConnectionStatus.Destroyed
  ) {
    return existing;
  }

  const player = createAudioPlayer();

  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true
  });

  connection.subscribe(player);

  const session = {
    connection,
    player,
    process: null
  };

  sessions.set(GUILD_ID, session);

  player.on("error", error => {
    console.error("خطأ مشغل الصوت:", error);
  });

  player.on("stateChange", (oldState, newState) => {
    console.log(
      `حالة المشغل: ${oldState.status} => ${newState.status}`
    );

    if (
      newState.status === AudioPlayerStatus.Idle &&
      session.process
    ) {
      try {
        session.process.kill("SIGKILL");
      } catch {}
      session.process = null;
    }
  });

  connection.on("error", error => {
    console.error("خطأ الاتصال الصوتي:", error);
  });

  connection.on("stateChange", (oldState, newState) => {
    console.log(
      `حالة الاتصال: ${oldState.status} => ${newState.status}`
    );
  });

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5000)
      ]);
    } catch {
      if (sessions.get(GUILD_ID) === session) {
        try {
          connection.destroy();
        } catch {}
        sessions.delete(GUILD_ID);
        scheduleReconnect();
      }
    }
  });

  await entersState(connection, VoiceConnectionStatus.Ready, 20000);

  console.log("✅ تم الاتصال بالروم الصوتي.");

  return session;
}

// =============================
// إعادة الاتصال
// =============================

function scheduleReconnect() {
  if (autoJoinBusy) return;

  autoJoinBusy = true;

  setTimeout(async () => {
    try {
      await connectVoice();
      console.log("✅ تمت إعادة الاتصال بالروم.");
    } catch (error) {
      console.error("تعذر إعادة الاتصال:", error.message);
      scheduleReconnect();
    } finally {
      autoJoinBusy = false;
    }
  }, 10000);
}

// =============================
// تشغيل القرآن
// =============================

async function playSurah(number) {
  const session = sessions.get(GUILD_ID);
  const reciter = selectedReciters.get(GUILD_ID);

  if (!session) {
    throw new Error("البوت غير متصل بالروم الصوتي.");
  }

  if (!reciter) {
    throw new Error("اختر قارئاً أولاً باستخدام /قارئ.");
  }

  if (reciter.surahList.length && !reciter.surahList.includes(number)) {
    throw new Error("السورة غير متوفرة لدى القارئ المختار.");
  }

  const base = reciter.server.endsWith("/")
    ? reciter.server
    : `${reciter.server}/`;

  const url = `${base}${String(number).padStart(3, "0")}.mp3`;

  stopAudio(session);

  console.log("رابط التلاوة:", url);

  const process = spawn(ffmpeg, [
    "-hide_banner",
    "-loglevel", "warning",
    "-nostdin",
    "-reconnect", "1",
    "-reconnect_streamed", "1",
    "-reconnect_delay_max", "5",
    "-i", url,
    "-vn",
    "-f", "s16le",
    "-ar", "48000",
    "-ac", "2",
    "pipe:1"
  ], {
    stdio: ["ignore", "pipe", "pipe"]
  });

  session.process = process;

  process.stderr.on("data", data => {
    console.error("FFmpeg:", data.toString());
  });

  process.on("error", error => {
    console.error("خطأ FFmpeg:", error);
  });

  process.on("close", code => {
    console.log("انتهى FFmpeg. Exit:", code);
  });

  const resource = createAudioResource(process.stdout, {
    inputType: StreamType.Raw
  });

  session.player.play(resource);

  try {
    await entersState(
      session.player,
      AudioPlayerStatus.Playing,
      20000
    );
  } catch {
    stopAudio(session);
    throw new Error("لم يبدأ الصوت. راجع سجل الاستضافة.");
  }

  return surahs[number - 1];
}

// =============================
// الأوامر
// =============================

const commands = [
  new SlashCommandBuilder()
    .setName("لوحة")
    .setDescription("لوحة تحكم القرآن والأذكار"),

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
    .setDescription("تشغيل سورة من القرآن")
    .addIntegerOption(option =>
      option
        .setName("الرقم")
        .setDescription("رقم السورة من 1 إلى 114")
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(114)
    ),

  new SlashCommandBuilder()
    .setName("دعاء")
    .setDescription("دعاء عشوائي"),

  new SlashCommandBuilder()
    .setName("اذكار")
    .setDescription("عرض الأذكار")
    .addStringOption(option =>
      option
        .setName("النوع")
        .setDescription("نوع الأذكار")
        .setRequired(true)
        .addChoices(
          { name: "الصباح", value: "morning" },
          { name: "المساء", value: "evening" },
          { name: "النوم", value: "sleep" },
          { name: "بعد الصلاة", value: "prayer" }
        )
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

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
    { body: commands }
  );

  console.log("✅ تم تسجيل أوامر البوت.");
}

// =============================
// لوحة التحكم
// =============================

function getPanel() {
  const embed = makeEmbed(
    "📖 J2B | القرآن والأذكار",
    [
      "مرحباً بك في بوت القرآن والأذكار.",
      "",
      "🎙️ دخول الروم الصوتي.",
      "📚 اختيار القارئ والسورة.",
      "▶️ تشغيل التلاوة.",
      "⏸️ إيقاف واستكمال الصوت.",
      "🌙 الأذكار والأدعية."
    ].join("\n")
  );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("join")
      .setLabel("دخول الروم")
      .setEmoji("🎙️")
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId("pause")
      .setLabel("إيقاف")
      .setEmoji("⏸️")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("resume")
      .setLabel("استكمال")
      .setEmoji("▶️")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("stop")
      .setLabel("إنهاء")
      .setEmoji("⏹️")
      .setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row] };
}

// =============================
// تشغيل البوت
// =============================

client.once("ready", async () => {
  console.log(`✅ البوت يعمل: ${client.user.tag}`);

  try {
    await registerCommands();
  } catch (error) {
    console.error("خطأ تسجيل الأوامر:", error);
  }

  try {
    await connectVoice();
  } catch (error) {
    console.error("تعذر الدخول التلقائي:", error.message);
    scheduleReconnect();
  }

  // فحص دوري للاتصال
  setInterval(async () => {
    const session = sessions.get(GUILD_ID);

    if (
      !session ||
      session.connection.state.status === VoiceConnectionStatus.Destroyed
    ) {
      if (!autoJoinBusy) {
        scheduleReconnect();
      }
    }
  }, 30000);
});

// =============================
// استقبال الأوامر والأزرار
// =============================

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isButton()) {
      const session = sessions.get(GUILD_ID);

      if (interaction.customId === "join") {
        await interaction.deferReply({ ephemeral: true });
        await connectVoice();
        return interaction.editReply("✅ تم الاتصال بالروم الصوتي.");
      }

      if (interaction.customId === "pause") {
        if (!session) throw new Error("البوت غير متصل.");
        session.player.pause();
        return interaction.reply({
          content: "⏸️ تم إيقاف التلاوة.",
          ephemeral: true
        });
      }

      if (interaction.customId === "resume") {
        if (!session) throw new Error("البوت غير متصل.");
        session.player.unpause();
        return interaction.reply({
          content: "▶️ تم استكمال التلاوة.",
          ephemeral: true
        });
      }

      if (interaction.customId === "stop") {
        if (!session) throw new Error("البوت غير متصل.");
        stopAudio(session);
        return interaction.reply({
          content: "⏹️ تم إنهاء التلاوة.",
          ephemeral: true
        });
      }
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === "reciter_select") {
        const list = reciterLists.get(GUILD_ID) || [];
        const reciter = list.find(r => r.id === interaction.values[0]);

        if (!reciter) throw new Error("القارئ غير موجود.");

        selectedReciters.set(GUILD_ID, reciter);

        return interaction.update({
          content: `✅ تم اختيار القارئ: ${reciter.name}`,
          embeds: [],
          components: []
        });
      }
    }

    if (!interaction.isChatInputCommand()) return;

    const command = interaction.commandName;

    if (command === "لوحة") {
      return interaction.reply({
        ...getPanel(),
        ephemeral: true
      });
    }

    if (command === "دخول") {
      await interaction.deferReply({ ephemeral: true });
      await connectVoice();
      return interaction.editReply("✅ دخلت الروم الصوتي.");
    }

    if (command === "خروج") {
      const session = sessions.get(GUILD_ID);

      if (!session) throw new Error("البوت غير متصل.");

      stopAudio(session);
      session.connection.destroy();
      sessions.delete(GUILD_ID);

      return interaction.reply("🚪 خرجت من الروم الصوتي.");
    }

    if (command === "قارئ") {
      await interaction.deferReply({ ephemeral: true });

      const list = await getReciters();
      const options = list.slice(0, 25).map(reciter => ({
        label: reciter.name.slice(0, 100),
        value: reciter.id
      }));

      const menu = new StringSelectMenuBuilder()
        .setCustomId("reciter_select")
        .setPlaceholder("اختر القارئ")
        .addOptions(options);

      const row = new ActionRowBuilder().addComponents(menu);

      return interaction.editReply({
        content: "🎙️ اختر القارئ:",
        components: [row]
      });
    }

    if (command === "سورة") {
      await interaction.deferReply();

      const number = interaction.options.getInteger("الرقم");
      const name = await playSurah(number);

      return interaction.editReply(`▶️ بدأ تشغيل سورة **${name}**.`);
    }

    if (command === "دعاء") {
      const dua = duas[Math.floor(Math.random() * duas.length)];

      return interaction.reply({
        embeds: [makeEmbed("🤲 دعاء", dua)]
      });
    }

    if (command === "اذكار") {
      const type = interaction.options.getString("النوع");
      const data = azkar[type];

      if (!data) throw new Error("نوع الأذكار غير صحيح.");

      const description = data.items
        .map((item, index) => `**${index + 1}.** ${item}`)
        .join("\n\n");

      return interaction.reply({
        embeds: [makeEmbed(`🌙 ${data.name}`, description)]
      });
    }

    if (command === "إيقاف") {
      const session = sessions.get(GUILD_ID);
      if (!session) throw new Error("البوت غير متصل.");

      session.player.pause();
      return interaction.reply("⏸️ تم إيقاف التلاوة.");
    }

    if (command === "استكمال") {
      const session = sessions.get(GUILD_ID);
      if (!session) throw new Error("البوت غير متصل.");

      session.player.unpause();
      return interaction.reply("▶️ تم استكمال التلاوة.");
    }

    if (command === "إنهاء") {
      const session = sessions.get(GUILD_ID);
      if (!session) throw new Error("البوت غير متصل.");

      stopAudio(session);
      return interaction.reply("⏹️ تم إنهاء التلاوة.");
    }

    if (command === "تسبيح" || command === "استغفار") {
      const key = `${interaction.guildId}:${interaction.user.id}:${command}`;
      const count = (counters.get(key) || 0) + 1;

      counters.set(key, count);

      const label = command === "تسبيح"
        ? "سبحان الله وبحمده"
        : "أستغفر الله وأتوب إليه";

      return interaction.reply({
        content: `📿 ${label}\nالعدد: **${count}**`,
        ephemeral: true
      });
    }

  } catch (error) {
    console.error("خطأ في تنفيذ الأمر:", error);

    const message = `❌ ${error.message || "حدث خطأ غير معروف."}`;

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(message).catch(() => {});
    } else {
      await interaction.reply({
        content: message,
        ephemeral: true
      }).catch(() => {});
    }
  }
});

// =============================
// معالجة الأخطاء
// =============================

process.on("unhandledRejection", error => {
  console.error("Unhandled Rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("Uncaught Exception:", error);
});

client.login(TOKEN);

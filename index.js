require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder
} = require("discord.js");

const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  StreamType,
  NoSubscriberBehavior
} = require("@discordjs/voice");

const { spawn } = require("node:child_process");
const ffmpegPath = require("ffmpeg-static");

// بيانات البوت
const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

// الرومات
const VOICE_CHANNEL_ID = "1560126971059380354";
const DUAA_CHANNEL_ID = "1560126124254560296";

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  throw new Error("تأكد من إضافة متغيرات البوت في Variables.");
}

// إنشاء البوت
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

// مشغل الصوت
const player = createAudioPlayer({
  behaviors: {
    noSubscriber: NoSubscriberBehavior.Play
  }
});

let connection = null;
let currentProcess = null;
let selectedMoshaf = null;
let selectedReaderName = "لم يتم اختيار قارئ";
let reconnectTimer = null;
let duaTimer = null;
let lastDuaIndex = -1;
let autoJoin = true;

// الأدعية
const duas = [
  "اللهم اجعل القرآن ربيع قلبي ونور صدري وجلاء حزني وذهاب همي.",
  "اللهم اغفر لنا وارحمنا واهدنا وعافنا وارزقنا.",
  "ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار.",
  "اللهم إنا نسألك العفو والعافية في الدنيا والآخرة.",
  "اللهم ارزقنا قلوباً مطمئنة وألسنة ذاكرة وأعمالاً متقبلة.",
  "يا مقلب القلوب ثبت قلوبنا على دينك.",
  "اللهم أعنا على ذكرك وشكرك وحسن عبادتك.",
  "اللهم اكتب لنا الخير حيث كان ثم رضّنا به."
];

// الأذكار
const azkar = [
  "سبحان الله وبحمده، سبحان الله العظيم.",
  "أستغفر الله وأتوب إليه.",
  "لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير.",
  "اللهم صل وسلم على نبينا محمد.",
  "سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر."
];

// أسماء السور
const surahNames = [
  "الفاتحة","البقرة","آل عمران","النساء","المائدة",
  "الأنعام","الأعراف","الأنفال","التوبة","يونس",
  "هود","يوسف","الرعد","إبراهيم","الحجر",
  "النحل","الإسراء","الكهف","مريم","طه",
  "الأنبياء","الحج","المؤمنون","النور","الفرقان",
  "الشعراء","النمل","القصص","العنكبوت","الروم",
  "لقمان","السجدة","الأحزاب","سبأ","فاطر",
  "يس","الصافات","ص","الزمر","غافر",
  "فصلت","الشورى","الزخرف","الدخان","الجاثية",
  "الأحقاف","محمد","الفتح","الحجرات","ق",
  "الذاريات","الطور","النجم","القمر","الرحمن",
  "الواقعة","الحديد","المجادلة","الحشر","الممتحنة",
  "الصف","الجمعة","المنافقون","التغابن","الطلاق",
  "التحريم","الملك","القلم","الحاقة","المعارج",
  "نوح","الجن","المزمل","المدثر","القيامة",
  "الإنسان","المرسلات","النبأ","النازعات","عبس",
  "التكوير","الانفطار","المطففين","الانشقاق","البروج",
  "الطارق","الأعلى","الغاشية","الفجر","البلد",
  "الشمس","الليل","الضحى","الشرح","التين",
  "العلق","القدر","البينة","الزلزلة","العاديات",
  "القارعة","التكاثر","العصر","الهمزة","الفيل",
  "قريش","الماعون","الكوثر","الكافرون","النصر",
  "المسد","الإخلاص","الفلق","الناس"
];

// تصميم الرسائل
function embed(title, description) {
  return new EmbedBuilder()
    .setColor(0xDCC174)
    .setTitle(title)
    .setDescription(description)
    .setFooter({
      text: "J2B | القرآن والأذكار"
    });
}

// جلب القراء
async function getReaders() {
  const res = await fetch(
    "https://mp3quran.net/api/v3/reciters?language=ar"
  );

  if (!res.ok) {
    throw new Error("تعذر الاتصال بموقع القراء.");
  }

  const data = await res.json();
  const readers = [];

  for (const reader of data.reciters || []) {
    for (const moshaf of reader.moshaf || []) {
      if (moshaf.server && moshaf.surah_list) {
        readers.push({
          label: `${reader.name} - ${moshaf.name}`.slice(0, 100),
          value: String(moshaf.id),
          name: reader.name,
          server: moshaf.server,
          surahs: String(moshaf.surah_list)
            .split(",")
            .map(Number)
        });
      }
    }
  }

  return readers;
}

let readersCache = [];

async function refreshReaders() {
  readersCache = await getReaders();

  if (!readersCache.length) {
    throw new Error("قائمة القراء فارغة.");
  }
}

// الاتصال بالروم الصوتي
async function ensureVoice() {
  const guild = await client.guilds.fetch(GUILD_ID);
  const channel = await guild.channels.fetch(VOICE_CHANNEL_ID);

  if (!channel || !channel.isVoiceBased()) {
    throw new Error("روم الصوت غير موجود.");
  }

  if (
    connection &&
    connection.state.status !== VoiceConnectionStatus.Destroyed
  ) {
    if (
      connection.joinConfig.channelId === VOICE_CHANNEL_ID &&
      connection.state.status === VoiceConnectionStatus.Ready
    ) {
      return connection;
    }

    connection.destroy();
    connection = null;
  }

  connection = joinVoiceChannel({
    channelId: VOICE_CHANNEL_ID,
    guildId: GUILD_ID,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: true
  });

  connection.subscribe(player);

  connection.on("error", error => {
    console.error("Voice error:", error);
  });

  try {
    await entersState(
      connection,
      VoiceConnectionStatus.Ready,
      30000
    );

    console.log("Voice connection READY.");

    return connection;

  } catch (error) {
    connection.destroy();
    connection = null;

    throw new Error(
      "تعذر الاتصال بالروم الصوتي: " + error.message
    );
  }
}

// إعادة الاتصال
function scheduleReconnect() {
  if (!autoJoin || reconnectTimer) return;

  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;

    try {
      await ensureVoice();
    } catch (error) {
      console.error("Reconnect error:", error.message);
      scheduleReconnect();
    }
  }, 7000);
}

// مراقبة مشغل الصوت
player.on(AudioPlayerStatus.Playing, () => {
  console.log("Audio is PLAYING");
});

player.on(AudioPlayerStatus.Idle, () => {
  console.log("Audio is IDLE");
});

player.on("error", error => {
  console.error("Audio player error:", error);
});

// إيقاف التلاوة
function stopCurrentAudio() {
  if (currentProcess) {
    currentProcess.kill("SIGKILL");
    currentProcess = null;
  }

  player.stop(true);
}

// تشغيل السورة
async function playSurah(surahNumber) {
  if (!selectedMoshaf) {
    throw new Error("اختر قارئاً أولاً باستخدام /قارئ.");
  }

  if (!selectedMoshaf.surahs.includes(surahNumber)) {
    throw new Error("السورة غير متوفرة لهذا القارئ.");
  }

  await ensureVoice();

  stopCurrentAudio();

  const file =
    String(surahNumber).padStart(3, "0") + ".mp3";

  const audioUrl =
    selectedMoshaf.server.replace(/\/?$/, "/") + file;

  console.log("Audio URL:", audioUrl);

  const proc = spawn(ffmpegPath, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-reconnect",
    "1",
    "-reconnect_streamed",
    "1",
    "-reconnect_delay_max",
    "5",
    "-i",
    audioUrl,
    "-vn",
    "-f",
    "s16le",
    "-ar",
    "48000",
    "-ac",
    "2",
    "pipe:1"
  ], {
    stdio: ["ignore", "pipe", "pipe"]
  });

  currentProcess = proc;

  let ffmpegError = "";

  proc.stderr.on("data", chunk => {
    ffmpegError += chunk.toString();

    if (ffmpegError.length > 3000) {
      ffmpegError = ffmpegError.slice(-3000);
    }
  });

  proc.on("error", error => {
    console.error("FFmpeg error:", error);
  });

  proc.on("close", code => {
    if (currentProcess === proc) {
      currentProcess = null;
    }

    if (code && code !== 255) {
      console.error("FFmpeg exit:", code, ffmpegError);
    }
  });

  const resource = createAudioResource(proc.stdout, {
    inputType: StreamType.Raw
  });

  player.play(resource);

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();

      reject(
        new Error("لم يبدأ الصوت خلال 15 ثانية.")
      );
    }, 15000);

    const onPlaying = () => {
      cleanup();
      resolve();
    };

    const onError = error => {
      cleanup();
      reject(error);
    };

    function cleanup() {
      clearTimeout(timeout);

      player.off(
        AudioPlayerStatus.Playing,
        onPlaying
      );

      player.off("error", onError);
    }

    player.once(
      AudioPlayerStatus.Playing,
      onPlaying
    );

    player.once("error", onError);
  });
}

// أوامر البوت
const commands = [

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
        .setName("رقم")
        .setDescription("رقم السورة من 1 إلى 114")
        .setMinValue(1)
        .setMaxValue(114)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("إيقاف")
    .setDescription("إيقاف التلاوة مؤقتاً"),

  new SlashCommandBuilder()
    .setName("استكمال")
    .setDescription("استكمال التلاوة"),

  new SlashCommandBuilder()
    .setName("دعاء")
    .setDescription("إرسال دعاء"),

  new SlashCommandBuilder()
    .setName("اذكار")
    .setDescription("عرض الأذكار"),

  new SlashCommandBuilder()
    .setName("تسبيح")
    .setDescription("التذكير بالتسبيح"),

  new SlashCommandBuilder()
    .setName("استغفار")
    .setDescription("التذكير بالاستغفار")

].map(command => command.toJSON());

// تسجيل الأوامر
async function registerCommands() {
  const rest = new REST({
    version: "10"
  }).setToken(TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(
      CLIENT_ID,
      GUILD_ID
    ),
    {
      body: commands
    }
  );

  console.log("Commands registered.");
}

// إرسال دعاء عشوائي
async function sendRandomDua() {
  const channel = await client.channels.fetch(
    DUAA_CHANNEL_ID
  );

  if (
    !channel ||
    !channel.isTextBased() ||
    !channel.send
  ) {
    throw new Error("روم الأدعية غير متاح.");
  }

  let index = Math.floor(
    Math.random() * duas.length
  );

  while (
    duas.length > 1 &&
    index === lastDuaIndex
  ) {
    index = Math.floor(
      Math.random() * duas.length
    );
  }

  lastDuaIndex = index;

  await channel.send({
    embeds: [
      embed("🤲 دعاء", duas[index])
    ]
  });
}

// عند تشغيل البوت
client.once("ready", async () => {

  console.log(
    `Logged in as ${client.user.tag}`
  );

  try {
    await refreshReaders();

    console.log(
      `Loaded ${readersCache.length} recitations.`
    );

  } catch (error) {
    console.error(
      "Readers error:",
      error.message
    );
  }

  try {
    await registerCommands();
  } catch (error) {
    console.error(
      "Commands error:",
      error
    );
  }

  try {
    await ensureVoice();
  } catch (error) {
    console.error(
      "Auto voice error:",
      error.message
    );

    scheduleReconnect();
  }

  // دعاء كل 3 دقائق
  if (!duaTimer) {
    duaTimer = setInterval(() => {
      sendRandomDua().catch(error => {
        console.error(
          "Dua error:",
          error.message
        );
      });
    }, 180000);
  }

});

// مراقبة الاتصال الصوتي
client.on("voiceStateUpdate", (oldState, newState) => {

  if (
    newState.id === client.user.id &&
    newState.channelId !== VOICE_CHANNEL_ID &&
    autoJoin
  ) {
    scheduleReconnect();
  }

});

// استقبال الأوامر
client.on("interactionCreate", async interaction => {

  try {

    if (interaction.isChatInputCommand()) {

      const cmd = interaction.commandName;

      // دخول
      if (cmd === "دخول") {

        autoJoin = true;

        await interaction.deferReply();

        await ensureVoice();

        return interaction.editReply(
          "🔊 دخلت الروم الصوتي."
        );
      }

      // خروج
      if (cmd === "خروج") {

        autoJoin = false;

        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
        }

        reconnectTimer = null;

        stopCurrentAudio();

        if (connection) {
          connection.destroy();
        }

        connection = null;

        return interaction.reply(
          "🚪 خرجت من الروم الصوتي."
        );
      }

      // اختيار القارئ
      if (cmd === "قارئ") {

        if (!readersCache.length) {
          await refreshReaders();
        }

        const options = readersCache
          .slice(0, 25)
          .map(reader => ({
            label: reader.label,
            value: reader.value
          }));

        const menu = new StringSelectMenuBuilder()
          .setCustomId("choose_reader")
          .setPlaceholder("اختر القارئ")
          .addOptions(options);

        return interaction.reply({
          content: "🎙️ اختر القارئ:",
          components: [
            new ActionRowBuilder().addComponents(menu)
          ],
          ephemeral: true
        });
      }

      // تشغيل السورة
      if (cmd === "سورة") {

        const number =
          interaction.options.getInteger("رقم", true);

        await interaction.deferReply();

        try {

          await playSurah(number);

          return interaction.editReply(
            `▶️ بدأ تشغيل سورة **${surahNames[number - 1]}** بصوت **${selectedReaderName}**.`
          );

        } catch (error) {

          console.error(
            "Surah playback error:",
            error
          );

          return interaction.editReply(
            `❌ لم يبدأ التشغيل: ${error.message}`
          );
        }
      }

      // إيقاف
      if (cmd === "إيقاف") {

        player.pause();

        return interaction.reply(
          "⏸️ تم إيقاف التلاوة مؤقتاً."
        );
      }

      // استكمال
      if (cmd === "استكمال") {

        player.unpause();

        return interaction.reply(
          "▶️ تم استكمال التلاوة."
        );
      }

      // دعاء
      if (cmd === "دعاء") {

        const dua =
          duas[Math.floor(Math.random() * duas.length)];

        return interaction.reply({
          embeds: [
            embed("🤲 دعاء", dua)
          ]
        });
      }

      // أذكار
      if (cmd === "اذكار") {

        return interaction.reply({
          embeds: [
            embed("📿 الأذكار", azkar.join("\n\n"))
          ]
        });
      }

      // تسبيح
      if (cmd === "تسبيح") {

        return interaction.reply({
          embeds: [
            embed(
              "📿 التسبيح",
              "سبحان الله وبحمده، سبحان الله العظيم."
            )
          ]
        });
      }

      // استغفار
      if (cmd === "استغفار") {

        return interaction.reply({
          embeds: [
            embed(
              "🤲 الاستغفار",
              "أستغفر الله العظيم وأتوب إليه."
            )
          ]
        });
      }
    }

    // اختيار القارئ من القائمة
    if (interaction.isStringSelectMenu()) {

      if (interaction.customId === "choose_reader") {

        const found = readersCache.find(
          reader => reader.value === interaction.values[0]
        );

        if (!found) {
          return interaction.update({
            content: "تعذر العثور على القارئ.",
            components: []
          });
        }

        selectedMoshaf = found;
        selectedReaderName = found.name;

        return interaction.update({
          content:
            `✅ تم اختيار القارئ: **${found.label}**\nاستخدم /سورة لتشغيل التلاوة.`,
          components: []
        });
      }
    }

  } catch (error) {

    console.error(
      "Interaction error:",
      error
    );

    const message =
      `❌ حصل خطأ: ${error.message || "خطأ غير معروف"}`;

    if (
      interaction.deferred ||
      interaction.replied
    ) {

      await interaction.followUp({
        content: message,
        ephemeral: true
      }).catch(() => {});

    } else {

      await interaction.reply({
        content: message,
        ephemeral: true
      }).catch(() => {});
    }
  }

});

// مراقبة الأخطاء
process.on("unhandledRejection", error => {
  console.error("Unhandled rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("Uncaught exception:", error);
});

// تشغيل البوت
client.login(TOKEN);

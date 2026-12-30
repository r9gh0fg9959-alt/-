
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
  entersState,
  StreamType
} = require("@discordjs/voice");

const { spawn } = require("child_process");
const ffmpeg = require("ffmpeg-static");

// ===============================
// إعدادات البوت
// ===============================

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  throw new Error("تأكد من إعداد متغيرات .env");
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const API = "https://mp3quran.net/api/v3";

// ===============================
// قواعد البيانات المؤقتة
// ===============================

const sessions = new Map();
const selectedReciters = new Map();
const selectedSurahs = new Map();
const reciterCache = new Map();
const counters = new Map();

// ===============================
// أسماء السور
// ===============================

const surahs = [
"الفاتحة","البقرة","آل عمران","النساء","المائدة",
"الأنعام","الأعراف","الأنفال","التوبة","يونس",
"هود","يوسف","الرعد","إبراهيم","الحجر","النحل",
"الإسراء","الكهف","مريم","طه","الأنبياء","الحج",
"المؤمنون","النور","الفرقان","الشعراء","النمل",
"القصص","العنكبوت","الروم","لقمان","السجدة",
"الأحزاب","سبأ","فاطر","يس","الصافات","ص",
"الزمر","غافر","فصلت","الشورى","الزخرف",
"الدخان","الجاثية","الأحقاف","محمد","الفتح",
"الحجرات","ق","الذاريات","الطور","النجم",
"القمر","الرحمن","الواقعة","الحديد","المجادلة",
"الحشر","الممتحنة","الصف","الجمعة","المنافقون",
"التغابن","الطلاق","التحريم","الملك","القلم",
"الحاقة","المعارج","نوح","الجن","المزمل",
"المدثر","القيامة","الإنسان","المرسلات","النبأ",
"النازعات","عبس","التكوير","الانفطار","المطففين",
"الانشقاق","البروج","الطارق","الأعلى","الغاشية",
"الفجر","البلد","الشمس","الليل","الضحى","الشرح",
"التين","العلق","القدر","البينة","الزلزلة",
"العاديات","القارعة","التكاثر","العصر","الهمزة",
"الفيل","قريش","الماعون","الكوثر","الكافرون",
"النصر","المسد","الإخلاص","الفلق","الناس"
];

// ===============================
// الأدعية
// ===============================

const duas = [
"اللهم إنك عفو تحب العفو فاعف عنا.",
"ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار.",
"اللهم إني أسألك الهدى والتقى والعفاف والغنى.",
"رب اشرح لي صدري ويسر لي أمري.",
"اللهم اغفر لي ولوالدي وللمؤمنين والمؤمنات.",
"اللهم إني أسألك العفو والعافية في الدنيا والآخرة."
];

// ===============================
// الأذكار
// ===============================

const adhkar = {
  "الصباح": [
    "أصبحنا وأصبح الملك لله والحمد لله.",
    "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور.",
    "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً.",
    "اللهم إني أسألك العفو والعافية في الدنيا والآخرة."
  ],

  "المساء": [
    "أمسينا وأمسى الملك لله والحمد لله.",
    "اللهم بك أمسينا وبك أصبحنا وبك نحيا وبك نموت وإليك المصير.",
    "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً.",
    "اللهم إني أسألك العفو والعافية في الدنيا والآخرة."
  ],

  "النوم": [
    "باسمك اللهم أموت وأحيا.",
    "اللهم قني عذابك يوم تبعث عبادك.",
    "باسمك ربي وضعت جنبي وبك أرفعه."
  ],

  "بعد الصلاة": [
    "أستغفر الله (ثلاث مرات).",
    "اللهم أنت السلام ومنك السلام تباركت يا ذا الجلال والإكرام.",
    "سبحان الله (33 مرة)، والحمد لله (33 مرة)، والله أكبر (33 مرة)."
  ]
};

// ===============================
// تصميم الرسائل
// ===============================

function makeEmbed(title, description) {
  return new EmbedBuilder()
    .setColor("#455e75")
    .setTitle(`🌙 ${title}`)
    .setDescription(description)
    .setFooter({
      text: "J2B | القرآن والأذكار"
    })
    .setTimestamp();
}

async function getReciters() {
  const response = await fetch(
    `${API}/reciters?language=ar`
  );

  if (!response.ok) {
    throw new Error("تعذر الاتصال بمصدر القراء");
  }

  const data = await response.json();
  return data.reciters || [];
}

// ===============================
// أوامر ديسكورد
// ===============================

const commands = [

  new SlashCommandBuilder()
    .setName("لوحة")
    .setDescription("فتح لوحة التحكم الإسلامية"),

  new SlashCommandBuilder()
    .setName("دعاء")
    .setDescription("عرض دعاء"),

  new SlashCommandBuilder()
    .setName("اذكار")
    .setDescription("عرض الأذكار")
    .addStringOption(o =>
      o.setName("النوع")
        .setDescription("نوع الأذكار")
        .setRequired(true)
        .addChoices(
          { name: "الصباح", value: "الصباح" },
          { name: "المساء", value: "المساء" },
          { name: "النوم", value: "النوم" },
          { name: "بعد الصلاة", value: "بعد الصلاة" }
        )
    ),

  new SlashCommandBuilder()
    .setName("تسبيح")
    .setDescription("عداد التسبيح"),

  new SlashCommandBuilder()
    .setName("استغفار")
    .setDescription("عداد الاستغفار"),

  new SlashCommandBuilder()
    .setName("دخول")
    .setDescription("دخول الروم الصوتي"),

  new SlashCommandBuilder()
    .setName("خروج")
    .setDescription("الخروج من الروم الصوتي"),

  new SlashCommandBuilder()
    .setName("سورة")
    .setDescription("تشغيل سورة")
    .addIntegerOption(o =>
      o.setName("الرقم")
        .setDescription("رقم السورة من 1 إلى 114")
        .setMinValue(1)
        .setMaxValue(114)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("إيقاف")
    .setDescription("إيقاف التلاوة"),

  new SlashCommandBuilder()
    .setName("استكمال")
    .setDescription("استكمال التلاوة"),

  new SlashCommandBuilder()
    .setName("إنهاء")
    .setDescription("إنهاء التلاوة")

].map(c => c.toJSON());

// ===============================
// الصوت
// ===============================

function stopAudio(session) {
  if (session.process) {
    session.process.kill();
    session.process = null;
  }

  session.player.stop();
}

function playSurah(guildId, number) {
  return new Promise((resolve, reject) => {
    const session = sessions.get(guildId);
    const reciter = selectedReciters.get(guildId);

    if (!session || !reciter) {
      return reject(new Error("اختر قارئاً وادخل الروم أولاً."));
    }

    if (!reciter.surahList.includes(number)) {
      return reject(new Error("السورة غير متوفرة لدى هذا القارئ."));
    }

    stopAudio(session);

    const url =
      `${reciter.server}${String(number).padStart(3, "0")}.mp3`;

    const process = spawn(ffmpeg, [
      "-hide_banner",
      "-loglevel", "error",
      "-reconnect", "1",
      "-reconnect_streamed", "1",
      "-reconnect_delay_max", "5",
      "-i", url,
      "-f", "s16le",
      "-ar", "48000",
      "-ac", "2",
      "pipe:1"
    ]);

    session.process = process;

    process.on("error", error => {
      console.error("FFmpeg:", error);
      reject(error);
    });

    process.stderr.on("data", data => {
      console.error("FFmpeg:", data.toString());
    });

    const resource = createAudioResource(process.stdout, {
      inputType: StreamType.Raw
    });

    session.player.play(resource);

    resolve(surahs[number - 1]);
  });
}

// ===============================
// لوحة التحكم
// ===============================

function panelButtons() {
  return [

    new ActionRowBuilder().addComponents(

      new ButtonBuilder()
        .setCustomId("j2b_reciters")
        .setLabel("اختيار القارئ")
        .setEmoji("🎙️")
        .setStyle(ButtonStyle.Primary),

      new ButtonBuilder()
        .setCustomId("j2b_surahs")
        .setLabel("اختيار السورة")
        .setEmoji("📖")
        .setStyle(ButtonStyle.Primary)

    ),

    new ActionRowBuilder().addComponents(

      new ButtonBuilder()
        .setCustomId("j2b_play")
        .setLabel("تشغيل")
        .setEmoji("▶️")
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId("j2b_pause")
        .setLabel("إيقاف مؤقت")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("j2b_resume")
        .setLabel("استكمال")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("j2b_stop")
        .setLabel("إنهاء")
        .setStyle(ButtonStyle.Danger),

      new ButtonBuilder()
        .setCustomId("j2b_exit")
        .setLabel("خروج")
        .setStyle(ButtonStyle.Danger)

    )
  ];
}

function panelEmbed(guildId) {
  const reciter = selectedReciters.get(guildId);
  const number = selectedSurahs.get(guildId);
  const session = sessions.get(guildId);

  return makeEmbed(
    "لوحة التحكم الإسلامية",
    [
      `🎙️ **القارئ:** ${reciter?.name || "لم يتم الاختيار"}`,
      `📖 **السورة:** ${number ? surahs[number - 1] : "لم يتم الاختيار"}`,
      `🔊 **الحالة:** ${session ? "متصل بالروم الصوتي" : "غير متصل"}`,
      "",
      "اختر القارئ والسورة ثم اضغط تشغيل."
    ].join("\n")
  );
}

function surahMenu(page = 0) {
  const start = page * 25;

  const options = surahs.slice(start, start + 25).map(
    (name, index) => ({
      label: name,
      value: String(start + index + 1),
      description: `السورة رقم ${start + index + 1}`
    })
  );

  return [

    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId("j2b_select_surah")
        .setPlaceholder("اختر السورة")
        .addOptions(options)
    ),

    new ActionRowBuilder().addComponents(

      new ButtonBuilder()
        .setCustomId(`j2b_page_${Math.max(0, page - 1)}`)
        .setLabel("السابق")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),

      new ButtonBuilder()
        .setCustomId(`j2b_page_${Math.min(4, page + 1)}`)
        .setLabel("التالي")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 4)

    )
  ];
}

// ===============================
// جاهزية البوت
// ===============================

client.once("ready", async () => {
  console.log(`تم تشغيل ${client.user.tag}`);

  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);

    await rest.put(
      Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
      { body: commands }
    );

    console.log("تم تسجيل الأوامر العربية بنجاح");
  } catch (error) {
    console.error("خطأ تسجيل الأوامر:", error);
  }
});

// ===============================
// التفاعلات والأوامر
// ===============================

client.on("interactionCreate", async interaction => {

  if (!interaction.guildId) return;

  const guildId = interaction.guildId;

  try {

    // ---------------------------
    // الأزرار
    // ---------------------------

    if (interaction.isButton()) {

      const id = interaction.customId;

      if (id === "j2b_reciters") {

        await interaction.deferReply({ ephemeral: true });

        const reciters = await getReciters();

        const available = reciters.filter(r =>
          r.moshaf?.some(m => m.server && m.surah_list)
        );

        reciterCache.set(guildId, available);

        const options = available.slice(0, 25).map((r, i) => ({
          label: r.name.slice(0, 100),
          value: String(i)
        }));

        if (!options.length) {
          return interaction.editReply("لا يوجد قراء متاحون.");
        }

        return interaction.editReply({
          content: "🎙️ اختر القارئ:",
          components: [
            new ActionRowBuilder().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId("j2b_select_reciter")
                .setPlaceholder("قائمة القراء")
                .addOptions(options)
            )
          ]
        });
      }

      if (id === "j2b_surahs") {
        return interaction.reply({
          content: "📖 اختر السورة:",
          components: surahMenu(0),
          ephemeral: true
        });
      }

      if (id.startsWith("j2b_page_")) {
        const page = Number(id.split("_").pop());

        return interaction.update({
          content: "📖 اختر السورة:",
          components: surahMenu(page)
        });
      }

      const session = sessions.get(guildId);

      if (id === "j2b_exit") {

        if (session) {
          stopAudio(session);
          session.connection.destroy();
          sessions.delete(guildId);
        }

        return interaction.reply({
          content: "🚪 تم خروج البوت.",
          ephemeral: true
        });
      }

      if (!session) {
        return interaction.reply({
          content: "ادخل الروم أولاً باستخدام /دخول.",
          ephemeral: true
        });
      }

      if (id === "j2b_play") {
        const number = selectedSurahs.get(guildId);

        if (!number || !selectedReciters.has(guildId)) {
          return interaction.reply({
            content: "اختر القارئ والسورة أولاً.",
            ephemeral: true
          });
        }

        await interaction.deferReply({ ephemeral: true });

        try {
          const name = await playSurah(guildId, number);
          return interaction.editReply(`▶️ بدأ تشغيل سورة ${name}.`);
        } catch (error) {
          return interaction.editReply(`تعذر التشغيل: ${error.message}`);
        }
      }

      if (id === "j2b_pause") {
        session.player.pause();
      }

      if (id === "j2b_resume") {
        session.player.unpause();
      }

      if (id === "j2b_stop") {
        stopAudio(session);
      }

      return interaction.reply({
        content: "تم تنفيذ الأمر.",
        ephemeral: true
      });
    }

    // ---------------------------
    // القوائم
    // ---------------------------

    if (interaction.isStringSelectMenu()) {

      if (interaction.customId === "j2b_select_surah") {

        const number = Number(interaction.values[0]);

        selectedSurahs.set(guildId, number);

        return interaction.update({
          content: `✅ تم اختيار سورة ${surahs[number - 1]}`,
          components: []
        });
      }

      if (interaction.customId === "j2b_select_reciter") {

        const index = Number(interaction.values[0]);
        const reciter = reciterCache.get(guildId)?.[index];

        if (!reciter) {
          return interaction.reply({
            content: "تعذر العثور على القارئ.",
            ephemeral: true
          });
        }

        const moshaf = reciter.moshaf.find(m =>
          m.server && m.surah_list
        );

        selectedReciters.set(guildId, {
          name: reciter.name,
          server: moshaf.server,
          surahList: moshaf.surah_list.split(",").map(Number)
        });

        return interaction.update({
          content: `✅ تم اختيار القارئ: ${reciter.name}`,
          components: []
        });
      }
    }

    // ---------------------------
    // أوامر Slash
    // ---------------------------

    if (!interaction.isChatInputCommand()) return;

    const command = interaction.commandName;

    if (command === "لوحة") {
      return interaction.reply({
        embeds: [panelEmbed(guildId)],
        components: panelButtons(),
        ephemeral: true
      });
    }

    if (command === "دعاء") {

      const dua = duas[Math.floor(Math.random() * duas.length)];

      return interaction.reply({
        embeds: [makeEmbed("دعاء", dua)]
      });
    }

    if (command === "اذكار") {

      const type = interaction.options.getString("النوع");
      const list = adhkar[type];

      return interaction.reply({
        embeds: [
          makeEmbed(
            `أذكار ${type}`,
            list.map((item, i) =>
              `**${i + 1}.** ${item}`
            ).join("\n\n")
          )
        ]
      });
    }

    if (command === "تسبيح" || command === "استغفار") {

      const key = `${interaction.user.id}-${command}`;
      const count = (counters.get(key) || 0) + 1;

      counters.set(key, count);

      return interaction.reply({
        embeds: [
          makeEmbed(
            command === "تسبيح" ? "عداد التسبيح" : "عداد الاستغفار",
            `عدد مرات الذكر: **${count}**`
          )
        ],
        ephemeral: true
      });
    }

    if (command === "دخول") {

      const channel = interaction.member.voice.channel;

      if (!channel) {
        return interaction.reply({
          content: "ادخل روم صوتي أولاً.",
          ephemeral: true
        });
      }

      const oldSession = sessions.get(guildId);

      if (oldSession) {
        stopAudio(oldSession);
        oldSession.connection.destroy();
        sessions.delete(guildId);
      }

      const connection = joinVoiceChannel({
        channelId: channel.id,
        guildId,
        adapterCreator: interaction.guild.voiceAdapterCreator,
        selfDeaf: true
      });

      const player = createAudioPlayer();

      connection.subscribe(player);

      const session = {
        connection,
        player,
        process: null
      };

      sessions.set(guildId, session);

      connection.on("error", error => {
        console.error("Voice connection:", error);
      });

      player.on(AudioPlayerStatus.Idle, () => {
        if (session.process) {
          session.process.kill();
          session.process = null;
        }
      });

      player.on("error", error => {
        console.error("Audio player:", error);
      });

      try {
        await entersState(
          connection,
          VoiceConnectionStatus.Ready,
          20000
        );

        return interaction.reply({
          embeds: [
            makeEmbed(
              "تم الدخول",
              `دخلت الروم الصوتي **${channel.name}** بنجاح.`
            )
          ]
        });
      } catch (error) {
        session.connection.destroy();
        sessions.delete(guildId);
        throw error;
      }
    }

    if (command === "خروج") {

      const session = sessions.get(guildId);

      if (!session) {
        return interaction.reply({
          content: "البوت غير متصل بروم صوتي.",
          ephemeral: true
        });
      }

      stopAudio(session);
      session.connection.destroy();
      sessions.delete(guildId);

      return interaction.reply("تم خروج البوت.");
    }

    if (command === "سورة") {

      await interaction.deferReply();

      const number = interaction.options.getInteger("الرقم");

      if (!sessions.has(guildId)) {
        return interaction.editReply("استخدم /دخول أولاً.");
      }

      if (!selectedReciters.has(guildId)) {
        return interaction.editReply("اختر القارئ من /لوحة أولاً.");
      }

      try {
        const name = await playSurah(guildId, number);

        return interaction.editReply(
          `▶️ بدأ تشغيل سورة ${name}.`
        );
      } catch (error) {
        return interaction.editReply(
          `تعذر التشغيل: ${error.message}`
        );
      }
    }

    if (command === "إيقاف") {

      const session = sessions.get(guildId);

      if (!session) {
        return interaction.reply("البوت غير متصل.");
      }

      session.player.pause();

      return interaction.reply("⏸️ تم إيقاف التلاوة مؤقتاً.");
    }

    if (command === "استكمال") {

      const session = sessions.get(guildId);

      if (!session) {
        return interaction.reply("البوت غير متصل.");
      }

      session.player.unpause();

      return interaction.reply("▶️ تم استكمال التلاوة.");
    }

    if (command === "إنهاء") {

      const session = sessions.get(guildId);

      if (!session) {
        return interaction.reply("لا توجد تلاوة حالية.");
      }

      stopAudio(session);

      return interaction.reply("⏹️ تم إنهاء التلاوة.");
    }

  } catch (error) {

    console.error(error);

    const message = "حدث خطأ. تحقق من الإعدادات وحاول مجدداً.";

    if (interaction.deferred || interaction.replied) {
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

// ===============================
// تشغيل البوت
// ===============================

client.login(TOKEN);

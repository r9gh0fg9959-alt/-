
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
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder
} = require("discord.js");

const fs = require("fs");
const os = require("os");
const path = require("path");
const YTDlpWrap = require("yt-dlp-wrap").default || require("yt-dlp-wrap");
const ffmpegPath = require("ffmpeg-static");

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;
const MAX_MB = Number(process.env.MAX_FILE_MB || 24);

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error("Missing DISCORD_TOKEN / CLIENT_ID / GUILD_ID");
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const ytdlpPath = path.join(
  __dirname,
  "yt-dlp",
  process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp"
);

let ytdlp;

function validUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();

    return url.protocol === "https:" &&
      ["tiktok.com", "instagram.com"].some(
        domain => host === domain || host.endsWith("." + domain)
      );
  } catch {
    return false;
  }
}

async function setupDownloader() {
  fs.mkdirSync(path.dirname(ytdlpPath), { recursive: true });

  if (!fs.existsSync(ytdlpPath)) {
    await YTDlpWrap.downloadFromGithub(ytdlpPath);
    if (process.platform !== "win32") {
      fs.chmodSync(ytdlpPath, 0o755);
    }
  }

  ytdlp = new YTDlpWrap(ytdlpPath);
}

function panel() {
  const embed = new EmbedBuilder()
    .setColor("#455e75")
    .setTitle("J2B MEDIA")
    .setDescription(
      "مرحباً بك في مركز الوسائط.\n\n" +
      "🎬 تحميل فيديو من TikTok وInstagram\n" +
      "🎵 تحويل الفيديو إلى MP3\n\n" +
      "اختر الخدمة من الأزرار بالأسفل."
    )
    .setFooter({ text: "J2B MEDIA | Media Center" });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("video")
      .setLabel("تحميل فيديو")
      .setEmoji("🎬")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("audio")
      .setLabel("تحويل إلى MP3")
      .setEmoji("🎵")
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId("help")
      .setLabel("المساعدة")
      .setEmoji("ℹ️")
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

const commands = [
  new SlashCommandBuilder()
    .setName("لوحة")
    .setDescription("عرض لوحة J2B MEDIA"),

  new SlashCommandBuilder()
    .setName("مساعدة")
    .setDescription("معلومات البوت")
].map(command => command.toJSON());

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
    { body: commands }
  );

  console.log("Commands registered");
}

async function downloadMedia(interaction, url, mode) {
  if (!validUrl(url)) {
    return interaction.editReply(
      "❌ الرابط غير صحيح. استخدم رابطاً عاماً من TikTok أو Instagram."
    );
  }

  await interaction.editReply("⏳ جاري تجهيز الملف...");

  const folder = fs.mkdtempSync(
    path.join(os.tmpdir(), "j2b-media-")
  );

  const output = path.join(folder, "%(id)s.%(ext)s");

  try {
    const args = [
      "--no-warnings",
      "--no-playlist",
      "--max-filesize", `${MAX_MB}M`,
      "--ffmpeg-location", ffmpegPath,
      "-o", output
    ];

    if (mode === "audio") {
      args.push(
        "-x",
        "--audio-format", "mp3",
        "--audio-quality", "5"
      );
    } else {
      args.push(
        "-f", "best[ext=mp4]/best",
        "--merge-output-format", "mp4"
      );
    }

    await ytdlp.exec(url, args).execPromise();

    const files = fs.readdirSync(folder)
      .map(name => path.join(folder, name))
      .filter(file => fs.statSync(file).isFile());

    if (!files.length) {
      throw new Error("No output file");
    }

    const file = files[0];
    const size = fs.statSync(file).size;

    if (size > MAX_MB * 1024 * 1024) {
      throw new Error("File too large");
    }

    const attachment = new AttachmentBuilder(file);

    await interaction.editReply({
      content: mode === "audio"
        ? "✅ تم تحويل الفيديو إلى صوت:"
        : "✅ تم تجهيز الفيديو:",
      files: [attachment]
    });

  } catch (error) {
    console.error(error);

    await interaction.editReply(
      `❌ تعذرت معالجة الرابط. تأكد أنه عام ومتاح دون تسجيل دخول، وحاول لاحقاً. الحد الأقصى ${MAX_MB}MB.`
    );

  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

client.once("ready", () => {
  console.log(`J2B MEDIA online: ${client.user.tag}`);
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "لوحة") {
        return interaction.reply(panel());
      }

      if (interaction.commandName === "مساعدة") {
        return interaction.reply({
          content:
            "يدعم الروابط العامة من TikTok وInstagram. " +
            "لا يدعم الحسابات الخاصة أو المحتوى الذي يتطلب تسجيل دخول. " +
            "استخدمه فقط للمحتوى الذي تملك حق تنزيله.",
          ephemeral: true
        });
      }
    }

    if (interaction.isButton()) {
      if (interaction.customId === "help") {
        return interaction.reply({
          content:
            "1- اختر تحميل فيديو أو تحويل MP3.\n" +
            "2- الصق رابطاً عاماً.\n" +
            "3- انتظر تجهيز الملف.\n\n" +
            "لا يمكن تنزيل المحتوى الخاص أو تجاوز الحماية.",
          ephemeral: true
        });
      }

      if (["video", "audio"].includes(interaction.customId)) {
        const isAudio = interaction.customId === "audio";

        const modal = new ModalBuilder()
          .setCustomId(isAudio ? "audio_modal" : "video_modal")
          .setTitle(isAudio ? "تحويل إلى MP3" : "تحميل فيديو");

        const input = new TextInputBuilder()
          .setCustomId("url")
          .setLabel("ضع رابط الفيديو")
          .setPlaceholder("https://...")
          .setStyle(TextInputStyle.Short)
          .setRequired(true);

        modal.addComponents(
          new ActionRowBuilder().addComponents(input)
        );

        return interaction.showModal(modal);
      }
    }

    if (interaction.isModalSubmit()) {
      if (
        interaction.customId === "video_modal" ||
        interaction.customId === "audio_modal"
      ) {
        await interaction.deferReply({ ephemeral: true });

        const url = interaction.fields
          .getTextInputValue("url")
          .trim();

        return downloadMedia(
          interaction,
          url,
          interaction.customId === "audio_modal" ? "audio" : "video"
        );
      }
    }

  } catch (error) {
    console.error(error);

    if (interaction.isRepliable() &&
        !interaction.replied &&
        !interaction.deferred) {
      await interaction.reply({
        content: "حدث خطأ غير متوقع.",
        ephemeral: true
      }).catch(() => {});
    }
  }
});

(async () => {
  try {
    await setupDownloader();
    await registerCommands();
    await client.login(TOKEN);
  } catch (error) {
    console.error("Startup error:", error);
    process.exit(1);
  }
})();

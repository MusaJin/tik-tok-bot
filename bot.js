// TikTok → превью-бот для Telegram (grammY, ESM)
// Ловит TikTok-ссылки в супергруппе с топиками,
// удаляет исходное сообщение и репостит ссылку с заменённым
// доменом В ТУ ЖЕ ТЕМУ (топик), где она была отправлена.

import { Bot } from "grammy";

// === НАСТРОЙКИ ===
const TOKEN = process.env.BOT_TOKEN ?? "8825932485:AAEKX1vsREYnVCfkecL0hTm1GU1M0UvoiZA";

// Сервисы для превью TikTok-ссылок по приоритету.
// Первый в списке — основной, остальные — запасные на случай,
// если очередной сервис перестанет работать (как было с vxtiktok.com).
const SERVICES = ["tnktok.com", "tiktokez.com", "kktiktok.com", "tfxktok.com"];

// Индекс активного сервиса в SERVICES. Хранится только в памяти —
// после перезапуска бота сбрасывается на первый сервис в списке.
let activeServiceIndex = 0;
// =================

const bot = new Bot(TOKEN);

// Ловит любые tiktok-ссылки:
//  - www.tiktok.com/@user/video/123
//  - vm.tiktok.com/XXXX (короткие)
//  - vt.tiktok.com/XXXX
const TIKTOK_REGEX = /https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\/[^\s]+/gi;

function getActiveService() {
  return SERVICES[activeServiceIndex];
}

// Достаём хост ссылки без www., чтобы сравнить с SERVICES
function getHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

// Проверяем, что ссылка уже указывает на один из наших сервисов —
// такие ссылки трогать не нужно, иначе бот будет зацикливаться
// на собственных репостах.
function isServiceLink(url) {
  const host = getHost(url);
  return host !== null && SERVICES.includes(host);
}

// Заменяем домен tiktok.com на активный сервис.
// Логика регулярки сохранена: корректно обрабатывает www., vm. и vt. варианты.
function toServiceLink(url) {
  return url.replace(
    /https?:\/\/(?:www\.)?(?:vm\.|vt\.)?tiktok\.com/i,
    `https://${getActiveService()}`
  );
}

// Проверка, что пользователь — администратор (или создатель) чата
async function isChatAdmin(ctx) {
  try {
    const member = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id);
    return member.status === "administrator" || member.status === "creator";
  } catch (e) {
    console.error("Не смог проверить статус админа:", e.message);
    return false;
  }
}

// Команда /service — просмотр и переключение активного сервиса превью.
// Доступна только администраторам чата.
bot.command("service", async (ctx) => {
  if (!(await isChatAdmin(ctx))) {
    await ctx.reply("Эта команда доступна только администраторам чата.");
    return;
  }

  const arg = ctx.match?.toString().trim();

  // Без аргументов — показываем текущий активный сервис и весь список
  if (!arg) {
    const list = SERVICES.map((service, i) => {
      const mark = i === activeServiceIndex ? " ← активен" : "";
      return `${i + 1}. ${service}${mark}`;
    }).join("\n");
    await ctx.reply(
      `Активный сервис: ${getActiveService()}\n\nСписок сервисов:\n${list}\n\nЧтобы переключить: /service <номер>`
    );
    return;
  }

  // С аргументом — переключаем по номеру
  const num = Number(arg);
  if (!Number.isInteger(num) || num < 1 || num > SERVICES.length) {
    await ctx.reply(`Укажите номер сервиса от 1 до ${SERVICES.length}.`);
    return;
  }

  activeServiceIndex = num - 1;
  await ctx.reply(`Сервис переключён на: ${getActiveService()}`);
});

// Обработка всех текстовых сообщений (в группах с топиками
// сообщения приходят как обычные message, а не channel_post)
bot.on("message:text", async (ctx) => {
  const text = ctx.message.text;
  const matches = text.match(TIKTOK_REGEX);
  if (!matches) return; // нет тикток-ссылок — пропускаем

  // Берём первое совпадение, которое ещё не указывает на наш сервис
  const link = matches.find((m) => !isServiceLink(m));
  if (!link) return; // все совпадения уже обработаны ранее — пропускаем, чтобы не зациклиться

  const serviceLink = toServiceLink(link);

  // ID топика (темы), куда было отправлено сообщение.
  // undefined, если это не форум-группа или сообщение в General.
  const threadId = ctx.message.message_thread_id;

  // Удаляем исходное сообщение
  try {
    await ctx.deleteMessage();
  } catch (e) {
    console.error("Не смог удалить сообщение:", e.message);
  }

  // Репостим ссылку В ТОТ ЖЕ ТОПИК
  try {
    await ctx.api.sendMessage(ctx.chat.id, serviceLink, {
      message_thread_id: threadId,
    });
    console.log(`✅ Запостил в тему ${threadId ?? "General"}: ${serviceLink}`);
  } catch (e) {
    console.error("Не смог отправить сообщение:", e.message);
  }
});

// Логи ошибок grammY
bot.catch((err) => {
  console.error("Ошибка бота:", err.error?.message ?? err);
});

// Запуск
bot.start({
  onStart: () => console.log("🤖 Бот запущен и слушает группу..."),
});

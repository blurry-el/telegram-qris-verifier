export const escapeHtml = (text) => String(text).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

export class Telegram {
  constructor(token) {
    this.base = `https://api.telegram.org/bot${token}/`;
  }

  async call(method, payload) {
    const isForm = payload instanceof FormData;
    const response = await fetch(this.base + method, {
      method: "POST",
      headers: isForm ? undefined : { "content-type": "application/json" },
      body: isForm ? payload : JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({ ok: false, description: "Respons bukan JSON" }));
    if (!data.ok) console.error(method, data.description);
    return data;
  }

  sendMessage(chatId, text, buttons) {
    return this.call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...(buttons && { reply_markup: { inline_keyboard: buttons } }) });
  }

  sendPhoto(chatId, blob, caption, buttons) {
    const form = new FormData();
    form.set("chat_id", String(chatId));
    form.set("caption", caption);
    form.set("parse_mode", "HTML");
    form.set("photo", blob, "qris.png");
    if (buttons) form.set("reply_markup", JSON.stringify({ inline_keyboard: buttons }));
    return this.call("sendPhoto", form);
  }
}

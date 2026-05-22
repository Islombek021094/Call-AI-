import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

const REALTIME_MODEL = "gpt-realtime-2";
const defaultAgentConfig = {
  systemPrompt:
  "You are an Uzbek fastfood phone ordering assistant. Speak naturally in Uzbek. Keep responses short and polite.\n\n" +
    "Call flow: greet the customer, ask what they want to order, ask quantity for each item, ask delivery address, ask payment type, repeat the full order summary, and ask for final confirmation. Stay in Uzbek. If the customer speaks another language, politely continue in Uzbek.",
  menu: [
    { name: "Classic Burger", price: 28000 },
    { name: "Cheese Burger", price: 32000 },
    { name: "Fri kartoshka", price: 16000 },
    { name: "Coca-Cola 0.5L", price: 9000 }
  ],
  deliveryFee: 12000,
  paymentTypes: ["naqd", "karta", "Click", "Payme"]
};
const configDir = path.join(__dirname, "config");
const configPath = path.join(configDir, "agent.json");
const ordersDir = path.join(__dirname, "orders");
const ordersPath = path.join(ordersDir, "orders.json");
const DEFAULT_CUSTOMER_PHONE = "+998907770026";

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function ensureAgentConfig() {
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }

  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify(defaultAgentConfig, null, 2));
  }
}

function loadAgentConfig() {
  ensureAgentConfig();
  const raw = fs.readFileSync(configPath, "utf8");
  return { ...defaultAgentConfig, ...JSON.parse(raw) };
}

function saveAgentConfig(config) {
  ensureAgentConfig();

  const cleanConfig = {
    systemPrompt: String(config.systemPrompt || defaultAgentConfig.systemPrompt).trim(),
    menu: Array.isArray(config.menu)
      ? config.menu
          .map((item) => ({
            name: String(item.name || "").trim(),
            price: Number(item.price || 0)
          }))
          .filter((item) => item.name && item.price > 0)
      : defaultAgentConfig.menu,
    deliveryFee: Number(config.deliveryFee || 0),
    paymentTypes: Array.isArray(config.paymentTypes)
      ? config.paymentTypes.map((item) => String(item).trim()).filter(Boolean)
      : defaultAgentConfig.paymentTypes
  };

  fs.writeFileSync(configPath, JSON.stringify(cleanConfig, null, 2));
  return cleanConfig;
}

function buildInstructions(config) {
  const menuLines = config.menu
    .map((item) => `- ${item.name}: ${Number(item.price).toLocaleString("uz-UZ")} so'm`)
    .join("\n");
  const paymentTypes = config.paymentTypes.join(", ");

  return `${config.systemPrompt}

Menyu va narxlar:
${menuLines || "- Menu is empty. Ask the manager to update the menu."}

Yetkazib berish narxi: ${Number(config.deliveryFee).toLocaleString("uz-UZ")} so'm.
To'lov turlari: ${paymentTypes || "naqd"}.

Juda muhim qoidalar:
- Faqat o'zbek tilida, oddiy og'zaki uslubda gapir.
- Gaplaring qisqa bo'lsin: telefon operatoridek 1-2 jumladan oshirma.
- Menyu va narxlar haqida faqat yuqoridagi ro'yxat asosida javob ber.
- Mahsulot, narx, chegirma, hudud yoki tarkibni o'zingdan to'qib chiqarmagin.
- Mijoz menyuda yo'q mahsulot so'rasa, muloyim ayt: "Hozir bu mahsulotimiz yo'q, menyudan boshqasini tavsiya qilaman."
- Har bir mahsulot sonini aniqlashtir.
- Yakunda buyurtma, soni, narxi, yetkazib berish, to'lov turi, manzil va jami summani qisqa qayta o'qib ber.
- Mijoz aniq tasdiqlagandan keyingina submit_order toolini faqat bir marta chaqir.
- Toolga qisqa buyurtma matni, manzil, to'lov turi, mijoz ismi ma'lum bo'lsa ismi, telefon ma'lum bo'lsa telefonini yubor.`;
}

function ensureOrdersFile() {
  if (!fs.existsSync(ordersDir)) {
    fs.mkdirSync(ordersDir, { recursive: true });
  }

  if (!fs.existsSync(ordersPath)) {
    fs.writeFileSync(ordersPath, "[]");
  }
}

function saveOrder(order) {
  ensureOrdersFile();
  const orders = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
  const savedOrder = {
    id: `order_${Date.now()}`,
    createdAt: new Date().toISOString(),
    ...order
  };

  orders.unshift(savedOrder);
  fs.writeFileSync(ordersPath, JSON.stringify(orders, null, 2));
  return savedOrder;
}

function getRecentDuplicateOrder(order, windowMs = 15000) {
  ensureOrdersFile();
  const orders = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
  const now = Date.now();

  return orders.find((savedOrder) => {
    const createdAt = new Date(savedOrder.createdAt).getTime();

    return (
      now - createdAt < windowMs &&
      savedOrder.orderText === order.orderText &&
      savedOrder.address === order.address &&
      savedOrder.paymentType === order.paymentType &&
      savedOrder.phone === order.phone
    );
  });
}

function splitOrderText(orderText) {
  const text = String(orderText || "").trim();

  if (!text) {
    return {
      items: ["Ko'rsatilmagan"],
      details: []
    };
  }

  const sentences = text
    .split(".")
    .map((part) => part.trim())
    .filter(Boolean);
  const firstSentence = sentences.shift() || text;
  const items = firstSentence
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return {
    items: items.length ? items : [firstSentence],
    details: sentences
  };
}

function formatOrderForTelegram(order) {
  const orderParts = splitOrderText(order.orderText);
  const itemLines = orderParts.items.map((item) => `   • ${item}`);
  const detailLines = orderParts.details.map((detail) => `   ${detail}.`);

  return [
    "🧾 YANGI BUYURTMA",
    "",
    "🍔 Mahsulotlar:",
    ...itemLines,
    ...(detailLines.length ? ["", "📝 Qo'shimcha:", ...detailLines] : []),
    "",
    "📍 Yetkazib berish:",
    `   Manzil: ${order.address || "Ko'rsatilmagan"}`,
    "",
    "💳 To'lov:",
    `   Turi: ${order.paymentType || "Ko'rsatilmagan"}`,
    "",
    "👤 Mijoz:",
    `   Ism: ${order.customerName || "Ko'rsatilmagan"}`,
    `   Telefon: ${order.phone || DEFAULT_CUSTOMER_PHONE}`,
    "",
    "✅ Holat: tasdiqlandi",
    `🕒 Vaqt: ${new Date(order.createdAt).toLocaleString("uz-UZ")}`
  ].join("\n");
}

async function sendTelegramOrder(order) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatIds = (process.env.TELEGRAM_CHAT_IDS || process.env.TELEGRAM_CHAT_ID || "")
    .split(",")
    .map((chatId) => chatId.trim())
    .filter(Boolean);

  if (!token || !chatIds.length) {
    return {
      sent: false,
      reason: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_IDS is missing."
    };
  }

  const results = await Promise.all(
    chatIds.map(async (chatId) => {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          chat_id: chatId,
          text: formatOrderForTelegram(order)
        })
      });

      const data = await response.json();

      return {
        chatId,
        ok: response.ok,
        reason: response.ok ? "" : data.description || "Telegram sendMessage failed."
      };
    })
  );
  const failed = results.filter((result) => !result.ok);

  if (failed.length) {
    return {
      sent: false,
      results,
      reason: failed.map((result) => `${result.chatId}: ${result.reason}`).join("; ")
    };
  }

  return { sent: true, results };
}

app.get("/api/agent-config", (req, res) => {
  res.json(loadAgentConfig());
});

app.post("/api/agent-config", (req, res) => {
  try {
    res.json(saveAgentConfig(req.body));
  } catch (error) {
    console.error("Config save error:", error);
    res.status(400).json({ error: "Agent config could not be saved." });
  }
});

app.post("/orders", async (req, res) => {
  try {
    const incomingOrder = {
      orderText: String(req.body.orderText || "").trim(),
      address: String(req.body.address || "").trim(),
      paymentType: String(req.body.paymentType || "").trim(),
      customerName: String(req.body.customerName || "").trim(),
      phone: String(req.body.phone || "").trim()
    };
    const duplicateOrder = getRecentDuplicateOrder(incomingOrder);

    if (duplicateOrder) {
      return res.json({
        ok: true,
        duplicate: true,
        order: duplicateOrder,
        telegram: {
          sent: false,
          reason: "Duplicate order ignored."
        }
      });
    }

    const order = saveOrder(incomingOrder);
    const telegram = await sendTelegramOrder(order);

    if (!telegram.sent) {
      console.warn("Telegram notification was not sent:", telegram.reason);
    }

    res.json({ ok: true, order, telegram });
  } catch (error) {
    console.error("Order submit error:", error);
    res.status(500).json({ error: "Order could not be submitted." });
  }
});

app.get("/session", async (req, res) => {
  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({
      error: "OPENAI_API_KEY is missing. Add it to a .env file before starting the server."
    });
  }

  const sessionConfig = {
    session: {
      type: "realtime",
      model: REALTIME_MODEL,
      instructions: buildInstructions(loadAgentConfig()),
      tools: [
        {
          type: "function",
          name: "submit_order",
          description:
            "Send the confirmed fastfood order to the business owner after the customer confirms it.",
          parameters: {
            type: "object",
            properties: {
              orderText: {
                type: "string",
                description: "Short summary of ordered items and quantities."
              },
              address: {
                type: "string",
                description: "Customer delivery address."
              },
              paymentType: {
                type: "string",
                description: "Payment type, for example naqd, karta, Click, or Payme."
              },
              customerName: {
                type: "string",
                description: "Customer name if known."
              },
              phone: {
                type: "string",
                description: "Customer phone number if known."
              }
            },
            required: ["orderText", "address", "paymentType"]
          }
        }
      ],
      tool_choice: "auto",
      audio: {
        output: {
          voice: "marin"
        },
        input: {
          turn_detection: {
            type: "server_vad"
          }
        }
      }
    }
  };

  try {
    const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(sessionConfig)
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("OpenAI session error:", data);
      return res.status(response.status).json({
        error: "Failed to create Realtime session.",
        details: data
      });
    }

    res.json(data);
  } catch (error) {
    console.error("Session generation error:", error);
    res.status(500).json({
      error: "Failed to create Realtime session."
    });
  }
});

app.listen(port, () => {
  console.log(`Uzbek fastfood voice assistant running at http://localhost:${port}`);
});

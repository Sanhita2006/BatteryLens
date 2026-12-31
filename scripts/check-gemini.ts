// `npm run check:gemini` — checks YOUR key and model id against the real Gemini API, using the same SDK calls the server makes.
// It prints exactly what happened. It never prints the key.
import "../server/env";
import { GoogleGenAI } from "@google/genai";

const key = (process.env.GEMINI_API_KEY || "").trim();
const model = (process.env.GEMINI_SERVER_MODEL || "").trim() || "gemini-4-hydrogen";
if (!key || key === "MY_GEMINI_API_KEY" || key === "your_gemini_api_key_here") {
  console.error("GEMINI_API_KEY is not set (checked environment, .env.local, .env). Create a key at https://aistudio.google.com/apikey and put it in .env.local.");
  process.exit(2);
}
const ai = new GoogleGenAI({ apiKey: key });
console.log(`Key present (${key.length} chars). Checking model id: ${model}`);
let failed = false;
try {
  const m = await ai.models.get({ model });
  console.log(`models.get OK: ${m.name ?? model}`);
} catch (e) {
  failed = true;
  console.error(`models.get FAILED: ${(e as Error).message.slice(0, 300)}`);
}
try {
  const r: any = await (ai as any).interactions.create({ model, input: "Reply with the single word: ok", store: false });
  const text = r?.output_text ?? JSON.stringify(r?.outputs ?? r).slice(0, 200);
  console.log(`interactions.create OK (the call the server uses). Reply: ${String(text).slice(0, 80)}`);
} catch (e) {
  failed = true;
  console.error(`interactions.create FAILED: ${(e as Error).message.slice(0, 300)}`);
}
if (failed) {
  try {
    const names: string[] = [];
    for await (const m of await ai.models.list()) if (/gemini/i.test(m.name ?? "")) names.push((m.name ?? "").replace("models/", ""));
    console.error(`Models your key can see (first 15): ${names.slice(0, 15).join(", ") || "none"}\nSet GEMINI_SERVER_MODEL to one of them (for example gemini-2.5-flash) in .env.local.`);
  } catch (e) {
    console.error(`Could not list models either: ${(e as Error).message.slice(0, 200)}`);
  }
  process.exit(1);
}
console.log("Gemini configuration verified for this key and model.");

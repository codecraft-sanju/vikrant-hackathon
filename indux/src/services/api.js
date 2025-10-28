import axios from "axios";

const api = axios.create({
  baseURL: "https://full-ai-inventory.onrender.com", // 🔥 direct call, no proxy
});

// ================== API ==================
export const getForecast = async (params) => {
  const res = await api.post("/forecast", params);
  return res.data;
};

export const retrainModel = async (file, onProgress) => {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("https://full-ai-inventory.onrender.com/retrain", {
    method: "POST",
    body: form,
  });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop();
    for (const p of parts) {
      if (!p.trim()) continue;
      const line = p.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      const payload = line.replace(/^data:\s*/, "");
      if (payload.startsWith("[PROGRESS]")) {
        onProgress?.(payload.replace("[PROGRESS]", "").trim());
      } else if (payload.startsWith("[RESULT]")) {
        const result = JSON.parse(payload.replace("[RESULT]", "").trim());
        return result;
      }
    }
  }
};

export const getModelStatus = async () =>
  (await api.get("/model/status")).data;

export const getProducts = async () => (await api.get("/dataset/products")).data;

export const getPlotUrl = () => "https://full-ai-inventory.onrender.com/plot";

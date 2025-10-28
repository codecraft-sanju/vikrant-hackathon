import React, { useEffect, useRef, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, AreaChart,
} from "recharts";

// ====== Config ======
const API = {
  health: "/api/",
  forecast: "/api/forecast",
  plot: "/api/plot",
  retrain: "/api/retrain",
  modelStatus: "/api/model/status",
  products: "/api/dataset/products",
};

// Small helpers
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = (o) => JSON.stringify(o, null, 2);

export default function App() {
  // ====== App State ======
  const [activeTab, setActiveTab] = useState("forecast");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [debug, setDebug] = useState([]);

  // Forecast data
  const [forecastBody, setForecastBody] = useState({
    days: 7,
    product_id: "",
    category: "",
    region: "",
    min_rating: "",
    max_price: "",
    min_discount: "",
  });
  const [forecastRes, setForecastRes] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [plotUrl, setPlotUrl] = useState("");

  // Retrain + Monitor + Health
  const [csvFile, setCsvFile] = useState(null);
  const [retrainProgress, setRetrainProgress] = useState([]);
  const [retrainResult, setRetrainResult] = useState(null);
  const [modelStatus, setModelStatus] = useState(null);
  const [productList, setProductList] = useState(null);
  const [health, setHealth] = useState(null);
  const abortRef = useRef(null);

  // ====== Logger ======
  const log = (msg, obj) => {
    const line = obj ? `${msg} ${typeof obj === "string" ? obj : j(obj)}` : msg;
    console.log(`[UI] ${msg}`, obj ?? "");
    setDebug((d) => [line, ...d].slice(0, 200));
  };

  // ====== Helpers ======
  async function getJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} ${res.status}`);
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("application/json")) return await res.json();
    return await res.text();
  }

  async function postJSON(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  }

  // ====== API Actions ======
  const runHealth = async () => {
    try {
      setLoading(true);
      const data = await getJSON(API.health);
      setHealth(data);
      setToast("Health OK ✅");
      log("Health", data);
    } catch (e) {
      setToast("Health fail ❌");
      log("Health err", String(e));
    } finally {
      setLoading(false);
    }
  };

  const refreshProducts = async () => {
    try {
      const data = await getJSON(API.products);
      setProductList(data);
    } catch (e) {
      log("Products err", String(e));
    }
  };

  const refreshModelStatus = async () => {
    try {
      const data = await getJSON(API.modelStatus);
      setModelStatus(data);
    } catch (e) {
      log("Model status err", String(e));
    }
  };

  const sanitizeForecastBody = (b) => {
    const out = { ...b };
    ["days", "min_rating", "max_price", "min_discount"].forEach((k) => {
      if (out[k] !== "" && !isNaN(Number(out[k]))) out[k] = Number(out[k]);
      else delete out[k];
    });
    ["product_id", "category", "region"].forEach((k) => {
      if (!out[k]) delete out[k];
    });
    return out;
  };

  const submitForecast = async () => {
    try {
      setLoading(true);
      setForecastRes(null);
      setChartData([]);
      const data = await postJSON(API.forecast, sanitizeForecastBody(forecastBody));
      setForecastRes(data);

      // Convert Forecast object into array for chart
      if (data.Forecast) {
        const arr = Object.entries(data.Forecast).map(([date, v]) => ({
          date,
          forecast: v.forecast,
          lower: v.lower_bound,
          upper: v.upper_bound,
        }));
        setChartData(arr);
      }

      setPlotUrl(`${API.plot}?t=${Date.now()}`);
      setToast("Forecast done ✅");
      log("Forecast", data);
    } catch (e) {
      setToast("Forecast failed ❌");
      log("Forecast error", String(e));
    } finally {
      setLoading(false);
    }
  };

  const doRetrain = async () => {
    if (!csvFile) return alert("Pick a CSV first");
    const form = new FormData();
    form.append("file", csvFile);
    setRetrainProgress([]);
    setRetrainResult(null);
    setToast("Retraining started...");

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const res = await fetch(API.retrain, { method: "POST", body: form, signal: ctrl.signal });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const parts = buf.split("\n\n");
      buf = parts.pop() || "";
      for (const p of parts) {
        const line = p.split("\n").find((l) => l.startsWith("data:"));
        if (!line) continue;
        const payload = line.replace(/^data:\s*/, "");
        if (payload.startsWith("[PROGRESS]")) {
          setRetrainProgress((arr) => [...arr, payload.replace("[PROGRESS]", "").trim()]);
        } else if (payload.startsWith("[RESULT]")) {
          try {
            const result = JSON.parse(payload.replace("[RESULT]", "").trim());
            setRetrainResult(result);
            setToast("Retrain done ✅");
          } catch (e) {}
        }
      }
    }
    await refreshModelStatus();
    await refreshProducts();
  };

  // ====== Boot ======
  useEffect(() => {
    runHealth();
    refreshProducts();
    refreshModelStatus();
  }, []);

  const Tab = ({ id, label }) => (
    <button
      onClick={() => setActiveTab(id)}
      className={`px-3 py-2 rounded-md border text-sm ${
        activeTab === id ? "bg-black text-white" : "hover:bg-gray-100"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-gray-50">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white border-b backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex justify-between items-center">
          <h1 className="font-bold text-lg sm:text-xl">
            Inventory Forecast & Retrain — <span className="text-gray-600">v2.0.0</span>
          </h1>
          <div className="flex gap-2">
            <Tab id="forecast" label="Forecast" />
            <Tab id="retrain" label="Retrain" />
            <Tab id="monitor" label="Monitor" />
            <Tab id="health" label="Health" />
          </div>
        </div>
      </header>

      {toast && (
        <div
          className="fixed top-20 right-4 bg-black text-white px-4 py-2 rounded-md shadow cursor-pointer"
          onClick={() => setToast(null)}
        >
          {toast}
        </div>
      )}

      {/* Main Body */}
      <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
        {/* FORECAST */}
        {activeTab === "forecast" && (
          <section className="grid lg:grid-cols-2 gap-6">
            <div className="border rounded-xl p-4 bg-white shadow-sm">
              <h2 className="font-semibold text-lg mb-3">Forecast Parameters</h2>
              <div className="grid grid-cols-2 gap-3">
                {Object.keys(forecastBody).map((key) => (
                  <Field
                    key={key}
                    label={key}
                    value={forecastBody[key]}
                    onChange={(v) => setForecastBody((s) => ({ ...s, [key]: v }))}
                  />
                ))}
              </div>
              <div className="flex items-center gap-3 mt-4">
                <button
                  onClick={submitForecast}
                  disabled={loading}
                  className="px-4 py-2 rounded-lg bg-black text-white hover:opacity-90 disabled:opacity-50"
                >
                  {loading ? "Working..." : "Get Forecast"}
                </button>
                <button
                  onClick={() => {
                    setForecastRes(null);
                    setChartData([]);
                  }}
                  className="px-4 py-2 rounded-lg border hover:bg-gray-50"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="border rounded-xl p-4 bg-white shadow-sm">
              <h2 className="font-semibold text-lg mb-3">Forecast Result</h2>
              {!forecastRes && <p>No result yet.</p>}

              {forecastRes && (
                <>
                  <pre className="text-xs bg-gray-900 text-green-200 p-3 rounded-lg overflow-auto max-h-[250px]">
                    {j(forecastRes)}
                  </pre>

                  {chartData.length > 0 && (
                    <div className="mt-4">
                      <h3 className="font-medium mb-2">📈 Forecast Chart</h3>
                      <ResponsiveContainer width="100%" height={300}>
                        <AreaChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="date" />
                          <YAxis />
                          <Tooltip />
                          {/* shaded confidence region */}
                          <Area
                            type="monotone"
                            dataKey="upper"
                            stroke="none"
                            fill="#82ca9d"
                            fillOpacity={0.3}
                          />
                          <Area
                            type="monotone"
                            dataKey="lower"
                            stroke="none"
                            fill="#8884d8"
                            fillOpacity={0.3}
                          />
                          <Line
                            type="monotone"
                            dataKey="forecast"
                            stroke="#000"
                            strokeWidth={2}
                            dot={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>

                      <div className="flex gap-2 mt-3">
                        <a
                          href={API.plot}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-md border hover:bg-gray-50"
                        >
                          View PNG Plot
                        </a>
                        <button
                          onClick={() => setPlotUrl(`${API.plot}?t=${Date.now()}`)}
                          className="px-3 py-1.5 rounded-md border hover:bg-gray-50"
                        >
                          Refresh PNG
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        )}

        {/* RETRAIN */}
        {activeTab === "retrain" && (
          <section className="grid lg:grid-cols-2 gap-6">
            <div className="border rounded-xl p-4 bg-white shadow-sm">
              <h2 className="font-semibold mb-3">Retrain Model</h2>
              <input
                type="file"
                accept=".csv"
                onChange={(e) => setCsvFile(e.target.files[0])}
              />
              <button
                onClick={doRetrain}
                className="mt-3 px-4 py-2 rounded-md bg-black text-white"
              >
                Start Retrain
              </button>
            </div>
            <div className="border rounded-xl p-4 bg-white shadow-sm">
              <h3 className="font-semibold mb-2">Progress</h3>
              <div className="bg-gray-50 p-3 border h-40 overflow-auto text-xs">
                {retrainProgress.map((p, i) => (
                  <div key={i}>• {p}</div>
                ))}
              </div>
              {retrainResult && (
                <pre className="text-xs bg-gray-900 text-blue-200 mt-3 p-3 rounded-md">
                  {j(retrainResult)}
                </pre>
              )}
            </div>
          </section>
        )}

        {/* MONITOR */}
        {activeTab === "monitor" && (
          <section className="grid lg:grid-cols-2 gap-6">
            <Box title="Model Status" data={modelStatus} refresh={refreshModelStatus} />
            <Box title="Products" data={productList} refresh={refreshProducts} />
          </section>
        )}

        {/* HEALTH */}
        {activeTab === "health" && (
          <section className="grid lg:grid-cols-2 gap-6">
            <Box title="Health" data={health} refresh={runHealth} />
            <Box title="Debug Log" data={debug.join("\n")} clear={() => setDebug([])} />
          </section>
        )}
      </main>
    </div>
  );
}

// 🔹 Reusable Components
function Field({ label, value, onChange }) {
  return (
    <label className="flex flex-col text-xs gap-1">
      <span className="uppercase tracking-wide text-gray-600">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="border rounded-md px-2 py-1 text-sm focus:ring-2 focus:ring-black/30 outline-none"
      />
    </label>
  );
}

function Box({ title, data, refresh, clear }) {
  return (
    <div className="border rounded-xl p-4 bg-white shadow-sm">
      <div className="flex justify-between items-center mb-2">
        <h2 className="font-semibold">{title}</h2>
        {refresh && (
          <button onClick={refresh} className="text-sm border px-2 py-1 rounded-md">
            Refresh
          </button>
        )}
        {clear && (
          <button onClick={clear} className="text-sm border px-2 py-1 rounded-md">
            Clear
          </button>
        )}
      </div>
      {data ? (
        <pre className="text-xs bg-gray-900 text-yellow-200 p-3 rounded-md overflow-auto max-h-[300px]">
          {typeof data === "string" ? data : j(data)}
        </pre>
      ) : (
        <p className="text-sm text-gray-600">—</p>
      )}
    </div>
  );
}

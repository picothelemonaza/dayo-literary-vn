import React, { useState, useEffect, useRef } from "react";
import { 
  Settings, BookOpen, RotateCcw, Send, Sparkles, MapPin, 
  Clock, X, Key, Shield, Zap, ChevronRight, MessageSquare
} from "lucide-react";
import { 
  DEFAULT_PREMISES, 
  generateScenario, 
  buildActorSystemPrompt, 
  extractStateUpdate 
} from "./services/dayoEngine";
import { streamGemini, testApiKey } from "./services/geminiService";
import "./App.css";

export default function App() {
  // Settings
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("dayo_api_key") || "");
  const [model, setModel] = useState(() => localStorage.getItem("dayo_model") || "gemini-3.8-flash");
  
  // Game state
  const [ledger, setLedger] = useState(() => {
    const saved = localStorage.getItem("dayo_current_ledger");
    return saved ? JSON.parse(saved) : null;
  });

  const [messages, setMessages] = useState(() => {
    const saved = localStorage.getItem("dayo_messages");
    return saved ? JSON.parse(saved) : [];
  });

  // UI States
  const [inputVal, setInputVal] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [showLedger, setShowLedger] = useState(false);
  const [showNewGame, setShowNewGame] = useState(false);
  const [customPremise, setCustomPremise] = useState("");
  const [selectedPreset, setSelectedPreset] = useState("secret");
  const [apiTesting, setApiTesting] = useState(false);
  const [apiStatus, setApiStatus] = useState(null);

  const chatEndRef = useRef(null);

  // Sync to local storage
  useEffect(() => {
    if (apiKey) localStorage.setItem("dayo_api_key", apiKey);
    localStorage.setItem("dayo_model", model);
  }, [apiKey, model]);

  useEffect(() => {
    if (ledger) localStorage.setItem("dayo_current_ledger", JSON.stringify(ledger));
  }, [ledger]);

  useEffect(() => {
    localStorage.setItem("dayo_messages", JSON.stringify(messages));
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  // Prompt settings on start if no key
  useEffect(() => {
    if (!apiKey) setShowSettings(true);
  }, []);

  // Handle start new scenario
  const handleStartScenario = async () => {
    if (!apiKey) {
      setShowSettings(true);
      return;
    }

    setIsGenerating(true);
    setShowNewGame(false);

    try {
      const premiseObj = DEFAULT_PREMISES.find(p => p.id === selectedPreset);
      const chosenPremise = customPremise.trim() || premiseObj?.desc || "User lộ bí mật";

      const newLedger = await generateScenario({
        apiKey,
        model,
        premiseText: chosenPremise
      });

      newLedger.established_facts = newLedger.established_facts || [];
      newLedger.known_entities = newLedger.known_entities || [];
      newLedger.pending_consequences = newLedger.pending_consequences || [];

      setLedger(newLedger);

      // Initial opening message from Character
      const firstMsg = {
        id: "msg_" + Date.now(),
        sender: "bot",
        text: newLedger.opening_message,
        time: newLedger.clock_time,
        ledgerSnapshot: JSON.parse(JSON.stringify(newLedger))
      };

      setMessages([firstMsg]);
    } catch (err) {
      alert("Lỗi khởi tạo kịch bản: " + (err.message || err));
    } finally {
      setIsGenerating(false);
    }
  };

  // Handle Send Message
  const handleSend = async (e) => {
    e?.preventDefault();
    if (!inputVal.trim() || isGenerating || !ledger) return;

    if (!apiKey) {
      setShowSettings(true);
      return;
    }

    const userText = inputVal.trim();
    setInputVal("");

    const userMsg = {
      id: "msg_" + Date.now(),
      sender: "user",
      text: userText,
      time: ledger.clock_time,
      ledgerSnapshot: JSON.parse(JSON.stringify(ledger))
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setIsGenerating(true);
    setStreamingText("");

    try {
      // 1. Build context
      const systemInstruction = buildActorSystemPrompt(ledger);
      
      // Last 6 messages formatted for Gemini
      const recentHistory = newMessages.slice(-6).map(m => ({
        role: m.sender === "user" ? "user" : "model",
        parts: [{ text: m.text }]
      }));

      // 2. Stream Actor Response
      const fullResponse = await streamGemini({
        apiKey,
        model,
        systemInstruction,
        contents: recentHistory,
        temperature: 0.88,
        onChunk: (chunk, accText) => {
          setStreamingText(accText);
        }
      });

      // 3. Save Bot message with snapshot
      const botMsg = {
        id: "msg_" + Date.now(),
        sender: "bot",
        text: fullResponse,
        time: ledger.clock_time,
        ledgerSnapshot: JSON.parse(JSON.stringify(ledger))
      };

      setMessages(prev => [...prev, botMsg]);
      setStreamingText("");

      // 4. Background State Extractor (Async Sync to Ledger)
      extractStateUpdate({
        apiKey,
        model,
        currentLedger: ledger,
        lastUserMessage: userText,
        lastAssistantMessage: fullResponse
      }).then(update => {
        if (!update) return;
        setLedger(prev => {
          if (!prev) return prev;
          const updated = { ...prev };
          
          if (update.new_facts?.length) {
            updated.established_facts = [...(updated.established_facts || []), ...update.new_facts];
          }
          if (update.new_side_characters?.length) {
            updated.known_entities = [...(updated.known_entities || []), ...update.new_side_characters];
          }
          if (update.new_consequences?.length) {
            updated.pending_consequences = [...(updated.pending_consequences || []), ...update.new_consequences];
          }
          if (update.metrics_delta) {
            updated.metrics = {
              trust: Math.max(0, Math.min(100, (updated.metrics?.trust || 50) + (update.metrics_delta.trust || 0))),
              tension: Math.max(0, Math.min(100, (updated.metrics?.tension || 50) + (update.metrics_delta.tension || 0))),
              emotional_intimacy: updated.metrics?.emotional_intimacy || 50
            };
          }
          return updated;
        });
      });

    } catch (err) {
      alert("Lỗi phản hồi từ AI: " + (err.message || err));
    } finally {
      setIsGenerating(false);
      setStreamingText("");
    }
  };

  // Rewind / Undo timeline
  const handleRewind = (index) => {
    if (confirm("Bạn có muốn quay ngược thời gian về lượt trò chuyện này không?")) {
      const targetMsg = messages[index];
      if (targetMsg?.ledgerSnapshot) {
        setLedger(JSON.parse(JSON.stringify(targetMsg.ledgerSnapshot)));
      }
      // Keep messages up to this index
      setMessages(messages.slice(0, index + 1));
    }
  };

  // Test API Key
  const handleTestKey = async () => {
    if (!apiKey) return;
    setApiTesting(true);
    setApiStatus(null);
    try {
      await testApiKey(apiKey, model);
      setApiStatus({ ok: true, msg: "Kết nối thành công! Sẵn sàng chơi." });
    } catch (err) {
      setApiStatus({ ok: false, msg: err.message });
    } finally {
      setApiTesting(false);
    }
  };

  return (
    <div className="dayo-phone-frame">
      {/* Top Header */}
      <header className="dayo-header">
        <div className="header-meta">
          <div className="header-title-row">
            <span className="char-name">{ledger?.character?.name || "Project Dayo"}</span>
            {ledger?.clock_time && (
              <span className="badge-time">
                <Clock size={11} />
                {ledger.clock_time.split(",")[0] || ledger.clock_time}
              </span>
            )}
          </div>
          <div className="header-location">
            <MapPin size={12} />
            <span>{ledger?.location?.name || "Chưa bắt đầu kịch bản"}</span>
          </div>
        </div>

        <div className="header-actions">
          <button 
            className="btn-icon" 
            title="Kịch bản mới"
            onClick={() => setShowNewGame(true)}
          >
            <Sparkles size={18} />
          </button>

          <button 
            className={`btn-icon ${showLedger ? "active" : ""}`} 
            title="Sổ tay cốt truyện"
            onClick={() => setShowLedger(!showLedger)}
            disabled={!ledger}
          >
            <BookOpen size={18} />
          </button>

          <button 
            className="btn-icon" 
            title="Cài đặt API Key"
            onClick={() => setShowSettings(true)}
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      {/* Main Chat Scroll */}
      <div className="dayo-chat-scroll">
        {!ledger && (
          <div className="empty-view">
            <Sparkles size={48} color="#818cf8" style={{ marginBottom: 8 }} />
            <div className="empty-title">Project Dayo</div>
            <div className="empty-sub">
              Trải nghiệm nhập vai thế giới thực: Tự sinh kịch bản, trí nhớ vĩnh cửu, Show Don't Tell và không văn mẫu.
            </div>
            <button className="btn-primary" onClick={() => setShowNewGame(true)}>
              <Zap size={18} /> Bắt đầu kịch bản mới
            </button>
          </div>
        )}

        {messages.map((m, idx) => (
          <div key={m.id} className={`msg-wrapper ${m.sender}`}>
            <div className="msg-bubble">
              {m.text}
            </div>
            <div className="msg-meta-row">
              <span>{m.sender === "user" ? "Bạn" : ledger?.character?.name}</span>
              {idx > 0 && (
                <button className="btn-rewind" onClick={() => handleRewind(idx)}>
                  <RotateCcw size={10} /> Quay lại đây
                </button>
              )}
            </div>
          </div>
        ))}

        {/* Streaming text bubble */}
        {isGenerating && streamingText && (
          <div className="msg-wrapper bot">
            <div className="msg-bubble">
              {streamingText}
              <span className="typing-cursor"></span>
            </div>
          </div>
        )}

        {isGenerating && !streamingText && (
          <div className="msg-wrapper bot">
            <div className="msg-bubble" style={{ color: "#94a3b8", fontStyle: "italic" }}>
              {ledger?.character?.name || "Nhân vật"} đang suy nghĩ...
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Bottom Input */}
      {ledger && (
        <form className="dayo-input-bar" onSubmit={handleSend}>
          <input 
            type="text" 
            className="input-box"
            placeholder={`Đáp lại ${ledger?.character?.name}...`}
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            disabled={isGenerating}
          />
          <button 
            type="submit" 
            className="btn-send"
            disabled={!inputVal.trim() || isGenerating}
          >
            <Send size={18} />
          </button>
        </form>
      )}

      {/* MODAL 1: SỔ TAY CỐT TRUYỆN (STORY LEDGER) */}
      {showLedger && ledger && (
        <div className="dayo-modal-overlay" onClick={() => setShowLedger(false)}>
          <div className="dayo-drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-header">
              <div className="drawer-title">
                <BookOpen size={20} color="#818cf8" /> Sổ Tay Cốt Truyện & Trí Nhớ
              </div>
              <button className="btn-icon" onClick={() => setShowLedger(false)}>
                <X size={18} />
              </button>
            </div>

            {/* Metrics */}
            <div className="metrics-grid">
              <div className="metric-card">
                <div className="metric-label">Tin tưởng</div>
                <div className="metric-val" style={{ color: "#38bdf8" }}>{ledger.metrics?.trust || 0}%</div>
                <div className="metric-bar-bg">
                  <div className="metric-bar-fill" style={{ width: `${ledger.metrics?.trust || 0}%`, background: "#38bdf8" }} />
                </div>
              </div>

              <div className="metric-card">
                <div className="metric-label">Căng thẳng</div>
                <div className="metric-val" style={{ color: "#f43f5e" }}>{ledger.metrics?.tension || 0}%</div>
                <div className="metric-bar-bg">
                  <div className="metric-bar-fill" style={{ width: `${ledger.metrics?.tension || 0}%`, background: "#f43f5e" }} />
                </div>
              </div>

              <div className="metric-card">
                <div className="metric-label">Thân mật</div>
                <div className="metric-val" style={{ color: "#ec4899" }}>{ledger.metrics?.emotional_intimacy || 0}%</div>
                <div className="metric-bar-bg">
                  <div className="metric-bar-fill" style={{ width: `${ledger.metrics?.emotional_intimacy || 0}%`, background: "#ec4899" }} />
                </div>
              </div>
            </div>

            {/* Active stakes */}
            <div className="section-card">
              <div className="section-label">Bí mật & Nút thắt nguy cấp</div>
              <div className="section-content">
                <strong>Vấn đề:</strong> {ledger.active_scenario?.core_secret}<br />
                <strong>Người phát hiện:</strong> {ledger.active_scenario?.revealed_by}<br />
                <strong>Nguy cơ:</strong> {ledger.active_scenario?.immediate_stakes}
              </div>
            </div>

            {/* Power Dynamics */}
            <div className="section-card">
              <div className="section-label">Cán cân quyền lực & Giai cấp</div>
              <div className="section-content">
                <strong>Thế chủ động:</strong> {ledger.power_dynamics?.dominant}<br />
                <strong>Đòn bẩy:</strong> {ledger.power_dynamics?.leverage}
              </div>
            </div>

            {/* Established Facts */}
            <div className="section-card">
              <div className="section-label">Sự thật đã xác lập ({ledger.established_facts?.length || 0})</div>
              <div className="section-content">
                {ledger.established_facts?.length ? (
                  <ul style={{ paddingLeft: 18, marginTop: 4 }}>
                    {ledger.established_facts.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                ) : "Chưa có sự thật phụ phát sinh."}
              </div>
            </div>

            {/* Known side characters */}
            <div className="section-card">
              <div className="section-label">Nhân vật phụ còn tồn tại ({ledger.known_entities?.length || 0})</div>
              <div className="section-content">
                {ledger.known_entities?.length ? (
                  <ul style={{ paddingLeft: 18, marginTop: 4 }}>
                    {ledger.known_entities.map((e, i) => (
                      <li key={i}><strong>{e.name}</strong> ({e.role}): {e.status}</li>
                    ))}
                  </ul>
                ) : "Chưa có nhân vật phụ xuất hiện."}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: TẠO KỊCH BẢN MỚI */}
      {showNewGame && (
        <div className="dayo-modal-overlay" onClick={() => setShowNewGame(false)}>
          <div className="dayo-drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-header">
              <div className="drawer-title">
                <Sparkles size={20} color="#818cf8" /> Khởi Tạo Kịch Bản Biến Thiên
              </div>
              <button className="btn-icon" onClick={() => setShowNewGame(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ fontSize: 13, color: "#94a3b8" }}>
              Cùng 1 chủ đề, AI Đạo diễn sẽ tự động gieo xúc xắc ngẫu nhiên địa điểm, ai là người phát hiện, mốc giờ và lời thoại mở đầu.
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {DEFAULT_PREMISES.map(p => (
                <div 
                  key={p.id}
                  className={`preset-card ${selectedPreset === p.id ? "selected" : ""}`}
                  onClick={() => { setSelectedPreset(p.id); setCustomPremise(""); }}
                >
                  <div className="preset-title">{p.title}</div>
                  <div className="preset-desc">{p.desc}</div>
                </div>
              ))}
            </div>

            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>Hoặc tự gõ hạt giống kịch bản theo ý bạn:</div>
              <input 
                type="text" 
                className="input-box" 
                style={{ width: "100%" }}
                placeholder="VD: Bị người yêu cũ bắt gặp đi ăn với sếp tại rooftop..."
                value={customPremise}
                onChange={e => setCustomPremise(e.target.value)}
              />
            </div>

            <button 
              className="btn-primary" 
              onClick={handleStartScenario}
              disabled={isGenerating}
            >
              {isGenerating ? "AI Đạo Diễn đang tạo thế giới..." : "Bắt đầu nhập vai ngay"}
            </button>
          </div>
        </div>
      )}

      {/* MODAL 3: CÀI ĐẶT API KEY */}
      {showSettings && (
        <div className="dayo-modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="dayo-drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-header">
              <div className="drawer-title">
                <Key size={20} color="#818cf8" /> Cài Đặt Gemini API Key
              </div>
              <button className="btn-icon" onClick={() => setShowSettings(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ fontSize: 13, color: "#94a3b8", lineHeight: 1.5 }}>
              Khách tự nhập API Key cá nhân của mình. Key được lưu an toàn trực tiếp trên điện thoại của bạn, không gửi qua bất kỳ máy chủ trung gian nào.
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: "#cbd5e1" }}>Google Gemini API Key:</label>
              <input 
                type="password"
                className="input-box"
                style={{ width: "100%" }}
                placeholder="AIzaSy..."
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
              />
              <div style={{ fontSize: 11, color: "#818cf8", marginTop: 2 }}>
                💡 <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" style={{ color: "#a5b4fc" }}>
                  Bấm vào đây để lấy Gemini API Key MIỄN PHÍ
                </a>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: "#cbd5e1" }}>Mô Hình AI (Chọn hoặc tự gõ tên Model):</label>
              <div style={{ display: "flex", gap: 8 }}>
                <select 
                  className="input-box" 
                  value={["gemini-3.8-flash", "gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-pro"].includes(model) ? model : "custom"} 
                  onChange={e => {
                    if (e.target.value !== "custom") setModel(e.target.value);
                  }}
                  style={{ flex: 1, background: "#1e293b", cursor: "pointer" }}
                >
                  <option value="gemini-3.8-flash">Gemini 3.8 Flash (Mặc định: Tối ưu)</option>
                  <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                  <option value="gemini-1.5-flash">Gemini 1.5 Flash</option>
                  <option value="gemini-1.5-pro">Gemini 1.5 Pro</option>
                  <option value="custom">Tự gõ model khác...</option>
                </select>
              </div>
              <input 
                type="text"
                className="input-box"
                style={{ width: "100%", marginTop: 4 }}
                placeholder="Tên model (VD: gemini-1.5-flash, gemini-2.0-flash-exp...)"
                value={model}
                onChange={e => setModel(e.target.value.trim())}
              />
            </div>

            {apiStatus && (
              <div style={{ 
                padding: "8px 12px", 
                borderRadius: 8, 
                fontSize: 12,
                background: apiStatus.ok ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)",
                color: apiStatus.ok ? "#34d399" : "#f87171",
                border: `1px solid ${apiStatus.ok ? "rgba(16, 185, 129, 0.3)" : "rgba(239, 68, 68, 0.3)"}`
              }}>
                {apiStatus.msg}
              </div>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
              <button 
                type="button" 
                className="btn-primary" 
                style={{ flex: 1, background: "rgba(255, 255, 255, 0.1)", border: "1px solid var(--bg-card-border)" }}
                onClick={handleTestKey}
                disabled={apiTesting || !apiKey}
              >
                {apiTesting ? "Đang kiểm tra..." : "Kiểm tra kết nối"}
              </button>
              <button 
                type="button" 
                className="btn-primary" 
                style={{ flex: 1 }}
                onClick={() => setShowSettings(false)}
              >
                Lưu & Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

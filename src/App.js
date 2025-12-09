import React, { useEffect, useRef, useState } from "react";

// IntervalTimerUI — no music, but:
// - Presets saved in localStorage
// - You can add custom timers (40s, 75s, etc.)
// - Break time editable (5s, 10s...)
// - Voice announcement + beep sound
// - Mute + Voice toggles

const LOCAL_KEYS = {
  PRESETS: "interval_timer_presets_v1",
  BREAK: "interval_timer_break_v1",
};

function IntervalTimerUI() {
  const DEFAULT_PRESETS = [30, 40, 60, 120];

  const loadPresets = () => {
    if (typeof window === "undefined") return DEFAULT_PRESETS;
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.PRESETS);
      if (!raw) return DEFAULT_PRESETS;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((n) => typeof n === "number"))
        return parsed;
      return DEFAULT_PRESETS;
    } catch (e) {
      return DEFAULT_PRESETS;
    }
  };

  const loadBreak = () => {
    if (typeof window === "undefined") return 5;
    try {
      const raw = localStorage.getItem(LOCAL_KEYS.BREAK);
      if (!raw) return 5;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? Math.floor(n) : 5;
    } catch (e) {
      return 5;
    }
  };

  const [presets, setPresets] = useState(loadPresets);
  const [mainDuration, setMainDuration] = useState(presets[0] || 60);
  const [timeLeft, setTimeLeft] = useState(mainDuration);
  const [running, setRunning] = useState(false);
  const [isBreak, setIsBreak] = useState(false);
  const [loops, setLoops] = useState(0);
  const [muted, setMuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [breakDuration, setBreakDuration] = useState(loadBreak);

  const intervalRef = useRef(null);
  const startedRef = useRef(false);

  const format = (s) => {
    const mm = Math.floor(s / 60)
      .toString()
      .padStart(2, "0");
    const ss = Math.floor(s % 60)
      .toString()
      .padStart(2, "0");
    return `${mm}:${ss}`;
  };

  // save presets in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_KEYS.PRESETS, JSON.stringify(presets));
    } catch {}
  }, [presets]);

  // save break duration in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_KEYS.BREAK, String(breakDuration));
    } catch {}
  }, [breakDuration]);

  const addPreset = (n) => {
    if (!Number.isFinite(n) || n <= 0) return;
    setPresets((prev) => {
      const filtered = prev.filter((x) => x !== n);
      const next = [n, ...filtered].slice(0, 12);
      return next;
    });
  };

  const removePreset = (n) => {
    setPresets((prev) => prev.filter((p) => p !== n));
    if (mainDuration === n) {
      const remaining = presets.filter((p) => p !== n);
      const next = remaining[0] || 60;
      setMainDuration(next);
      setTimeLeft(next);
    }
  };

  const playBeep = (duration = 150, frequency = 880, type = "sine") => {
    if (muted) return;
    try {
      const AudioContext =
        window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioContext();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = frequency;
      o.connect(g);
      g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(
        0.2,
        ctx.currentTime + 0.01
      );
      o.start();
      g.gain.exponentialRampToValueAtTime(
        0.0001,
        ctx.currentTime + duration / 1000
      );
      setTimeout(() => {
        o.stop();
        ctx.close();
      }, duration + 20);
    } catch (e) {
      // audio not available, ignore
    }
  };

  const speak = (text) => {
    if (muted || !voiceEnabled) return;
    if (!("speechSynthesis" in window)) return;
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1;
    utter.pitch = 1;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  };

  const start = () => {
    addPreset(mainDuration);
    setTimeLeft(mainDuration);
    setIsBreak(false);
    setRunning(true);
    startedRef.current = true;
  };

  const stop = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setRunning(false);
    setIsBreak(false);
    setTimeLeft(mainDuration);
    startedRef.current = false;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  const pause = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setRunning(false);
  };

  const resume = () => {
    setRunning(true);
  };

  useEffect(() => {
    if (!running) return;

    intervalRef.current = window.setInterval(() => {
      setTimeLeft((prevLeft) => {
        if (prevLeft <= 1) {
          if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }

          if (!isBreak) {
            // work finished → start break
            setIsBreak(true);
            playBeep(200, 440, "square");
            speak(`Break started for ${breakDuration} seconds`);
            return breakDuration;
          } else {
            // break finished → start work again
            setIsBreak(false);
            setLoops((l) => l + 1);
            playBeep(220, 1000, "sine");
            speak("Break ended. Timer resumed");
            setTimeout(() => {
              if (startedRef.current) setRunning(true);
            }, 250);
            return mainDuration;
          }
        }

        return prevLeft - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [running, isBreak, mainDuration, breakDuration, muted, voiceEnabled]);

  useEffect(() => {
    if (!running) setTimeLeft(mainDuration);
  }, [mainDuration, running]);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  const progress = () => {
    const total = isBreak ? breakDuration : mainDuration;
    if (!total) return 0;
    return Math.max(
      0,
      Math.min(100, Math.round(((total - timeLeft) / total) * 100))
    );
  };

  return (
    <div
      style={{
        maxWidth: "700px",
        margin: "2rem auto",
        padding: "1.5rem",
        borderRadius: "16px",
        boxShadow: "0 10px 30px rgba(0,0,0,0.08)",
        background: "linear-gradient(135deg, #ffffff, #f3f4f6)",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "1rem" }}>
        Interval Timer
      </h2>

      {/* Top controls */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "1rem",
          marginBottom: "1rem",
        }}
      >
        {/* Left: presets + custom + break */}
        <div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "0.5rem",
              marginBottom: "0.5rem",
            }}
          >
            {presets.map((p) => (
              <div
                key={p}
                style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}
              >
                <button
                  onClick={() => {
                    setMainDuration(p);
                    if (!running) setTimeLeft(p);
                  }}
                  style={{
                    padding: "0.4rem 0.7rem",
                    borderRadius: "999px",
                    border: "1px solid #e5e7eb",
                    background:
                      mainDuration === p ? "#4f46e5" : "#ffffff",
                    color: mainDuration === p ? "#ffffff" : "#374151",
                    fontSize: "0.85rem",
                    cursor: "pointer",
                  }}
                >
                  {p >= 60 ? `${p / 60}m` : `${p}s`}
                </button>
                <button
                  onClick={() => removePreset(p)}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "#ef4444",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                    padding: 0,
                  }}
                  title="Remove preset"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <label style={{ fontSize: "0.9rem" }}>Custom (secs):</label>
            <input
              type="number"
              min={1}
              value={mainDuration}
              onChange={(e) =>
                setMainDuration(
                  Math.max(1, Math.floor(Number(e.target.value) || 0))
                )
              }
              style={{
                width: "80px",
                padding: "0.2rem 0.4rem",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
              }}
            />
            <button
              onClick={() => addPreset(mainDuration)}
              style={{
                padding: "0.3rem 0.6rem",
                background: "#4f46e5",
                color: "#fff",
                borderRadius: "999px",
                border: "none",
                cursor: "pointer",
                fontSize: "0.8rem",
              }}
            >
              Add Preset
            </button>
            <button
              onClick={() => setTimeLeft(mainDuration)}
              style={{
                padding: "0.3rem 0.6rem",
                background: "#e5e7eb",
                borderRadius: "999px",
                border: "none",
                cursor: "pointer",
                fontSize: "0.8rem",
              }}
            >
              Set
            </button>
          </div>

          <div
            style={{
              marginTop: "0.6rem",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "0.9rem",
            }}
          >
            <label>Break (secs):</label>
            <input
              type="number"
              min={1}
              value={breakDuration}
              onChange={(e) =>
                setBreakDuration(
                  Math.max(1, Math.floor(Number(e.target.value) || 0))
                )
              }
              style={{
                width: "70px",
                padding: "0.2rem 0.4rem",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
              }}
            />
            <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>
              (auto-saved)
            </span>
          </div>
        </div>

        {/* Right empty for now (space for future options) */}
        <div />
      </div>

      {/* Timer card */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          padding: "1.5rem",
          border: "1px solid #e5e7eb",
          boxShadow: "inset 0 1px 3px rgba(0,0,0,0.03)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginBottom: "1rem",
          }}
        >
          <div>
            <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>Phase</div>
            <div style={{ fontSize: "1.05rem", fontWeight: 500 }}>
              {isBreak ? "Break" : "Work"}
            </div>
          </div>

          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "0.8rem", color: "#6b7280" }}>Loops</div>
            <div style={{ fontSize: "1.05rem", fontWeight: 600 }}>{loops}</div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "1.5rem",
            alignItems: "center",
          }}
        >
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontSize: "3rem",
                fontWeight: 800,
                letterSpacing: "-0.05em",
              }}
            >
              {format(timeLeft)}
            </div>
            <div
              style={{
                marginTop: "0.75rem",
                height: "10px",
                background: "#e5e7eb",
                borderRadius: "999px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${progress()}%`,
                  background: "#4f46e5",
                  transition: "width 0.3s ease",
                }}
              />
            </div>
          </div>

          <div
            style={{
              width: "120px",
              height: "120px",
              borderRadius: "999px",
              background: "radial-gradient(circle at 30% 30%, #eef2ff, #ffffff)",
              boxShadow: "0 8px 20px rgba(79,70,229,0.15)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div style={{ fontSize: "0.7rem", color: "#6b7280" }}>Selected</div>
            <div style={{ fontSize: "1rem", fontWeight: 600 }}>
              {mainDuration >= 60 ? `${mainDuration / 60}m` : `${mainDuration}s`}
            </div>
          </div>
        </div>

        {/* Controls */}
        <div style={{ marginTop: "1.5rem", display: "flex", gap: "0.75rem" }}>
          {!running ? (
            <>
              <button
                onClick={start}
                style={{
                  padding: "0.5rem 1rem",
                  background: "#22c55e",
                  color: "#ffffff",
                  borderRadius: "999px",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Start
              </button>
              <button
                onClick={resume}
                style={{
                  padding: "0.5rem 1rem",
                  background: "#eab308",
                  color: "#ffffff",
                  borderRadius: "999px",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Resume
              </button>
              <button
                onClick={stop}
                style={{
                  padding: "0.5rem 1rem",
                  background: "#ef4444",
                  color: "#ffffff",
                  borderRadius: "999px",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Stop
              </button>
            </>
          ) : (
            <>
              <button
                onClick={pause}
                style={{
                  padding: "0.5rem 1rem",
                  background: "#eab308",
                  color: "#ffffff",
                  borderRadius: "999px",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Pause
              </button>
              <button
                onClick={stop}
                style={{
                  padding: "0.5rem 1rem",
                  background: "#ef4444",
                  color: "#ffffff",
                  borderRadius: "999px",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Stop
              </button>
            </>
          )}

          <div
            style={{
              marginLeft: "auto",
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              fontSize: "0.85rem",
              color: "#4b5563",
            }}
          >
            <label style={{ display: "flex", gap: "0.3rem", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={muted}
                onChange={(e) => setMuted(e.target.checked)}
              />
              <span>Mute</span>
            </label>

            <label style={{ display: "flex", gap: "0.3rem", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={(e) => setVoiceEnabled(e.target.checked)}
              />
              <span>Voice</span>
            </label>
          </div>
        </div>

        <div
          style={{
            marginTop: "0.75rem",
            fontSize: "0.75rem",
            color: "#6b7280",
          }}
        >
          Presets & break duration are saved in your browser.
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return <IntervalTimerUI />;
}

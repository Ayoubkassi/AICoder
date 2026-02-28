// ==================== STATE ====================
const state = {
  candidateName: "",
  position: "",
  jobDescription: "",
  messages: [],
  notes: [],
  timerInterval: null,
  seconds: 0,
  currentPhase: "introduction",
  isWaiting: false,
  editor: null,
  currentLanguage: "python",
};

const $ = (s) => document.querySelector(s);

// ==================== PAGES ====================
function showPage(name) {
  document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
  $(`#${name}`).classList.add("active");
  if (name === "interview" && state.editor) {
    setTimeout(() => state.editor.layout(), 50);
  }
}

// ==================== TIMER ====================
function startTimer() {
  state.seconds = 0;
  state.timerInterval = setInterval(() => {
    state.seconds++;
    const m = String(Math.floor(state.seconds / 60)).padStart(2, "0");
    const s = String(state.seconds % 60).padStart(2, "0");
    $("#timer").textContent = `${m}:${s}`;
  }, 1000);
}

// ==================== MONACO EDITOR ====================
const defaultCode = {
  python: '# Write your code here\nprint("Hello, World!")\n',
  javascript: '// Write your code here\nconsole.log("Hello, World!");\n',
  typescript: '// Write your code here\nconsole.log("Hello, World!");\n',
  cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << "Hello, World!" << endl;\n    return 0;\n}\n',
  c: '#include <stdio.h>\n\nint main() {\n    printf("Hello, World!\\n");\n    return 0;\n}\n',
  java: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}\n',
  go: 'package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, World!")\n}\n',
  rust: 'fn main() {\n    println!("Hello, World!");\n}\n',
};

const monacoLangMap = {
  python: "python",
  javascript: "javascript",
  typescript: "typescript",
  cpp: "cpp",
  c: "c",
  java: "java",
  go: "go",
  rust: "rust",
};

function initMonaco() {
  require.config({
    paths: { vs: "https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs" },
  });

  require(["vs/editor/editor.main"], function () {
    state.editor = monaco.editor.create($("#editorContainer"), {
      value: defaultCode.python,
      language: "python",
      theme: "vs-dark",
      fontSize: 14,
      fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      minimap: { enabled: false },
      automaticLayout: true,
      scrollBeyondLastLine: false,
      lineNumbers: "on",
      roundedSelection: false,
      padding: { top: 8 },
      wordWrap: "on",
      suggest: { showSnippets: true },
      tabSize: 4,
    });
  });
}

function changeLanguage(lang) {
  state.currentLanguage = lang;
  if (!state.editor) return;
  const model = state.editor.getModel();
  monaco.editor.setModelLanguage(model, monacoLangMap[lang] || lang);
  if (state.editor.getValue().trim() === "" || isDefaultCode(state.editor.getValue())) {
    state.editor.setValue(defaultCode[lang] || `// ${lang}\n`);
  }
}

function isDefaultCode(code) {
  return Object.values(defaultCode).some((d) => code.trim() === d.trim());
}

// ==================== CODE EXECUTION ====================
async function runCode() {
  const code = state.editor ? state.editor.getValue() : "";
  const output = $("#consoleOutput");
  output.textContent = "Running...\n";

  try {
    const res = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, language: state.currentLanguage }),
    });
    const data = await res.json();
    output.textContent = data.output || "(no output)";
  } catch (err) {
    output.textContent = "Error: " + err.message;
  }
}

// ==================== SYSTEM PROMPT ====================
function buildSystemPrompt() {
  return `You are Alex, a professional and friendly AI interviewer conducting a coding interview.

CONTEXT:
- Candidate: ${state.candidateName}
- Position: ${state.position}
- Job: ${state.jobDescription}
- The candidate has a live code editor on screen where they write and run code.

YOUR BEHAVIOR:
- Professional, warm, encouraging, and conversational (this is a discussion, not a text chat)
- Completely UNBIASED — never factor in gender, race, age, nationality, or any protected characteristic
- If the candidate is stressed or nervous, gently acknowledge it and help them relax
- Ask ONE question at a time, give them time to think and code
- Keep responses concise (2-4 sentences for questions)
- When you see their code (shared via [CODE SHARED]), review it and give constructive feedback
- Take structured notes about key points from every response

INTERVIEW FLOW:
1. INTRODUCTION — Welcome candidate, introduce yourself, explain the interview format (coding + discussion), ask them to introduce themselves
2. BACKGROUND — Experience, motivation for this role
3. BEHAVIORAL — 2 behavioral questions (STAR method)
4. TECHNICAL — 2-3 coding/technical questions relevant to the role. Ask them to write code in the editor.
5. CLOSING — Let them ask questions, then wrap up
6. DECISION — Final assessment (only when instructed to end)

RESPONSE FORMAT — Always respond with valid JSON only:
{
  "message": "Your spoken words to the candidate",
  "sentiment": {
    "overall": "confident" | "nervous" | "stressed" | "neutral" | "enthusiastic",
    "confidence": 0.0-1.0,
    "stress": 0.0-1.0,
    "engagement": 0.0-1.0
  },
  "notes": ["observation 1", "observation 2"],
  "phase": "introduction" | "background" | "behavioral" | "technical" | "closing" | "decision",
  "decision": null
}

When phase is "decision":
{
  "message": "...",
  "sentiment": {...},
  "notes": [...],
  "phase": "decision",
  "decision": {
    "verdict": "strong_hire" | "hire" | "further_review" | "no_hire",
    "scores": {"technical":0-10,"communication":0-10,"problemSolving":0-10,"culturalFit":0-10,"experience":0-10},
    "strengths": ["..."],
    "concerns": ["..."],
    "summary": "2-3 sentence assessment"
  }
}

IMPORTANT: Only valid JSON. No markdown fences, no extra text.`;
}

// ==================== MISTRAL API ====================
async function callMistral(messages) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "API error");
  }
  const data = await res.json();
  try {
    return JSON.parse(data.content);
  } catch {
    return {
      message: data.content,
      sentiment: { overall: "neutral", confidence: 0.5, stress: 0.3, engagement: 0.5 },
      notes: [],
      phase: state.currentPhase,
      decision: null,
    };
  }
}

// ==================== DISCUSSION UI ====================
function addDiscussionEntry(text, sender) {
  const container = $("#discussionMessages");
  const entry = document.createElement("div");
  entry.className = "disc-entry";

  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const isAI = sender === "ai";

  entry.innerHTML = `
    <div class="disc-avatar ${sender}">${isAI ? "A" : state.candidateName.charAt(0).toUpperCase()}</div>
    <div class="disc-body">
      <div class="disc-header">
        <span class="disc-name ${sender}">${isAI ? "Alex (AI Interviewer)" : state.candidateName}</span>
        <span class="disc-time">${time}</span>
      </div>
      <div class="disc-text">${escapeHtml(text)}</div>
    </div>`;

  container.appendChild(entry);
  container.scrollTop = container.scrollHeight;

  if (isAI) speakText(text);
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function updateSentiment(s) {
  if (!s) return;
  const conf = Math.round(s.confidence * 100);
  const stress = Math.round(s.stress * 100);
  const eng = Math.round(s.engagement * 100);

  $("#confidenceFill").style.width = conf + "%";
  $("#confidenceVal").textContent = conf + "%";
  $("#stressFill").style.width = stress + "%";
  $("#stressVal").textContent = stress + "%";
  $("#engagementFill").style.width = eng + "%";
  $("#engagementVal").textContent = eng + "%";

  const mood = $("#overallMood");
  mood.textContent = s.overall;
  mood.className = "mood-tag " + s.overall;
}

function addNotes(notes) {
  if (!notes || !notes.length) return;
  const list = $("#notesList");
  const empty = list.querySelector(".note-empty");
  if (empty) empty.remove();

  notes.forEach((n) => {
    state.notes.push(n);
    const div = document.createElement("div");
    div.className = "note-item";
    div.textContent = n;
    list.appendChild(div);
    list.scrollTop = list.scrollHeight;
  });
}

function updatePhase(phase) {
  if (!phase || phase === state.currentPhase) return;

  const prev = $(`.phase-step[data-phase="${state.currentPhase}"]`);
  if (prev) { prev.classList.remove("active"); prev.classList.add("completed"); }

  state.currentPhase = phase;
  const cur = $(`.phase-step[data-phase="${phase}"]`);
  if (cur) cur.classList.add("active");

  const labels = {
    introduction: "Introduction", background: "Background",
    behavioral: "Behavioral", technical: "Technical",
    closing: "Closing", decision: "Decision",
  };
  $("#headerPhase").textContent = labels[phase] || phase;
}

function setWaiting(on) {
  state.isWaiting = on;
  $("#sendBtn").disabled = on;
  $("#discussionInput").disabled = on;
  $("#typingIndicator").classList.toggle("visible", on);
}

// ==================== VOICE (Web Speech API) ====================
let recognition = null;
let isRecording = false;

function initVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return;

  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = "en-US";

  recognition.onresult = (e) => {
    let transcript = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      transcript += e.results[i][0].transcript;
    }
    $("#discussionInput").value = transcript;
  };

  recognition.onend = () => {
    isRecording = false;
    $("#micBtn").classList.remove("recording");
    const text = $("#discussionInput").value.trim();
    if (text) sendMessage(text);
  };

  recognition.onerror = () => {
    isRecording = false;
    $("#micBtn").classList.remove("recording");
  };
}

function toggleMic() {
  if (!recognition) return;
  if (isRecording) {
    recognition.stop();
  } else {
    isRecording = true;
    $("#micBtn").classList.add("recording");
    $("#discussionInput").value = "";
    recognition.start();
  }
}

function speakText(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.rate = 1;
  utt.pitch = 1;
  const voices = speechSynthesis.getVoices();
  const english = voices.find((v) => v.lang.startsWith("en") && v.name.includes("Google"));
  if (english) utt.voice = english;
  speechSynthesis.speak(utt);
}

// ==================== CORE INTERVIEW LOGIC ====================
async function handleAIResponse(aiData) {
  addDiscussionEntry(aiData.message, "ai");
  updateSentiment(aiData.sentiment);
  addNotes(aiData.notes);
  updatePhase(aiData.phase);

  if (aiData.decision && aiData.phase === "decision") {
    clearInterval(state.timerInterval);
    setTimeout(() => showDecision(aiData.decision), 1500);
  }
}

async function sendMessage(text) {
  if (!text || state.isWaiting) return;
  state.messages.push({ role: "user", content: text });
  addDiscussionEntry(text, "user");
  $("#discussionInput").value = "";
  setWaiting(true);

  try {
    const aiData = await callMistral(state.messages);
    state.messages.push({ role: "assistant", content: JSON.stringify(aiData) });
    handleAIResponse(aiData);
  } catch (err) {
    addDiscussionEntry("Connection error: " + err.message, "ai");
  } finally {
    setWaiting(false);
    $("#discussionInput").focus();
  }
}

async function shareCode() {
  if (!state.editor || state.isWaiting) return;
  const code = state.editor.getValue();
  const lang = state.currentLanguage;
  const msg = `[CODE SHARED — ${lang}]\n\`\`\`\n${code}\n\`\`\``;
  addDiscussionEntry(`(Shared ${lang} code with Alex)`, "user");

  state.messages.push({ role: "user", content: msg });
  setWaiting(true);

  try {
    const aiData = await callMistral(state.messages);
    state.messages.push({ role: "assistant", content: JSON.stringify(aiData) });
    handleAIResponse(aiData);
  } catch (err) {
    addDiscussionEntry("Error sharing code: " + err.message, "ai");
  } finally {
    setWaiting(false);
  }
}

async function startInterview() {
  state.messages = [{ role: "system", content: buildSystemPrompt() }];

  const kickoff = "[SYSTEM: The candidate has joined the interview room. Welcome them, introduce yourself, explain the format (coding editor + discussion), and ask them to introduce themselves.]";
  state.messages.push({ role: "user", content: kickoff });

  setWaiting(true);
  try {
    const aiData = await callMistral(state.messages);
    state.messages.push({ role: "assistant", content: JSON.stringify(aiData) });
    handleAIResponse(aiData);
  } catch (err) {
    addDiscussionEntry("Failed to connect. Check your API key in .env and restart.", "ai");
  } finally {
    setWaiting(false);
    $("#discussionInput").focus();
  }
}

async function endInterview() {
  if (state.isWaiting) return;
  setWaiting(true);

  const endMsg = "[SYSTEM: End the interview now. Provide your final decision with verdict, scores, strengths, concerns, and summary. Set phase to 'decision'.]";
  state.messages.push({ role: "user", content: endMsg });

  try {
    const aiData = await callMistral(state.messages);
    state.messages.push({ role: "assistant", content: JSON.stringify(aiData) });
    handleAIResponse(aiData);

    if (!aiData.decision || aiData.phase !== "decision") {
      clearInterval(state.timerInterval);
      showDecision({
        verdict: "further_review",
        scores: { technical: 5, communication: 5, problemSolving: 5, culturalFit: 5, experience: 5 },
        strengths: ["Interview ended early"],
        concerns: ["Assessment incomplete"],
        summary: "Interview concluded before all phases. Further review recommended.",
      });
    }
  } catch (err) {
    addDiscussionEntry("Error: " + err.message, "ai");
  } finally {
    setWaiting(false);
  }
}

// ==================== DECISION PAGE ====================
function showDecision(d) {
  showPage("decision");
  speechSynthesis.cancel();

  $("#decisionMeta").textContent = `${state.candidateName} — ${state.position} — Duration: ${$("#timer").textContent}`;

  const map = {
    strong_hire: { icon: "✅", text: "Strong Hire", cls: "strong_hire" },
    hire: { icon: "👍", text: "Hire", cls: "hire" },
    further_review: { icon: "🔄", text: "Further Review", cls: "further_review" },
    no_hire: { icon: "❌", text: "No Hire", cls: "no_hire" },
  };

  const v = map[d.verdict] || map.further_review;
  $("#decisionVerdict").className = "decision-verdict " + v.cls;
  $("#verdictIcon").textContent = v.icon;
  $("#verdictText").textContent = v.text;
  $("#verdictSummary").textContent = d.summary || "";

  const sl = $("#scoresList");
  sl.innerHTML = "";
  if (d.scores) {
    const labels = {
      technical: "Technical", communication: "Communication",
      problemSolving: "Problem Solving", culturalFit: "Cultural Fit", experience: "Experience",
    };
    for (const [k, val] of Object.entries(d.scores)) {
      const row = document.createElement("div");
      row.className = "score-row";
      row.innerHTML = `<span>${labels[k] || k}</span>
        <div style="display:flex;align-items:center;gap:6px">
          <div class="score-bar-bg"><div class="score-bar-fill" style="width:${val * 10}%"></div></div>
          <span style="font-weight:600;min-width:28px;text-align:right">${val}/10</span>
        </div>`;
      sl.appendChild(row);
    }
  }

  const fill = (id, items) => {
    const ul = $(id);
    ul.innerHTML = "";
    (items || []).forEach((t) => {
      const li = document.createElement("li");
      li.textContent = t;
      ul.appendChild(li);
    });
  };
  fill("#strengthsList", d.strengths);
  fill("#concernsList", d.concerns);

  const fn = $("#fullNotes");
  fn.innerHTML = "";
  state.notes.forEach((n) => {
    const div = document.createElement("div");
    div.className = "note-line";
    div.textContent = n;
    fn.appendChild(div);
  });
}

// ==================== EVENT LISTENERS ====================
document.addEventListener("DOMContentLoaded", () => {
  initMonaco();
  initVoice();

  // Landing form
  $("#setupForm").addEventListener("submit", (e) => {
    e.preventDefault();
    state.candidateName = $("#candidateName").value.trim();
    state.position = $("#position").value.trim();
    state.jobDescription = $("#jobDescription").value.trim();
    if (!state.candidateName || !state.position) return;

    $("#headerPosition").textContent = state.position;
    showPage("interview");
    startTimer();
    startInterview();
  });

  // Discussion send
  $("#discussionForm").addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage($("#discussionInput").value.trim());
  });

  // Language change
  $("#languageSelect").addEventListener("change", (e) => {
    changeLanguage(e.target.value);
  });

  // Run code
  $("#runCodeBtn").addEventListener("click", runCode);

  // Clear console
  $("#clearConsoleBtn").addEventListener("click", () => {
    $("#consoleOutput").textContent = "Ready.";
  });

  // Share code with AI
  $("#shareCodeBtn").addEventListener("click", shareCode);

  // Mic
  $("#micBtn").addEventListener("click", toggleMic);

  // End interview
  $("#endInterviewBtn").addEventListener("click", () => {
    if (state.isWaiting) return;
    if (confirm("End the interview and get the final decision?")) endInterview();
  });

  // Analysis panel toggle
  $("#analysisToggle").addEventListener("click", () => {
    $("#analysisPanel").classList.toggle("collapsed");
  });

  // Keyboard shortcut: Ctrl+Enter to run code
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runCode();
    }
  });
});

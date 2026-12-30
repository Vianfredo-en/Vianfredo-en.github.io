const CALIBRATION_KEY = "studioCalibratedNotes_v1";
const NOTES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const SAMPLE_RATE = 44100;
const CAPTURE_MS = 1500;
const select = document.getElementById("pitch-note");
const recordButton = document.getElementById("record-note");
const clearButton = document.getElementById("clear-notes");
const statusElement = document.getElementById("status");
const sampleList = document.getElementById("sample-list");
let context;
let stream;
let nodes = [];
let timer;
let frames = [];
let capturing = false;
let savedSamples = {};

for (const note of NOTES) {
  const option = document.createElement("option");
  option.value = note;
  option.textContent = note;
  select.append(option);
}

function readSamples() {
  try {
    const stored = JSON.parse(localStorage.getItem(CALIBRATION_KEY) || "{}");
    if (!stored || Array.isArray(stored) || typeof stored !== "object") {
      throw new Error("Saved calibration has an invalid format.");
    }
    for (const [note, bins] of Object.entries(stored)) {
      if (!NOTES.includes(note) || !Array.isArray(bins) || bins.length !== 128 ||
          bins.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
        throw new Error(`Saved calibration for ${note} has an invalid fingerprint.`);
      }
    }
    savedSamples = stored;
  } catch (error) {
    statusElement.textContent = `Could not load calibration: ${error.message}`;
    savedSamples = {};
  }
  renderSamples();
}

function renderSamples() {
  sampleList.replaceChildren();
  for (const note of NOTES) {
    const card = document.createElement("div");
    card.className = `sample${savedSamples[note] ? " saved" : ""}`;
    card.textContent = `${note}: ${savedSamples[note] ? "saved" : "not recorded"}`;
    sampleList.append(card);
  }
  clearButton.disabled = Object.keys(savedSamples).length === 0 || capturing;
}

function spectrumFingerprint(analyser) {
  const spectrum = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(spectrum);
  const bins = new Array(128).fill(0);
  for (let index = 0; index < bins.length; index++) {
    let sum = 0;
    for (let source = index * 8; source < (index + 1) * 8; source++) sum += spectrum[source];
    bins[index] = sum / (8 * 255);
  }
  return bins;
}

async function releaseCapture() {
  clearInterval(timer);
  timer = null;
  for (const node of nodes) {
    try { node.disconnect(); } catch (error) { console.warn("Audio node cleanup failed", error); }
  }
  nodes = [];
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  if (context && context.state !== "closed") await context.close();
  context = null;
}

async function recordSelectedNote() {
  if (capturing) return;
  capturing = true;
  recordButton.disabled = true;
  clearButton.disabled = true;
  frames = [];
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: SAMPLE_RATE,
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });
    context = new AudioContext({ sampleRate: SAMPLE_RATE });
    await context.resume();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    source.connect(analyser);
    nodes = [source, analyser];
    const note = select.value;
    const started = performance.now();
    statusElement.textContent = `Recording ${note}… keep playing one clear note.`;
    timer = setInterval(() => {
      frames.push(spectrumFingerprint(analyser));
      if (performance.now() - started >= CAPTURE_MS) finishCapture(note);
    }, 50);
  } catch (error) {
    await releaseCapture();
    capturing = false;
    recordButton.disabled = false;
    renderSamples();
    statusElement.textContent = `Could not record: ${error.message}`;
  }
}

async function finishCapture(note) {
  if (!capturing) return;
  capturing = false;
  clearInterval(timer);
  timer = null;
  try {
    if (frames.length < 10) throw new Error("Not enough samples captured. Check the mic and retry.");
    const average = Array.from({ length: 128 }, (_, bin) =>
      frames.reduce((sum, frame) => sum + frame[bin], 0) / frames.length
    );
    const peak = Math.max(...average);
    if (peak < 0.02) throw new Error("Input was too quiet. Move the mic closer and retry.");
    savedSamples[note] = average.map((value) => Number((value / peak).toFixed(4)));
    localStorage.setItem(CALIBRATION_KEY, JSON.stringify(savedSamples));
    const nextIndex = NOTES.indexOf(note) + 1;
    select.value = NOTES[nextIndex % NOTES.length];
    statusElement.textContent = `Saved ${note}. ${nextIndex === NOTES.length ? "All pitch classes were visited; select any note to continue." : `Next selected: ${select.value}.`}`;
  } catch (error) {
    statusElement.textContent = error.message;
  } finally {
    frames = [];
    await releaseCapture();
    recordButton.disabled = false;
    renderSamples();
  }
}

function clearSamples() {
  try {
    localStorage.removeItem(CALIBRATION_KEY);
    savedSamples = {};
    statusElement.textContent = "Saved samples cleared.";
    renderSamples();
  } catch (error) {
    statusElement.textContent = `Could not clear samples: ${error.message}`;
  }
}

document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const tag = event.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (event.key.toLowerCase() === "r") {
    event.preventDefault();
    recordSelectedNote();
  } else if (event.key === "1") {
    setWallpaper("theme-piano");
  } else if (event.key === "2") {
    setWallpaper("theme-guitar");
  } else if (event.key === "3") {
    setWallpaper("theme-strings");
  }
});

recordButton.addEventListener("click", recordSelectedNote);
clearButton.addEventListener("click", clearSamples);
window.addEventListener("beforeunload", () => { releaseCapture(); });
readSamples();

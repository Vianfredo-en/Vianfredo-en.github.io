const CONFIG = window.MODEL_CONFIG || {
  title: "Model 3 · Full 12-Note Piano Classifier",
  modelUrl: "./model.json",
  labels: ["A","A#","B","Background Noise","C","C#","D","D#","E","F","F#","G","G#"]
};
const MODEL_LABELS = CONFIG.labels;
const NOTE_INDICES = MODEL_LABELS.map((label, index) => ({ label, index }))
  .filter(({ label }) => label !== "Background Noise")
  .map(({ index }) => index);
const LABELS = NOTE_INDICES.map((index) => MODEL_LABELS[index]);
const startButton = document.getElementById("start");
const resetButton = document.getElementById("reset");
const statusElement = document.getElementById("status");
const labelsElement = document.getElementById("labels");
const candidatesElement = document.getElementById("candidates");
const thresholdInput = document.getElementById("threshold");
const thresholdValue = document.getElementById("threshold-value");
const noiseThresholdInput = document.getElementById("noise-threshold");
const noiseThresholdValue = document.getElementById("noise-threshold-value");
const inputLevelElement = document.getElementById("input-level");
const inputMeter = inputLevelElement.parentElement;
const inputGuidance = document.getElementById("input-guidance");
const micGainInput = document.getElementById("mic-gain");
const micGainValue = document.getElementById("mic-gain-value");
const recordClipButton = document.getElementById("record-clip");
const stopRecordingButton = document.getElementById("stop-recording");
const deleteRecordingButton = document.getElementById("delete-recording");
const recordingPlayback = document.getElementById("recording-playback");
const downloadRecording = document.getElementById("download-recording");
const recordingStatus = document.getElementById("recording-status");

document.title = CONFIG.title;
document.querySelector("h1").textContent = CONFIG.title;

const rows = LABELS.map((label) => {
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = `<span></span><div class="bar"><div class="fill"></div></div><span class="value">0%</span>`;
  row.querySelector("span").textContent = label;
  labelsElement.appendChild(row);
  return row;
});

let audioConfig;
let model;
let audioContext;
let stream;
let graphNodes = [];
let mediaSource;
let gainNode;
let rawAnalyser;
let analyser;
let recordDestination;
let spectrogram;
let timeBuffer;
let captureTimer;
let inferenceTimer;
let mediaRecorder;
let recordingChunks = [];
let recordingUrl;
let recordingTimeout;
let running = false;
let signalPresent = false;
let suspendedForVisibility = false;
let inferencePending = false;
let smoothedOutput = null;
let scoreHistory = [];
let lastPredictMs = 0;

function setRows(scores) {
  scores.forEach((score, index) => {
    const percent = Math.round(score * 100);
    rows[index].querySelector(".fill").style.width = `${percent}%`;
    rows[index].querySelector(".value").textContent = `${percent}%`;
  });
}

function clearScores(message) {
  setRows(LABELS.map(() => 0));
  candidatesElement.textContent = message;
}

function gateOpen(rms) {
  return rms >= audioConfig.noiseGate.minRmsAmplitude &&
    20 * Math.log10(Math.max(rms, Number.EPSILON)) >= -45;
}

function updateMeter(rms) {
  const db = rms > 0 ? 20 * Math.log10(rms) : -60;
  const level = Math.max(0, Math.min(100, ((db + 60) / 54) * 100));
  inputLevelElement.style.width = `${level}%`;
  inputLevelElement.style.background = level > 88 ? "#ef4444" : level < 25 ? "#f59e0b" : "#22c55e";
  inputMeter.setAttribute("aria-valuenow", String(Math.round(level)));
  inputGuidance.textContent = level > 88
    ? "Input is clipping/loud. Lower input boost or move the mic farther away."
    : level < 25
      ? "Signal is quiet. Move the mic closer or raise input boost."
      : "Input level looks good. Avoid clipping while playing.";
}

function pushFrame(rms) {
  const frame = new Float32Array(43);
  if (gateOpen(rms)) {
    const frequencyData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(frequencyData);
    const binWidth = audioContext.sampleRate / analyser.fftSize;
    for (let row = 0; row < 43; row++) {
      const startHz = 50 + row * 180;
      const endHz = startHz + 180;
      const startBin = Math.max(1, Math.floor(startHz / binWidth));
      const endBin = Math.min(frequencyData.length - 1, Math.ceil(endHz / binWidth));
      let sum = 0;
      for (let bin = startBin; bin <= endBin; bin++) sum += frequencyData[bin];
      frame[row] = sum / Math.max(1, endBin - startBin + 1) / 255;
    }
  }

  const updated = tf.tidy(() => {
    const shifted = tf.slice(spectrogram, [0, 1, 0], [43, 231, 1]);
    const nextFrame = tf.tensor3d(frame, [43, 1, 1]);
    return tf.concat([shifted, nextFrame], 1);
  });
  spectrogram.dispose();
  spectrogram = updated;
}

function updateCandidates(scores) {
  const minimum = Number(thresholdInput.value) / 100;
  const candidates = scores
    .map((score, index) => ({ label: LABELS[index], score }))
    .filter(({ score }) => score >= minimum)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  candidatesElement.replaceChildren();
  if (!candidates.length) {
    candidatesElement.textContent = "No notes above the selected score.";
    return;
  }
  for (const { label, score } of candidates) {
    const chip = document.createElement("span");
    chip.className = "candidate";
    chip.textContent = `${label} · ${Math.round(score * 100)}%`;
    candidatesElement.append(chip);
  }
}

function visibleProbabilities(output) {
  return NOTE_INDICES.map((index) => output[index]);
}

async function classify() {
  const nowMs = performance.now();
  if (!running || suspendedForVisibility || !signalPresent || inferencePending ||
      nowMs - lastPredictMs < 100 || !model || !spectrogram) return;
  inferencePending = true;
  lastPredictMs = nowMs;
  try {
    const output = tf.tidy(() => model.predict(spectrogram.expandDims(0)).dataSync());
    smoothedOutput = smoothedOutput
      ? output.map((score, index) => 0.65 * smoothedOutput[index] + 0.35 * score)
      : Array.from(output);
    scoreHistory.push([...smoothedOutput]);
    if (scoreHistory.length > audioConfig.maxHistoryBufferLength) scoreHistory.shift();

    const noiseIndex = MODEL_LABELS.indexOf("Background Noise");
    const noiseLimit = Math.max(audioConfig.pitchScoring.rejectAsNoiseAbovePercent / 100,
      Number(noiseThresholdInput.value) / 100);
    const strongestNote = Math.max(...NOTE_INDICES.map((index) => smoothedOutput[index]));
    if (noiseIndex >= 0 && smoothedOutput[noiseIndex] > noiseLimit && smoothedOutput[noiseIndex] > strongestNote) {
      clearScores("Background rejected — no note detected.");
      statusElement.textContent = "Background rejected — no note detected.";
      return;
    }

    const scores = visibleProbabilities(smoothedOutput);
    setRows(scores);
    updateCandidates(scores);
    const best = scores.indexOf(Math.max(...scores));
    statusElement.textContent = scores[best] >= Number(thresholdInput.value) / 100
      ? `Listening — strongest note: ${LABELS[best]} (${Math.round(scores[best] * 100)}%)`
      : "Signal detected — waiting for a clearer note.";
  } catch (error) {
    statusElement.textContent = `Inference error: ${error.message}`;
    console.error(error);
  } finally {
    inferencePending = false;
  }
}

function startTimers() {
  clearInterval(captureTimer);
  clearInterval(inferenceTimer);
  captureTimer = setInterval(() => {
    if (!running || suspendedForVisibility || !analyser || !spectrogram) return;
    rawAnalyser.getFloatTimeDomainData(timeBuffer);
    const rms = Math.sqrt(timeBuffer.reduce((sum, value) => sum + value * value, 0) / timeBuffer.length);
    updateMeter(rms);
    if (rms < audioConfig.noiseGate.minRmsAmplitude) {
      if (signalPresent) {
        spectrogram.dispose();
        spectrogram = tf.zeros([43, 232, 1]);
      }
      signalPresent = false;
      smoothedOutput = null;
      scoreHistory = [];
      clearScores("Waiting for a clear instrument signal…");
      return;
    }
    signalPresent = true;
    pushFrame(rms);
  }, 60);
  inferenceTimer = setInterval(classify, audioConfig.audioEngine.inferenceIntervalMs);
}

async function startMicrophone() {
  if (running) {
    await stopMicrophone();
    return;
  }
  startButton.disabled = true;
  statusElement.textContent = "Requesting microphone…";
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: audioConfig.audioEngine.sampleRate,
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });
    audioContext ||= new AudioContext({ sampleRate: audioConfig.audioEngine.sampleRate });
    await audioContext.resume();
    mediaSource = audioContext.createMediaStreamSource(stream);
    gainNode = audioContext.createGain();
    gainNode.gain.value = Number(micGainInput.value);
    rawAnalyser = audioContext.createAnalyser();
    rawAnalyser.fftSize = audioConfig.audioEngine.fftSize;
    rawAnalyser.smoothingTimeConstant = 0;
    const highPass = audioContext.createBiquadFilter();
    highPass.type = "highpass";
    highPass.frequency.value = audioConfig.noiseGate.bandpassMinHz;
    const lowPass = audioContext.createBiquadFilter();
    lowPass.type = "lowpass";
    lowPass.frequency.value = audioConfig.noiseGate.bandpassMaxHz;
    analyser = audioContext.createAnalyser();
    analyser.fftSize = audioConfig.audioEngine.fftSize;
    analyser.smoothingTimeConstant = audioConfig.audioEngine.smoothingTimeConstant;
    recordDestination = audioContext.createMediaStreamDestination();
    mediaSource.connect(rawAnalyser);
    mediaSource.connect(gainNode);
    gainNode.connect(highPass);
    highPass.connect(lowPass);
    lowPass.connect(analyser);
    lowPass.connect(recordDestination);
    graphNodes = [mediaSource, rawAnalyser, gainNode, highPass, lowPass, analyser, recordDestination];
    timeBuffer = new Float32Array(analyser.fftSize);
    spectrogram?.dispose();
    spectrogram = tf.zeros([43, 232, 1]);
    smoothedOutput = null;
    scoreHistory = [];
    running = true;
    signalPresent = false;
    startButton.disabled = false;
    startButton.textContent = "Stop microphone";
    resetButton.disabled = false;
    recordClipButton.disabled = false;
    statusElement.textContent = "Listening…";
    startTimers();
  } catch (error) {
    await cleanupAudio();
    if (audioContext && audioContext.state !== "closed") {
      if (audioConfig.audioEngine.reuseSingleAudioContext) await audioContext.suspend();
      else {
        await audioContext.close();
        audioContext = null;
      }
    }
    running = false;
    signalPresent = false;
    startButton.disabled = false;
    startButton.textContent = "Start microphone";
    statusElement.textContent = `Microphone error: ${error.message}`;
  }
}

async function cleanupAudio() {
  clearInterval(captureTimer);
  clearInterval(inferenceTimer);
  captureTimer = null;
  inferenceTimer = null;
  for (const node of graphNodes) {
    try { node.disconnect(); } catch (error) { console.warn("Audio node cleanup failed", error); }
  }
  graphNodes = [];
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  mediaSource = null;
  gainNode = null;
  rawAnalyser = null;
  analyser = null;
  recordDestination = null;
  timeBuffer = null;
}

async function stopMicrophone() {
  running = false;
  suspendedForVisibility = false;
  stopRecording();
  await cleanupAudio();
  if (audioContext && audioContext.state !== "closed") {
    if (audioConfig.audioEngine.reuseSingleAudioContext) await audioContext.suspend();
    else {
      await audioContext.close();
      audioContext = null;
    }
  }
  startButton.disabled = false;
  startButton.textContent = "Start microphone";
  recordClipButton.disabled = true;
  statusElement.textContent = "Stopped.";
}

function resetApp() {
  stopMicrophone().finally(() => {
    spectrogram?.dispose();
    spectrogram = null;
    smoothedOutput = null;
    signalPresent = false;
    scoreHistory = [];
    clearScores("Start the microphone to see note candidates.");
    resetButton.disabled = true;
    statusElement.textContent = model ? "Reset — ready." : "Loading model…";
  });
}

function releaseRecordingUrl() {
  if (recordingUrl) URL.revokeObjectURL(recordingUrl);
  recordingUrl = null;
}

function removeSavedClip() {
  recordingPlayback.pause();
  recordingPlayback.removeAttribute("src");
  recordingPlayback.load();
  recordingPlayback.hidden = true;
  downloadRecording.hidden = true;
  deleteRecordingButton.disabled = true;
  releaseRecordingUrl();
  recordingStatus.textContent = "No saved clip.";
}

function finishRecording() {
  if (!recordingChunks.length) return;
  releaseRecordingUrl();
  const blob = new Blob(recordingChunks, { type: mediaRecorder.mimeType || "audio/webm" });
  recordingChunks = [];
  recordingUrl = URL.createObjectURL(blob);
  recordingPlayback.src = recordingUrl;
  recordingPlayback.hidden = false;
  downloadRecording.href = recordingUrl;
  downloadRecording.download = `piano-${Date.now()}.${blob.type.includes("mp4") ? "m4a" : "webm"}`;
  downloadRecording.textContent = `Download recording (${Math.round(blob.size / 1024)} KB)`;
  downloadRecording.hidden = false;
  deleteRecordingButton.disabled = false;
  recordingStatus.textContent = "Clip is local. Play or download it here.";
}

function stopRecording() {
  clearTimeout(recordingTimeout);
  recordingTimeout = null;
  if (mediaRecorder?.state === "recording") mediaRecorder.stop();
  stopRecordingButton.disabled = true;
  recordClipButton.disabled = !running;
}

function startRecording() {
  if (!recordDestination?.stream || !running || typeof MediaRecorder === "undefined") {
    recordingStatus.textContent = "Start the mic first. This browser must support MediaRecorder.";
    return;
  }
  try {
    const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
      .find((type) => MediaRecorder.isTypeSupported(type));
    mediaRecorder = mimeType
      ? new MediaRecorder(recordDestination.stream, { mimeType })
      : new MediaRecorder(recordDestination.stream);
    recordingChunks = [];
    mediaRecorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) recordingChunks.push(event.data);
    });
    mediaRecorder.addEventListener("stop", finishRecording, { once: true });
    mediaRecorder.start(250);
    recordClipButton.disabled = true;
    stopRecordingButton.disabled = false;
    deleteRecordingButton.disabled = true;
    recordingStatus.textContent = "Recording locally… max 30 seconds.";
    recordingTimeout = setTimeout(stopRecording, 30_000);
  } catch (error) {
    recordingStatus.textContent = `Could not record: ${error.message}`;
  }
}

async function handleVisibilityChange() {
  if (!audioConfig.stabilityGuard.suspendWhenTabHidden || !running || !audioContext) return;
  if (document.hidden) await stopMicrophone();
}

async function initialize() {
  const response = await fetch("./audio-config.json");
  if (!response.ok) throw new Error(`Could not load audio-config.json (${response.status})`);
  audioConfig = await response.json();
  thresholdInput.value = String(audioConfig.pitchScoring.minimumScorePercent);
  thresholdValue.value = `${thresholdInput.value}%`;
  thresholdValue.textContent = `${thresholdInput.value}%`;
  noiseThresholdInput.value = String(audioConfig.pitchScoring.rejectAsNoiseAbovePercent);
  noiseThresholdValue.value = `${noiseThresholdInput.value}%`;
  noiseThresholdValue.textContent = `${noiseThresholdInput.value}%`;
  await tf.ready();
  model = await tf.loadLayersModel(CONFIG.modelUrl);
  if (model.inputs[0].shape[1] !== 43 || model.inputs[0].shape[2] !== 232 ||
      model.outputs[0].shape.at(-1) !== MODEL_LABELS.length) {
    throw new Error("Model tensor dimensions do not match its page label configuration.");
  }
  statusElement.textContent = "Model ready.";
  startButton.disabled = false;
}

startButton.disabled = true;
resetButton.disabled = true;
recordClipButton.disabled = true;
stopRecordingButton.disabled = true;
startButton.addEventListener("click", startMicrophone);
resetButton.addEventListener("click", resetApp);
thresholdInput.addEventListener("input", () => {
  thresholdValue.value = `${thresholdInput.value}%`;
  thresholdValue.textContent = `${thresholdInput.value}%`;
  if (smoothedOutput) updateCandidates(visibleProbabilities(smoothedOutput));
});
noiseThresholdInput.addEventListener("input", () => {
  noiseThresholdValue.value = `${noiseThresholdInput.value}%`;
  noiseThresholdValue.textContent = `${noiseThresholdInput.value}%`;
  if (smoothedOutput) classify();
});
micGainInput.addEventListener("input", () => {
  const value = Number(micGainInput.value);
  micGainValue.value = `${value.toFixed(1)}×`;
  micGainValue.textContent = `${value.toFixed(1)}×`;
  if (gainNode && audioContext) gainNode.gain.setTargetAtTime(value, audioContext.currentTime, 0.02);
});
recordClipButton.addEventListener("click", startRecording);
stopRecordingButton.addEventListener("click", stopRecording);
deleteRecordingButton.addEventListener("click", removeSavedClip);
document.addEventListener("visibilitychange", handleVisibilityChange);
window.addEventListener("beforeunload", () => {
  cleanupAudio();
  releaseRecordingUrl();
});
initialize().catch((error) => {
  statusElement.textContent = `Startup error: ${error.message}`;
  console.error(error);
});

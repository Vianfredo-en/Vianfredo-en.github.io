const studioPortalConfig = {
  heroTitle: "Select an Audio AI Model",
  heroSubtitle: "Real-time pitch detection, custom 12-note calibration, and local voice recognition.",
  models: [
    {
      id: "piano-pitch-classifier",
      icon: "🎹",
      title: "Model 3 — Full 12-Note Piano Classifier",
      badge: "Live",
      badgeClass: "badge-live",
      description: "Full piano pitch-class model with raw RMS gating, smoothed probabilities, and local recording.",
      buttonText: "Launch Model 3",
      url: "./model3.html"
    },
    {
      id: "model-2-classifier",
      icon: "🎼",
      title: "Model 2 — 10-Note Classifier",
      badge: "Live",
      badgeClass: "badge-live",
      description: "The smaller ten-note classifier with its matching local model weights.",
      buttonText: "Launch Model 2",
      url: "./model2.html"
    },
    {
      id: "calibration-manager",
      icon: "🎚️",
      title: "12-Note Calibration & Themes",
      badge: "Browser",
      badgeClass: "badge-beta",
      description: "Record compact C-through-B reference fingerprints and choose piano, guitar, or sheet-music themes.",
      buttonText: "Manage Samples",
      url: "./calibration.html"
    },
    {
      id: "voice-verifier",
      icon: "🎙️",
      title: "Noise-Canceling Voice Filter & Verification",
      badge: "Python Tool",
      badgeClass: "badge-local",
      description: "Local SpeechBrain voice verification, noise reduction, and optional Faster-Whisper transcription.",
      buttonText: "Open Voice Setup",
      url: "./voice-setup.html"
    },
    {
      id: "chess-clock",
      icon: "♟️",
      title: "Pro Chess Clock",
      badge: "Browser",
      badgeClass: "badge-beta",
      description: "Play with custom time controls, Fischer increment, Bronstein delay, and a chessboard backdrop.",
      buttonText: "Launch Chess Clock",
      url: "./chess-clock/"
    },
    {
      id: "ultimate-checkers",
      icon: "🔴",
      title: "Ultimate Checkers",
      badge: "Browser",
      badgeClass: "badge-beta",
      description: "A classic two-player checkers game for pass-and-play on one device.",
      buttonText: "Play Checkers",
      url: "./ultimate-checkers/"
    },
    {
      id: "ultimate-ludo",
      icon: "🎲",
      title: "Ultimate Ludo",
      badge: "Browser",
      badgeClass: "badge-beta",
      description: "A colorful four-player Ludo game for pass-and-play on one device.",
      buttonText: "Play Ludo",
      url: "./Ultimate-Lodo/"
    },
    {
      id: "snakes-and-ladders",
      icon: "🐍",
      title: "Snakes & Ladders",
      badge: "No account",
      badgeClass: "badge-live",
      description: "A classic two-player board game. Play together on one device with no sign-in required.",
      buttonText: "Play Snakes & Ladders",
      url: "./Snake-and-lader/"
    },
    {
      id: "math-battle",
      icon: "➗",
      title: "Math Battle",
      badge: "Fast Practice",
      badgeClass: "badge-live",
      description: "Race the clock with addition, subtraction, multiplication, and exact division.",
      buttonText: "Play Math Battle",
      url: "./Math-Battle/"
    },
    {
      id: "modern-chess",
      icon: "♞",
      title: "Modern Chess — Two Player",
      badge: "Full Rules",
      badgeClass: "badge-live",
      description: "Play local pass-and-play chess with legal moves, clocks, history, and FIDE draw rules.",
      buttonText: "Play Modern Chess",
      url: "./Ultimate-Chess/"
    },
    {
      id: "tic-tac-toe",
      icon: "⭕",
      title: "Tic Tac Toe",
      badge: "Browser",
      badgeClass: "badge-beta",
      description: "A friendly two-player game with scores, move tracking, and responsive play.",
      buttonText: "Play Tic Tac Toe",
      url: "./tic-tac-toe/"
    },
    {
      id: "four-in-a-row",
      icon: "🔴",
      title: "Four in a Row",
      badge: "Browser",
      badgeClass: "badge-beta",
      description: "Challenge a friend to classic two-player Connect Four.",
      buttonText: "Play Four in a Row",
      url: "./Connect-Four/"
    }
  ]
};

document.getElementById("hero-title").textContent = studioPortalConfig.heroTitle;
document.getElementById("hero-subtitle").textContent = studioPortalConfig.heroSubtitle;

const container = document.getElementById("models-container");
for (const model of studioPortalConfig.models) {
  const card = document.createElement("article");
  card.className = "model-card";

  const content = document.createElement("div");
  const top = document.createElement("div");
  top.className = "card-top";
  const icon = document.createElement("span");
  icon.className = "card-icon";
  icon.textContent = model.icon;
  const badge = document.createElement("span");
  badge.className = `badge ${model.badgeClass}`;
  badge.textContent = model.badge;
  top.append(icon, badge);

  const title = document.createElement("h2");
  title.textContent = model.title;
  const description = document.createElement("p");
  description.textContent = model.description;
  content.append(top, title, description);

  const link = document.createElement("a");
  link.className = "launch-btn";
  link.href = model.url;
  if (model.id === "four-in-a-row") {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  link.textContent = `${model.buttonText} →`;
  card.append(content, link);
  container.appendChild(card);
}

try {
  const savedUser = JSON.parse(localStorage.getItem("studioUserProfile") || "null");
  if (savedUser?.fullName) {
    document.getElementById("user-greeting").textContent = `Welcome, ${savedUser.fullName}`;
    document.getElementById("auth-link").textContent = "Profile";
  }
} catch (error) {
  console.warn("Could not read the saved studio profile", error);
}

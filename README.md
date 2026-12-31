# AI Audio & Pitch Studio

A static browser portal for two TensorFlow.js pitch classifiers and a separate local Python voice-verification suite. Microphone access requires HTTPS or `localhost`. Model weights stay in the local web app; voice models and recordings stay on the machine running Python.

## Run the web app locally

From this directory, serve the files over HTTP (opening the HTML directly as `file://` will not load the model assets):

```bash
python3 -m http.server 4173
```

Open `http://localhost:4173/`. The portal links to `model3.html`, `model2.html`, `calibration.html`, `voice-setup.html`, the chess clock at `chess-clock/`, and Modern Chess at `Ultimate-Chess/`. Model files `model.json`/`weights.bin` and `model2.json`/`weights-1.bin` must remain beside their pages. The local TensorFlow.js bundle is `tf.min.js`.

The public site also includes the [`keyboard tuner`](https://vianfredo-en.github.io/keyboard-tuner/), [`chess clock`](https://vianfredo-en.github.io/chess-clock/), [four-player Ludo game](https://vianfredo-en.github.io/Ultimate-Lodo/), [`Tic Tac Toe`](https://vianfredo-en.github.io/tic-tac-toe/), the two-player [`Four in a Row` game](https://vianfredo-en.github.io/Connect-Four/), [Bolt Hop](https://vianfredo-en.github.io/Bolt-Hop/), [Flappy Bird Remix](https://vianfredo-en.github.io/Flappy-Bird/), [2048](https://vianfredo-en.github.io/2048/), [Tetris](https://vianfredo-en.github.io/Tetris/), [Block Blast](https://vianfredo-en.github.io/Block-Blast/), [Extreme Car Racing](https://vianfredo-en.github.io/extreme-car-racing/), [Math Battle](https://vianfredo-en.github.io/Math-Battle/), [Matchbook](https://vianfredo-en.github.io/Matchbook/), and [Bat Blaster Defense](https://vianfredo-en.github.io/Bat-Blaster-Defense/).

The [Rubik's Cube](https://vianfredo-en.github.io/Rubiks-Cube/) game supports cube sizes from 2x2 through 12x12, scrambling, move undo, timing, keyboard turns, and sound controls.

The homepage background picker offers Chess, Connect 4, Tic Tac Toe, Snakes & Ladders, Checkers, Ludo, and Instruments patterns. The selected background is saved in the browser.

## Run the Python voice tools

Python 3.10+ is recommended. On Debian/Ubuntu, install PortAudio if needed with `sudo apt-get install libportaudio2`. Create an environment and install dependencies:

```bash
python -m venv .venv
# Windows PowerShell:
.venv\\Scripts\\Activate.ps1
# macOS/Linux:
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install sounddevice scipy noisereduce speechbrain torch torchaudio faster-whisper
```

One-shot four-second SpeechBrain verification:

```bash
python voice_verify.py
```

Continuous speaker-verified Faster-Whisper transcription:

```bash
python voice_filter.py --threshold 0.72
```

Use `--threshold 0.65` if your enrolled voice is rejected, or `--threshold 0.80` if other voices pass. The one-shot verifier uses SpeechBrain's built-in verification threshold. Both tools keep their WAV files locally.

On Windows, if SpeechBrain model loading raises `OSError: [WinError 1314]`, enable **Settings → System → For developers → Developer Mode**, or run the terminal as Administrator. Verification WAV input is mono at 16 kHz.

## Deploy the web pages

Deploy this directory as a static site to GitHub Pages, Vercel, or Netlify; no web build step is required. Visitors do not need a GitHub account to open the deployed website. The chess clock is available at `https://vianfredo-en.github.io/chess-clock/`, the local two-player chess game is at `https://vianfredo-en.github.io/Ultimate-Chess/`, and 2048 is at `https://vianfredo-en.github.io/2048/`. Keep the HTML, CSS, JS, JSON, and `.bin` model assets together. Test microphone permission on the HTTPS deployment URL.

The repository includes a GitHub Actions workflow for GitHub Pages and root-directory configuration for Netlify and Vercel. For GitHub Pages, choose **Settings → Pages → Build and deployment → GitHub Actions**. For Netlify or Vercel, import this repository and deploy from its root with no build command.

The Python tools require a local Python environment and microphone access; they are not executed by the static web host. Do not publish personal enrollment/recording files such as `my_voice.wav`, `enrolled_voice.wav`, or `test_voice.wav`.

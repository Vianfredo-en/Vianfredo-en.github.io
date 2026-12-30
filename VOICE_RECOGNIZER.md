# Local voice verification and transcription

This optional Python tool is separate from the piano web app. It noise-reduces microphone audio, compares it with a five-second local voice reference, and runs Faster-Whisper only when the speaker similarity passes the configured threshold. It does not upload audio.

Speaker similarity is a heuristic, not secure identity verification. Noise suppression cannot guarantee removal of every voice, fan, or impact sound.

## Setup

Python 3.10 or newer is recommended. On Debian/Ubuntu, install PortAudio first if `sounddevice` cannot find it:

```bash
sudo apt-get install libportaudio2
python -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install sounddevice scipy noisereduce speechbrain torch torchaudio faster-whisper
```

On Windows, `OSError: [WinError 1314]` while loading the SpeechBrain model means Windows blocked creation of a Hugging Face model-cache symlink. Enable **Settings → System → For developers → Developer Mode** and rerun. Running the terminal as Administrator is an alternative.

List microphones and choose the input device index if needed:

```bash
python voice_filter.py --list-devices
```

For a one-shot SpeechBrain enrollment/verification flow (four-second clips, no transcription), run:

```bash
python voice_verify.py
```

It keeps `enrolled_voice.wav` as the local reference and writes each check to `test_voice.wav`. Delete the enrollment file to enroll again. SpeechBrain decides the match using its model's built-in decision threshold.

Run it:

```bash
python voice_filter.py
```

The speaker embedding model and Faster-Whisper model are downloaded the first time they run. On first run, press Enter and speak naturally for five seconds to create `my_voice.wav` in the current directory. Record in the same room and with the same microphone normally used for recognition. The file stays local.

Adjust the speaker threshold when needed:

```bash
python voice_filter.py --threshold 0.65
python voice_filter.py --threshold 0.80
```

Use a lower value if your own voice is repeatedly rejected. Use a higher value if other voices are being accepted. If either happens, recording a clean reference in the normal room/mic setup is often more useful than changing the threshold alone. The program defaults to `0.72`; it does not silently change the threshold.

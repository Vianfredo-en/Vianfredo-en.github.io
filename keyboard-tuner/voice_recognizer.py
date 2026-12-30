#!/usr/bin/env python3
"""Locally verify a speaker, suppress noise, and transcribe matching speech."""

import argparse
import sys
import time
from pathlib import Path

import noisereduce as nr
import numpy as np
import sounddevice as sd
import torch
from scipy.io.wavfile import read, write
from scipy.signal import resample_poly
from speechbrain.inference.speaker import EncoderClassifier
from faster_whisper import WhisperModel

SAMPLE_RATE = 16_000
CHUNK_DURATION = 3.5
REFERENCE_DURATION = 5.0
VOICE_REF_FILE = Path("my_voice.wav")
DEFAULT_SIMILARITY_THRESHOLD = 0.72
VOLUME_THRESHOLD = 0.006


def parse_args():
    parser = argparse.ArgumentParser(
        description="Noise-reduce microphone audio and transcribe only matching speech."
    )
    parser.add_argument(
        "--threshold",
        type=float,
        default=DEFAULT_SIMILARITY_THRESHOLD,
        help=(
            "speaker similarity threshold (0..1; default 0.72). "
            "Try 0.65 if your voice is rejected, or 0.78-0.80 if other voices pass."
        ),
    )
    parser.add_argument(
        "--device",
        type=int,
        help="sounddevice input device index (default: system default)",
    )
    parser.add_argument(
        "--reference",
        type=Path,
        default=VOICE_REF_FILE,
        help=f"reference WAV path (default: {VOICE_REF_FILE})",
    )
    parser.add_argument(
        "--list-devices",
        action="store_true",
        help="list audio devices and exit",
    )
    args = parser.parse_args()
    if not 0.0 <= args.threshold <= 1.0:
        parser.error("--threshold must be between 0 and 1")
    return args


def record_audio(duration, prompt_msg, device=None):
    """Record mono float32 audio from the selected microphone."""
    print(f"\n{prompt_msg}", flush=True)
    recording = sd.rec(
        int(duration * SAMPLE_RATE),
        samplerate=SAMPLE_RATE,
        channels=1,
        dtype="float32",
        device=device,
    )
    sd.wait()
    return np.asarray(recording, dtype=np.float32).reshape(-1)


def enroll_user_voice(reference_path, device=None):
    """Create a five-second local WAV reference clip."""
    print("=== FIRST-TIME SETUP: VOICE ENROLLMENT ===")
    input("Press Enter, then speak naturally for five seconds...")
    audio = record_audio(
        REFERENCE_DURATION,
        "Recording reference voice. Speak now.",
        device=device,
    )
    if float(np.sqrt(np.mean(np.square(audio)))) < VOLUME_THRESHOLD:
        raise RuntimeError(
            "The reference recording was too quiet. Check the microphone and retry."
        )

    clean_audio = nr.reduce_noise(
        y=audio,
        sr=SAMPLE_RATE,
        stationary=False,
        prop_decrease=0.8,
    )
    pcm = np.clip(clean_audio, -1.0, 1.0)
    write(str(reference_path), SAMPLE_RATE, (pcm * 32767).astype(np.int16))
    print(f"Saved local voice reference to {reference_path}.")


def load_reference_audio(reference_path):
    sample_rate, audio = read(str(reference_path))
    if audio.ndim == 2:
        audio = audio.astype(np.float32).mean(axis=1)
    elif np.issubdtype(audio.dtype, np.integer):
        bounds = np.iinfo(audio.dtype)
        audio = audio.astype(np.float32) / max(abs(bounds.min), bounds.max)
    else:
        audio = audio.astype(np.float32)

    if sample_rate != SAMPLE_RATE:
        audio = resample_poly(audio, SAMPLE_RATE, sample_rate).astype(np.float32)
    peak = float(np.max(np.abs(audio))) if len(audio) else 0
    if peak > 1:
        audio = audio / peak
    if len(audio) < int(SAMPLE_RATE * 2):
        raise RuntimeError(
            f"{reference_path} is too short. Record a clean reference of about five seconds."
        )
    return audio


def voice_embedding(encoder, audio):
    waveform = torch.from_numpy(np.asarray(audio, dtype=np.float32)).unsqueeze(0)
    with torch.inference_mode():
        embedding = encoder.encode_batch(waveform)
    return embedding.reshape(-1).cpu().numpy()


def speaker_similarity(encoder, reference_embedding, audio):
    if len(audio) < int(SAMPLE_RATE * 0.5):
        return None

    live_embedding = voice_embedding(encoder, audio)
    denominator = np.linalg.norm(reference_embedding) * np.linalg.norm(live_embedding)
    if denominator <= 0:
        return None
    return float(np.dot(reference_embedding, live_embedding) / denominator)


def main():
    args = parse_args()
    if args.list_devices:
        print(sd.query_devices())
        return 0

    try:
        if not args.reference.is_file():
            enroll_user_voice(args.reference, args.device)

        print("Loading speaker and speech models (first run may download model files)...")
        encoder = EncoderClassifier.from_hparams(
            source="speechbrain/spkrec-ecapa-voxceleb",
            savedir="pretrained_models/spkrec-ecapa-voxceleb",
            run_opts={"device": "cpu"},
        )
        whisper = WhisperModel("base.en", device="cpu", compute_type="int8")

        reference_wav = load_reference_audio(args.reference)
        reference_embedding = voice_embedding(encoder, reference_wav)

        print(
            "\nListening locally. Only matching speech is sent to the local "
            "Faster-Whisper model. Press Ctrl+C to stop."
        )
        while True:
            raw_audio = record_audio(
                CHUNK_DURATION,
                "Listening...",
                device=args.device,
            )
            rms = float(np.sqrt(np.mean(np.square(raw_audio))))
            if rms < VOLUME_THRESHOLD:
                print("Quiet input; skipped.")
                continue

            clean_audio = nr.reduce_noise(
                y=raw_audio,
                sr=SAMPLE_RATE,
                stationary=False,
                prop_decrease=0.8,
            ).astype(np.float32, copy=False)

            similarity = speaker_similarity(encoder, reference_embedding, clean_audio)
            if similarity is None:
                print("Not enough speech to compare; skipped.")
                continue
            if similarity < args.threshold:
                print(
                    f"Ignored audio (speaker similarity {similarity:.2f}; "
                    f"threshold {args.threshold:.2f})."
                )
                continue

            print(f"Voice matched ({similarity:.2f}); transcribing...")
            segments, _ = whisper.transcribe(
                clean_audio,
                beam_size=5,
                language="en",
                vad_filter=True,
            )
            text = " ".join(segment.text.strip() for segment in segments).strip()
            if text:
                print(f"YOU: {text}")
            else:
                print("No clear speech recognized.")
            time.sleep(0.05)

    except KeyboardInterrupt:
        print("\nStopped listening.")
        return 0
    except (OSError, RuntimeError, ValueError) as error:
        if getattr(error, "winerror", None) == 1314:
            print(
                "Windows blocked Hugging Face/SpeechBrain from creating a model-cache "
                "symlink. Enable Developer Mode in Settings > System > For developers, "
                "then rerun; alternatively run the terminal as Administrator.",
                file=sys.stderr,
            )
        else:
            print(f"Error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

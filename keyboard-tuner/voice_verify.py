#!/usr/bin/env python3
"""Enroll and verify a local voice sample with SpeechBrain."""

import argparse
import sys
from pathlib import Path

import noisereduce as nr
import numpy as np
import sounddevice as sd
import torch
from scipy.io.wavfile import write
from speechbrain.inference.speaker import SpeakerRecognition

SAMPLE_RATE = 16_000
DURATION = 4
ENROLL_FILE = Path("enrolled_voice.wav")
TEST_FILE = Path("test_voice.wav")
MODEL_DIRECTORY = Path("pretrained_models/spkrec-ecapa-voxceleb")


def record_and_clean(output_path, prompt_text, device=None):
    input(f"\nPress ENTER to {prompt_text} ({DURATION} seconds)...")
    print("Recording... speak now.", flush=True)
    audio = sd.rec(
        int(DURATION * SAMPLE_RATE),
        samplerate=SAMPLE_RATE,
        channels=1,
        dtype="float32",
        device=device,
    )
    sd.wait()
    audio = np.asarray(audio, dtype=np.float32).reshape(-1)
    rms = float(np.sqrt(np.mean(np.square(audio))))
    if rms < 0.006:
        raise RuntimeError("The recording was too quiet. Check the mic and try again.")

    print("Recording complete. Reducing background noise...")
    cleaned_audio = nr.reduce_noise(
        y=audio,
        sr=SAMPLE_RATE,
        stationary=False,
        prop_decrease=0.8,
    )
    pcm = np.clip(cleaned_audio, -1.0, 1.0)
    write(str(output_path), SAMPLE_RATE, (pcm * 32767).astype(np.int16))
    print(f"Saved clean audio to {output_path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device", type=int, help="sounddevice microphone index")
    parser.add_argument("--enroll-file", type=Path, default=ENROLL_FILE)
    parser.add_argument("--test-file", type=Path, default=TEST_FILE)
    parser.add_argument("--list-devices", action="store_true")
    args = parser.parse_args()

    if args.list_devices:
        print(sd.query_devices())
        return 0
    if args.enroll_file.resolve() == args.test_file.resolve():
        parser.error("--enroll-file and --test-file must be different paths")

    try:
        print("Loading local SpeechBrain ECAPA-TDNN speaker verification model...")
        verifier = SpeakerRecognition.from_hparams(
            source="speechbrain/spkrec-ecapa-voxceleb",
            savedir=str(MODEL_DIRECTORY),
            run_opts={"device": "cpu"},
        )

        if not args.enroll_file.exists():
            print("--- ENROLLMENT PHASE ---")
            record_and_clean(
                args.enroll_file,
                "record your reference voice",
                device=args.device,
            )
        else:
            print(f"Using existing enrollment: {args.enroll_file}")

        print("\n--- VERIFICATION PHASE ---")
        record_and_clean(
            args.test_file,
            "record your voice for verification",
            device=args.device,
        )
        try:
            score, is_same_speaker = verifier.verify_files(
                str(args.enroll_file),
                str(args.test_file),
            )
        finally:
            args.test_file.unlink(missing_ok=True)
        similarity = float(score.item())
        verified = bool(is_same_speaker.item())
        print("\n--- RESULT ---")
        print(f"SpeechBrain similarity score: {similarity:.4f}")
        print(
            "ACCESS GRANTED: Voice verified."
            if verified
            else "ACCESS DENIED: Voice does not match."
        )
        return 0 if verified else 1
    except KeyboardInterrupt:
        print("\nStopped.")
        return 130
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

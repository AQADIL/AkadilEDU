import json
import os
import re
import subprocess
import zlib
from collections import Counter
from pathlib import Path

from yt_dlp import YoutubeDL


def save(path, data):
    pending = path.with_suffix(path.suffix + ".pending")
    pending.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    pending.replace(path)


def run():
    source = Path(os.environ["SANA_COURSES_FILE"])
    output = Path(os.environ["SANA_TRANSCRIPTS_DIR"])
    work = output.parent / "audio-work"
    work.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    executable = os.environ["SANA_ASR_EXECUTABLE"]
    model = os.environ["SANA_ASR_MODEL"]
    ffmpeg = os.environ["SANA_FFMPEG"]
    vad = os.environ["SANA_VAD_MODEL"]
    courses = json.loads(source.read_text(encoding="utf-8-sig"))
    lessons = [lesson for course in courses.values() for module in course.get("modules", {}).values()
               for lesson in module.get("lessons", {}).values() if lesson.get("videoUrl")]
    lessons.sort(key=lambda item: not bool(item.get("quiz")))
    audit = []
    for lesson in lessons:
        match = re.search(r"(?:v=|youtu.be/|live/|embed/)([A-Za-z0-9_-]{11})", lesson["videoUrl"])
        if not match:
            continue
        video = match[1]
        target = output / f"{video}.json"
        existing = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
        if existing.get("pipeline") == "vad-v1" and existing.get("complete"):
            audit.append({"videoId": video, "status": "transcribed"})
            continue
        payload = existing if existing.get("pipeline") == "vad-v1" else {"videoId": video, "language": "kk", "generated": True, "source": "local_asr", "pipeline": "vad-v1", "segments": [], "processedSeconds": 0, "complete": False}
        try:
            with YoutubeDL({"quiet": True, "no_warnings": True, "noprogress": True, "format": "bestaudio/best", "noplaylist": True,
                            "outtmpl": str(work / f"{video}.%(ext)s"), "socket_timeout": 30, "retries": 1}) as downloader:
                info = downloader.extract_info(lesson["videoUrl"], download=True)
                audio = Path(downloader.prepare_filename(info))
            duration = int(info["duration"])
            offset = int(payload["processedSeconds"])
            while offset < duration:
                length = min(300, duration - offset)
                wave = work / f"{video}-chunk.wav"
                subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-ss", str(offset), "-i", str(audio), "-t", str(length), "-ar", "16000", "-ac", "1", str(wave)], check=True, timeout=120)
                prefix = work / f"{video}-chunk"
                with (work / f"{video}.log").open("a", encoding="utf-8") as log:
                    subprocess.run([executable, "--model", model, "--file", str(wave), "--language", "kk", "--threads", "2", "--vad", "--vad-model", vad, "--max-context", "0", "--suppress-nst", "--output-json-full", "--output-file", str(prefix)], stdout=log, stderr=log, check=True, timeout=1200)
                result = json.loads(prefix.with_suffix(".json").read_text(encoding="utf-8"))
                segments = result.get("transcription", [])
                counts = Counter(segment["text"].strip() for segment in segments)
                for segment in segments:
                    start, end = segment["offsets"]["from"] / 1000, segment["offsets"]["to"] / 1000
                    text = segment["text"].strip()
                    encoded = text.encode("utf-8")
                    repeated = counts[text] > 2 or len(encoded) / max(1, len(zlib.compress(encoded))) > 2.4
                    if text and end > start and not repeated and not (payload["segments"] and payload["segments"][-1]["text"] == text):
                        payload["segments"].append({"start": offset + start, "duration": end - start, "text": text, "reviewed": False})
                offset += length
                payload.update(processedSeconds=offset, totalSeconds=duration, complete=offset >= duration)
                save(target, payload)
                save(output.parent / "asr-progress.json", {"videoId": video, "title": lesson["title"], "processedSeconds": offset, "totalSeconds": duration, "completedVideos": len([item for item in audit if item["status"] == "transcribed"]) + int(payload["complete"]), "totalVideos": len(lessons)})
                print(json.dumps({"videoId": video, "processedSeconds": offset, "totalSeconds": duration}), flush=True)
            audit.append({"videoId": video, "status": "transcribed"})
        except Exception as error:
            audit.append({"videoId": video, "status": "failed", "reason": type(error).__name__})
        save(output.parent / "asr-audit.json", audit)
    save(output.parent / "asr-progress.json", {"finished": True, "completedVideos": len([item for item in audit if item["status"] == "transcribed"]), "totalVideos": len(lessons), "failedVideos": len([item for item in audit if item["status"] == "failed"])})


if __name__ == "__main__":
    run()

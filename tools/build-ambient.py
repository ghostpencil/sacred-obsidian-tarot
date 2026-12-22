"""Build assets/audio/ambient-crystal.ogg from the owner-supplied Suno track.

Source: source-audio/vibrating-crystals.suno.mp3, "Vibrating Crystals", made by the module owner
with Suno on a Pro plan (owner holds the rights) and approved by the owner on 2026-12-21. The
source is kept locally only (git-ignored: it embeds the owner's Suno account name); only the
derived, untagged Ogg ships.

The track ends in a ~4.5 s fade-out, so it is turned into a seamless loop: cut at LOOP_END and the
tail (LOOP_END..end) is equal-power crossfaded over the first CROSSFADE seconds. LOOP_END keeps the
track's ~5 s swell spacing across the seam. Gain matches the previous ambient (about -20 LUFS) so
the bed stays under the reveal cues. Requires ffmpeg.
"""
import hashlib, json, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "source-audio/vibrating-crystals.suno.mp3"
SRC_SHA256 = "a62e3b257277b116f2b9183422022e77a1047406408857b1bd198951a3fac1f3"
OUT = ROOT / "assets/audio/ambient-crystal.ogg"
CATALOG = ROOT / "assets/audio/catalog.json"
CROSSFADE, LOOP_END, TRACK_END, GAIN_DB = 3.0, 27.0, 30.0, -3.8

if hashlib.sha256(SRC.read_bytes()).hexdigest() != SRC_SHA256:
    raise SystemExit(f"{SRC} is not the approved source track")

graph = (
    "[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asplit=3[a][b][c];"
    f"[a]atrim=0:{CROSSFADE},asetpts=N/SR/TB,afade=t=in:d={CROSSFADE}:curve=qsin[head];"
    f"[b]atrim={LOOP_END}:{TRACK_END},asetpts=N/SR/TB,afade=t=out:d={CROSSFADE}:curve=qsin[tail];"
    "[head][tail]amix=inputs=2:normalize=0[seam];"
    f"[c]atrim={CROSSFADE}:{LOOP_END},asetpts=N/SR/TB[body];"
    f"[seam][body]concat=n=2:v=0:a=1,volume={GAIN_DB}dB[out]"
)
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(SRC), "-filter_complex", graph,
                "-map", "[out]", "-map_metadata", "-1", "-c:a", "libvorbis", "-q:a", "5", str(OUT)], check=True)

stats = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(OUT), "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
peak = float(stats.split("max_volume: ")[1].split(" dB")[0])
rms = float(stats.split("mean_volume: ")[1].split(" dB")[0])

catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
entry = next(c for c in catalog["cues"] if c["id"] == "ambient-crystal")
entry.update({
    "durationSeconds": LOOP_END,
    "description": "Seamless crystal-resonance ambient loop with slow swells; instrumental, no vocals.",
    "source": "Owner-supplied \"Vibrating Crystals\" (Suno, Pro plan, owner holds rights; approved 2026-12-21); "
              "looped and level-matched by tools/build-ambient.py from source-audio/.",
    "peakDbFS": peak,
    "rmsDbFS": rms,
})
entry.pop("peakDbFSBeforeEncoding", None)
entry.pop("rmsDbFSBeforeEncoding", None)
CATALOG.write_bytes((json.dumps(catalog, indent=2) + "\n").encode("utf-8"))
print(OUT.name, LOOP_END, peak, rms)

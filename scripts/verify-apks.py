"""Inspect built APKs. Does not modify/sign packages or contact any service."""
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SDK = Path(os.environ.get("ANDROID_HOME") or os.environ["ANDROID_SDK_ROOT"])
TOOLS = SDK / "build-tools" / "35.0.0"
EXE = ".exe" if os.name == "nt" else ""


def aapt(*args):
    return subprocess.check_output([str(TOOLS / ("aapt2" + EXE)), *map(str, args)], encoding="utf-8")


for variant, filename in [("debug", "app-debug.apk"), ("release", "app-release-unsigned.apk")]:
    apk = ROOT / "app/build/outputs/apk" / variant / filename
    manifest = aapt("dump", "xmltree", apk, "--file", "AndroidManifest.xml")
    badging = aapt("dump", "badging", apk)
    assert "versionCode='100' versionName='1.0.0'" in badging
    assert "minSdkVersion:'26'" in badging and "targetSdkVersion:'35'" in badging
    assert re.search(r"allowBackup\([^\n]+\)=false", manifest)
    assert re.search(r"usesCleartextTraffic\([^\n]+\)=false", manifest)
    debug_enabled = bool(re.search(r"debuggable\([^\n]+\)=true", manifest))
    assert debug_enabled == (variant == "debug")
    assert ("CaptureFixtureActivity" in manifest) == (variant == "debug")
    assert ("androidx.core.content.FileProvider" in manifest) == (variant == "debug")
    resources = aapt("dump", "resources", apk)
    network_path = re.search(r"xml/network_security\s+\(\) \(file\) (\S+)", resources).group(1)
    network = aapt("dump", "xmltree", apk, "--file", network_path)
    assert 'cleartextTrafficPermitted=false' in network
    for address in ("127.0.0.1", "localhost", "10.0.2.2"):
        assert (address in network) == (variant == "debug")
    if variant == "release":
        assert "cleartextTrafficPermitted=true" not in network
    subprocess.run([str(TOOLS / ("zipalign" + EXE)), "-c", "-P", "16", "4", str(apk)], check=True)
    native = []
    with zipfile.ZipFile(apk) as archive:
        for name in archive.namelist():
            assert not any(part == ".env" or part.startswith(".env.") for part in name.split("/"))
            if name.startswith("lib/") and name.endswith(".so"):
                data = archive.read(name)
                assert data[:6] == b"\x7fELF\x02\x01", name
                phoff = struct.unpack_from("<Q", data, 32)[0]
                size, count = struct.unpack_from("<HH", data, 54)
                aligns = [struct.unpack_from("<Q", data, phoff + i * size + 48)[0]
                          for i in range(count) if struct.unpack_from("<I", data, phoff + i * size)[0] == 1]
                assert aligns and min(aligns) >= 16384, name
                native.append(name)
    assert {name.split('/')[1] for name in native} == {"arm64-v8a", "x86_64"}
    print(json.dumps({"variant": variant, "privacy_boundaries": "pass", "zipalign_16k": "pass",
                      "elf_load_alignment_16k": "pass", "native_libraries": len(native)}))

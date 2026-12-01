import copy
import json
import os
import struct

SRC_GLB = r"C:\Users\lixiu\.gemini\antigravity\brain\0d1a52fe-f37f-4d1b-bc54-9b24cf75a7b2\scratch\AnimationLibrary.glb"
DST_GLB = os.path.abspath("public/anime-avatars/reading-animations.glb")

KEEP_CLIPS = {
    "A_TPose",
    "Idle_Loop",
    "Walk_Loop",
    "Walk_Formal_Loop",
    "Sitting_Idle_Loop",
}


def main() -> None:
    with open(SRC_GLB, "rb") as f:
        data = f.read()

    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A
    gltf = json.loads(data[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len + 8
    bin_len, bin_type = struct.unpack_from("<II", data, 20 + json_len)
    assert bin_type == 0x004E4942
    orig_bin = data[bin_off : bin_off + bin_len]

    kept_anims = [
        copy.deepcopy(a)
        for a in gltf.get("animations", [])
        if a.get("name") in KEEP_CLIPS
    ]
    found_names = [a.get("name") for a in kept_anims]
    missing = KEEP_CLIPS - set(found_names)
    assert not missing, f"Missing clips: {missing}"

    # Collect all accessors referenced by kept animation samplers
    old_accessors = gltf.get("accessors", [])
    old_bvs = gltf.get("bufferViews", [])
    accessor_remap: dict[int, int] = {}
    new_accessors: list[dict] = []
    new_bvs: list[dict] = []
    new_bin = bytearray()

    def copy_accessor(old_idx: int) -> int:
        if old_idx in accessor_remap:
            return accessor_remap[old_idx]
        acc = copy.deepcopy(old_accessors[old_idx])
        bv = copy.deepcopy(old_bvs[acc["bufferView"]])
        pad = (-len(new_bin)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        old_off = bv.get("byteOffset", 0)
        old_len = bv["byteLength"]
        bv["byteOffset"] = len(new_bin)
        bv["buffer"] = 0
        bv.pop("target", None)
        new_bin.extend(orig_bin[old_off : old_off + old_len])

        new_bv_idx = len(new_bvs)
        new_bvs.append(bv)
        acc["bufferView"] = new_bv_idx
        new_acc_idx = len(new_accessors)
        new_accessors.append(acc)
        accessor_remap[old_idx] = new_acc_idx
        return new_acc_idx

    for anim in kept_anims:
        for samp in anim.get("samplers", []):
            samp["input"] = copy_accessor(samp["input"])
            samp["output"] = copy_accessor(samp["output"])

    # Keep only the bone hierarchy nodes (strip Mannequin mesh & skin references)
    clean_nodes = []
    for node in gltf.get("nodes", []):
        n = copy.deepcopy(node)
        n.pop("mesh", None)
        n.pop("skin", None)
        clean_nodes.append(n)

    out_gltf = {
        "asset": gltf.get("asset", {"version": "2.0", "generator": "prune-animations.py"}),
        "scene": gltf.get("scene", 0),
        "scenes": gltf.get("scenes", [{"nodes": []}]),
        "nodes": clean_nodes,
        "animations": kept_anims,
        "accessors": new_accessors,
        "bufferViews": new_bvs,
        "buffers": [{"byteLength": 0}],
    }

    pad_bin = (-len(new_bin)) % 4
    if pad_bin:
        new_bin.extend(b"\x00" * pad_bin)
    out_gltf["buffers"][0]["byteLength"] = len(new_bin)

    new_json = json.dumps(out_gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad_json = (-len(new_json)) % 4
    if pad_json:
        new_json += b" " * pad_json

    total_len = 12 + 8 + len(new_json) + 8 + len(new_bin)
    os.makedirs(os.path.dirname(DST_GLB), exist_ok=True)
    with open(DST_GLB, "wb") as f:
        f.write(struct.pack("<III", magic, version, total_len))
        f.write(struct.pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(struct.pack("<II", len(new_bin), 0x004E4942))
        f.write(new_bin)

    print(
        f"{os.path.basename(SRC_GLB)} ({len(data)/1048576:.2f} MB) -> "
        f"{os.path.basename(DST_GLB)} ({total_len/1024:.1f} KB), clips={found_names}"
    )


if __name__ == "__main__":
    main()

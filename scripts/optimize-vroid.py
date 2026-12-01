import copy
import io
import json
import math
import os
import struct
from PIL import Image

SRC_DIR = r"C:\Users\lixiu\.gemini\antigravity\brain\0d1a52fe-f37f-4d1b-bc54-9b24cf75a7b2\scratch\vroid"
OUT_DIR = os.path.abspath("public/anime-avatars")

MODELS = {
    "HairSample_Male.vrm": "male_hoodie.vrm",
    "Sakurada_Fumiriya.vrm": "male_uniform.vrm",
    "Victoria_Rubin.vrm": "female_casual.vrm",
    "Vita.vrm": "female_sporty.vrm",
    "Sendagaya_Shibu.vrm": "female_uniform.vrm",
    "Sendagaya_Shino.vrm": "female_twintail.vrm",
    "HairSample_Female.vrm": "female_longhair.vrm",
}

KEEP_BLENDSHAPE_PRESETS = {"neutral", "blink", "fun", "joy"}


def make_twill_pants_texture(size: int = 256) -> bytes:
    """Create a neutral light-gray woven wool twill texture suitable for MToon trouser tinting."""
    img = Image.new("RGB", (size, size), (218, 221, 226))
    pixels = img.load()
    for y in range(size):
        for x in range(size):
            diag = (x + y * 2) % 4
            weave = 4 if diag < 2 else -4
            seam = int(6 * math.sin((x / size) * math.pi * 4.0))
            base = 216 + weave + seam
            pixels[x, y] = (
                max(185, min(238, base)),
                max(188, min(240, base + 2)),
                max(192, min(244, base + 6)),
            )
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=88, method=5)
    return buf.getvalue()


def make_tiny_png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGBA", (8, 8), (240, 240, 240, 255)).save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def find_image_roles(gltf: dict) -> dict[int, set[str]]:
    roles: dict[int, set[str]] = {}
    textures = gltf.get("textures", [])

    def mark_tex(tex_idx: int | None, role_tag: str):
        if tex_idx is None or tex_idx < 0 or tex_idx >= len(textures):
            return
        src = textures[tex_idx].get("source")
        if src is not None:
            roles.setdefault(src, set()).add(role_tag)

    vrm = gltf.get("extensions", {}).get("VRM", {})
    meta_tex = vrm.get("meta", {}).get("texture")
    if isinstance(meta_tex, int):
        mark_tex(meta_tex, "THUMBNAIL")

    for mat in gltf.get("materials", []):
        name = mat.get("name", "")
        pbr = mat.get("pbrMetallicRoughness", {})
        if "baseColorTexture" in pbr:
            mark_tex(pbr["baseColorTexture"].get("index"), name)
        if "normalTexture" in mat:
            mark_tex(mat["normalTexture"].get("index"), "BUMP")
        if "emissiveTexture" in mat:
            mark_tex(mat["emissiveTexture"].get("index"), name)

    for mp in vrm.get("materialProperties", []):
        name = mp.get("name", "")
        for k, tex_idx in mp.get("textureProperties", {}).items():
            if k == "_BumpMap":
                mark_tex(tex_idx, "BUMP")
            else:
                mark_tex(tex_idx, name)

    return roles


def neutralize_for_tint(img: Image.Image, min_lum: int = 150) -> Image.Image:
    """Convert colored hair/eye texture to bright neutral grayscale preserving strand detail & alpha."""
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    max_l = 1.0
    lums = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a > 16:
                lums.append(0.299 * r + 0.587 * g + 0.114 * b)
    if lums:
        lums.sort()
        max_l = max(32.0, lums[int(len(lums) * 0.95)])

    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            norm = min(1.0, lum / max_l)
            v = int(min(255, min_lum + (255 - min_lum) * (norm ** 0.75)))
            pixels[x, y] = (v, v, v, a)
    return rgba


def process_image(raw_bytes: bytes, mat_names: set[str], img_name: str) -> tuple[bytes, str]:
    if "THUMBNAIL" in mat_names or "Thumbnail" in img_name:
        return make_tiny_png(), "image/png"

    img = Image.open(io.BytesIO(raw_bytes))
    is_hair = any("HAIR" in n for n in mat_names)
    is_eye_iris = any("EyeIris" in n for n in mat_names)
    is_bump = "BUMP" in mat_names
    is_face = any("FACE" in n or "SKIN" in n or "EYE" in n for n in mat_names)

    max_dim = 256 if is_bump else (512 if (is_face or is_hair) else 384)
    if max(img.size) > max_dim:
        scale = max_dim / max(img.size)
        new_size = (max(1, int(img.width * scale)), max(1, int(img.height * scale)))
        img = img.resize(new_size, Image.Resampling.LANCZOS)

    if is_hair:
        img = neutralize_for_tint(img, min_lum=155)
    elif is_eye_iris:
        img = neutralize_for_tint(img, min_lum=145)

    has_alpha = img.mode in ("RGBA", "LA") or (
        img.mode == "P" and "transparency" in img.info
    )
    if has_alpha:
        rgba = img.convert("RGBA")
        extrema = rgba.getextrema()[3]
        if extrema[0] < 252:
            buf = io.BytesIO()
            rgba.save(buf, format="WEBP", quality=90, method=5)
            return buf.getvalue(), "image/webp"
        img = rgba.convert("RGB")
    else:
        img = img.convert("RGB")

    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=86, method=5)
    return buf.getvalue(), "image/webp"


def read_accessor_uint_indices(gltf: dict, bin_data: bytes, acc_idx: int) -> list[int]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ctype = acc["componentType"]
    fmt = "<I" if ctype == 5125 else "<H"
    step = 4 if ctype == 5125 else 2
    return [struct.unpack_from(fmt, bin_data, off + i * step)[0] for i in range(acc["count"])]


def append_bin_chunk(
    gltf: dict,
    bin_buf: bytearray,
    payload: bytes,
    target: int | None = None,
) -> int:
    pad = (-len(bin_buf)) % 4
    if pad:
        bin_buf.extend(b"\x00" * pad)
    bv_idx = len(gltf["bufferViews"])
    bv = {
        "buffer": 0,
        "byteOffset": len(bin_buf),
        "byteLength": len(payload),
    }
    if target is not None:
        bv["target"] = target
    bin_buf.extend(payload)
    gltf["bufferViews"].append(bv)
    return bv_idx


def create_index_accessor(
    gltf: dict, bin_buf: bytearray, indices: list[int]
) -> int:
    max_idx = max(indices) if indices else 0
    if max_idx <= 65535:
        packed = struct.pack(f"<{len(indices)}H", *indices)
        ctype = 5123
    else:
        packed = struct.pack(f"<{len(indices)}I", *indices)
        ctype = 5125
    bv_idx = append_bin_chunk(gltf, bin_buf, packed, target=34963)
    acc_idx = len(gltf["accessors"])
    gltf["accessors"].append(
        {
            "bufferView": bv_idx,
            "byteOffset": 0,
            "componentType": ctype,
            "count": len(indices),
            "type": "SCALAR",
            "min": [min(indices)] if indices else [0],
            "max": [max_idx],
        }
    )
    return acc_idx


def prune_unused_morphs_and_donor_meshes(gltf: dict, dst_name: str) -> None:
    """Keep only expressions actually used by the reading room (neutral, blink, fun, joy)."""
    vrm = gltf.get("extensions", {}).get("VRM", {})
    bm = vrm.get("blendShapeMaster", {})
    groups = bm.get("blendShapeGroups", [])

    if dst_name == "female_longhair.vrm":
        # Hair-only donor VRM: remove unused Face expressions and shrink Face primitives
        bm["blendShapeGroups"] = []
        for mesh in gltf.get("meshes", []):
            if "Face" in mesh.get("name", ""):
                for p in mesh.get("primitives", []):
                    p.pop("targets", None)
                mesh.get("extras", {}).pop("targetNames", None)
        return

    kept_groups = [
        copy.deepcopy(g)
        for g in groups
        if (g.get("presetName") or "").lower() in KEEP_BLENDSHAPE_PRESETS
    ]

    # Collect referenced morph target indices per mesh
    mesh_used_targets: dict[int, list[int]] = {}
    for g in kept_groups:
        for bind in g.get("binds", []):
            m_idx = bind.get("mesh")
            t_idx = bind.get("index")
            if isinstance(m_idx, int) and isinstance(t_idx, int):
                lst = mesh_used_targets.setdefault(m_idx, [])
                if t_idx not in lst:
                    lst.append(t_idx)

    # Remap mesh primitives' targets & update blendShape bind indices
    mesh_target_remap: dict[int, dict[int, int]] = {}
    for m_idx, old_indices in mesh_used_targets.items():
        mesh_target_remap[m_idx] = {old_i: new_i for new_i, old_i in enumerate(old_indices)}
        mesh = gltf["meshes"][m_idx]
        for prim in mesh.get("primitives", []):
            old_targets = prim.get("targets")
            if not old_targets:
                continue
            new_targets = []
            for old_i in old_indices:
                if 0 <= old_i < len(old_targets):
                    new_targets.append(old_targets[old_i])
            prim["targets"] = new_targets
        if isinstance(mesh.get("extras"), dict) and "targetNames" in mesh["extras"]:
            old_names = mesh["extras"]["targetNames"]
            mesh["extras"]["targetNames"] = [
                old_names[i] if i < len(old_names) else f"t{i}" for i in old_indices
            ]

    # Clear targets on any mesh not referenced in kept_groups
    for m_idx, mesh in enumerate(gltf.get("meshes", [])):
        if m_idx not in mesh_used_targets:
            for prim in mesh.get("primitives", []):
                prim.pop("targets", None)
            if isinstance(mesh.get("extras"), dict):
                mesh["extras"].pop("targetNames", None)

    for g in kept_groups:
        for bind in g.get("binds", []):
            m_idx = bind.get("mesh")
            t_idx = bind.get("index")
            if m_idx in mesh_target_remap and t_idx in mesh_target_remap[m_idx]:
                bind["index"] = mesh_target_remap[m_idx][t_idx]

    bm["blendShapeGroups"] = kept_groups


def split_body_to_trousers(
    gltf: dict,
    bin_buf: bytearray,
    dst_name: str,
) -> None:
    """Eliminate all female skirts and cleanly separate trouser primitives/materials."""
    body_mesh = next(
        (m for m in gltf.get("meshes", []) if "Body" in m.get("name", "")),
        None,
    )
    if not body_mesh:
        return

    mats = gltf.get("materials", [])
    vrm_mps = gltf.get("extensions", {}).get("VRM", {}).get("materialProperties", [])

    if dst_name == "female_longhair.vrm":
        kept = []
        for p in body_mesh["primitives"]:
            mname = mats[p["material"]]["name"] if "material" in p else ""
            if "HairBack" in mname:
                kept.append(p)
        if not kept:
            p0 = dict(body_mesh["primitives"][0])
            p0["indices"] = create_index_accessor(gltf, bin_buf, [0, 0, 0])
            kept = [p0]
        body_mesh["primitives"] = kept

        # Also replace Face primitives with minimal single dummy index slice so Face mesh GC drops 4MB
        face_mesh = next(
            (m for m in gltf.get("meshes", []) if "Face" in m.get("name", "")),
            None,
        )
        if face_mesh and face_mesh["primitives"]:
            fp0 = dict(face_mesh["primitives"][0])
            fp0["indices"] = create_index_accessor(gltf, bin_buf, [0, 0, 0])
            face_mesh["primitives"] = [fp0]
        return

    if dst_name in ("female_uniform.vrm", "female_twintail.vrm"):
        waist_cutoff = 0.93 if dst_name == "female_uniform.vrm" else 0.95
        inflate_trousers = True
    elif dst_name in ("female_casual.vrm", "female_sporty.vrm"):
        waist_cutoff = 0.69
        inflate_trousers = False
    else:
        return

    skirt_mat_idx = None
    filtered_prims = []
    for p in body_mesh["primitives"]:
        mat_idx = p.get("material")
        mname = mats[mat_idx]["name"] if mat_idx is not None else ""
        if "Bottoms" in mname:
            skirt_mat_idx = mat_idx
            continue
        filtered_prims.append(p)
    body_mesh["primitives"] = filtered_prims

    skin_prim = body_mesh["primitives"][0]
    skin_mat_idx = skin_prim["material"]
    skin_mat_name = mats[skin_mat_idx]["name"]
    assert "Body_00_SKIN" in skin_mat_name, f"Unexpected prim 0 mat: {skin_mat_name}"

    pos_acc = gltf["accessors"][skin_prim["attributes"]["POSITION"]]
    nrm_acc = gltf["accessors"][skin_prim["attributes"]["NORMAL"]]
    pos_bv = gltf["bufferViews"][pos_acc["bufferView"]]
    nrm_bv = gltf["bufferViews"][nrm_acc["bufferView"]]
    pos_off = pos_bv.get("byteOffset", 0) + pos_acc.get("byteOffset", 0)
    nrm_off = nrm_bv.get("byteOffset", 0) + nrm_acc.get("byteOffset", 0)
    pos_stride = pos_bv.get("byteStride") or 12
    nrm_stride = nrm_bv.get("byteStride") or 12

    indices = read_accessor_uint_indices(gltf, bin_buf, skin_prim["indices"])
    skin_tris: list[int] = []
    pants_tris: list[int] = []
    pants_verts: set[int] = set()
    skin_verts: set[int] = set()

    for k in range(0, len(indices), 3):
        v0, v1, v2 = indices[k], indices[k + 1], indices[k + 2]
        y0 = struct.unpack_from("<3f", bin_buf, pos_off + v0 * pos_stride)[1]
        y1 = struct.unpack_from("<3f", bin_buf, pos_off + v1 * pos_stride)[1]
        y2 = struct.unpack_from("<3f", bin_buf, pos_off + v2 * pos_stride)[1]
        cy = (y0 + y1 + y2) / 3.0
        cx = max(
            abs(struct.unpack_from("<3f", bin_buf, pos_off + v0 * pos_stride)[0]),
            abs(struct.unpack_from("<3f", bin_buf, pos_off + v1 * pos_stride)[0]),
            abs(struct.unpack_from("<3f", bin_buf, pos_off + v2 * pos_stride)[0]),
        )
        if cy <= waist_cutoff and cx < 0.24:
            pants_tris.extend((v0, v1, v2))
            pants_verts.update((v0, v1, v2))
        else:
            skin_tris.extend((v0, v1, v2))
            skin_verts.update((v0, v1, v2))

    if inflate_trousers:
        non_pants_verts = set(skin_verts)
        for p in body_mesh["primitives"][1:]:
            p_idx = read_accessor_uint_indices(gltf, bin_buf, p["indices"])
            non_pants_verts.update(p_idx)
        pure_pants_verts = pants_verts - non_pants_verts

        min_pos = list(pos_acc.get("min", [0.0, 0.0, 0.0]))
        max_pos = list(pos_acc.get("max", [0.0, 0.0, 0.0]))
        for v in pure_pants_verts:
            vx, vy, vz = struct.unpack_from("<3f", bin_buf, pos_off + v * pos_stride)
            nx, _, nz = struct.unpack_from("<3f", bin_buf, nrm_off + v * nrm_stride)
            if vy <= 0.125 or vy >= 0.89:
                continue
            w_bot = min(1.0, max(0.0, (vy - 0.125) / 0.055))
            w_top = min(1.0, max(0.0, (0.89 - vy) / 0.06))
            w_cut = 1.05 if vy < 0.52 else 0.78
            disp = 0.011 * w_bot * w_top * w_cut
            n_horiz = math.hypot(nx, nz)
            if n_horiz > 1e-4:
                dx = (nx / n_horiz) * disp
                dz = (nz / n_horiz) * disp
                new_x = vx + dx
                if vy < 0.72:
                    if vx > 0.008 and new_x < 0.008:
                        new_x = 0.008
                    elif vx < -0.008 and new_x > -0.008:
                        new_x = -0.008
                new_z = vz + dz
                struct.pack_into("<3f", bin_buf, pos_off + v * pos_stride, new_x, vy, new_z)
                min_pos[0] = min(min_pos[0], new_x)
                min_pos[2] = min(min_pos[2], new_z)
                max_pos[0] = max(max_pos[0], new_x)
                max_pos[2] = max(max_pos[2], new_z)
        pos_acc["min"] = min_pos
        pos_acc["max"] = max_pos

    skin_prim["indices"] = create_index_accessor(gltf, bin_buf, skin_tris)

    if skirt_mat_idx is not None:
        pants_mat_idx = skirt_mat_idx
        twill_bytes = make_twill_pants_texture(256)
        twill_bv = append_bin_chunk(gltf, bin_buf, twill_bytes)
        twill_img_idx = len(gltf["images"])
        gltf["images"].append(
            {
                "name": "pants_twill",
                "mimeType": "image/webp",
                "bufferView": twill_bv,
            }
        )
        twill_tex_idx = len(gltf["textures"])
        gltf["textures"].append({"sampler": 0, "source": twill_img_idx})

        pmat = mats[pants_mat_idx]
        pmat["name"] = "F00_001_01_Pants_01_CLOTH"
        pmat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": twill_tex_idx, "texCoord": 0}
        pmat["pbrMetallicRoughness"]["baseColorFactor"] = [1, 1, 1, 1]

        pmp = vrm_mps[pants_mat_idx]
        pmp["name"] = "F00_001_01_Pants_01_CLOTH"
        pmp["textureProperties"]["_MainTex"] = twill_tex_idx
        pmp["textureProperties"]["_ShadeTexture"] = twill_tex_idx
        pmp["vectorProperties"]["_Color"] = [1, 1, 1, 1]
        pmp["vectorProperties"]["_ShadeColor"] = [0.76, 0.78, 0.84, 1]
        pmp["vectorProperties"]["_OutlineColor"] = [0.16, 0.18, 0.24, 1]
    else:
        pants_mat_idx = len(mats)
        pmat = copy.deepcopy(mats[skin_mat_idx])
        pmat["name"] = "F00_002_01_Pants_01_CLOTH"
        pmat["doubleSided"] = True
        mats.append(pmat)

        pmp = copy.deepcopy(vrm_mps[skin_mat_idx])
        pmp["name"] = "F00_002_01_Pants_01_CLOTH"
        pmp["vectorProperties"]["_Color"] = [1, 1, 1, 1]
        pmp["vectorProperties"]["_ShadeColor"] = [0.80, 0.82, 0.88, 1]
        vrm_mps.append(pmp)

    pants_prim = copy.deepcopy(skin_prim)
    pants_prim["material"] = pants_mat_idx
    pants_prim["indices"] = create_index_accessor(gltf, bin_buf, pants_tris)
    body_mesh["primitives"].append(pants_prim)


def gc_and_pack_bin(gltf: dict, orig_bin: bytearray) -> bytearray:
    """Garbage-collect unreferenced accessors/bufferViews & compress images cleanly."""
    used_acc: set[int] = set()
    for mesh in gltf.get("meshes", []):
        for p in mesh.get("primitives", []):
            used_acc.update(p.get("attributes", {}).values())
            if "indices" in p:
                used_acc.add(p["indices"])
            for t in p.get("targets", []):
                used_acc.update(t.values())
    for skin in gltf.get("skins", []):
        if "inverseBindMatrices" in skin:
            used_acc.add(skin["inverseBindMatrices"])

    # Remap accessors
    old_accs = gltf.get("accessors", [])
    acc_remap: dict[int, int] = {}
    new_accs: list[dict] = []
    for old_i in sorted(used_acc):
        acc_remap[old_i] = len(new_accs)
        new_accs.append(copy.deepcopy(old_accs[old_i]))

    for mesh in gltf.get("meshes", []):
        for p in mesh.get("primitives", []):
            p["attributes"] = {k: acc_remap[v] for k, v in p.get("attributes", {}).items()}
            if "indices" in p:
                p["indices"] = acc_remap[p["indices"]]
            for t in p.get("targets", []):
                for k in list(t.keys()):
                    t[k] = acc_remap[t[k]]
    for skin in gltf.get("skins", []):
        if "inverseBindMatrices" in skin:
            skin["inverseBindMatrices"] = acc_remap[skin["inverseBindMatrices"]]
    gltf["accessors"] = new_accs

    # Determine used bufferViews (accessors + images)
    roles = find_image_roles(gltf)
    used_bv_map: dict[int, int] = {}
    bv_to_img: dict[int, int] = {}
    for im_idx, im in enumerate(gltf.get("images", [])):
        if "bufferView" in im:
            bv_to_img[im["bufferView"]] = im_idx

    needed_bvs: set[int] = {acc["bufferView"] for acc in new_accs if "bufferView" in acc}
    needed_bvs.update(bv_to_img.keys())

    old_bvs = gltf.get("bufferViews", [])
    new_bvs: list[dict] = []
    out_chunks = bytearray()

    for old_bv_idx in sorted(needed_bvs):
        bv = copy.deepcopy(old_bvs[old_bv_idx])
        pad = (-len(out_chunks)) % 4
        if pad:
            out_chunks.extend(b"\x00" * pad)

        old_off = bv.get("byteOffset", 0)
        old_len = bv["byteLength"]

        if old_bv_idx in bv_to_img:
            img_idx = bv_to_img[old_bv_idx]
            im_obj = gltf["images"][img_idx]
            raw_img = bytes(orig_bin[old_off : old_off + old_len])
            if im_obj.get("name") == "pants_twill":
                opt_bytes, mime = raw_img, im_obj.get("mimeType", "image/webp")
            else:
                opt_bytes, mime = process_image(
                    raw_img, roles.get(img_idx, set()), im_obj.get("name", "")
                )
            bv["byteOffset"] = len(out_chunks)
            bv["byteLength"] = len(opt_bytes)
            im_obj["mimeType"] = mime
            out_chunks.extend(opt_bytes)
        else:
            bv["byteOffset"] = len(out_chunks)
            out_chunks.extend(orig_bin[old_off : old_off + old_len])

        used_bv_map[old_bv_idx] = len(new_bvs)
        new_bvs.append(bv)

    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            acc["bufferView"] = used_bv_map[acc["bufferView"]]
    for im in gltf.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = used_bv_map[im["bufferView"]]
    gltf["bufferViews"] = new_bvs
    return out_chunks


def merge_same_material_primitives(gltf: dict, bin_buf: bytearray) -> int:
    """Merge primitives within the same mesh that share identical material, mode, and attributes (no morph targets)."""
    merged_count = 0
    for mesh in gltf.get("meshes", []):
        prims = mesh.get("primitives", [])
        if len(prims) <= 1:
            continue

        grouped: dict[tuple, list[dict]] = {}
        order: list[tuple] = []
        untouched: list[dict] = []

        for p in prims:
            if p.get("targets") or "indices" not in p:
                untouched.append(p)
                continue
            key = (
                p.get("material"),
                p.get("mode", 4),
                json.dumps(p.get("attributes", {}), sort_keys=True),
            )
            if key not in grouped:
                grouped[key] = []
                order.append(key)
            grouped[key].append(p)

        new_prims = list(untouched)
        for key in order:
            grp = grouped[key]
            if len(grp) == 1:
                new_prims.append(grp[0])
                continue
            combined_indices: list[int] = []
            for p in grp:
                combined_indices.extend(read_accessor_uint_indices(gltf, bin_buf, p["indices"]))
            rep = copy.deepcopy(grp[0])
            rep["indices"] = create_index_accessor(gltf, bin_buf, combined_indices)
            new_prims.append(rep)
            merged_count += len(grp) - 1

        mesh["primitives"] = new_prims
    return merged_count


def pack_bin_preserving_images(gltf: dict, orig_bin: bytearray) -> bytearray:
    """Garbage-collect unused accessors/bufferViews while copying existing images byte-for-byte."""
    used_acc: set[int] = set()
    for mesh in gltf.get("meshes", []):
        for p in mesh.get("primitives", []):
            used_acc.update(p.get("attributes", {}).values())
            if "indices" in p:
                used_acc.add(p["indices"])
            for t in p.get("targets", []):
                used_acc.update(t.values())
    for skin in gltf.get("skins", []):
        if "inverseBindMatrices" in skin:
            used_acc.add(skin["inverseBindMatrices"])

    old_accs = gltf.get("accessors", [])
    acc_remap: dict[int, int] = {}
    new_accs: list[dict] = []
    for old_i in sorted(used_acc):
        acc_remap[old_i] = len(new_accs)
        new_accs.append(copy.deepcopy(old_accs[old_i]))

    for mesh in gltf.get("meshes", []):
        for p in mesh.get("primitives", []):
            p["attributes"] = {k: acc_remap[v] for k, v in p.get("attributes", {}).items()}
            if "indices" in p:
                p["indices"] = acc_remap[p["indices"]]
            for t in p.get("targets", []):
                for k in list(t.keys()):
                    t[k] = acc_remap[t[k]]
    for skin in gltf.get("skins", []):
        if "inverseBindMatrices" in skin:
            skin["inverseBindMatrices"] = acc_remap[skin["inverseBindMatrices"]]
    gltf["accessors"] = new_accs

    needed_bvs: set[int] = {acc["bufferView"] for acc in new_accs if "bufferView" in acc}
    for im in gltf.get("images", []):
        if "bufferView" in im:
            needed_bvs.add(im["bufferView"])

    old_bvs = gltf.get("bufferViews", [])
    used_bv_map: dict[int, int] = {}
    new_bvs: list[dict] = []
    out_chunks = bytearray()

    for old_bv_idx in sorted(needed_bvs):
        bv = copy.deepcopy(old_bvs[old_bv_idx])
        pad = (-len(out_chunks)) % 4
        if pad:
            out_chunks.extend(b"\x00" * pad)
        old_off = bv.get("byteOffset", 0)
        old_len = bv["byteLength"]
        bv["byteOffset"] = len(out_chunks)
        out_chunks.extend(orig_bin[old_off : old_off + old_len])
        used_bv_map[old_bv_idx] = len(new_bvs)
        new_bvs.append(bv)

    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            acc["bufferView"] = used_bv_map[acc["bufferView"]]
    for im in gltf.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = used_bv_map[im["bufferView"]]
    gltf["bufferViews"] = new_bvs
    return out_chunks


def merge_existing_vrm_in_place(vrm_path: str) -> None:
    with open(vrm_path, "rb") as f:
        data = f.read()

    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "Invalid GLB magic"
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A
    gltf = json.loads(data[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len + 8
    bin_len, bin_type = struct.unpack_from("<II", data, 20 + json_len)
    assert bin_type == 0x004E4942
    orig_bin = bytearray(data[bin_off : bin_off + bin_len])

    before_prims = sum(len(m.get("primitives", [])) for m in gltf.get("meshes", []))
    before_tris = sum(
        gltf["accessors"][pr["indices"]]["count"] // 3
        for m in gltf.get("meshes", [])
        for pr in m.get("primitives", [])
        if "indices" in pr
    )

    merge_same_material_primitives(gltf, orig_bin)
    out_chunks = pack_bin_preserving_images(gltf, orig_bin)

    pad_bin = (-len(out_chunks)) % 4
    if pad_bin:
        out_chunks.extend(b"\x00" * pad_bin)

    gltf["buffers"][0]["byteLength"] = len(out_chunks)
    new_json = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad_json = (-len(new_json)) % 4
    if pad_json:
        new_json += b" " * pad_json

    after_prims = sum(len(m.get("primitives", [])) for m in gltf.get("meshes", []))
    after_tris = sum(
        gltf["accessors"][pr["indices"]]["count"] // 3
        for m in gltf.get("meshes", [])
        for pr in m.get("primitives", [])
        if "indices" in pr
    )
    assert before_tris == after_tris, f"Triangle mismatch: {before_tris} vs {after_tris}"

    total_len = 12 + 8 + len(new_json) + 8 + len(out_chunks)
    with open(vrm_path, "wb") as f:
        f.write(struct.pack("<III", magic, version, total_len))
        f.write(struct.pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(struct.pack("<II", len(out_chunks), 0x004E4942))
        f.write(out_chunks)

    print(
        f"{os.path.basename(vrm_path)}: prims {before_prims} -> {after_prims}, tris={after_tris}, size={total_len/1048576:.2f} MB"
    )


def optimize_vrm(src_path: str, dst_path: str) -> None:
    with open(src_path, "rb") as f:
        data = f.read()

    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "Invalid GLB magic"
    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A
    gltf = json.loads(data[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len + 8
    bin_len, bin_type = struct.unpack_from("<II", data, 20 + json_len)
    assert bin_type == 0x004E4942
    orig_bin = bytearray(data[bin_off : bin_off + bin_len])

    dst_name = os.path.basename(dst_path)

    split_body_to_trousers(gltf, orig_bin, dst_name)
    prune_unused_morphs_and_donor_meshes(gltf, dst_name)
    merge_same_material_primitives(gltf, orig_bin)
    out_chunks = gc_and_pack_bin(gltf, orig_bin)

    pad_bin = (-len(out_chunks)) % 4
    if pad_bin:
        out_chunks.extend(b"\x00" * pad_bin)

    gltf["buffers"][0]["byteLength"] = len(out_chunks)
    new_json = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad_json = (-len(new_json)) % 4
    if pad_json:
        new_json += b" " * pad_json

    total_len = 12 + 8 + len(new_json) + 8 + len(out_chunks)
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    with open(dst_path, "wb") as f:
        f.write(struct.pack("<III", magic, version, total_len))
        f.write(struct.pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(struct.pack("<II", len(out_chunks), 0x004E4942))
        f.write(out_chunks)

    print(
        f"{os.path.basename(src_path)} ({len(data)/1048576:.2f} MB) -> {dst_name} ({total_len/1048576:.2f} MB)"
    )


def main() -> None:
    import sys

    if "--merge-existing" in sys.argv:
        for dst_name in MODELS.values():
            merge_existing_vrm_in_place(os.path.join(OUT_DIR, dst_name))
        return
    for src_name, dst_name in MODELS.items():
        optimize_vrm(os.path.join(SRC_DIR, src_name), os.path.join(OUT_DIR, dst_name))


if __name__ == "__main__":
    main()

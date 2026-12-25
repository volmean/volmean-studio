bl_info = {
    "name": "Volmean Studio Importer",
    "author": "Volmean Studio",
    "version": (2, 3, 1),
    "blender": (3, 6, 0),
    "location": "View3D > Sidebar (N) > Volmean Studio",
    "description": "Import 2.5D VFX passes (ProRes 4444 or 16-bit PNGs + PBR) as relightable 3D planes with live controls.",
    "category": "Import-Export",
}

import json
import os
import re

import bpy
import numpy as np
from bpy.props import BoolProperty, FloatProperty, IntProperty, PointerProperty, StringProperty
from bpy.types import Operator, Panel, PropertyGroup


PASS_SLOTS = (
    ("albedo", "Base Color / Albedo", "sRGB"),
    ("depth", "Z-Depth", "Non-Color"),
    ("normal", "Normals", "Non-Color"),
    ("roughness", "Roughness (PBR)", "Non-Color"),
    ("metallic", "Metallic (PBR)", "Non-Color"),
    ("specular", "Specular (PBR)", "Non-Color"),
    ("lineart", "Line Art", "Non-Color"),
    ("ao", "Ambient Occlusion", "Non-Color"),
    ("emissive", "Emissive / Glow", "sRGB"),
    ("alpha", "Alpha Matte", "Non-Color"),
    ("clean_plate", "2.5D Clean-Plate BG", "sRGB"),
)

# Pass names in the file and folder names of Volmean Studio and Beeble.ai exports
PASS_ALIASES = {
    "albedo": ("albedo", "BaseColor", "beauty", "Source"),
    "clean_plate": ("clean_plate", "CleanPlate"),
}

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".exr", ".tga"}
VIDEO_EXTS = {".mov", ".mp4", ".webm", ".mkv", ".avi", ".m4v"}
UPRIGHT = (1.5707963, 0.0, 0.0)  # a plane or camera turned to stand up and look along Y


# ---------------------------------------------------------------- the export folder

def _natural_key(name: str):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", name)]


def _names_in(folder: str):
    return sorted(os.listdir(folder), key=_natural_key) if os.path.isdir(folder) else []


def _find_pass(base: str, key: str):
    """The file of a pass in an export folder: Volmean's png_16bit / prores_4444, Beeble.ai's folders or loose files."""
    aliases = PASS_ALIASES.get(key, (key,))
    for root in (os.path.join(base, "png_16bit"), base):
        for alias in aliases:
            folder = os.path.join(root, alias)
            for name in _names_in(folder):
                if os.path.splitext(name)[1].lower() in IMAGE_EXTS:
                    return os.path.join(folder, name)
    for folder, exts in ((os.path.join(base, "prores_4444"), {".mov"}), (base, VIDEO_EXTS | IMAGE_EXTS)):
        files = [(name, *os.path.splitext(name.lower())) for name in _names_in(folder)]
        for alias in (a.lower() for a in aliases):
            for name, stem, ext in files:
                if ext in exts and (stem == alias or stem.endswith(f"_{alias}") or (folder == base and stem.startswith(f"{alias}_"))):
                    return os.path.join(folder, name)
    return None


def _detect_folder_passes(folder_path: str):
    """({pass: file}, scene name) of an export folder."""
    base = bpy.path.abspath(folder_path)
    if os.path.isfile(base):
        base = os.path.dirname(base)
    found = {key: _find_pass(base, key) for key, _, _ in PASS_SLOTS}
    return {key: path for key, path in found.items() if path}, os.path.basename(base.rstrip("\\/")) or "Anime_Scene"


def _export_info(folder_path: str) -> dict:
    """What Volmean wrote about the export (frame rate, how the passes were made); {} when there is nothing."""
    try:
        with open(os.path.join(bpy.path.abspath(folder_path), "volmean_export.json"), encoding="utf-8") as f:
            info = json.load(f)
    except (OSError, ValueError):
        return {}
    return info if isinstance(info, dict) else {}


# ---------------------------------------------------------------- the 2.5D plane

def _sequence_numbers(file: str) -> list:
    """The frame numbers of the image sequence a file belongs to, in order; [] for a file without a number."""
    folder, name = os.path.split(file)
    stem, ext = os.path.splitext(name)
    numbered = re.match(r"(.*?)\d+$", stem)
    if not numbered:
        return []
    same = re.compile(re.escape(numbered.group(1)) + r"(\d+)" + re.escape(ext), re.IGNORECASE)
    return sorted(int(m.group(1)) for m in map(same.fullmatch, os.listdir(folder)) if m)


def _load_image(path: str, colorspace: str):
    img = bpy.data.images.load(path, check_existing=False)
    img.alpha_mode = "NONE"  # else Blender divides edge pixels by their alpha: spikes in the displacement
    try:
        img.colorspace_settings.name = colorspace
    except TypeError:
        pass  # a colour configuration without this name
    return img


def _set_frames(img, path: str) -> int:
    """Make the image play the video or the image sequence its file belongs to; returns the number of frames."""
    if os.path.splitext(path)[1].lower() in VIDEO_EXTS:
        img.source = "MOVIE"
        return max(1, img.frame_duration)
    frames = len(_sequence_numbers(path)) or 1
    img.source = "SEQUENCE" if frames > 1 else "FILE"
    return frames


def _play(image_user, img, frames: int):
    if img.source in ("SEQUENCE", "MOVIE"):
        image_user.frame_duration = frames
        image_user.frame_start = 1
        if img.source == "SEQUENCE":  # frame 1 shows the first file, whatever its number
            image_user.frame_offset = _sequence_numbers(bpy.path.abspath(img.filepath))[0] - 1
        image_user.use_auto_refresh = True
        image_user.use_cyclic = True


def _add_image(nodes, img, label: str, frames: int, loc):
    node = nodes.new("ShaderNodeTexImage")
    node.image = img
    node.label = label
    node.name = label
    node.extension = "EXTEND"
    node.location = loc
    _play(node.image_user, img, frames)
    return node


def _add_math(nodes, operation: str, loc, value=None, name: str = "", clamp: bool = True):
    node = nodes.new("ShaderNodeMath")
    node.operation = operation
    node.use_clamp = clamp
    node.location = loc
    if name:
        node.name = name
    if value is not None:
        node.inputs[1].default_value = value
    return node


def _add_map_range(nodes, label: str, low: float, high: float, loc):
    node = nodes.new("ShaderNodeMapRange")
    node.name = label.replace(" ", "_")
    node.label = label
    node.clamp = True
    node.location = loc
    node.inputs["From Min"].default_value = low
    node.inputs["From Max"].default_value = high
    return node


def _add_multiply(nodes, links, factor: float, col_a, col_b, label: str, loc):
    """Multiply two colours (found by type: the Mix node also has float and vector sockets) and return the result."""
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.clamp_result = True
    mix.label = label
    mix.name = label
    mix.location = loc
    mix.inputs[0].default_value = factor
    rgba_in = [s for s in mix.inputs if s.type == "RGBA"]
    links.new(col_a, rgba_in[0])
    links.new(col_b, rgba_in[1])
    return next(s for s in mix.outputs if s.type == "RGBA")


def _has_transparency(img) -> bool:
    """Whether an alpha pass cuts anything out: full-frame footage needs no transparent material."""
    pixels = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(pixels)
    return bool(pixels.size and pixels[:: img.channels].min() < 0.99)


def _add_upright_plane(context, name: str, width: float, height: float, y: float, centre_z: float):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, y, centre_z))
    plane = context.active_object
    plane.name = name
    plane.scale = (width, height, 1.0)
    plane.rotation_euler = UPRIGHT
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return plane


def _add_relief(plane, scene_name: str, depth_img, frames: int, props):
    """Subdivide the plane and push it out by the depth."""
    sub = plane.modifiers.new(name="Subdivide_25D", type="SUBSURF")
    sub.subdivision_type = "SIMPLE"
    sub.levels = props.subdiv_levels
    sub.render_levels = max(props.subdiv_levels, 8)
    if depth_img is None:
        return
    tex = bpy.data.textures.new(name=f"{scene_name}_DepthTex", type="IMAGE")
    tex.image = depth_img
    tex.use_alpha = False
    tex.use_clamp = True
    tex.extension = "EXTEND"
    _play(tex.image_user, depth_img, frames)

    disp = plane.modifiers.new(name="Depth_Displace", type="DISPLACE")
    disp.texture = tex
    disp.texture_coords = "UV"
    disp.direction = "NORMAL"
    disp.mid_level = 0.5
    disp.strength = -props.depth_strength if props.depth_black_near else props.depth_strength

    smooth = plane.modifiers.new(name="Smooth_25D", type="SMOOTH")
    smooth.factor = 0.5
    smooth.iterations = 6


def _relight_material(scene_name: str, loaded: dict, frames: int, props, cut_out: bool):
    """The plane's material. The panel's live controls find their nodes by name."""
    mat = bpy.data.materials.new(name=f"{scene_name}_Relight_Mat")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out_node = nodes.new("ShaderNodeOutputMaterial")
    out_node.location = (640, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "Anime_BSDF"
    bsdf.location = (280, 0)
    bsdf.inputs["Roughness"].default_value = 0.72
    (bsdf.inputs.get("Specular IOR Level") or bsdf.inputs["Specular"]).default_value = 0.25  # "Specular" before 4.0
    links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    def colour_of(key, loc):
        return _add_image(nodes, loaded[key], key.upper(), frames, loc).outputs["Color"]

    if "albedo" in loaded:
        color = colour_of("albedo", (-720, 320))
        if "ao" in loaded:
            color = _add_multiply(nodes, links, 0.45, color, colour_of("ao", (-720, 40)), "AO_Strength", (-360, 220))
        if "lineart" in loaded:
            lines = colour_of("lineart", (-720, -240))
            if props.lineart_inverted:
                invert = nodes.new("ShaderNodeInvert")
                invert.location = (-440, -240)
                links.new(lines, invert.inputs["Color"])
                lines = invert.outputs["Color"]
            color = _add_multiply(nodes, links, 0.80, color, lines, "LineArt_Overlay", (-100, 220))
        links.new(color, bsdf.inputs["Base Color"])

    if "roughness" in loaded:
        scale = _add_math(nodes, "MULTIPLY", (-160, -340), 1.0, "Roughness_Scale")
        links.new(colour_of("roughness", (-720, -480)), scale.inputs[0])
        links.new(scale.outputs["Value"], bsdf.inputs["Roughness"])
    if "metallic" in loaded:
        links.new(colour_of("metallic", (-720, -720)), bsdf.inputs["Metallic"])

    if "normal" in loaded:
        normal = colour_of("normal", (-700, -560))
        if props.normal_directx:
            split, join = nodes.new("ShaderNodeSeparateColor"), nodes.new("ShaderNodeCombineColor")
            flip = _add_math(nodes, "SUBTRACT", (-400, -640), clamp=False)
            flip.inputs[0].default_value = 1.0
            split.location, join.location = (-520, -560), (-260, -560)
            links.new(normal, split.inputs[0])
            links.new(split.outputs[1], flip.inputs[1])
            links.new(split.outputs[0], join.inputs[0])
            links.new(flip.outputs["Value"], join.inputs[1])
            links.new(split.outputs[2], join.inputs[2])
            normal = join.outputs[0]
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.name = "Anime_NormalMap"
        nmap.location = (-100, -520)
        links.new(normal, nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if "emissive" in loaded:
        links.new(colour_of("emissive", (-460, -800)), bsdf.inputs.get("Emission Color") or bsdf.inputs["Emission"])
        bsdf.inputs["Emission Strength"].default_value = 0.0  # the panel turns the glow up; at 1 pale faces wash out

    if cut_out:
        for legacy in ("blend_method", "shadow_method"):  # EEVEE before 4.2
            if hasattr(mat, legacy):
                setattr(mat, legacy, "HASHED")
        alpha = colour_of("alpha", (-760, -960))
        trim = _add_map_range(nodes, "Alpha Edge Clean", 0.50, 0.88, (-460, -900))
        links.new(alpha, trim.inputs["Value"])

        # The steep walls the relief makes along the cut-out's edge are hidden, but only outside the solid inside of it:
        # else a chin or a scarf would get holes
        solid = _add_map_range(nodes, "Solid Interior Protect", 0.94, 0.99, (-460, -1100))
        links.new(alpha, solid.inputs["Value"])
        geometry = nodes.new("ShaderNodeNewGeometry")
        geometry.location = (-760, -1320)
        axes = nodes.new("ShaderNodeSeparateXYZ")
        axes.location = (-560, -1320)
        links.new(geometry.outputs["True Normal"], axes.inputs["Vector"])
        towards_camera = _add_math(nodes, "MULTIPLY", (-380, -1320), -1.0, clamp=False)
        links.new(axes.outputs["Y"], towards_camera.inputs[0])
        walls = _add_map_range(nodes, "Edge Skirt Cull", 0.05, 0.25, (-200, -1320))
        links.new(towards_camera.outputs["Value"], walls.inputs["Value"])
        keep = _add_math(nodes, "MAXIMUM", (-20, -1180))
        links.new(solid.outputs["Result"], keep.inputs[0])
        links.new(walls.outputs["Result"], keep.inputs[1])
        cut = _add_math(nodes, "MULTIPLY", (120, -980))
        links.new(trim.outputs["Result"], cut.inputs[0])
        links.new(keep.outputs["Value"], cut.inputs[1])
        links.new(cut.outputs["Value"], bsdf.inputs["Alpha"])
    return mat


def _clean_plate_material(scene_name: str, img, frames: int):
    mat = bpy.data.materials.new(name=f"{scene_name}_CleanPlate_Mat")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out_node = nodes.new("ShaderNodeOutputMaterial")
    glow = nodes.new("ShaderNodeEmission")
    links.new(_add_image(nodes, img, "CLEAN_PLATE", frames, (-360, 0)).outputs["Color"], glow.inputs["Color"])
    links.new(glow.outputs["Emission"], out_node.inputs["Surface"])
    return mat


def _camera_distance(width: float) -> float:
    return width * 50.0 / 36.0  # 50 mm lens, 36 mm sensor


def _aim_camera(context, target, width: float):
    """Put the scene's camera in front of `target` (x, y, z) so that `width` fills the frame."""
    cam = context.scene.camera or bpy.data.objects.get("Camera")
    if cam is None:
        cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
        context.collection.objects.link(cam)
    cam.data.lens = 50.0
    cam.data.sensor_width = 36.0
    cam.data.sensor_fit = "HORIZONTAL"
    cam.location = (target[0], target[1] - _camera_distance(width), target[2])
    cam.rotation_euler = UPRIGHT
    context.scene.camera = cam


def _match_timeline(scene, frames: int, fps: float):
    """The first clip gives the scene its length and frame rate; another one only makes it longer."""
    scene.frame_start = 1
    if any(o.get("anime_vfx_plane") for o in scene.objects):
        scene.frame_end = max(scene.frame_end, frames)
        return
    scene.frame_end = frames
    if fps > 0:
        scene.render.fps = max(1, round(fps))
        scene.render.fps_base = scene.render.fps / fps  # 23.976 is 24 / 1.001


def _build_25d_plane(context, pass_files: dict, scene_name: str, props, fps: float = 0.0):
    """Create a relightable 2.5D displaced plane from pass file paths without disturbing existing lights."""
    loaded = {}
    frames = 1
    width, height, cut_out = 0, 0, False
    for key, _, colorspace in PASS_SLOTS:
        path = bpy.path.abspath(pass_files.get(key, ""))
        if not os.path.isfile(path):
            continue
        img = loaded[key] = _load_image(path, colorspace)
        # Read before the image becomes a sequence: a sequence has no size and no pixels until it is drawn
        if not (width and height):
            width, height = img.size
        if key == "alpha":
            cut_out = _has_transparency(img)
        frames = max(frames, _set_frames(img, path))
    if not (width and height):
        return None, "No valid pass files found."

    if props.match_timeline and frames > 1:
        _match_timeline(context.scene, frames, fps)
    if context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    plane_h = 2.0
    plane_w = plane_h * width / height
    centre_z = plane_h * 0.5
    plane = _add_upright_plane(context, f"{scene_name}_25D", plane_w, plane_h, 0.0, centre_z)
    plane["anime_vfx_plane"] = True
    for poly in plane.data.polygons:
        poly.use_smooth = True
    _add_relief(plane, scene_name, loaded.get("depth"), frames, props)
    plane.data.materials.append(_relight_material(scene_name, loaded, frames, props, cut_out))

    if "clean_plate" in loaded:
        behind = 0.35
        distance = _camera_distance(plane_w)
        grow = max(1.15, (distance + behind) / distance * 1.04)  # fills the frame from further away, with a margin
        background = _add_upright_plane(context, f"{scene_name}_CleanPlate_BG", plane_w * grow, plane_h * grow, behind, centre_z)
        background.data.materials.append(_clean_plate_material(scene_name, loaded["clean_plate"], frames))

    if props.frame_camera:
        context.scene.render.resolution_x = width
        context.scene.render.resolution_y = height
        _aim_camera(context, (0.0, 0.0, centre_z), plane_w)

    return plane, f"Imported {plane.name} ({len(loaded)} passes, {frames} frame(s))."


# ---------------------------------------------------------------- settings and buttons

class AnimeVFXProps(PropertyGroup):
    export_folder: StringProperty(
        name="Export Folder",
        description="Pick a Volmean Studio export folder (auto-loads all passes)",
        subtype="DIR_PATH",
        default="",
    )
    scene_name: StringProperty(name="Name", default="Anime_Scene")
    depth_strength: FloatProperty(name="3D Depth", default=0.15, min=0.0, max=2.0)
    subdiv_levels: IntProperty(name="Mesh Detail", default=8, min=4, max=9)
    lineart_inverted: BoolProperty(name="White Lines on Black", default=False)
    normal_directx: BoolProperty(name="DirectX Normals (Y-)", default=False)
    depth_black_near: BoolProperty(name="Inverted Depth (Black = Near)", default=False)
    frame_camera: BoolProperty(name="Frame Camera to Plane", default=True)
    match_timeline: BoolProperty(
        name="Match Timeline",
        description="Give the scene the clip's length and frame rate (a second clip only makes the scene longer)",
        default=True,
    )
    show_manual: BoolProperty(name="Pick Passes Manually", default=False)


for _key, _label, _ in PASS_SLOTS:
    AnimeVFXProps.__annotations__[f"path_{_key}"] = StringProperty(name=_label, subtype="FILE_PATH")


def _build(operator, context, pass_files: dict, name: str, fps: float = 0.0):
    plane, msg = _build_25d_plane(context, pass_files, name, context.scene.anime_vfx_props, fps)
    operator.report({"INFO" if plane else "ERROR"}, msg)
    return {"FINISHED" if plane else "CANCELLED"}


class ANIMEVFX_OT_import_folder(Operator):
    bl_idname = "animevfx.import_folder"
    bl_label = "Open Export Folder"
    bl_description = "Select an export folder from Volmean Studio to build a 2.5D plane automatically"
    bl_options = {"REGISTER", "UNDO"}

    directory: StringProperty(subtype="DIR_PATH")

    def invoke(self, context, event):
        context.window_manager.fileselect_add(self)
        return {"RUNNING_MODAL"}

    def execute(self, context):
        props = context.scene.anime_vfx_props
        props.export_folder = self.directory
        found, name = _detect_folder_passes(self.directory)
        if not found:
            self.report({"ERROR"}, "No VFX passes found in that folder.")
            return {"CANCELLED"}

        # Everything the import used can be seen and changed under Pick Passes Manually
        props.scene_name = name
        for key, _, _ in PASS_SLOTS:
            setattr(props, f"path_{key}", found.get(key, ""))
        info = _export_info(self.directory)
        if info:
            props.lineart_inverted = info.get("lineart_inverted") is True
            props.normal_directx = info.get("normal_format") == "directx"
            props.depth_black_near = info.get("depth_near_white") is False
        fps = info.get("fps")
        return _build(self, context, found, name, fps if isinstance(fps, (int, float)) else 0.0)


class ANIMEVFX_OT_build_manual(Operator):
    bl_idname = "animevfx.build_manual"
    bl_label = "Build 2.5D Plane"
    bl_description = "Create a new 2.5D plane from the pass files selected above"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        props = context.scene.anime_vfx_props
        pass_files = {key: getattr(props, f"path_{key}") for key, _, _ in PASS_SLOTS}
        return _build(self, context, pass_files, props.scene_name.strip() or "Anime_Scene")


class ANIMEVFX_OT_clear_slots(Operator):
    bl_idname = "animevfx.clear_slots"
    bl_label = "New / Clear"
    bl_description = "Clear all manual pass file slots"

    def execute(self, context):
        props = context.scene.anime_vfx_props
        props.export_folder = ""
        props.scene_name = "Anime_Scene"
        for key, _, _ in PASS_SLOTS:
            setattr(props, f"path_{key}", "")
        return {"FINISHED"}


class ANIMEVFX_OT_frame_camera(Operator):
    bl_idname = "animevfx.frame_camera"
    bl_label = "Frame Camera to Selected"
    bl_description = "Align the scene Camera straight onto the selected 2.5D plane"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        obj = context.active_object
        if obj is None:
            self.report({"WARNING"}, "Select a 2.5D plane first.")
            return {"CANCELLED"}
        _aim_camera(context, obj.location, max(0.5, obj.dimensions.x))
        return {"FINISHED"}


class ANIMEVFX_OT_add_studio_lights(Operator):
    bl_idname = "animevfx.add_studio_lights"
    bl_label = "Add 3-Point Studio Lights"
    bl_description = "Add Key, Rim, and Soft Fill lights positioned around the selected 2.5D plane"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        obj = context.active_object
        cx, cy, cz = (obj.location.x, obj.location.y, obj.location.z) if obj else (0.0, 0.0, 1.0)
        span = max(1.8, obj.dimensions.x if obj else 3.5)

        specs = [
            ("Key_Light_Warm", (1.0, 0.94, 0.86), 160.0, 0.5, (cx - span * 0.45, cy - 2.0, cz + 0.85)),
            ("Rim_Light_Cool", (0.72, 0.88, 1.0), 120.0, 0.6, (cx + span * 0.55, cy - 0.6, cz + 0.95)),
            ("Fill_Light_Soft", (0.88, 0.92, 1.0), 45.0, 1.2, (cx + span * 0.35, cy - 2.6, cz - 0.25)),
        ]
        for name, color, energy, radius, loc in specs:
            existing = bpy.data.objects.get(name)
            if existing is not None:
                bpy.data.objects.remove(existing, do_unlink=True)
            ldata = bpy.data.lights.new(name=name, type="POINT")
            ldata.color = color
            ldata.energy = energy
            ldata.shadow_soft_size = radius
            lobj = bpy.data.objects.new(name=name, object_data=ldata)
            lobj.location = loc
            context.collection.objects.link(lobj)

        self.report({"INFO"}, "Added 3-Point Studio Lights (Key, Rim, Fill).")
        return {"FINISHED"}


class ANIMEVFX_OT_set_engine(Operator):
    bl_idname = "animevfx.set_engine"
    bl_label = "Switch Render Engine"
    bl_description = "Switch between real-time EEVEE and path-traced Cycles"
    bl_options = {"REGISTER", "UNDO"}

    engine: StringProperty(default="EEVEE")

    def execute(self, context):
        scene = context.scene
        if self.engine == "CYCLES":
            scene.render.engine = "CYCLES"
            scene.cycles.device = "GPU"
        else:
            for name in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):  # its name in 4.2 - 4.5, and in the others
                try:
                    scene.render.engine = name
                    break
                except TypeError:
                    pass
        return {"FINISHED"}


class ANIMEVFX_PT_panel(Panel):
    bl_label = "Volmean Studio"
    bl_idname = "ANIMEVFX_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Volmean Studio"

    def draw(self, context):
        layout = self.layout
        props = context.scene.anime_vfx_props

        # 1. One-click Folder Import
        box = layout.box()
        box.label(text="Import Scene", icon="FILE_FOLDER")
        row = box.row(align=True)
        row.scale_y = 1.4
        row.operator("animevfx.import_folder", text="Open Export Folder…", icon="IMPORT")

        col = box.column(align=True)
        col.prop(props, "depth_strength")
        col.prop(props, "subdiv_levels")
        col.prop(props, "frame_camera")
        col.prop(props, "match_timeline")

        # Quick Engine & Studio Light tools
        erow = box.row(align=True)
        is_cycles = context.scene.render.engine == "CYCLES"
        op_e = erow.operator("animevfx.set_engine", text="EEVEE", depress=not is_cycles)
        op_e.engine = "EEVEE"
        op_c = erow.operator("animevfx.set_engine", text="Cycles", depress=is_cycles)
        op_c.engine = "CYCLES"
        box.operator("animevfx.add_studio_lights", icon="LIGHT_POINT")

        # 2. Manual Pass Picker (collapsible)
        mbox = layout.box()
        row = mbox.row()
        row.prop(
            props,
            "show_manual",
            icon="TRIA_DOWN" if props.show_manual else "TRIA_RIGHT",
            emboss=False,
        )
        if props.show_manual:
            mbox.prop(props, "scene_name")
            for key, label, _ in PASS_SLOTS:
                mbox.prop(props, f"path_{key}", text=label)
            for option in ("lineart_inverted", "normal_directx", "depth_black_near"):
                mbox.prop(props, option)
            btns = mbox.row(align=True)
            btns.scale_y = 1.25
            btns.operator("animevfx.build_manual", icon="MESH_PLANE")
            btns.operator("animevfx.clear_slots", text="", icon="X")

        # 3. Live Controls for currently selected 2.5D Plane
        obj = context.active_object
        if obj and obj.type == "MESH" and obj.get("anime_vfx_plane"):
            lbox = layout.box()
            lbox.label(text=f"Selected: {obj.name}", icon="MOD_DISPLACE")
            disp = obj.modifiers.get("Depth_Displace")
            if disp:
                lbox.prop(disp, "strength", text="3D Depth")
            sm = obj.modifiers.get("Smooth_25D")
            if sm:
                lbox.prop(sm, "iterations", text="Edge Smooth")

            mat = obj.active_material
            if mat and mat.use_nodes:
                nodes = mat.node_tree.nodes
                nmap = nodes.get("Anime_NormalMap")
                if nmap:
                    lbox.prop(nmap.inputs["Strength"], "default_value", text="Normal Relief")
                rmul = nodes.get("Roughness_Scale")
                if rmul:
                    lbox.prop(rmul.inputs[1], "default_value", text="Roughness")
                bsdf_n = nodes.get("Anime_BSDF")
                if bsdf_n and "Emission Strength" in bsdf_n.inputs:
                    lbox.prop(bsdf_n.inputs["Emission Strength"], "default_value", text="Glow / Emissive")
                line_mix = nodes.get("LineArt_Overlay")
                if line_mix:
                    lbox.prop(line_mix.inputs[0], "default_value", text="Line Art")
                ao_mix = nodes.get("AO_Strength")
                if ao_mix:
                    lbox.prop(ao_mix.inputs[0], "default_value", text="AO Shadows")
                choke = nodes.get("Alpha_Edge_Clean")
                if choke:
                    lbox.prop(choke.inputs["From Min"], "default_value", text="Edge Trim")
                cull = nodes.get("Edge_Skirt_Cull")
                if cull:
                    lbox.prop(cull.inputs["From Min"], "default_value", text="Side-Wall Cull")

            lbox.operator("animevfx.frame_camera", icon="CAMERA_DATA")


CLASSES = (
    AnimeVFXProps,
    ANIMEVFX_OT_import_folder,
    ANIMEVFX_OT_build_manual,
    ANIMEVFX_OT_clear_slots,
    ANIMEVFX_OT_frame_camera,
    ANIMEVFX_OT_add_studio_lights,
    ANIMEVFX_OT_set_engine,
    ANIMEVFX_PT_panel,
)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Scene.anime_vfx_props = PointerProperty(type=AnimeVFXProps)


def unregister():
    del bpy.types.Scene.anime_vfx_props
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()

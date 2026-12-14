"""Probe material inputs on a chart made from the real Blender Palette.

Uniform orthographic texel centres and the first Cycles camera sample keep
the chart deterministic. Unlit emission exports each of the values feeding
the workshop shader before any BRDF, lighting or display transformation.
"""
from pathlib import Path
import json
import sys
import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"renderer/blender"))
from worker import configure
from look import Palette

GRID = ("maple", "walnut", "oak", "end", "ebony", "parquet",
        "brass", "brassRim", "bronze", "steel", "ivory", "plaster")
PX = 128
W,H = 3*PX,4*PX
SIZE = .125


def add(scene, name, data, p):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = p
    return obj


def chart(materials):
    job = dict(width=W,height=H,device="CPU",samples=1,rate=24,seed=12,threshold=0.,shutter=0.)
    scene,_ = configure(job)
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 1
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.world = bpy.data.worlds.new("Black")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.
    cam = bpy.data.cameras.new("Gauge")
    cam.type = "ORTHO"
    cam.ortho_scale = SIZE*4
    scene.camera = add(scene,"Gauge",cam,(0,0,1.))
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.image_settings.color_mode = "RGB"
    palette = Palette(materials)
    targets = []
    for k,name in enumerate(GRID):
        data = bpy.data.meshes.new(name)
        points = [(0.,0.),(1.,0.),(1.,1.),(0.,1.)]
        data.from_pydata([((x-.5)*SIZE,(y-.5)*SIZE,0.) for x,y in points], [], [(0,1,2,3)])
        data.update()
        uv = data.uv_layers.new(name="Stock")
        mat = palette[name]
        data.materials.append(mat)
        obj = add(scene,name,data,((k%3-1)*SIZE,(1.5-k//3)*SIZE,0))
        obj.color = (1,1,1,1)
        nodes = mat.node_tree.nodes
        output = nodes.get("Material Output")
        host = nodes.get("Principled BSDF")
        emission = nodes.new("ShaderNodeEmission")
        link = mat.node_tree.links.new
        link(emission.outputs[0], output.inputs["Surface"])
        # Centre negative normals at 0.5. The chart faces +Z, with
        # texture axes matching the X and Y directions of the mesh.
        enc = nodes.new("ShaderNodeVectorMath")
        enc.operation = "MULTIPLY_ADD"
        enc.inputs[1].default_value = (.5,.5,.5)
        enc.inputs[2].default_value = (.5,.5,.5)
        link(host.inputs["Normal"].links[0].from_socket,enc.inputs[0])
        coords = nodes.new("ShaderNodeTexCoord")
        def value(key):
            socket=host.inputs[key]
            if socket.is_linked:
                return socket.links[0].from_socket
            rgb=nodes.new("ShaderNodeRGB")
            rgb.outputs[0].default_value=socket.default_value
            return rgb.outputs[0]
        signals = {"albedo":value("Base Color"),"rough":value("Roughness"),
                   "normal":enc.outputs[0],"uv":coords.outputs["UV"]}
        targets.append((data,uv,emission,signals,mat))
    return scene,targets


def sample(scene,path):
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path))
    assert tuple(image.size) == (W,H)
    raw = np.empty(4*W*H, np.float32)
    image.pixels.foreach_get(raw)
    pixels = raw.reshape(H,W,4)[::-1,:,:3]
    bpy.data.images.remove(image)
    if not np.isfinite(pixels).all():
        raise ValueError(f"Bad chart {path}")
    return pixels


def run(folder, materials):
    folder.mkdir(exist_ok=False,parents=True)
    scene,targets = chart(materials)
    trials = []
    for trial,(u,v,span) in enumerate([(.1640625,.296875,.03125),(.75,.6125,.75),(.07,.131,.23)]):
        for data,uv,*_ in targets:
            uv.uv.foreach_set("vector",[u,v,u+span,v,u+span,v+span,u,v+span])
            data.update()
        for key in ["uv","albedo","rough","normal"]:
            for _,_,emission,signals,mat in targets:
                mat.node_tree.links.new(signals[key],emission.inputs["Color"])
            image = sample(scene,folder/f"{trial}-{key}.exr")
            if key=="uv":
                y,x = np.indices((H,W),np.float32)
                expect = np.dstack((u+(x%PX+.5)*span/PX,v+(PX-.5-y%PX)*span/PX))
                err = np.abs(image[:,:,:2]-expect).max()
                # Cycles has a small fractional pixel offset in its filter
                # lookup. Record the actual interpolated UVs and feed those
                # to the isolated sampler, independently of the lens.
                if err * PX / span > .0015:
                    raise RuntimeError(f"Unexpected UV error {err}, gauge {image[0,0]}, expected {expect[0,0]}")
                print(f"Chart {trial} maximum UV error {err}",flush=True)
        trials.append(dict(u=u,v=v,span=span))
    metadata = dict(version=bpy.app.version_string,size=SIZE,patches=GRID,width=W,height=H,
                    pitch=PX,trials=trials)
    (folder/"stocks.json").write_text(json.dumps(metadata,indent=2),encoding="utf-8")


if __name__=="__main__":
    root=Path(sys.argv[sys.argv.index("--")+1])
    run(root.resolve(),Path(".tools/rg-materials").resolve())

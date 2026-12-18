"""One Cycles process per job, with a persistent set, lens and GPU context."""
import json
import math
from struct import iter_unpack
from contextlib import ExitStack
from pathlib import Path
import sys
import time

import bpy

sys.path.insert(0,str(Path(__file__).resolve().parent))
from geometry import Builder, place, vec
from look import Palette
from studio import studio
from motion import camera, pose, projection


def report(event, **kwargs):
    print('RG ' + json.dumps(dict(event=event, **kwargs), allow_nan=False), flush=True)


def configure(job):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    device = job['device']
    label = 'CPU'
    if device != 'CPU':
        prefs.compute_device_type = device
        prefs.get_devices_for_type(device)
        gpu = next((d for d in prefs.devices if d.type==device), None)
        if not gpu:
            raise RuntimeError('No suitable GPU for '+device)
        for d in prefs.devices:
            d.use = d.id==gpu.id
        label = gpu.name
        s.cycles.device = 'GPU'
    s.cycles.samples = job['samples']
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_min_samples = min(16,job['samples'])
    s.cycles.adaptive_threshold = job['threshold']
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.denoising_use_gpu = device!='CPU'
    s.cycles.max_bounces = 10
    s.cycles.diffuse_bounces = 3
    s.cycles.glossy_bounces = 4
    s.cycles.transmission_bounces = 8
    # Cycles counts the emitter behind the Fresnel blank as indirect.
    # A clamp of four clips the centre to the middle zone's brightness.
    # Use the stock Cycles limit for these optics, preserving the legacy look.
    s.cycles.sample_clamp_indirect = 10 if job.get('contract')=='rg-scene/6' else 4
    s.cycles.seed = job['seed'] & 0x7fffffff
    s.cycles.use_animated_seed = False
    s.render.resolution_percentage = 100
    s.render.resolution_x = job['width']
    s.render.resolution_y = job['height']
    s.render.fps = job['rate']
    # Reuse the built scene but rebuild the Cycles acceleration data. On
    # OptiX, keeping it across seeks made static-to-moving instances render
    # black with multi-step shutters. The preview uses a single motion step.
    s.render.use_persistent_data = job.get('preview', False)
    s.render.use_motion_blur = job['shutter']>0
    # motion.pose maps the actual exposure to one local animation frame.
    s.render.motion_blur_shutter = 1.0 if job['shutter'] else 0.0
    s.render.motion_blur_position = 'CENTER'
    s.display_settings.display_device = 'Rec.1886'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.view_settings.exposure = job.get('exposure',0)
    return s,label


def build(job, mesh):
    scene, label = configure(job)
    cam = camera(scene, job.get('fStop', 5.6))
    b = Builder(Palette(job['materials'],Path(mesh.name).with_suffix('.grain') if mesh else None), job['seed'])
    b.cutaway = studio(scene,b,job)
    moving = {}
    anchors = {}
    for body in job['objects']:
        obj = b.body(body,mesh)
        if 'index' in body:
            moving[body['index']] = obj
        elif not job['keys'] and len(anchors)<32:
            anchors[body['key']] = obj
    if job['shutter'] and not job.get('preview', False):
        # Moving children are rigid in body space. Don't allocate deforming
        # copies of the glass, inlays, or wood vertices for every shutter key.
        for obj in scene.objects:
            if obj.type=='MESH':
                obj.cycles.use_deform_motion = False
                if obj.parent:
                    obj.cycles.motion_steps = 3
        cam.cycles.motion_steps = 3
    return scene,cam,moving,anchors,label,b


def render(scene, stem):
    begin = time.monotonic()
    if 'FINISHED' not in bpy.ops.render.render():
        raise RuntimeError('Render cancelled')
    beauty = time.monotonic()
    image = bpy.data.images['Render Result']
    # OpenEXR keeps the scene-linear beauty pass. Blender applies AgX once
    # when saving the display-referred Rec.1886 image from the same buffer.
    out = scene.render.image_settings
    out.file_format = 'OPEN_EXR'
    out.exr_codec = 'ZIP'
    out.color_mode = 'RGB'
    out.color_depth = '16'
    image.save_render(filepath=str(stem.with_suffix('.exr')),scene=scene)
    exr = time.monotonic()
    out.file_format = 'PNG'
    out.color_mode = 'RGB'
    out.color_depth = '16'
    out.compression = 12
    image.save_render(filepath=str(stem.with_suffix('.png')),scene=scene)
    return dict(cyclesAndDenoise=beauty-begin,exr=exr-beauty,displayAndPng=time.monotonic()-exr)


def probe(device, path):
    options = dict(device=device,samples=2,threshold=.04,seed=41,rate=24,shutter=0,width=64,height=36)
    scene,label = configure(options)
    camera(scene)
    scene.world = bpy.data.worlds.new('Test')
    scene.world.color = (.5,.25,.125)
    b = Builder(Palette('.'),41)
    b.ball((0,-1,0),.21,'brass')
    render(scene,path/'probe')
    report('probe',device=device,name=label,version=bpy.app.version_string,
           build=bpy.app.build_hash.decode(),blender=bpy.app.binary_path)


def spot_range(data):
    # Cycles ignores the viewport cutoff_distance. Each shadow
    # ray needs the workshop's smooth (1 - (distance/reach)^4)^2 envelope
    # on top of the light's own inverse-square attenuation.
    tree = data.node_tree

    def math_node(op):
        node = tree.nodes.new('ShaderNodeMath')
        node.operation = op
        return node

    path = tree.nodes.new('ShaderNodeLightPath')
    scale = math_node('MULTIPLY')
    tree.links.new(path.outputs['Ray Length'],scale.inputs[0])
    power = math_node('POWER')
    tree.links.new(scale.outputs[0],power.inputs[0])
    power.inputs[1].default_value = 4
    fade = math_node('SUBTRACT')
    fade.inputs[0].default_value = 1
    tree.links.new(power.outputs[0],fade.inputs[1])
    fade.use_clamp = True
    square = math_node('MULTIPLY')
    for socket in square.inputs[:2]:
        tree.links.new(fade.outputs[0],socket)
    emission = next(n for n in tree.nodes if n.type=='EMISSION')
    tree.links.new(square.outputs[0],emission.inputs['Strength'])
    return scale.inputs[1]


def illuminate(stream,lamps,filaments):
    raw = stream.read(48*len(lamps))
    if len(raw) != 48*len(lamps):
        raise ValueError('Truncated workshop lights')
    for i,packed in enumerate(iter_unpack('<12f',raw)):
        if not all(math.isfinite(x) for x in packed) or min(packed[3:8])<0 or not 0<=packed[11]<=1:
            raise ValueError('Invalid workshop light')
        x,y,z,reach,r,g,b,angle,dx,dy,dz,soft = packed
        kind = 'SPOT' if angle else 'POINT'
        if lamps[i] is None:
            data = bpy.data.lights.new('Workshop',kind)
            data.shadow_soft_size = 0
            scale = spot_range(data) if angle else None
            lamps[i] = place('Workshop',data,None,(x,y,z)),scale
        obj,scale = lamps[i]
        obj.location = vec((x,y,z))
        peak = max(r,g,b)
        for sockets,gain in filaments.get(i,()):
            # A hot wire is the source. It must not light itself.
            sockets['Emission Color'].default_value = (r,g,b,1)
            sockets['Emission Strength'].default_value = gain
            sockets['Base Color'].default_value = (0,0,0,1) if peak else (.09759,.05781,.03071,1)
            sockets['Metallic'].default_value = 0 if peak else 1
            sockets['Specular IOR Level'].default_value = 0 if peak else .5
        obj.data.energy = 4*math.pi*peak
        obj.data.color = (r/peak,g/peak,b/peak) if peak else (1,1,1)
        obj.data.use_custom_distance = reach>0
        if reach>0:
            obj.data.cutoff_distance = reach
        if angle:
            obj.rotation_quaternion = vec((dx,dy,dz)).to_track_quat('-Z','Y')
            obj.data.spot_size = angle*2
            # Cycles takes a fraction of the interval in cosine space.
            # Three and the transport shader specify an angular fraction.
            outer = math.cos(angle)
            obj.data.spot_blend = (math.cos(angle*(1-soft))-outer)/max(1e-12,1-outer)
            scale.default_value = 1/reach if reach else 0


def run(path):
    with ExitStack() as stack:
        run_job(path,stack)

def run_job(path,stack):
    begin = time.monotonic()
    job = json.loads(path.read_text(encoding='utf-8'))
    data = path.with_suffix('.f32').read_bytes()
    if len(data)!=28*len(job['keys'])*(1+round(job['fps']*job['duration'])):
        raise ValueError('Pose stream has the wrong length')
    contract = job.get('contract','rg-scene/1')
    reflector = contract == 'rg-scene/6'
    filament = reflector or contract == 'rg-scene/5'
    remesh = filament or contract == 'rg-scene/4'
    effects = remesh or contract == 'rg-scene/3'
    count = job.get('lights',0)
    if type(count) is not int or count<0 or count>512 or (count and not effects):
        raise ValueError('Invalid workshop light count')
    if not effects and contract not in ('rg-scene/1','rg-scene/2'):
        raise ValueError('Unsupported compiled scene version')
    for obj in job['objects']:
        for section in obj.get('sections',()):
            if section.get('instances') and not effects:
                raise ValueError('Instances require rg-scene/3 or later')
            finish = section['finish']
            if 'emitter' in section or finish in ('filament','reflector'):
                source = section.get('emitter')
                allowed = (filament and finish=='filament') or (reflector and finish=='reflector')
                if (not allowed or section['flex']
                    or section.get('porous') or not isinstance(source,list) or len(source)!=2
                    or not all(type(v) is int for v in source) or not 0<=source[0]<count
                    or not 1<=source[1]<=32767):
                    raise ValueError('Invalid filament binding')
            if 'topology' in section and (not remesh or len(section['topology']) != len(job['frames'])):
                raise ValueError('Missing surface exposure or incompatible scene')
    loaded = time.monotonic()
    mesh = stack.enter_context(path.with_suffix('.mesh').open('rb')) if contract != 'rg-scene/1' else None
    scene,cam,moving,anchors,label,builder = build(job,mesh)
    if mesh and mesh.read(1):
        raise ValueError('Unexpected workshop data')
    lamps = [None]*count
    if lamps:
        lights = stack.enter_context(path.with_suffix('.lights').open('rb'))
    if builder.flex:
        stream = stack.enter_context(path.with_suffix('.flex').open('rb'))
    report('ready',name=label,device=job['device'],objects=len(scene.objects),
           timingVersion=2,fStop=cam.data.dof.aperture_fstop,
           load=loaded-begin,geometry=time.monotonic()-loaded,seconds=time.monotonic()-begin)
    for index in job['frames']:
        begin = time.monotonic()
        t = job['at'] if 'at' in job else index*job['speed']/job['rate']
        shot = pose(scene,cam,job,data,moving,t)
        builder.cutaway(shot)
        if builder.flex:
            builder.deform(stream)
        if lamps:
            illuminate(lights,lamps,builder.palette.filaments)
        # Project fixed roots only for recordings without motion tracks.
        points = projection(scene,cam,moving,job['keys']) if moving else projection(
            scene,cam,dict(enumerate(anchors.values())),list(anchors))
        stem = path.parent/f'{index:06d}'
        motion = time.monotonic()-begin
        stages = render(scene,stem)
        report('frame',index=index,seconds=time.monotonic()-begin,time=t,motionSeconds=motion,io=stages,
               cut=shot['t'],projection=points)
    if lamps and lights.read(1):
        raise ValueError('Unexpected workshop lights')
    if builder.flex and stream.read(1):
        raise ValueError('Unexpected workshop deformation data')


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    if args[0]=='probe':
        probe(args[1],Path(args[2]).resolve())
    else:
        run(Path(args[0]).resolve())

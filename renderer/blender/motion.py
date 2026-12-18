"""Playback only. The shot and rigid body clocks are independent."""
from math import radians, tan
import struct
import bpy
from mathutils import Matrix, Vector
from bpy_extras.object_utils import world_to_camera_view
from geometry import vec, quat, place


def sample(data, stride, index, frame):
    i = int(frame)
    k = (stride*i+index)*28
    a = struct.unpack_from('<7f',data,k)
    p, q = vec(a[:3]), quat(a[3:])
    if i == frame:
        return p, q
    b = struct.unpack_from('<7f',data,k+28*stride)
    return p.lerp(vec(b[:3]),frame-i), q.slerp(quat(b[3:]),frame-i)


def camera_view(shot, t):
    keys = shot['frames']
    u = min(1., max(0., (t-shot['t'])/(shot['end']-shot['t'])))*(len(keys)-1)
    i = int(u)
    a, b = keys[i], keys[min(len(keys)-1,i+1)]
    eye, target = (vec(a[k]).lerp(vec(b[k]),u-i) for k in ('eye','target'))
    # Same world-up convention as the viewport camera, including the polar limit.
    back = (eye-target).normalized()
    right = Vector((0,0,1)).cross(back)
    if right.length_squared == 0:
        back.y -= .0001
        back.normalize()
        right = Vector((0,0,1)).cross(back)
    right.normalize()
    rotation = Matrix((right,back.cross(right),back)).transposed().to_quaternion()
    af, bf = a.get('fov',shot['fov']), b.get('fov',shot['fov'])
    return eye, rotation, a['focus']+(b['focus']-a['focus'])*(u-i), af+(bf-af)*(u-i)


def take_time(job, shot, t):
    timing = job.get('timing')
    if not timing:
        return t
    spans = timing['spans']
    # Select the left limit only for outgoing shutter samples clipped by a
    # cut. The frame centred on a replay starts at the new source instant.
    lo, hi = 0, len(spans)
    while lo+1 < hi:
        mid = (lo+hi)//2
        if spans[mid]['start'] <= t and spans[mid]['start'] < shot['end']:
            lo = mid
        else:
            hi = mid
    s = spans[lo]
    if t >= s['end']:
        return s['to']
    u = max(0.,(t-s['start'])/(s['end']-s['start']))
    return s['from']+(s['to']-s['from'])*u


def camera(scene, f_stop=5.6):
    if not 1.4 <= f_stop <= 64:
        raise ValueError('Invalid lens aperture')
    lens = bpy.data.cameras.new('Workshop lens')
    lens.sensor_fit = 'VERTICAL'
    lens.sensor_height = 20.25
    lens.clip_start = .00015
    lens.clip_end = 200
    lens.dof.use_dof = True
    lens.dof.aperture_fstop = f_stop
    lens.dof.aperture_blades = 9
    scene.camera = place('Camera', lens, None, (0,0,0))
    return scene.camera


def set_pose(obj, pose, key, previous):
    position, rotation = pose
    if key is not None:
        if obj in previous and rotation.dot(previous[obj])<0:
            rotation.negate()
        previous[obj] = rotation
    obj.location = position
    obj.rotation_quaternion = rotation
    if key is not None:
        obj.keyframe_insert(data_path='location',frame=key)
        obj.keyframe_insert(data_path='rotation_quaternion',frame=key)


def pose(scene, cam, job, data, moving, t):
    shot = next(s for s in reversed(job['shots']) if s['t'] <= t)
    centre = camera_view(shot,t)
    cam.data.lens = cam.data.sensor_height/(2*tan(radians(centre[3])/2))
    cam.data.dof.focus_distance = centre[2]
    shutter = job['shutter']/360
    # Always replace the same tiny set of shutter keys. A seek or a partial
    # restart never interpolates from the last rendered frame or across a cut.
    steps = 8 if shutter else 0
    previous = {}
    for i in range(steps+1):
        # Blender coalesces keys that are less than .01 frames apart.
        # Space all nine over one local frame. Only the recording clock
        # is scaled by the requested exposure, even for very short shutters.
        fraction = i/steps-.5 if steps else 0.
        key = 1+fraction if steps else None
        offset = shutter*fraction
        time = min(shot['end'],max(shot['t'],t+offset*job['speed']/job['rate']))
        view = camera_view(shot,time)
        set_pose(cam, view[:2], key, previous)
        if key is not None and job.get('timing'):
            cam.data.lens = cam.data.sensor_height/(2*tan(radians(view[3])/2))
            cam.data.dof.focus_distance = view[2]
            cam.data.keyframe_insert(data_path='lens',frame=key)
            cam.data.keyframe_insert(data_path='dof.focus_distance',frame=key)
        tick = min(round(job['fps']*job['duration']),take_time(job,shot,time)*job['fps'])
        for index, obj in moving.items():
            set_pose(obj, sample(data,len(moving),index,tick), key, previous)
    scene.frame_set(1)
    return shot


def projection(scene, cam, moving, keys):
    # Independent parity tests use these evaluated camera-space positions
    # and body centres. Keep the receipt compact even for large assemblies.
    points = {}
    for i, obj in moving.items():
        if i >= 32:
            continue
        p = obj.matrix_world.translation
        q = world_to_camera_view(scene, cam, p)
        r = obj.matrix_world.to_quaternion()
        points[keys[i]] = [p.x,p.z,-p.y,q.x,1-q.y,q.z,r.x,r.z,-r.y,r.w]
    return points

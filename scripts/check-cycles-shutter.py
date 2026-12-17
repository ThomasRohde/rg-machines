"""Evaluate short and full shutter keys in Blender without rendering or using a GPU."""
from math import sin, cos, floor
from pathlib import Path
import struct
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'renderer' / 'blender'))
from geometry import place
from motion import camera, camera_view, pose, sample
from worker import configure


def shot(start, end, side):
    return dict(t=start, end=end, fov=29, frames=[
        dict(eye=[side, .41, 1.4], target=[0, .3, 0], focus=1.6),
        dict(eye=[side + .35, .29, 1.3], target=[.7, .3, 0], focus=1.1),
    ])


def distance(obj, expected):
    p, q = expected
    matrix = obj.matrix_world
    actual = matrix.to_quaternion()
    if actual.dot(q) < 0:
        actual.negate()
    return (matrix.translation-p).length, max(abs(a-b) for a,b in zip(actual, q))


def check(angle):
    job = dict(device='CPU', samples=1, threshold=.03, seed=3, width=320, height=180,
               shutter=angle, speed=.5, rate=15, fps=240, duration=1,
               shots=[shot(0,.5,-.4), shot(.5,1,.4)])
    scene, _ = configure(job)
    cam = camera(scene) if not angle else camera(scene, 32)
    assert cam.data.dof.use_dof and cam.data.dof.aperture_blades == 9
    assert abs(cam.data.dof.aperture_fstop-(32 if angle else 5.6)) < 1e-5
    obj = place('Moving centre', None, None, (0,0,0))
    data = b''.join(struct.pack('<7f', t*1.6, t*t, -.12*t, 0, 0, sin(4*t), cos(4*t))
                    for t in (i/240 for i in range(241)))
    peak = centre = 0
    assert scene.render.use_motion_blur == bool(angle)
    assert scene.render.motion_blur_position == 'CENTER'
    for t in (.1,.501,.5,.499,0.,1.,.1):
        active = pose(scene,cam,job,data,{0:obj},t)
        assert active == job['shots'][int(t>=.5)]
        for offset in ((0,-4,4,-3,3,-2,2,-1,1) if angle else (0,)):
            frame = 1 + offset * scene.render.motion_blur_shutter / 8
            scene.frame_set(floor(frame), subframe=frame-floor(frame))
            time = t + offset * angle / (360*8) * job['speed'] / job['rate']
            clipped = max(active['t'], min(active['end'],time))
            error = max(*distance(obj, sample(data,1,0,clipped*job['fps'])),
                        *distance(cam, camera_view(active,clipped)[:2]))
            if not offset:
                centre = max(centre,error)
            peak = max(peak,error)
    print(f'{angle:g} degrees, maximum centre error {centre:.8g}, all keys {peak:.8g}')
    return peak


if __name__ == '__main__':
    errors = [check(degrees) for degrees in (0, .01, 1, 5, 12, 16, 24, 28, 29, 32, 90, 180, 360)]
    if max(errors) > 2e-6:
        raise AssertionError('Camera or body differs from its recorded shutter sample')

"""Morning Workshop. Positions and dimensions, including the sun apertures, in metres."""
import math
import random

import bpy
from mathutils import Vector
from geometry import vec, place


def light(kind, pos, target, power, colour, size, height=None):
    data = bpy.data.lights.new('Daylight', kind)
    data.energy = power
    data.color = colour
    if kind == 'AREA':
        data.shape = 'RECTANGLE'
        data.size = size
        data.size_y = height if height else size
    else:
        data.angle = size
        data.cycles.is_caustics_light = True
    obj = place('Window', data, None, pos)
    obj.rotation_quaternion = (vec(target)-vec(pos)).to_track_quat('-Z', 'Y')
    return obj


def floor(b, size, pos):
    l, h, d = size
    x, y, z = pos
    count = round(d/.19)
    step = d/count
    # Solid substrate under the hairline gaps.
    b.box((l, h*.5, d), (x, y-h*.25, z), 'ebony', 0)
    for i in range(count):
        start = 0
        while start < l:
            length = min(l-start, (1.3+b.rng.random()) if start else (.4+1.6*b.rng.random()))
            if l-start-length < .3:
                length = l-start
            b.box((length-.0006, h*.6, step-.0006),
                  (x+(start+length/2)-l/2, y+h*.2, z+(i-(count-1)/2)*step),
                  'parquet', .0012, 'Floorboard')
            start += length


def books(b, x, y, z, count, rng):
    for i in range(count):
        height, width = rng.uniform(.19,.28), rng.uniform(.021,.055)
        tone = rng.choice(['wine','paint','ochre','linen','blue'])
        offset = z + rng.uniform(-.015,.015)
        b.box((width,.98*height,.14),(x+width/2,y+height/2,offset),'linen',.001)
        b.box((width,height,.017),(x+width/2,y+height/2,offset+.074),tone,.005)
        # Slip labels and gilded bands, varied without changing the layout.
        if i%3 != 1:
            cover = 'wine' if tone in ('ochre','linen') else 'blue'
            b.box((width*.8,height*.17,.001),(x+width/2,y+.68*height,offset+.0825),cover,.0004)
        for t in ((.09,.12,.805) if i%2 else (.11,.82,.86)):
            b.box((width*.85,.0017,.001),(x+width/2,y+height*t,offset+.0825),'brass',.0002)
        x += width+.001


def drawers(b, x, y, z, columns, rows, step):
    w, h = columns*step+.02, rows*.085+.024
    b.box((w,h,.29),(x,y+h/2,z),'walnut',.004)
    b.box((w+.012,.018,.304),(x,y+h,z),'oak',.003)
    for i in range(columns):
        for j in range(rows):
            px = x+(i-(columns-1)/2)*step
            py = y+.054+j*.085
            b.box((step-.004,.08,.019),(px,py,z+.151),'oak',.002)
            b.box((.063,.028,.004),(px,py+.01,z+.162),'bronze',.001)
            slip = b.box((.052,.018,.002),(px,py+.01,z+.1634),'linen',.0006)
            fade = .68+.08*((3*i+7*j)%5)
            slip.color = (fade,fade*.95,fade*.85,1)
            knob = b.turn([(0,0),(.011,0),(.011,.002),(.009,.003),(.005,.005),
                           (.004,.012),(.011,.017),(.012,.02),(.011,.023),
                           (.007,.025),(0,.026)],'brass',(px,py-.016,z+.160),24)
            knob.rotation_quaternion = Vector((0,0,1)).rotation_difference(vec((0,0,1)))


def planter(b, x, y, z, r, rng):
    profile = [(0,0),(.62,0),(.71,.09),(.9,1.3),(1,1.32),(1,1.55),(.8,1.55),(.8,1.39)]
    b.turn([(u*r,v*r) for u,v in profile],'terracotta',(x,y,z))
    b.pin((x,y+1.37*r,z),.82*r,.06*r,'soil')
    verts, faces = [], []
    for i in range(42):
        a = i*2.4
        reach = rng.uniform(.5,2.1)*r
        rise = rng.uniform(1,3.8)*r
        for j in range(13):
            t = j/12
            spread = reach*(.15+t**1.3)
            for k in (-1,0,1):
                u = k*.21*r*math.sin(math.pi*t)
                verts.append(vec((x+spread*math.sin(a)+u*math.cos(a),
                                  y+r*1.35+rise*t-reach*t**3*.62+abs(u)*.6,
                                  z+spread*math.cos(a)-u*math.sin(a))))
                if j and k != -1:
                    n = len(verts)
                    faces.append((n-5,n-4,n-1,n-2))
    b.mesh('Leaves', verts, faces, 'leaf', smooth=True)


def side_panelling(b, sign, edge, bottom, top, back, front, panels):
    """Meet the actual edge of the floor. A Free camera may shoot through
    the near wall from outside the workshop. Keep it in the light transport."""
    depth, middle = front-back, (back+front)/2

    def panel(width, height, length, inset, y, z, finish='paint', bevel=.003):
        obj = b.box((width,height,length),(sign*(edge-inset),y,z),finish,bevel)
        panels.append(obj)
        if sign < 0:
            obj.visible_shadow = False

    panel(.07,top-bottom,depth,-.035,(top+bottom)/2,middle,'plaster',0)
    panel(.023,1.12,depth,.011,bottom+.56,middle)
    for i in range(math.floor(depth/.374)):
        panel(.032,1.08,.047,.036,bottom+.54,back+.19+i*.374)
    for y,h,w in [(.074,.148,.096),(1.097,.088,.072),(1.145,.024,.114)]:
        panel(w,h,depth,w/2,bottom+y,middle)


def workshop(b, room, rng, surface, gallery, walls):
    bottom, z = (0,-2.62) if room else (-.845,-1.47)
    top = 5.4 if room else 3.1
    ledge = bottom+1.12
    before = set(bpy.context.scene.objects)
    size, pos = surface['size'], surface['pos']
    span = size[0]-.12
    wall = size[0]*.5
    rear_cut, side_cut = z+.66, wall-.12
    if gallery:
        bottom, z, wall = -gallery['step'], gallery['back'], gallery['side']
        if not (room and .03 <= -bottom-size[1] <= .2 and .8 <= pos[2]-size[2]*.5-z <= 2
                and 1.2 <= wall-size[0]*.5 <= 2):
            raise ValueError('Invalid workshop aisle')
        ledge = bottom+1.12
        rear_cut, side_cut = z+.8, size[0]*.5+.04
    width = max(11,2*wall)
    b.box((width,top-bottom,.07),(0,(top+bottom)/2,z-.035),'plaster',0)
    b.box((width,1.12,.04),(0,bottom+.56,z),'paint',.002)
    for j in range(-13,14):
        b.box((.047,1.08,.034),(j*.374,bottom+.54,z+.032),'paint',.002)
    for height, thickness, depth in [(bottom+.074,.148,.096),(ledge-.023,.088,.072),(ledge+.025,.024,.114)]:
        b.box((width,thickness,depth),(0,height,z+depth/2),'paint',.003)
    built = set(bpy.context.scene.objects)
    walls['rear'].extend(built-before)
    bench = bottom+.86
    b.box((span,.075,.53),(0,bench-.0375,z+.33),'oak',.005)
    outer = span/2-.35
    for x in (-outer,-2.3,-1.3,0,1.3,2.3,outer):
        b.box((.09,.8,.43),(x,bottom+.4,z+.3),'walnut',.004)
    drawers(b,-.54,bench,z+.306,4,4,.162)
    drawers(b,1.06,bench,z+.286,3,5,.203)
    books(b,.26,bench,z+.24,10,rng)
    books(b,-1.64,bench,z+.22,14,rng)
    planter(b,-.035,bench,z+.34,.108,rng)
    planter(b,-1.04,bench,z+.37,.086,rng)
    planter(b,.954,bench+.455,z+.30,.093,rng)
    for sign in (-1,1):
        drawers(b,2.39*sign,bench,z+.3,5,3,.214)
        for i in range(3):
            y = bench+1.14+i*.51
            if sign == -1:
                b.box((span,.046,.29),(0,y,z+.17),'walnut',.006)
            books(b,sign*1.96,y+.023,z+.145,9,rng)
            books(b,sign*.71,y+.023,z+.126,7,rng)
            if room:
                books(b,sign*3.23,y+.023,z+.133,8,rng)
            if i == 0:
                planter(b,sign*1.46,y+.023,z+.16,.094,rng)
            for x in ((.47,1.59,2.82,3.82) if room else (.47,1.59,2.82)):
                b.box((.042,.225,.082),(x*sign,y-.126,z+.074),'walnut',.004)

    bench_objects = set(bpy.context.scene.objects)-built
    for sign, side in ((-1,'left'),(1,'right')):
        side_panelling(b,sign,wall,bottom,top,z,4.05 if room else 1.48,walls[side])
    if gallery:
        step = -bottom-size[1]
        gap = pos[2]-size[2]*.5-z
        wing = wall-size[0]*.5
        b.box((size[0],step,size[2]),(0,bottom+step*.5,pos[2]),'ebony',0)
        b.box((width,size[1],gap),(0,bottom-size[1]*.5,z+gap*.5),'parquet',.001)
        for sign in (-1,1):
            b.box((wing,size[1],4.05-z-gap),
                  (sign*(wall-wing*.5),bottom-size[1]*.5,(4.05+z+gap)*.5),'parquet',.001)
    # A strip of trim between the board edge and the casement is scenery
    # only. The shared floor mesh still ends at the recorded boundary.
    if room:
        edge = pos[2]+size[2]/2
        gap = 4.05-edge
        if gap > .1:
            floor(b,(size[0],size[1],gap),(pos[0],pos[1],edge+gap/2))
    depth, middle = (6.8,.68) if room else (3.1,-.08)
    if gallery:
        depth, middle = 4.15-z, (4.05+z)*.5
    b.box((width,.07,depth),(0,top,middle),'linen',0).visible_camera = False
    return rear_cut,side_cut,bench_objects


def daylight(scene, b, room, windows, scenery):
    scene.world = bpy.data.worlds.new('Morning')
    scene.world.color = (.085,.12,.19)
    # A south-facing bank of casements. Exterior panels and muntins affect light
    # and reflections but stay out of any free camera positioned behind them.
    z = 4.05 if room else 1.48
    step = 1.13 if room else .58
    base = .12 if room else -.26
    height = 5.2 if room else 2.88
    offset = .07 if room else .22
    def screen(size, pos, coat):
        obj = b.box(size,pos,coat,.003)
        windows.append(obj)
        return obj
    for i in range(-8,9):
        x = i*step+offset
        w = (.1 if i%4==0 else .04) if room else (.069 if i%4==0 else .029)
        screen((w,height,.07),(x,base+height/2,z),'paint')
    for i in range(5):
        screen((18*step,.098 if i%2==0 else .036,.073),(0,base+height*i/4,z),'paint')
    screen((18*step,1.4,.14),(0,base-.7,z),'paint')
    if scenery:
        # A view looking out through the windows sees the sky behind the
        # casements. Their illumination already comes from the area light.
        sky = screen((18*step,height+.12,.01),(0,base+height/2,z+.11),'linen')
        for ray in ('diffuse','glossy','transmission','volume_scatter','shadow'):
            setattr(sky,'visible_'+ray,False)
        horizon = bpy.data.materials.new('Frosted daylight')
        sky.data.materials[0] = horizon
        horizon.use_nodes = True
        surface = horizon.node_tree.nodes.get('Principled BSDF')
        surface.inputs['Emission Color'].default_value = (.77,.88,1,1)
        surface.inputs['Emission Strength'].default_value = 5
        horizon.cycles.emission_sampling = 'NONE'
    # Aim the near edge of the warm morning light along the first bend.
    light('SUN',(-.81,.57 if room else .80,1),(0,0,0),6.7,(1,.797,.588),.024)
    light('AREA',(-.4 if room else -.48,2.76 if room else 1.2,z+.19),
          (-.4 if room else -.48,2.76 if room else 1.2,-2),
          670 if room else 87,(.616,.783,1),10 if room else 4.3,height)
    light('AREA',(2.09 if room else .79,3.8 if room else 1.26,-1.7 if room else -.79),
          (0,.94 if room else .16,0),87 if room else 19,(.88,.94,1),.29 if room else .16,1.09 if room else .85)
    light('AREA',(-4.4 if room else -2.05,2.37 if room else .87,.12),
          (2,2.37 if room else .87,.12),184 if room else 40,(.667,.795,1),
          2.75 if room else 1.49,3.3 if room else 1.72)


def studio(scene, b, job):
    room = job['space']=='room'
    rng = random.Random(job['seed'])
    for i, surface in enumerate(job['surfaces']):
        size, pos = surface['size'], surface['pos']
        if room or i == len(job['surfaces'])-1:
            floor(b, size, pos)
        elif i == 0:
            b.box(size, pos, 'maple', .0052)
            for x in (-1,1):
                for z in (-1,1):
                    b.screw((x*(size[0]/2-.023),-.00094,z*(size[2]/2-.024)),.0053)
        elif i == 1:
            for j in range(-3,4):
                b.box((size[0],size[1],size[2]/7-.0003),(0,pos[1],size[2]/7*j),'oak',.0014)
        else:
            b.box(size,pos,'walnut',.004)
    walls = {name:[] for name in ('rear','left','right','front')}
    if job['scenery']:
        rear,side,bench = workshop(b,room,rng,job['surfaces'][-1],job.get('gallery'),walls)
    daylight(scene,b,room,walls['front'],job['scenery'])

    # Walls keep lighting the set. Hold each side open for a whole
    # shot, not for unrelated shots or just part of the shutter.
    previous = None
    def cutaway(shot):
        nonlocal previous
        if previous is shot:
            return
        previous = shot
        active = set()
        if job['scenery']:
            active.update(walls)
            for key in shot['frames']:
                x,_,z = key['eye']
                if z < rear:
                    active.discard('rear')
                if x <= -side:
                    active.discard('left')
                if x >= side:
                    active.discard('right')
                if z >= (3.95 if room else 1.38):
                    active.discard('front')
            # Removing only camera visibility from the furniture would
            # leave the contact shadows of invisible legs on the floor.
            hidden = 'rear' not in active
            for obj in bench:
                if obj.visible_camera == hidden:
                    for ray in ('camera','diffuse','glossy','transmission','volume_scatter','shadow'):
                        setattr(obj,'visible_'+ray,not hidden)
        for name,panels in walls.items():
            visible = name in active
            for obj in panels:
                if obj.visible_camera != visible:
                    obj.visible_camera = visible
    cutaway(job['shots'][0])
    return cutaway

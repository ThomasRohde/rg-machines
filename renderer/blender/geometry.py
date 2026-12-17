"""Body-local construction in metres. Only the API boundary changes the coordinate basis."""
import math
from math import sin, cos, pi, tau
import random
from struct import iter_unpack

import bpy
from mathutils import Matrix, Vector, Quaternion


def vec(p):
    x, y, z = p
    return Vector((x, -z, y))


def quat(q):
    x, y, z, w = q
    return Quaternion((w, x, -z, y)).normalized()


def place(name, data, parent, pos):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = vec(pos)
    obj.rotation_mode = 'QUATERNION'
    return obj


def ease(obj, d, segments=4):
    if d <= 0:
        return
    bevel = obj.modifiers.new('Broken edges', 'BEVEL')
    bevel.width = d
    bevel.segments = segments
    bevel.harden_normals = True
    obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')


class Builder:
    def __init__(self, palette, seed):
        self.palette = palette
        self.rng = random.Random(seed)
        self.parent = None
        self.seed = seed
        self.flex = []

    @staticmethod
    def vertices(file, count):
        data = file.read(32*count)
        if len(data) != 32*count:
            raise ValueError('Truncated workshop vertices')
        return list(iter_unpack('<8f',data))

    def workshop(self, spec, file):
        for section in spec['sections']:
            count, triangles = section['vertices'], section['triangles']
            if not (1 <= count <= 16777216 and 1 <= triangles <= 6000000):
                raise ValueError('Invalid section size')
            topology = section.get('topology')
            if topology is not None:
                textured = section.get('porous',False)
                if (section.get('instances') or not section['flex'] or (section['finish'] != 'liquid' and not textured)
                    or count != 3*triangles or not all(0 <= f <= triangles and 0 <= v <= 3*f
                                                     and bool(v) == bool(f) for v,f in topology)):
                    raise ValueError('Invalid changing topology')
                obj = self.mesh(section['finish'], [], [], self.palette.coating(section))
                obj.visible_shadow = textured
                obj.parent = None
                self.flex.append((obj.data,count,None,0,iter(topology),textured))
                continue
            points = self.vertices(file,count)
            faces = list(iter_unpack('<3I',file.read(12*triangles)))
            if len(faces) != triangles or any(max(face)>=count for face in faces):
                raise ValueError('Invalid workshop faces')
            copies = section.get('instances',0)
            if not (0 <= copies <= 16384) or (copies and not section['flex']):
                raise ValueError('Invalid workshop instances')
            n = max(1,copies)
            if count*n > 16777216 or triangles*n > 6000000:
                raise ValueError('Expanded mesh exceeds workshop bounds')
            finish = self.palette.coating(section)
            obj = self.mesh(section['finish'], [(x,-z,y) for x,y,z,*_ in points]*n,
                            [tuple(i+j*count for i in f) for j in range(n) for f in faces],
                            finish,smooth=True,uv=[[points[i][6:] for i in f] for f in faces]*n)
            obj.data.normals_split_custom_set_from_vertices([(v[3],-v[5],v[4]) for v in points]*n)
            if section['finish'] in ('core','flame','glow','ember','smoke','clear','iceBlue','iceAir','liquid','filament','reflector'):
                obj.visible_shadow = False
            if section['flex']:
                obj.parent = None
                local = [(Vector(v[:3]), Vector(v[3:6])) for v in points] if copies else None
                self.flex.append((obj.data,count,local,copies,None,False))

    @staticmethod
    def particles(file,local,copies):
        raw = file.read(48*copies)
        if len(raw) != 48*copies:
            raise ValueError('Truncated particle transforms')
        points = []
        for m in iter_unpack('<12f',raw):
            if not any(m):
                points.extend([(0.,)*6]*len(local))
                continue
            if not all(math.isfinite(x) for x in m):
                raise ValueError('Invalid particle transform')
            a,b,c,t = (Vector(m[i:i+3]) for i in (0,3,6,9))
            if a.dot(b.cross(c)) <= 0:
                raise ValueError('Degenerate or reflected particle')
            matrix = Matrix((a,b,c)).transposed()
            normals = Matrix((b.cross(c),c.cross(a),a.cross(b))).transposed()
            for p,n in local:
                points.append((*(matrix @ p + t),*(normals @ n).normalized()))
        return points

    def deform(self,file):
        for data,count,local,copies,topology,textured in self.flex:
            if topology is not None:
                # The number of sheets and the connectivity can both change.
                # Preserve the material slot and replace the previous surface.
                n,m = next(topology)
                data.clear_geometry()
                if not n:
                    data.update()
                    continue
                points = self.vertices(file,n)
                faces = list(iter_unpack('<3I',file.read(12*m)))
                if (len(faces) != m or any(max(face) >= n or len(set(face)) != 3 for face in faces)
                    or any(not all(map(math.isfinite,p)) for p in points)):
                    raise ValueError('Invalid changing surface')
                data.from_pydata([(x,-z,y) for x,y,z,*_ in points], [], faces, shade_flat=False)
                if textured:
                    layer = data.uv_layers.get('Stock') or data.uv_layers.new(name='Stock')
                    layer.uv.foreach_set('vector', [x for face in faces for i in face for x in points[i][6:]])
                data.update()
                data.normals_split_custom_set_from_vertices([(v[3],-v[5],v[4]) for v in points])
                continue
            points = self.particles(file,local,copies) if copies else self.vertices(file,count)
            data.vertices.foreach_set('co',[c for x,y,z,*_ in points for c in (x,-z,y)])
            data.update()
            data.normals_split_custom_set_from_vertices([(v[3],-v[5],v[4]) for v in points])

    def mesh(self, name, verts, faces, finish, pos=(0,0,0), smooth=False, uv=None):
        data = bpy.data.meshes.new(name)
        data.from_pydata(verts, [], faces)
        data.update()
        data.materials.append(self.palette[finish])
        if smooth:
            data.shade_smooth()
        if uv:
            layer = data.uv_layers.new(name='Stock')
            layer.uv.foreach_set('vector', [x for f in uv for pair in f for x in pair])
        obj = place(name, data, self.parent, pos)
        if finish == 'glass':
            obj.cycles.is_caustics_caster = True
        elif name in ('Stock', 'Floorboard', 'Bentwood'):
            obj.cycles.is_caustics_receiver = True
        return obj

    def stock(self, coat):
        # UV origin varies per board, but it stays attached to the board as it moves.
        u0, v0 = self.rng.random(), self.rng.random()
        if coat in ('oak', 'parquet'):
            return lambda u,v: (u0 - v, v0 + u)
        scale = 1.86 if coat in ('maple', 'walnut') else 1
        return lambda u,v: (u0 + u*scale, v0 + v*scale)

    def box(self, size, pos, finish, bevel=.0008, name='Stock'):
        l, h, d = size
        half = (l/2, d/2, h/2)
        verts = [(x,y,z) for z in (-half[2],half[2]) for y in (-half[1],half[1])
                 for x in (-half[0],half[0])]
        faces = [(0,2,3,1), (4,5,7,6), (0,1,5,4), (2,6,7,3), (0,4,6,2), (1,3,7,5)]
        along = half.index(max(half))
        stock = self.stock(finish)
        uv, ends = [], []
        for i, face in enumerate(faces):
            normal = 2 - i//2
            a, b = [axis for axis in (0,1,2) if axis != normal]
            if normal == along:
                ends.append(i)
                uv.append([stock(verts[j][a]*2, verts[j][b]*3) for j in face])
            else:
                if b == along:
                    a, b = b, a
                uv.append([stock(verts[j][a], verts[j][b]) for j in face])
        obj = self.mesh(name, verts, faces, finish, pos, uv=uv)
        if finish == 'maple':
            obj.data.materials.append(self.palette['end'])
            for i in ends:
                obj.data.polygons[i].material_index = 1
        ease(obj, min(bevel, min(half)*.88))
        return obj

    def turn(self, points, finish, pos=(0,0,0), steps=96, name='Turning'):
        verts, faces, uv, last = [], [], [], []
        v = 0
        for i, (radius, y) in enumerate(points):
            row = []
            for j in range(steps if radius > 1e-10 else 1):
                a = tau*j/steps
                row.append(len(verts))
                verts.append((cos(a)*radius, sin(a)*radius, y))
            if last:
                prev = points[i-1]
                next_v = v + math.hypot(radius-prev[0], y-prev[1])
                for j in range(steps):
                    k = (j+1) % steps
                    u, u1 = j/steps, (j+1)/steps
                    if len(last)==1:
                        faces.append((last[0],row[k],row[j]))
                        uv.append(((u,v),(u1,next_v),(u,next_v)))
                    elif len(row)==1:
                        faces.append((last[j],last[k],row[0]))
                        uv.append(((u,v),(u1,v),(u,next_v)))
                    else:
                        faces.append((last[j],last[k],row[k],row[j]))
                        uv.append(((u,v),(u1,v),(u1,next_v),(u,next_v)))
                v = next_v
            last = row
        if finish in self.palette.wood:
            # Spherical bobs and turnings are cut from solid stock, not wrapped in veneer.
            stock = self.stock(finish)
            uv = [[stock(verts[k][0]+verts[k][1]*.32, verts[k][2]+verts[k][1]*.43)
                   for k in face] for face in faces]
        return self.mesh(name, verts, faces, finish, pos, True, uv)

    def dome(self, points):
        # Hermite interpolation with monotone slopes keeps the measured rim,
        # widest radius and crown while smoothing the profile between knots.
        slopes = [0.]
        for a,b,c in zip(points,points[1:],points[2:]):
            m = (b[0]-a[0])/(b[1]-a[1])
            n = (c[0]-b[0])/(c[1]-b[1])
            slopes.append(2*m*n/(m+n) if m*n>0 else 0.)
        slopes.append(0.)
        curve = [points[0]]
        for k, (a,b) in enumerate(zip(points,points[1:])):
            dy = b[1]-a[1]
            for j in range(1,7):
                t = j/6
                r = a[0]+(b[0]-a[0])*(3-2*t)*t*t
                r += t*(1-t)*dy*((1-t)*slopes[k]-t*slopes[k+1])
                curve.append((r, a[1]+dy*t))
        return curve

    def pin(self, pos, radius, length, finish='brass', axis=(0,1,0)):
        r, h = radius, length/2
        e = min(r*.11, h*.29)
        points = [(0,-h),(r-e,-h),(r,-h+e),(r,h-e),(r-e,h),(0,h)]
        obj = self.turn(points, finish, pos, 40, 'Pin')
        obj.rotation_quaternion = Vector((0,0,1)).rotation_difference(vec(axis).normalized())
        return obj

    def screw(self, pos, radius, axis=(0,1,0)):
        root = self.parent
        joint = place('Slotted head', None, root, pos)
        joint.rotation_quaternion = Vector((0,0,1)).rotation_difference(vec(axis).normalized()) @ Quaternion(
            (0,0,1), self.rng.uniform(-pi, pi))
        self.parent = joint
        r = radius
        self.pin((0,0,0), r, r*.14, 'bronze')
        self.turn([(r*.897,0), (r*.89,r*.15), (r*.73,r*.292), (r*.55,r*.34), (0,r*.34)],
                  'brassRim', steps=40, name='Head')
        self.box((r*1.35,r*.026,r*.142), (0,r*.344,0), 'pip', r*.012, 'Slot')
        self.parent = root

    def ball(self, pos, radius, finish, marble=False):
        r = radius
        points = [(r*cos(a*pi/128),r*sin(a*pi/128)) for a in range(-64,65)]
        self.turn(points, finish, pos, 192, 'Marble' if marble else 'Bob')
        if not marble or finish != 'glass':
            return
        # A single fused ribbon with shared edges between the coloured bands.
        # Independent, overlapping surfaces produced speckles in refraction.
        verts, faces, colours = [], [], []
        lines = [-.324,-.297,-.244,-.221,-.165,-.09,0,.09,.16,.201,.248,.291,.323]
        bands = [1,2,1,0,0,0,0,0,1,1,2,1]
        width = len(lines)
        for i in range(129):
            t = (i/64-1)*.953
            twist = t*2.39+.44
            for j,u in enumerate(lines):
                v = u*math.sqrt(1-t*t)*(1+.065*sin(8*t))
                y = .095*sin(t*4.8)-.25*v*v+.036*sin(t*5+u*5)
                verts.append(vec((r*t, r*(cos(twist)*v-sin(twist)*y),
                                  r*(sin(twist)*v+cos(twist)*y))))
                if i and j:
                    n = i*width+j
                    faces.append((n-width-1,n-width,n,n-1))
                    colours.append(bands[j-1])
        obj = self.mesh('Fused glass', verts, faces, 'cobalt', pos, True)
        obj.data.materials.append(self.palette['aqua'])
        obj.data.materials.append(self.palette['milk'])
        obj.data.polygons.foreach_set('material_index',colours)
        solid = obj.modifiers.new('Ribbon depth', 'SOLIDIFY')
        solid.thickness = r*.014

    def track(self, spec, pillars, finish):
        path = [Vector(p) for p in spec['path']]
        w, thick, rail, wall = [spec[k] for k in ('width','thickness','rail','wall')]
        frames, s = [], 0
        for i,p in enumerate(path):
            before, after = path[max(0,i-1)], path[min(len(path)-1,i+1)]
            t = (after-before).normalized()
            side = Vector((-t.z,0,t.x)).normalized()
            up = side.cross(t)
            s += (p-before).length
            frames.append((p,up,side,s))

        def board(oy, oz, height, depth):
            radius = .22*min(height,depth)
            ring, perimeter = [], 0
            for k in range(4):
                for i in range(7):
                    a = (k+i/6)*pi/2
                    y = (height/2-radius)*(1 if k in (0,3) else -1)+radius*cos(a)
                    z = (depth/2-radius)*(1 if k<2 else -1)+radius*sin(a)
                    if ring:
                        perimeter += math.hypot(y-ring[-1][0],z-ring[-1][1])
                    ring.append((y,z,perimeter))
            verts, faces, uv = [], [], []
            stock = self.stock(finish)
            n = len(ring)
            for i,(p,up,side,along) in enumerate(frames):
                for j,(y,z,across) in enumerate(ring):
                    verts.append(vec(p+up*(y+oy)+side*(z+oz)))
                    if i:
                        a, b = (i-1)*n+j, (i-1)*n+(j+1)%n
                        faces.append((a,b,b+n,a+n))
                        next_v = ring[j+1][2] if j+1<n else perimeter+depth-radius*2
                        prev = frames[i-1][3]
                        uv.append((stock(prev,across),stock(prev,next_v),
                                   stock(along,next_v),stock(along,across)))
            for end in (False,True):
                row = range(n) if end else range(n-1,-1,-1)
                faces.append(tuple((len(verts)-n if end else 0)+j for j in row))
                uv.append([stock(ring[j][0]*2,ring[j][1]*3) for j in row])
            obj = self.mesh('Bentwood', verts, faces, finish, smooth=True, uv=uv)
            if finish == 'maple':
                obj.data.materials.append(self.palette['end'])
            for f in obj.data.polygons[-2:]:
                f.use_smooth = False
                f.material_index = int(finish=='maple')

        board(-thick/2,0,thick,w-1.72*rail)
        for sign in (-1,1):
            board((wall-thick)/2, sign*(w-rail)/2, wall+thick, rail)
        for item in pillars:
            x,y,z = item['pos']
            a,b,d = item['size']
            self.box((a,b+thick*.37,d),(x,y+thick*.185,z),finish,w*.032)
            if b < w*.43:
                continue
            h = min(w*.12, b*.13)
            self.box((a*1.15,h,d*1.1),(x,h/2,z),'maple',h*.17)
            self.box((a*1.03,h*.35,d*1.03),(x,h,z),'brass',h*.08)
            self.screw((x,b-w*.18,z+d/2),w*.061,(0,0,1))
            p,up,side,_ = min(frames, key=lambda fr: math.hypot(fr[0].x-x,fr[0].z-z))
            for sign in (-1,1):
                self.screw(p+up*(wall*.42)+side*(sign*w*.5), w*.057, side*sign)

    def fulcrum(self, shape, rise):
        l,h,d = shape['size']
        x,_,z = shape['pos']
        base, half = h*.20, l*.45
        self.box((l,base,d), (x,base*.5,z), 'maple', base*.092)
        self.box((l*.95,base*.15,d*.974), (x,base*.959,z), 'brass', base*.04)
        outline = [(-half,base),(half,base)]
        for i in range(21):
            a = pi*i/20
            outline.append((l*.16*cos(a),rise+l*.135*sin(a)))
        for sign in (-1,1):
            verts = [vec((u,v,side*d*.0405)) for side in (-1,1) for u,v in outline]
            n = len(outline)
            faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]
            for i in range(n):
                j = (i+1)%n
                faces.append((i,j,n+j,n+i))
            stock = self.stock('maple')
            uv = [[stock(verts[j].z, verts[j].x+verts[j].y) for j in f] for f in faces]
            cheek = self.mesh('Cheek',verts,faces,'maple',(x,0,z+sign*d*.46),uv=uv)
            ease(cheek,min(l*.04,d*.012,h*.04))

    def tile(self, shape, rings, coat):
        l,h,d = shape['size']
        tile = self.box((l,h,d),shape['pos'],coat,min(l,h,d)*.17, 'Domino')
        tint = self.rng.uniform(.917,1)
        tile.color = (tint,tint,tint**1.6,1)
        r = min(d*.084,h*.042,l*.36)
        ink = 'linen' if coat in ('walnut','rubber') else 'pip'
        # Shallow, dished resin inlay with a polished lip.
        profile = [(0,-.02*r),(r,-.02*r),(r,.02*r),(.959*r,.058*r),
                   (.9*r,.067*r),(.8*r,.044*r),(.58*r,.022*r),(0,.009*r)]
        for sign in (-1,1):
            self.box((r*.019,min(r*.22,h*.008),d*.84),(sign*l*.5,0,0),ink)
            for row, dots in enumerate(rings):
                for k in dots:
                    py = h*((row-.5)*.5+(k//3-1)*.13)
                    pz = d*(k%3-1)*.26
                    pip = self.turn(profile,ink,(l*sign*.5,py,pz),32,'Inlay')
                    pip.rotation_quaternion = Quaternion((0,1,0),sign*pi/2)

    def stock_part(self, shape, coat):
        x,y,z = p = shape['pos']
        l,h,d = size = shape['size']
        tag = shape['tag']
        if tag == 'support' and d>l*2.7 and h>d*1.45:
            shoe, r = min(l*.77,h*.062), min(.009,l*.137)
            self.box((l,h-shoe*2,d),p,coat,l*.112)
            for sign in (-1,1):
                t = y+sign*(h-shoe)*.5
                self.box((l*.985,shoe,d*.989),(x,t,z),'brass',l*.074)
                self.box((l,shoe*.13,d*.99),(x,t-sign*shoe*.385,z),'bronze',shoe*.031)
                for side in (-1,1):
                    self.screw((x,t,z+side*(d*.495-r*.17)),r,(0,0,side))
                    for end in (-1,1):
                        self.screw((x+side*(l*.49-r*.19),t,z+end*(d*.5-l*.61)),r,(side,0,0))
            return
        finish = coat if tag in ('plank','support') else 'maple'
        self.box(size,p,finish,min(min(size)*.11,.007),tag)
        if tag == 'plank':
            for a in (-1,1):
                self.screw((x+a*(l*.5-h*.86),y,z+d*.50),min(h*.25,l*.04),(0,0,1))
        elif tag == 'base':
            for a in (-1,1):
                self.screw((x+a*l*.33,y+h*.5,z),min(size)*.21)
        elif tag == 'support' and h < l*.6 and h < d*.6:
            corner = min(h*.53,l*.12,d*.12)
            for a in (-1,1):
                for v in (-1,1):
                    edge = z + v*d*.5
                    mx = x+a*(l*.5-corner*.5)
                    self.box((corner,h*.28,h*.024),(mx,y,edge),
                             'walnut' if coat=='maple' else 'ebony',h*.009)
                    self.screw((mx,y+h*.50,edge-v*corner*.57),corner*.16)
        elif tag == 'post':
            self.box((l*1.10,l*.63,d*1.10),(x,y-h*.5+l*.88,z),'brass',min(size)*.06)
            self.box((l*1.04,l*.44,d*1.04),(x,y+h*.5-l*.88,z),'brass',min(size)*.06)

    def body(self, spec, file=None):
        self.rng = random.Random(f"{self.seed}:{spec['key']}")
        self.parent = place(spec['key'], None, None, spec['pos'])
        self.parent.rotation_quaternion = quat(spec['rot'])
        if 'sections' in spec:
            self.workshop(spec,file)
        coat = spec['material']
        for profile in spec['profiles']:
            points = profile['points']
            if spec['kind']=='bell' and len(points)>20:
                points = points[:7]+self.dome(points[7:-1])+points[-1:]
            self.turn(points,profile['finish'],steps=256)
        if 'track' in spec:
            self.track(spec['track'],spec['shapes'],coat)
        else:
            shapes = {s['tag']: s for s in spec['shapes']}
            for tag, shape in shapes.items():
                x,y,z = p = shape['pos']
                l,h,d = shape['size']
                if tag in ('marble','bob'):
                    self.ball(p,l/2,coat,tag=='marble')
                elif tag == 'stand':
                    self.fulcrum(shape, shapes['axis']['pos'][1])
                elif tag == 'axis':
                    self.pin(p,l/2,h,'brass',(0,0,1))
                    for sign in (-1,1):
                        self.pin((x,y,z+sign*(h*.5-l*.17)),l*.66,l*.23,'bronze',(0,0,1))
                        self.pin((x,y,z+sign*(h*.5-l*.10)),l*.59,l*.23,'brass',(0,0,1))
                    self.screw((x,y,z+h*.5),l*.37,(0,0,1))
                elif tag == 'beam':
                    self.box((l,h,d-l*.82),(x,y,z-l*.41),'maple',l*.09)
                    self.pin((x,y,0),l*.24,l*1.18,'brass',(0,0,1))
                    self.pin((x,y,l*.45),l*.46,l*.17,'brass',(0,0,1))
                    self.screw((x,y,l*.55),l*.28,(0,0,1))
                elif tag == 'rod':
                    diameter = shapes['bob']['size'][0]
                    self.pin(p,l*.5,h)
                    self.pin((0,-h+diameter*.5,0),l*.92,l*2.35,'bronze')
                    self.pin((0,-h+diameter*.54,0),l*.99,l*.62,'brassRim')
                elif tag == 'domino':
                    self.tile(shape,spec['dots'],coat)
                else:
                    self.stock_part(shape,coat)
        self.parent, root = None, self.parent
        return root

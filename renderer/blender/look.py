"""Morning Workshop. Colour constants are linear RGB. Material variation lives in object UVs."""
from pathlib import Path
import bpy


class Palette:
    wood = {'maple', 'walnut', 'oak', 'parquet', 'ebony', 'end'}
    metals = {'brass', 'brassRim', 'bronze', 'steel'}

    def __init__(self, directory, tile=None):
        self.tile = tile
        self.grain = None
        self.directory = Path(directory)
        self.library = {}
        self.images = {}
        self.coatings = {}
        self.filaments = {}

    def coating(self, section):
        name = section['finish']
        name = {'birch':'maple','bureau':'walnut'}.get(name,name)
        if name in ('filament','reflector'):
            slot, gain = section['emitter']
            if name == 'reflector':
                gain /= 1024
            return f'Filament/{slot}/{gain}'
        if name in self.wood or name in self.metals or name in ('red','ivory','glass','clear','iceBlue','iceAir','rubber','cobalt','aqua','milk'):
            return name
        color,rough = section['color'],section['roughness']
        def linear(s):
            return s/12.92 if s<=.04045 else ((s+.055)/1.055)**2.4
        metal = section.get('metalness',0) >= .5
        porous = section.get('porous',False)
        if porous and self.grain is None:
            with self.tile.open('rb') as f:
                data = f.read(256*256*4+1)
            if len(data)!=256*256*4:
                raise ValueError('Bad workshop grain size')
            table = [linear(v/255) for v in range(256)]
            self.grain = bpy.data.images.new('Workshop grain',256,256,alpha=True,float_buffer=True)
            self.grain.pixels.foreach_set([table[v] for v in data])
            self.grain.update()
        key = f'Workshop/{name}/{color}/{rough}/{metal}/{porous}'
        self.coatings[key] = (tuple(linear(((color>>i)&255)/255) for i in (16,8,0)),rough,metal,name,porous)
        return key

    def image(self, texture, kind):
        if (texture, kind) not in self.images:
            filename = next(self.directory.glob(texture + '_' + kind + '.jpg'))
            image = bpy.data.images.load(str(filename))
            if kind not in ('diff_4k', 'col_4k'):
                image.colorspace_settings.name = 'Non-Color'
            self.images[texture, kind] = image
        return self.images[texture, kind]

    def __getitem__(self, key):
        if key in self.library:
            return self.library[key]
        m = bpy.data.materials.new(key)
        m.use_nodes = True
        self.library[key] = m
        nt = m.node_tree
        nodes = nt.nodes
        output = nodes.get('Material Output')
        shader = nodes.get('Principled BSDF')
        link = nt.links.new

        def connect(value, socket):
            if isinstance(value, bpy.types.NodeSocket):
                link(value, socket)
            elif isinstance(value, tuple):
                socket.default_value = (*value, 1)
            else:
                socket.default_value = value

        def node(kind, **kwargs):
            n = nodes.new('ShaderNode' + kind)
            for k, v in kwargs.items():
                connect(v, n.inputs[k])
            return n

        def set_value(name, value):
            connect(value, shader.inputs[name])

        def multiply(a, b):
            n = node('VectorMath')
            n.operation = 'MULTIPLY'
            connect(a, n.inputs[0])
            n.inputs[1].default_value = b
            return n.outputs[0]

        def scale(value, factor, offset):
            n = node('Math')
            n.operation = 'MULTIPLY_ADD'
            link(value, n.inputs[0])
            n.inputs[1].default_value = factor
            n.inputs[2].default_value = offset
            return n.outputs[0]

        if key.startswith('Filament/'):
            _, slot, gain = key.split('/')
            self.filaments.setdefault(int(slot),[]).append((shader.inputs,float(gain)))
            set_value('Roughness',.38)
            return m
        if key in self.wood:
            stock = 'white_maple_veneer' if key in ('maple', 'end') else 'european_walnut_veneer_05'
            if key in ('parquet', 'oak'):
                stock = 'fine_grained_wood'
            uv = node('TexCoord').outputs['UV']

            def tex(kind):
                t = node('TexImage', Vector=uv)
                t.image = self.image(stock, kind)
                return t.outputs[0]

            tint = {'maple': (.82,.61,.41), 'end': (.53,.34,.19),
                    'oak': (1.45,1.14,.91), 'parquet': (1.88,1.62,1.45),
                    'walnut': (1.57,.96,.58), 'ebony': (.14,.104,.082)}[key]
            raw = tex('col_4k' if stock == 'fine_grained_wood' else 'diff_4k')
            if key in ('maple','end'):
                raw = node('Gamma', Color=raw, Gamma=2.55).outputs[0]
                tint = (1.43,1.14,.86) if key=='maple' else (.92,.72,.56)
            if key == 'walnut':
                raw = node('Gamma', Color=raw, Gamma=1.53).outputs[0]
                tint = (2.18,1.15,.608)
            if key == 'end':
                rings = node('TexWave', Vector=uv, Scale=38, Distortion=4, Detail=3)
                rings.wave_type = 'RINGS'
                rings.rings_direction = 'Z'
                rings_fac = scale(rings.outputs['Fac'],.29,.71)
                product = node('VectorMath')
                product.operation = 'SCALE'
                link(raw, product.inputs[0])
                link(rings_fac, product.inputs['Scale'])
                raw = product.outputs[0]
            set_value('Base Color', multiply(raw, tint))
            set_value('Roughness', scale(tex('rough_2k'), .48, .17))
            normal = node('NormalMap', Color=tex('nor_gl_2k'), Strength=.87)
            set_value('Normal', normal.outputs[0])
            set_value('Coat Weight', .085)
            set_value('Coat Roughness', .3)
        elif key in self.metals:
            tint = {'brass': (.87,.505,.158), 'brassRim': (.94,.618,.248),
                    'bronze': (.48,.23,.09), 'steel': (.63,.66,.68)}[key]
            set_value('Base Color', tint)
            set_value('Metallic', 1)
            set_value('Anisotropic', .38)
            uv = node('TexCoord').outputs['UV']
            fine = node('TexNoise', Vector=multiply(uv, (39,2250,1)), Scale=1, Detail=2)
            set_value('Roughness', scale(fine.outputs[0], .172, .031 if key=='brassRim' else .055))
            set_value('Normal', node('Bump', Height=fine.outputs[0], Distance=.000006, Strength=.22).outputs[0])
        elif key in ('iceBlue','iceAir'):
            set_value('Base Color', (.651,.863,.973) if key=='iceBlue' else (1,1,1))
            set_value('Transmission Weight', 1)
            set_value('Roughness', .036)
            set_value('IOR', 1.31)
        elif key == 'clear':
            set_value('Base Color', (.958,.991,.984))
            set_value('Transmission Weight', 1)
            set_value('Roughness', .016)
            set_value('IOR', 1.49)
        elif key == 'glass':
            set_value('Base Color', (.94,.986,1))
            set_value('Transmission Weight', 1)
            set_value('Roughness', .016)
            set_value('IOR', 1.49)
            absorb = node('VolumeAbsorption', Color=(.009,.405,.99), Density=48)
            link(absorb.outputs[0], output.inputs['Volume'])
        elif key in self.coatings:
            color,rough,metal,name,porous = self.coatings[key]
            if name=='liquid':
                set_value('Base Color',color)
                set_value('Transmission Weight',1.)
                set_value('Roughness',rough)
                set_value('IOR',1.333)
                return m
            if name in ('flame','core','glow','ember'):
                set_value('Base Color',(0.,0.,0.))
                set_value('Specular IOR Level',0.)
                set_value('Emission Color',color)
                set_value('Emission Strength',{'core':4.,'glow':2.}.get(name,1.75))
                if name in ('flame','glow'):
                    set_value('Alpha',.45 if name=='flame' else .169)
                return m
            if name=='smoke':
                # Front and back together transmit 68% through one wisp.
                set_value('Alpha',1-.68**.5)
                set_value('Base Color',color)
                set_value('Roughness',rough)
                return m
            if porous:
                tile = node('TexImage',Vector=node('TexCoord').outputs['UV'])
                tile.image = self.grain
                color = multiply(tile.outputs[0],color)
            set_value('Base Color',color)
            coord = node('TexCoord').outputs['Object']
            grain = node('TexNoise',Vector=coord,Scale=1250,Detail=2).outputs[0]
            set_value('Roughness',scale(grain,.066,rough-.033))
            set_value('Normal',node('Bump',Height=grain,Distance=.000009,Strength=.21).outputs[0])
            if metal:
                set_value('Metallic',1)
                set_value('Anisotropic',.38)
            elif rough<.45:
                set_value('Coat Weight',.13)
                set_value('Coat Roughness',.23)
        else:
            color, rough = {
                'ivory': ((.86,.79,.60), .295), 'red': ((.54,.034,.018), .35),
                'rubber': ((.019,.015,.013), .64), 'pip': ((.009,.008,.006), .42),
                'cobalt': ((.002,.028,.44), .21), 'aqua': ((.019,.54,.88), .18),
                'milk': ((.64,.86,1), .19), 'plaster': ((.46,.444,.38), .82),
                'paint': ((.036,.104,.092), .57), 'linen': ((.73,.65,.49), .46),
                'leaf': ((.051,.15,.043), .48), 'soil': ((.046,.029,.012), .86),
                'blue': ((.021,.067,.088),.59), 'ochre': ((.44,.2,.043),.57),
                'wine': ((.18,.032,.019),.61), 'terracotta': ((.35,.094,.035), .75),
            }[key]
            set_value('Base Color', multiply(node('ObjectInfo').outputs['Color'], color))
            set_value('Roughness', rough)
            if key in ('plaster', 'paint', 'ivory', 'red', 'terracotta'):
                coord = node('TexCoord').outputs['Object']
                pores = node('TexNoise', Vector=coord, Scale=478 if key=='plaster' else 1204, Detail=3)
                amt = .00026 if key=='plaster' else .000018
                set_value('Normal', node('Bump', Height=pores.outputs[0], Distance=amt, Strength=.28).outputs[0])
                set_value('Roughness', scale(pores.outputs[0], .24, rough-.12))
            if key in ('ivory', 'red'):
                set_value('Coat Weight', .16)
                set_value('Coat Roughness', .23)
            if key in ('cobalt', 'aqua'):
                set_value('Transmission Weight', .21)
                set_value('IOR', 1.08)
        return m

"""Makes public/models/heroes/ and public/models/foes/ from CC0 models (see CREDITS.md). Downloads what is missing to assets_src/figures/ first.
usage: blender -b --python tools/build_figures.py -- [name ...]   (names of the files it makes; none = all)
SLIM: models that have a skeleton, and weapons: fewer triangles, smaller pictures. M: models without one, which get it here:
the joints are given in metres as Blender shows the model, weapons and shields belong to one bone, and skin that was
stuck to something else is cut loose. Enemies come in crowds: few triangles, small pictures; a shield that can break is a mesh of its own."""
import bpy,sys,math,bmesh,os,urllib.request
import numpy as np
from mathutils import Vector as V
SRC='assets_src/figures'; OUT='public/models/heroes'; FOES='public/models/foes'
GRAB='https://grab3d.com/dl'; MINT='https://mint.gg/free-3d-models/download'
SLIM={'crusader':('armored-knight-rigged',16000,1024),'barbarian':('barbarian-rigged',16000,1024),'druid':('druid-rigged',16000,1024),'assassin':('ninja-rigged',16000,1024),'artificer':('steampunk-inventor-rigged',16000,1024),
  **{n:(n,2000 if n=='katana' else 2500,512) for n in ('battle-axe','mace','tower-shield','katana','wizard-staff')}}
# weapons of the enemies: file, triangles, picture, how rusty
ARMS={'rusty-sword':('medieval-longsword',500,256,.8)}
def source(n,url):
    f=f'{SRC}/{n}.glb'
    if not os.path.exists(f):
        os.makedirs(SRC,exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})) as q: d=q.read()
        assert d[:4]==b'glTF',url
        open(f,'wb').write(d)
    return f
def two(a,b): return {'Right':a,'Left':b}
def sym(x,y,z): return {'Right':(-x,y,z),'Left':(x,y,z)}
M={
'female-sorceress':dict(out='sorceress',mid=[(0,-.05,.05),(0,-.04,.17),(0,-.04,.27),(0,-.05,.38),(0,-.07,.55),(0,-.09,.62),(0,-.09,.86)],
  Arm=sym(.17,-.04,.47),ForeArm=two((-.32,-.07,.31),(.33,-.08,.31)),Hand=two((-.42,-.29,.34),(.45,-.28,.41)),End=two((-.47,-.35,.34),(.53,-.35,.5)),
  UpLeg=sym(.08,-.04,0),Leg=sym(.08,-.05,-.42),Foot=two((-.06,-.04,-.86),(.08,.12,-.86)),Toe=two((-.06,-.18,-.93),(.08,.0,-.93)),
  line=((-.35,-.2,-.9),(-.5,-.36,.94)),r=.035,top=(.55,.11),skirt=0),
'valkyrie-warrior':dict(out='amazon',mid=[(0,0,.0),(0,0,.1),(0,0,.18),(0,0,.26),(0,0,.38),(0,-.02,.44),(0,-.02,.62)],
  Arm=sym(.17,0,.27),ForeArm=two((-.28,0,.08),(.26,0,.08)),Hand=two((-.37,-.22,.21),(.3,-.14,.03)),End=two((-.4,-.27,.22),(.31,-.2,.02)),
  UpLeg=sym(.12,0,-.05),Leg=sym(.16,-.02,-.47),Foot=sym(.2,.03,-.85),Toe=sym(.26,-.12,-.93),
  line=((-.385,-.25,-.94),(-.385,-.255,.95)),r=.05,top=(.6,.06),shield=((.31,-.16,.03),.235)),
'hooded-necromancer-character':dict(out='necromancer',mid=[(.07,.07,.0),(.07,.07,.12),(.07,.07,.24),(.07,.07,.36),(.07,.06,.53),(.07,.03,.6),(.07,.03,.78)],
  Arm=two((-.12,.08,.42),(.27,.08,.42)),ForeArm=two((-.24,.05,.2),(.4,.08,.13)),Hand=two((-.32,-.21,.18),(.46,.03,-.06)),End=two((-.36,-.28,.17),(.46,-.02,-.22)),
  UpLeg=two((-.02,.08,-.05),(.17,.08,-.05)),Leg=two((-.06,.07,-.45),(.23,.07,-.45)),Foot=two((-.1,.15,-.85),(.27,.15,-.85)),Toe=two((-.15,-.02,-.93),(.33,-.02,-.93)),
  line=((-.28,-.16,-.94),(-.42,-.3,.95)),r=.045,top=(.36,.2)),
'vampire-hunter':dict(out='hunter',mid=[(.12,.13,.08),(.12,.13,.2),(.12,.14,.32),(.12,.15,.45),(.12,.14,.66),(.12,.12,.74),(.12,.12,.94)],
  Arm=two((-.07,.18,.55),(.32,.18,.55)),ForeArm=two((-.2,.19,.28),(.49,.18,.28)),Hand=two((-.27,.13,.04),(.55,.15,.04)),End=two((-.29,.09,-.07),(.58,.11,-.08)),
  UpLeg=two((.03,.14,.0),(.22,.14,.0)),Leg=two((-.02,.14,-.42),(.31,.14,-.42)),Foot=two((-.07,.22,-.83),(.4,.22,-.83)),Toe=two((-.1,.06,-.93),(.42,.06,-.93)),
  line=((-.08,.56,.12),(-.34,-.34,-.27)),r=.055,front=(-.085,.02)),
'buddhist-monk-in-orange-robe':dict(out='monk',mid=[(0,.06,.0),(0,.06,.12),(0,.06,.25),(0,.06,.4),(0,.05,.64),(0,.02,.72),(0,0,.95)],
  Arm=sym(.2,.06,.55),ForeArm=sym(.28,.03,.3),Hand=sym(.06,-.2,.38),End=sym(.02,-.24,.58),
  UpLeg=sym(.1,.06,-.02),Leg=sym(.11,.07,-.45),Foot=sym(.13,.12,-.85),Toe=sym(.15,-.05,-.92),near=.075),
'standing-brown-bear':dict(out='bear',mid=[(0,.05,-.2),(0,.07,.0),(0,.08,.18),(0,.05,.36),(0,-.03,.58),(0,-.1,.68),(0,-.15,.92)],
  Arm=sym(.3,.0,.42),ForeArm=sym(.43,-.06,.08),Hand=sym(.47,-.19,-.13),End=sym(.46,-.27,-.29),
  UpLeg=sym(.18,.0,-.35),Leg=sym(.22,-.05,-.6),Foot=sym(.24,.05,-.84),Toe=sym(.25,-.12,-.91)),
# enemies
'male-human-skeleton':dict(out='minion1',foe=(7000,512),mid=[(0,.05,.08),(0,.06,.2),(0,.06,.32),(0,.06,.45),(0,.07,.66),(0,.05,.76),(0,.03,.95)],
  Arm=sym(.19,.08,.6),ForeArm=sym(.24,.11,.28),Hand=sym(.26,.04,.03),End=sym(.24,.02,-.14),
  UpLeg=sym(.12,.03,.02),Leg=sym(.09,.03,-.43),Foot=sym(.1,.05,-.86),Toe=sym(.11,-.1,-.94)),
'armored-skeleton-knight':dict(out='warrior2',foe=(8000,512),mid=[(.07,.05,.05),(.07,.05,.17),(.07,.05,.3),(.07,.06,.43),(.07,.05,.65),(.07,.02,.72),(.07,.02,.94)],
  Arm=two((-.2,.05,.58),(.35,.05,.58)),ForeArm=two((-.27,.05,.27),(.42,.05,.3)),Hand=two((-.32,-.03,.02),(.46,-.08,.1)),End=two((-.34,-.06,-.13),(.48,-.16,.02)),
  UpLeg=two((-.05,.05,-.02),(.2,.05,-.02)),Leg=two((-.1,.0,-.42),(.27,.0,-.42)),Foot=two((-.15,.08,-.84),(.33,.08,-.84)),Toe=two((-.18,-.1,-.93),(.36,-.1,-.93)),
  line=((-.27,.5,-.13),(-.33,0,-.06),(-.7,-.64,-.7)),r=.06,shield=((.516,-.145,.079),.36,(.859,-.417,.297)),part=True),
'black-armored-knight':dict(out='boss1',foe=(16000,1024),cut=-.845,plate=-.78,fists=(-.3,.26),mid=[(0,-.05,.08),(0,-.05,.2),(0,-.05,.32),(0,-.04,.44),(0,-.03,.62),(0,-.07,.7),(0,-.09,.9)],
  Arm=sym(.24,-.02,.58),ForeArm=sym(.33,-.1,.35),Hand=sym(.1,-.34,.33),End=sym(.0,-.42,.36),
  UpLeg=sym(.13,-.05,0),Leg=sym(.17,-.08,-.38),Foot=sym(.2,.03,-.78),Toe=sym(.23,-.1,-.84),
  line=((0,-.4,.27),(0,-.4,-.9)),r=.16),
}
MID=['Hips','Spine','Spine01','Spine02','neck','Head','top']
def thin(o,tris):
    m=o.modifiers.new('d','DECIMATE'); m.ratio=min(1,tris/len(o.data.polygons)); bpy.ops.object.modifier_apply(modifier='d'); bpy.ops.object.shade_smooth()
def near(p,a,b):
    d=b-a; t=max(0,min(1,(p-a).dot(d)/d.dot(d))); return (p-a-d*t).length
def run(f):
    c=M[f]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=source(f,f'{MINT}/{f}.glb'))
    o=[x for x in bpy.data.objects if x.type=='MESH' and len(x.data.polygons)>100][0]
    bpy.context.view_layer.objects.active=o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0002); bpy.ops.object.mode_set(mode='OBJECT')
    if 'cut' in c: # what it stands on
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,c['cut']),plane_no=(0,0,1),clear_inner=True)
        if 'plate' in c: # what is left of it around his feet
            legs=[(V(c['Leg'][s]),V(c['Foot'][s])) for s in ('Left','Right')]+[(V(c['Foot'][s])+V((0,.05,0)),V(c['Toe'][s])) for s in ('Left','Right')]
            def off(p): return p.z<c['plate'] and min(near(p,a,b) for a,b in legs)>.115 and near(p,*map(V,c['line']))>.055
            bmesh.ops.delete(bm,geom=[x for x in bm.faces if any(off(v.co) for v in x.verts)],context='FACES')
        bm.to_mesh(o.data); bm.free()
    if 'foe' in c: thin(o,c['foe'][0])
    arm=bpy.data.armatures.new('a'); A=bpy.data.objects.new('Armature',arm); bpy.context.scene.collection.objects.link(A)
    bpy.context.view_layer.objects.active=A; bpy.ops.object.mode_set(mode='EDIT'); E=arm.edit_bones
    def bone(n,h,t,p):
        b=E.new(n); b.head=h; b.tail=t; b.parent=E[p] if p else None
    seg={}
    def add(n,h,t,p): bone(n,h,t,p); seg[n]=(V(h),V(t))
    for i in range(6): add(MID[i],c['mid'][i],c['mid'][i+1],MID[i-1] if i else None)
    for s in ('Left','Right'):
        a=c['Arm'][s]; root=V(c['mid'][4])*.6+V(a)*.4; root.z=a[2]
        add(s+'Shoulder',root,a,'Spine02'); add(s+'Arm',a,c['ForeArm'][s],s+'Shoulder'); add(s+'ForeArm',c['ForeArm'][s],c['Hand'][s],s+'Arm'); add(s+'Hand',c['Hand'][s],c['End'][s],s+'ForeArm')
        add(s+'UpLeg',c['UpLeg'][s],c['Leg'][s],'Hips'); add(s+'Leg',c['Leg'][s],c['Foot'][s],s+'UpLeg'); add(s+'Foot',c['Foot'][s],c['Toe'][s],s+'Leg')
    bpy.ops.object.mode_set(mode='OBJECT')
    o.select_set(True); A.select_set(True); bpy.context.view_layer.objects.active=A
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    G={g.name:g for g in o.vertex_groups}; names={g.index:g.name for g in o.vertex_groups}
    bare=0; main={}
    for v in o.data.vertices:
        p=v.co; held=None
        if 'line' in c:
            pts=[V(x) for x in c['line']]; d=min(near(p,a,b) for a,b in zip(pts,pts[1:]))
            if d<c['r'] or ('top' in c and p.z>c['top'][0] and d<c['top'][1]): held='RightHand'
            if 'front' in c and p.y<c['front'][0] and p.z<c['front'][1]: held='RightHand'
        if 'fists' in c and p.y<c['fists'][0] and p.z>c['fists'][1]: held='LeftHand' if p.x>0 else 'RightHand' # both on one hilt
        if 'shield' in c:
            s=V(c['shield'][0]); q=p-s
            if len(c['shield'])>2: # a flat one: middle, radius, which way it faces
                deep=q.dot(V(c['shield'][2]))
                if -.05<deep<.1 and (q-V(c['shield'][2])*deep).length<c['shield'][1]: held='LeftForeArm'
            elif q.length<c['shield'][1] and p.x>.14 and (p.y<-.17 or p.x>.3): held='LeftForeArm'
        w={names[g.group]:g.weight for g in v.groups if g.weight>.01}
        if 'near' in c and w: # forearms and hands are only what lies around their own bones; the two palms belong to one side each
            lows=[s+n for s in ('Left','Right') for n in ('ForeArm','Hand')]; s='Left' if p.x>0 else 'Right'
            d={n:near(p,*seg[s+n]) for n in ('ForeArm','Hand')}; low1=min(d.values())<c['near'] and (p.y<-.125 or abs(p.x)>.215)
            if low1:
                w={n:x for n,x in w.items() if n in (s+'Arm',s+'ForeArm',s+'Hand')}
                if p.y<-.1: w.pop(s+'Arm',None)
                if not w: w={s+min(d,key=d.get):1}
            else: w={n:x for n,x in w.items() if n not in lows} or {min((k for k in seg if k not in lows),key=lambda k:near(p,*seg[k])):1}
        if held: w={held:1}
        elif not w:
            bare+=1; n=min(seg,key=lambda k:near(p,*seg[k])); w={n:1}
        for g in G.values(): g.remove([v.index])
        for n,x in w.items(): G[n].add([v.index],x,'REPLACE')
        main[v.index]=(held,max(w,key=w.get))
    if c.get('part'):
        mark=o.data.attributes.new('held','BOOLEAN','POINT')
        for i,(h,_) in main.items(): mark.data[i].value=h=='LeftForeArm'
    # skin that is stuck to something it does not belong to
    side=lambda n:'L' if n.startswith('Left') and not n.endswith(('Leg','Foot')) else 'R' if n.startswith('Right') and not n.endswith(('Leg','Foot')) else 'B'
    low=lambda n: n.endswith(('ForeArm','Hand'))
    bm=bmesh.new(); bm.from_mesh(o.data); bad=[]
    for fc in bm.faces:
        m=[main[v.index] for v in fc.verts]; k={x[1] for x in m}; held={x[0] for x in m}
        if (any(low(x) and side(x)=='L' for x in k) and any(low(x) and side(x)=='R' for x in k)) or (any(low(x) for x in k) and any(side(x)=='B' for x in k)) or (len(held)>1 and any(h for h in held) and any(side(x)=='B' for x in k)): bad.append(fc)
    n=len(bad); rims={e for fc in bad for e in fc.edges}; bmesh.ops.delete(bm,geom=bad,context='FACES')
    if 'near' in c: # cloth where an arm was stuck to it
        uv=bm.loops.layers.uv.active; dl=bm.verts.layers.deform.active
        old=[v for v in bm.verts if v.link_loops and main[v.index][1] in ('Spine','Spine01','Spine02','Hips')]
        cloth=min(old,key=lambda v:(v.co-V((.05,-.1,.2))).length).link_loops[0][uv].uv.copy(); rows=[]
        for z,rx,ry in ((.12,.17,.12),(.25,.175,.125),(.36,.18,.13),(.46,.175,.125),(.54,.15,.1),(.6,.1,.07)):
            row=[]
            for k in range(20):
                a=k/20*math.tau; v=bm.verts.new((math.cos(a)*rx,.05+math.sin(a)*ry,z)); q=min(old,key=lambda o:(o.co-v.co).length)
                for g,x in q[dl].items():
                    if names[g] in MID: v[dl][g]=x
                if not v[dl].items(): v[dl][G['Spine01'].index]=1
                row.append(v)
            rows.append(row)
        for p,q in zip(rows,rows[1:]):
            for k in range(20):
                fc=bm.faces.new((p[k],p[(k+1)%20],q[(k+1)%20],q[k])); fc.smooth=True
                for l in fc.loops: l[uv].uv=cloth
        print('LINED')
    bm.to_mesh(o.data); bm.free()
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    if c.get('part'):
        for v in o.data.vertices: v.select=False
        mark=o.data.attributes.get('held')
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
        for p in o.data.polygons: p.select=all(mark.data[i].value for i in p.vertices)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
        other=[x for x in bpy.context.selected_objects if x is not o][0]; other.name='shield'; other.data.name='shield'
        print('PART',len(other.data.polygons),'of',len(o.data.polygons))
    pixels=c['foe'][1] if 'foe' in c else 1024
    for i in bpy.data.images:
        if i.size[0]>pixels: i.scale(pixels,pixels)
    to=FOES if 'foe' in c else OUT; os.makedirs(to,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=f"{to}/{c['out']}.glb",export_format='GLB',export_image_format='WEBP',export_image_quality=82,export_animations=False)
    print('RIG',f,'bare',bare,'of',len(o.data.vertices),'cut',n,'held',sum(1 for x in main.values() if x[0]),'img',[tuple(i.size) for i in bpy.data.images])
def slim(name):
    src,tris,size=SLIM[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source(src,f'{GRAB}/{src}/{src}.glb'))
    o=[x for x in bpy.data.objects if x.type=='MESH' and len(x.data.polygons)>100][0]
    for x in list(bpy.data.objects):
        if x.type=='MESH' and x is not o: bpy.data.objects.remove(x)
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    n=len(o.data.polygons)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.00001); bpy.ops.object.mode_set(mode='OBJECT')
    m=o.modifiers.new('d','DECIMATE'); m.ratio=int(tris)/n
    while o.modifiers[0]!=m: bpy.ops.object.modifier_move_up(modifier='d')
    bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.shade_smooth()
    for i in bpy.data.images:
        if i.size[0]>int(size): i.scale(int(size),int(size))
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb',export_format='GLB',export_image_format='WEBP',export_image_quality=82,export_animations=False)
    print('SLIM',name,n,len(o.data.polygons),[tuple(i.size) for i in bpy.data.images], o.dimensions)
def arm(name):
    src,tris,size,rust=ARMS[name]
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=source(src,f'{MINT}/{src}.glb'))
    o=[x for x in bpy.data.objects if x.type=='MESH' and len(x.data.polygons)>100][0]
    bpy.context.view_layer.objects.active=o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0002); bpy.ops.object.mode_set(mode='OBJECT')
    thin(o,tris)
    colour=[l.from_node.image for m in bpy.data.materials if m.use_nodes for l in m.node_tree.links if l.to_socket.name=='Base Color' and l.from_node.type=='TEX_IMAGE']
    for i in bpy.data.images:
        if i.size[0]>size: i.scale(size,size)
    for i in colour: # patches of rust
        w,h=i.size; p=np.array(i.pixels[:],dtype=np.float32).reshape(h,w,4); rng=np.random.default_rng(3); n=np.zeros((h,w))
        for k in (8,16,32,64): n+=np.kron(rng.random((k,k)),np.ones((h//k,w//k)))[:h,:w]
        a=np.clip((n/4-.36)*4,0,1)[...,None]*rust; p[...,:3]=p[...,:3]*(1-a)+p[...,:3].mean(-1,keepdims=True)*np.array([1.25,.58,.28])*a; i.pixels=p.ravel()
    os.makedirs(FOES,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=f'{FOES}/{name}.glb',export_format='GLB',export_image_format='WEBP',export_image_quality=82,export_animations=False)
    print('ARM',name,len(o.data.polygons),len(colour),[tuple(i.size) for i in bpy.data.images])
want=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
for f,c in M.items():
    if not want or c['out'] in want: run(f)
for n in SLIM:
    if not want or n in want: slim(n)
for n in ARMS:
    if not want or n in want: arm(n)

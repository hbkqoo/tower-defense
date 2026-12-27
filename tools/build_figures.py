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
ARMS={'rusty-sword':('medieval-longsword',500,256,.8),'spear':('medieval-spear',500,256,.3),'dagger':('medieval-dagger',400,256,.2),'legion-helmet':('roman-helmet',1200,256,.45),
  'scythe':('garden-scythe',700,256,.2),'pumpkin':('carved-halloween-pumpkin',2500,512,0),'greatshield':('tower-shield',900,512,.35),'waraxe':('battle-axe',900,512,.3)}
def source(n,url):
    f=f'{SRC}/{n}.glb'
    if not os.path.exists(f):
        os.makedirs(SRC,exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})) as q: d=q.read()
        assert d[:4]==b'glTF',url
        open(f,'wb').write(d)
    return f
def chain(*p): p=[V(x) for x in p]; return list(zip(p,p[1:]))
def two(a,b): return {'Right':a,'Left':b}
SHAFT=chain((-.8,-.416,-.487),(-.4,-.406,-.258),(-.16,-.39,-.104),(.08,-.404,.051),(.16,-.407,.103),(.24,-.41,.18),(.37,-.41,.33),(.49,-.41,.44),(.69,-.41,.66))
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
  line=((-.31,.12,-.075),(-.33,0,-.06),(-.7,-.64,-.7)),r=.06,
  # what sticks out behind the hand, through the cape
  drop=lambda p: p.y>.12 and abs(p.y-.33)>.05 and near(p,V((-.27,.55,-.13)),V((-.33,0,-.06)))<.065,crumbs=lambda p: p.x<-.1 and p.y>.05 and p.z<.1,shield=((.516,-.145,.079),.36,(.859,-.417,.297)),part=True),
'black-armored-knight':dict(out='boss1',foe=(16000,1024),cut=-.845,plate=-.78,fists=(-.3,.26),mid=[(0,-.05,.08),(0,-.05,.2),(0,-.05,.32),(0,-.04,.44),(0,-.03,.62),(0,-.07,.7),(0,-.09,.9)],
  Arm=sym(.24,-.02,.58),ForeArm=sym(.33,-.1,.35),Hand=sym(.1,-.34,.33),End=sym(.0,-.42,.36),
  UpLeg=sym(.13,-.05,0),Leg=sym(.17,-.08,-.38),Foot=sym(.2,.03,-.78),Toe=sym(.23,-.1,-.84),
  line=((0,-.4,.27),(0,-.4,-.9)),r=.16,wrist=(.24,.15,.1)),
# drop: what is taken away; hold: which bone something belongs to (both ask for the place of a point)
'anubis-warrior-character':dict(out='minion3',foe=(7500,512),cut=-.785,mid=[(0,.02,-.02),(0,.03,.08),(0,.03,.18),(0,.03,.28),(0,.0,.42),(0,-.03,.5),(0,-.05,.8)],
  Arm=sym(.24,.02,.35),ForeArm=two((-.35,0,.12),(.35,.05,.13)),Hand=two((-.4,-.2,.13),(.4,.0,-.12)),End=two((-.44,-.32,.14),(.38,-.02,-.27)),
  UpLeg=sym(.12,.03,-.1),Leg=sym(.18,.05,-.5),Foot=sym(.21,.1,-.72),Toe=sym(.23,-.05,-.77),line=((-.43,-.3,-.8),(-.45,-.33,.8)),r=.05,top=(.46,.2)),
'skeleton-archer':dict(out='rogue1',foe=(7000,512),cut=-.82,mid=[(0,.05,.05),(0,.05,.15),(0,.05,.25),(0,.05,.36),(0,.0,.52),(0,-.04,.6),(0,-.07,.85)],
  Arm=two((-.2,.03,.47),(.2,.02,.46)),ForeArm=two((-.46,.06,.4),(.33,-.14,.26)),Hand=two((-.27,-.14,.27),(.41,-.42,.09)),End=two((-.18,-.2,.24),(.43,-.52,.05)),
  UpLeg=sym(.15,.03,.0),Leg=sym(.2,.03,-.33),Foot=sym(.24,.06,-.76),Toe=sym(.27,-.08,-.81),
  crumbs=lambda p: p.x>.2 and p.y<.0 and near(p,V((.33,-.14,.26)),V((.43,-.5,.06)))>.03 or p.y<-.2,
  drop=lambda p: min(near(p,a,b) for a,b in chain((.26,-.4,.95),(.3,-.42,.7),(.4,-.57,.35),(.43,-.55,.1),(.38,-.37,-.25),(.28,-.065,-.5),(.24,-.035,-.65)))<(.05 if p.z>-.4 else .036) and near(p,V((.4,-.4,.1)),V((.43,-.5,.06)))>.075 or near(p,V((-.14,-.25,.22)),V((.6,-.54,-.01)))<.03 and p.y<-.225 or p.y<-.59 or p.x>.47,
  hold=lambda p: 'Spine02' if p.y>.09 and p.z>.13 and p.x<.02 else None),
'hooded-rogue-assassin':dict(out='rogue2',foe=(7000,512),cut=-.86,mid=[(0,-.08,.08),(0,-.08,.2),(0,-.06,.33),(0,-.04,.47),(0,-.1,.66),(0,-.2,.74),(0,-.28,.95)],
  Arm=sym(.25,-.02,.62),ForeArm=sym(.53,0,.42),Hand=sym(.74,-.05,.2),End=sym(.85,-.08,.05),
  UpLeg=sym(.12,-.1,0),Leg=sym(.42,-.2,-.33),Foot=sym(.53,.05,-.74),Toe=sym(.6,-.15,-.84),
  hold=lambda p: 'Spine' if p.y>.07 and -.02<p.z<.35 and .15<abs(p.x)<.6 else None),
'dark-elf-warrior':dict(out='rogue3',foe=(8000,512),mid=[(0,.02,.05),(0,.02,.17),(0,.02,.3),(0,.03,.43),(0,.02,.64),(0,0,.72),(0,0,.95)],
  Arm=sym(.22,.03,.58),ForeArm=two((-.3,.07,.32),(.38,.09,.34)),Hand=two((-.34,.0,.07),(.25,-.15,.21)),End=two((-.35,-.02,-.02),(.2,-.2,.17)),
  UpLeg=sym(.11,0,0),Leg=sym(.2,0,-.42),Foot=sym(.28,.07,-.83),Toe=sym(.32,-.08,-.93),snug=.09,crumbs=lambda p: True,line=((-.35,.02,.0),(-.42,.08,-.05),(-.5,.16,-.17),(-.65,.29,-.32)),r=.035,
  hold=lambda p: 'Hips' if .05<p.x<.22 and .06<p.z<.17 and p.y>-.17 else 'LeftHand' if min(near(p,a,b) for a,b in chain((.24,-.12,.13),(.3,-.04,.08),(.4,.055,-.05),(.52,.17,-.13),(.64,.27,-.15)))<(.035 if p.x<.33 else .07) or near(p,V((.22,-.18,.09)),V((.32,-.05,.01)))<.035 or near(p,V((.1,-.28,.27)),V((.16,-.25,.23)))<.03 else None),
'skeleton-warrior':dict(out='warrior1',foe=(7500,512),cut=-.85,mid=[(0,.08,.08),(0,.09,.2),(0,.08,.32),(0,.06,.44),(0,.0,.62),(0,-.1,.69),(0,-.14,.95)],
  Arm=sym(.23,.01,.56),ForeArm=two((-.34,.07,.33),(.3,.05,.38)),Hand=two((-.45,-.02,.13),(.42,-.13,.17)),End=two((-.52,-.12,.05),(.5,-.2,.1)),
  UpLeg=sym(.17,.02,.02),Leg=sym(.26,.0,-.37),Foot=sym(.3,.13,-.77),Toe=sym(.35,0,-.84),
  line=((-.47,.06,-.05),(-.56,-.17,.06),(-.8,-.6,.26)),r=.05,hold=lambda p: 'RightHand' if p.x<-.44 and near(p,V((-.6,-.24,-.05)),V((-.52,-.1,.2)))<.045 else None,
  shield=((.533,-.225,.099),.48,(.702,-.674,.231)),part=True),
'medieval-knight-armor':dict(out='warrior3',foe=(7500,512),mid=[(0,.03,.25),(0,.03,.37),(0,.03,.5),(0,.03,.64),(0,.04,.86),(0,.04,.93),(0,.04,1.15)],
  Arm=sym(.27,.05,.8),ForeArm=sym(.36,.03,.42),Hand=sym(.37,-.08,.15),End=sym(.36,-.12,-.08),
  UpLeg=sym(.13,0,.1),Leg=sym(.16,-.02,-.3),Foot=sym(.18,.07,-.82),Toe=sym(.2,-.1,-.92),crumbs=lambda p: True),
'skeleton-mage-character':dict(out='mage1',foe=(7000,512),cut=-.85,mid=[(0,0,0),(0,.01,.12),(0,.02,.25),(0,.02,.38),(0,-.02,.54),(0,-.06,.62),(0,-.09,.88)],
  Arm=sym(.17,.02,.45),ForeArm=two((-.27,-.06,.28),(.3,0,.2)),Hand=two((-.4,-.33,.28),(.36,-.08,-.03)),End=two((-.46,-.42,.29),(.37,-.1,-.2)),
  UpLeg=sym(.1,0,-.05),Leg=sym(.14,0,-.45),Foot=sym(.17,.03,-.8),Toe=sym(.2,-.08,-.84),line=((-.383,-.279,-.86),(-.385,-.29,-.48),(-.408,-.31,-.24),(-.4,-.325,.1),(-.417,-.33,.36),(-.45,-.38,.6),(-.45,-.39,.95)),r=.045,top=(.5,.17)),
'plague-doctor-character':dict(out='mage2',foe=(7000,512),mid=[(0,.05,.03),(0,.06,.16),(0,.06,.3),(0,.07,.44),(0,.06,.62),(0,.04,.7),(0,.03,.95)],
  Arm=sym(.19,.07,.5),ForeArm=two((-.28,.02,.3),(.3,.05,.22)),Hand=two((-.3,-.17,.26),(.33,.03,.02)),End=two((-.32,-.27,.24),(.32,.02,-.12)),
  UpLeg=sym(.1,.07,-.02),Leg=sym(.13,.08,-.45),Foot=sym(.15,.1,-.83),Toe=sym(.18,-.05,-.92),line=((-.3,-.26,.2),(-.3,-.26,-.96)),r=.045),
'dark-angel-with-black-wings':dict(out='mage3',foe=(8000,512),mid=[(0,.02,.0),(0,.02,.12),(0,.03,.25),(0,.03,.38),(0,.01,.54),(0,-.02,.62),(0,-.04,.85)],
  Arm=sym(.15,.02,.48),ForeArm=sym(.22,-.08,.25),Hand=sym(.08,-.28,.26),End=sym(.02,-.35,.27),
  UpLeg=sym(.08,0,-.05),Leg=sym(.1,0,-.45),Foot=sym(.12,.02,-.78),Toe=sym(.12,-.12,-.82),line=((0,-.27,.27),(0,-.27,-.84)),r=.035,fists=(-.24,.19),
  lined=(.02,((-.06,.17,.13),(.08,.155,.13),(.2,.145,.13),(.3,.14,.125),(.4,.14,.12),(.5,.13,.11))),
  hold=lambda p: 'Spine02' if p.y>.085 and p.z>0 and (abs(p.x)>.22 or p.y>.15) else 'RightHand' if p.y<-.23 and -.03<p.z<.04 and abs(p.x)<.13
    else ('LeftForeArm' if p.x>0 else 'RightForeArm') if p.y<-.155 and .04<=p.z<.37 and abs(p.x)>(.09 if p.y<-.24 and p.z>.19 else .055) else None),
'ghost-character':dict(out='wraith1',foe=(6000,512),mid=[(0,.05,.0),(0,.03,.13),(0,.0,.27),(0,.0,.42),(0,.0,.6),(0,-.02,.68),(0,-.02,.95)],
  Arm=sym(.2,.02,.46),ForeArm=sym(.44,-.01,.43),Hand=sym(.66,-.05,.37),End=sym(.78,-.09,.2),UpLeg=sym(.06,.08,-.1),Leg=sym(.06,.1,-.45),Foot=sym(.04,.14,-.8),Toe=sym(.04,.1,-.88),
  hold=lambda p: 'Hips' if p.z<-.05 else None),
'ghost-woman-in-white-dress':dict(out='wraith2',foe=(6500,512),mid=[(0,0,.08),(0,0,.2),(0,0,.32),(0,0,.44),(0,0,.63),(0,-.03,.71),(0,-.03,.95)],
  Arm=sym(.16,.01,.57),ForeArm=sym(.24,.0,.28),Hand=sym(.3,-.05,.05),End=sym(.33,-.08,-.12),UpLeg=sym(.08,0,.0),Leg=sym(.09,.0,-.45),Foot=sym(.09,.04,-.85),Toe=sym(.1,-.1,-.93)),
'grim-reaper-character':dict(out='wraith3',foe=(7500,512),mid=[(0,-.03,-.05),(0,-.02,.1),(0,0,.24),(0,0,.38),(0,-.05,.58),(0,-.12,.67),(0,-.17,.95)],
  Arm=sym(.24,-.03,.48),ForeArm=two((-.36,-.1,.15),(.37,-.12,.25)),Hand=two((-.32,-.32,-.12),(.39,-.36,.32)),End=two((-.29,-.42,-.15),(.4,-.45,.33)),
  UpLeg=sym(.12,-.03,-.12),Leg=sym(.15,-.05,-.5),Foot=sym(.17,0,-.85),Toe=sym(.18,-.15,-.92),
  # its scythe crosses the whole robe: gone, it gets another one that lies in one hand
  drop=lambda p: p.x>.56 or p.x<-.42 and p.y<-.34 or min(near(p,a,b) for a,b in SHAFT)<.045 and not any((p-V(h)).length<.1 for h in ((-.31,-.39,-.19),(.39,-.4,.32))), crumbs=lambda p: True,
  hold=lambda p: 'Hips' if p.z<-.25 and p.y>.1 else None),
'goblin-shaman':dict(out='boss2',foe=(16000,1024),mid=[(.1,.2,-.22),(.1,.2,-.1),(.1,.2,.02),(.1,.18,.14),(.1,.03,.28),(.1,-.06,.36),(.1,-.1,.66)],
  Arm=two((-.15,.15,.26),(.36,.15,.26)),ForeArm=two((-.3,.08,.02),(.55,.12,-.03)),Hand=two((-.44,-.2,0),(.62,.0,-.27)),End=two((-.48,-.3,.0),(.62,-.04,-.5)),
  UpLeg=two((-.02,.18,-.35),(.24,.18,-.35)),Leg=two((-.1,.12,-.6),(.32,.12,-.6)),Foot=two((-.13,.17,-.82),(.36,.17,-.82)),Toe=two((-.22,-.05,-.92),(.42,-.05,-.92)),
  line=((-.418,-.16,-.95),(-.416,-.165,-.65),(-.45,-.19,-.4),(-.44,-.195,-.24),(-.46,-.212,-.05),(-.46,-.226,.11),(-.476,-.245,.35),(-.488,-.28,.5),(-.55,-.3,.95)),r=.048,top=(.45,.2)),
'scarecrow-character':dict(out='boss3',foe=(12000,1024),legs=True,drop=lambda p: p.z>.42 or p.z<-.42 or p.z<-.33 and abs(p.x)<.1 and abs(p.y+.02)<.1,
  mid=[(0,-.03,-.25),(0,-.03,-.1),(0,-.03,.03),(0,-.03,.15),(0,-.03,.34),(0,-.03,.4),(0,-.03,.75)],
  Arm=sym(.24,-.03,.23),ForeArm=sym(.42,-.03,.22),Hand=sym(.62,-.03,.21),End=sym(.8,-.03,.18),UpLeg=sym(.13,-.03,-.3),Leg=sym(.15,-.05,-.78),Foot=sym(.17,.0,-1.24),Toe=sym(.19,-.17,-1.3),
  hold=lambda p: ('Left' if p.x>0 else 'Right')+('Leg' if p.z>-1.18 else 'Foot') if p.z<-.85 else None), # the straw belongs to the trousers
'minotaur-creature':dict(out='boss4',foe=(16000,1024),mid=[(0,.2,-.08),(0,.2,.08),(0,.2,.24),(0,.2,.4),(0,.08,.6),(0,-.1,.66),(0,-.25,.85)],
  Arm=sym(.38,.2,.52),ForeArm=sym(.58,.3,.2),Hand=sym(.58,.13,-.08),End=sym(.55,.03,-.28),UpLeg=sym(.19,.2,-.12),Leg=sym(.29,.14,-.45),Foot=sym(.28,.32,-.72),Toe=sym(.3,.15,-.93),
  line=((-.545,.86,-.2),(-.548,-.7,-.195)),r=.062,hold=lambda p: 'RightHand' if p.y<-.08 and -.72<p.x<-.44 and p.z<.08 else None),
'lich-undead-sorcerer':dict(out='boss5',foe=(16000,1024),mid=[(0,.08,-.02),(0,.08,.1),(0,.08,.23),(0,.08,.36),(0,.04,.56),(0,-.02,.63),(0,-.03,.9)],
  Arm=sym(.2,.05,.42),ForeArm=two((-.32,.0,.18),(.34,.05,.1)),Hand=two((-.41,-.3,.09),(.4,-.08,-.12)),End=two((-.43,-.4,.09),(.4,-.14,-.3)),
  UpLeg=sym(.1,.08,-.08),Leg=sym(.13,.05,-.48),Foot=sym(.16,.08,-.85),Toe=sym(.18,-.08,-.93),
  line=((-.368,.0,-.95),(-.367,-.03,-.75),(-.376,-.12,-.48),(-.39,-.215,-.23),(-.4,-.27,-.05),(-.423,-.33,.15),(-.437,-.4,.35),(-.45,-.44,.55),(-.47,-.5,.85)),r=.042,top=(.43,.23)),
}
MID=['Hips','Spine','Spine01','Spine02','neck','Head','top']
def thin(o,tris):
    m=o.modifiers.new('d','DECIMATE'); m.ratio=min(1,tris/len(o.data.polygons)); bpy.ops.object.modifier_apply(modifier='d'); bpy.ops.object.shade_smooth()
def near(p,a,b):
    d=b-a; t=max(0,min(1,(p-a).dot(d)/d.dot(d))); return (p-a-d*t).length
def stilts(o,c):
    """Legs for a scarecrow that stood on a pole: patched trousers, sticks and wooden feet, in the colours of his coat and his straw."""
    bm=bmesh.new(); bm.from_mesh(o.data); uv=bm.loops.layers.uv.active; old=[v for v in bm.verts if v.link_loops]
    colour=lambda *at: min(old,key=lambda v:(v.co-V(at)).length).link_loops[0][uv].uv.copy()
    coat,straw=[colour(.25*math.cos(a),.2*math.sin(a),z) for a in (0,2,4) for z in (-.1,-.2)],colour(.78,-.03,.2)
    def tube(rows,paint,rag=0,sides=10):
        rings=[[bm.verts.new((x+math.cos(k/sides*math.tau)*r,y+math.sin(k/sides*math.tau)*r,z+(rag*(-1)**k if i==len(rows)-1 else 0))) for k in range(sides)] for i,(x,y,z,r) in enumerate(rows)]
        for i,(p,q) in enumerate(zip(rings,rings[1:])):
            for k in range(sides):
                f=bm.faces.new((p[k],q[k],q[(k+1)%sides],p[(k+1)%sides])); f.smooth=True
                for l in f.loops: l[uv].uv=paint[(i+k//4)%len(paint)] if isinstance(paint,list) else paint
    wood=old[0].link_loops[0][uv].uv.copy() if 0 else colour(0,-.2,-.35)
    for s in (-1,1):
        tube([(s*.1,-.03,-.2,.13),(s*.13,-.03,-.4,.125),(s*.145,-.045,-.6,.1),(s*.15,-.05,-.78,.09),(s*.155,-.035,-.92,.105),(s*.158,-.03,-1.02,.12)],coat,.035)
        for k in range(9):
            a=k/9*math.tau; tube([(s*.157+math.cos(a)*.05,-.03+math.sin(a)*.05,-.95,.03),(s*.16+math.cos(a)*.11,-.02+math.sin(a)*.11,-1.13,.004)],straw,0,3)
        tube([(s*.155,-.04,-.85,.035),(s*.17,.0,-1.24,.04),(s*.172,.0,-1.32,.05)],wood)
        tube([(s*.17,.04,-1.29,.045),(s*.18,-.08,-1.29,.04),(s*.19,-.2,-1.3,.012)],wood)
    bm.to_mesh(o.data); bm.free()
def sweep(bm,few,where):
    "deletes the splinters: loose parts of fewer vertices than this"
    seen=set(); gone=[]
    for v in bm.verts:
        if v in seen: continue
        part=[v]; seen.add(v)
        for x in part:
            for e in x.link_edges:
                y=e.other_vert(x)
                if y not in seen: seen.add(y); part.append(y)
        if len(part)<few and all(where(x.co) for x in part): gone+=part
    print('CRUMBS',len(gone)); bmesh.ops.delete(bm,geom=gone,context='VERTS')
def run(f):
    c=M[f]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=source(f,f'{MINT}/{f}.glb'))
    o=[x for x in bpy.data.objects if x.type=='MESH' and len(x.data.polygons)>100][0]
    bpy.context.view_layer.objects.active=o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0002); bpy.ops.object.mode_set(mode='OBJECT')
    if 'cut' in c: # what it stands on
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,c['cut']),plane_no=(0,0,1),clear_inner=True)
        uv=bm.loops.layers.uv.active; new=bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary and all(abs(v.co.z-c['cut'])<1e-4 for v in e.verts)],sides=0)['faces']
        for fc in new: # soles
            for l in fc.loops: l[uv].uv=next(x[uv].uv for x in l.vert.link_loops if x.face not in new).copy()
        if 'plate' in c: # what is left of it around his feet
            legs=[(V(c['Leg'][s]),V(c['Foot'][s])) for s in ('Left','Right')]+[(V(c['Foot'][s])+V((0,.05,0)),V(c['Toe'][s])) for s in ('Left','Right')]
            def off(p): return p.z<c['plate'] and min(near(p,a,b) for a,b in legs)>.115 and near(p,*map(V,c['line']))>.055
            bmesh.ops.delete(bm,geom=[x for x in bm.faces if any(off(v.co) for v in x.verts)],context='FACES')
        bm.to_mesh(o.data); bm.free()
    if 'drop' in c:
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[v for v in bm.verts if c['drop'](v.co)],context='VERTS')
        if 'crumbs' in c: sweep(bm,400,c['crumbs'])
        bm.to_mesh(o.data); bm.free()
    if 'foe' in c: thin(o,c['foe'][0])
    if 'legs' in c: stilts(o,c)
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
                if -.09<deep<.1 and (q-V(c['shield'][2])*deep).length<c['shield'][1]: held='LeftForeArm'
            elif q.length<c['shield'][1] and p.x>.14 and (p.y<-.17 or p.x>.3): held='LeftForeArm'
        if 'hold' in c: held=c['hold'](p) or held
        w={names[g.group]:g.weight for g in v.groups if g.weight>.01}
        if 'near' in c and w: # forearms and hands are only what lies around their own bones; the two palms belong to one side each
            lows=[s+n for s in ('Left','Right') for n in ('ForeArm','Hand')]; s='Left' if p.x>0 else 'Right'
            d={n:near(p,*seg[s+n]) for n in ('ForeArm','Hand')}; low1=min(d.values())<c['near'] and (p.y<-.125 or abs(p.x)>.215)
            if low1:
                w={n:x for n,x in w.items() if n in (s+'Arm',s+'ForeArm',s+'Hand')}
                if p.y<-.1: w.pop(s+'Arm',None)
                if not w: w={s+min(d,key=d.get):1}
            else: w={n:x for n,x in w.items() if n not in lows} or {min((k for k in seg if k not in lows),key=lambda k:near(p,*seg[k])):1}
        if 'snug' in c and p.x>0 and not held and any(n.endswith(('ForeArm','Hand')) for n in w): # what only lies close to an arm
            far=min(near(p,*seg[s+n]) for s in ('Left','Right') for n in ('ForeArm','Hand'))
            if far>c['snug']: w={n:x for n,x in w.items() if not n.endswith(('ForeArm','Hand'))} or {min((k for k in seg if not k.endswith(('ForeArm','Hand'))),key=lambda k:near(p,*seg[k])):1}
        s='Left' if p.x>0 else 'Right'
        if 'wrist' in c and abs(p.x)>.02 and p.z>.2 and p.y<-.12 and (held==s+'Hand' or w.get(s+'ForeArm',0)+w.get(s+'Hand',0)>.5) and min(near(p,*seg[s+'ForeArm']),near(p,*seg[s+'Hand']))<c['wrist'][2]: # all around it: from the hand to the forearm little by little
            t=max(0,min(1,(c['wrist'][0]-abs(p.x))/(c['wrist'][0]-c['wrist'][1]))); held=None; w={n:x for n,x in ((s+'Hand',t),(s+'ForeArm',1-t)) if x>0}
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
        if (any(low(x) and side(x)=='L' for x in k) and any(low(x) and side(x)=='R' for x in k)) or (any(low(x) for x in k) and any(side(x)=='B' for x in k)) or (len(held)>1 and any(h and low(h) for h in held) and any(side(x)=='B' for x in k)) or ('foe' in c and any(x[0] and low(x[0]) for x in m) and any(not x[0] and not low(x[1]) or not x[0] and 'ForeArm' in x[1] and 'RightHand' in held for x in m)): bad.append(fc)
    n=len(bad); rims={e for fc in bad for e in fc.edges}; bmesh.ops.delete(bm,geom=bad,context='FACES')
    if 'fists' in c: # two hands that were one lump: what was cut apart gets a skin of its own
        uv=bm.loops.layers.uv.active; k=[e for e in rims if e.is_valid and e.is_boundary and all(v.co.y<c['fists'][0]+.12 and v.co.z>c['fists'][1]-.08 for v in e.verts)]
        new=set()
        for left in (True,False): # each hand by itself
            part=[e for e in k if (main[e.verts[0].index][1].startswith('Left'))==left]
            new|=set(x for x in bmesh.ops.triangle_fill(bm,edges=part,use_beauty=True)['geom'] if isinstance(x,bmesh.types.BMFace))
        mid=(V(c['ForeArm']['Left'])+V(c['Hand']['Left']))/2; dark=min((v for v in bm.verts if v.link_loops),key=lambda v:(v.co-mid).length).link_loops[0][uv].uv.copy() # the colour of his sleeve
        for fc in new:
            fc.smooth=True
            for l in fc.loops: l[uv].uv=dark
        bmesh.ops.recalc_face_normals(bm,faces=list(new)); print('FISTS',len(k),len(new))
    if 'crumbs' in c: sweep(bm,80,c['crumbs'])
    if 'near' in c or 'lined' in c: # cloth where an arm was stuck to it
        uv=bm.loops.layers.uv.active; dl=bm.verts.layers.deform.active
        old=[v for v in bm.verts if v.link_loops and main[v.index][1] in ('Spine','Spine01','Spine02','Hips')]
        deep,rings=c.get('lined',(.05,((.12,.17,.12),(.25,.175,.125),(.36,.18,.13),(.46,.175,.125),(.54,.15,.1),(.6,.1,.07))))
        cloth=min(old,key=lambda v:(v.co-V((.05,-.1,.2) if 'near' in c else (.13,-.11,-.1))).length).link_loops[0][uv].uv.copy(); rows=[]
        for z,rx,ry in rings:
            row=[]
            for k in range(20):
                a=k/20*math.tau; v=bm.verts.new((math.cos(a)*rx,deep+math.sin(a)*ry,z)); q=min(old,key=lambda o:(o.co-v.co).length)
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
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
        for p in o.data.polygons: p.select=all(mark.data[i].value for i in p.vertices)
        print('MARK',sum(x.value for x in mark.data),sum(p.select for p in o.data.polygons))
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
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=source(src,f'{GRAB}/{src}/{src}.glb' if src in ('tower-shield','battle-axe') else f'{MINT}/{src}.glb'))
    o=[x for x in bpy.data.objects if x.type=='MESH' and len(x.data.polygons)>100][0]
    bpy.context.view_layer.objects.active=o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.00005); bpy.ops.object.mode_set(mode='OBJECT')
    for x in list(bpy.data.objects):
        if x.type=='MESH' and x is not o: bpy.data.objects.remove(x)
    thin(o,tris)
    colour=[l.from_node.image for m in bpy.data.materials if m.use_nodes for l in m.node_tree.links if l.to_socket.name=='Base Color' and l.from_node.type=='TEX_IMAGE']
    for i in bpy.data.images:
        if i.size[0]>size: i.scale(size,size)
    for i in colour if rust else (): # patches of rust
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

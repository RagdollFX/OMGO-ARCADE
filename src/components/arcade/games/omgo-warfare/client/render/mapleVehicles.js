import * as THREE from 'three'
import { MAT } from '../../shared/maps/builder.js'

const graphite = 0x293138, rubber = 0x25282b, tread = 0x363a3a, chrome = 0xbcc5c0
const porcelain = 0xe3ddc6, darkGlass = 0x354c59, glass = 0x668a96
const paints = { [MAT.carRed]: 0xb94838, [MAT.carYellow]: 0xd29a39, [MAT.carBlue]: 0x477e93 }

// Sample a local 4 cm grid. Only exposed faces are emitted, and coplanar
// rectangles of the same colour are joined before uploading the static mesh.
function voxelHull(extent, sample) {
  const unit = .04
  const dims = extent.map(size => Math.ceil(size / unit))
  const origin = [-dims[0] * unit / 2, 0, -dims[2] * unit / 2]
  const [nx, ny, nz] = dims, stride = [1, nx, nx * ny]
  const voxels = new Uint32Array(nx * ny * nz)
  for (let z=0; z<nz; z++) for (let y=0; y<ny; y++) for (let x=0; x<nx; x++) {
    voxels[x+nx*(y+ny*z)] = sample(origin[0]+(x+.5)*unit, (y+.5)*unit, origin[2]+(z+.5)*unit)
  }
  const positions=[], normals=[], colors=[], indices=[], palette=new Map()
  for (let axis=0; axis<3; axis++) {
    const u=(axis+1)%3, v=(axis+2)%3, w=dims[u], h=dims[v]
    const mask=new Int32Array(w*h)
    for(let slice=0;slice<=dims[axis];slice++) {
      for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
        const cell=slice*stride[axis]+i*stride[u]+j*stride[v]
        const back=slice ? voxels[cell-stride[axis]] : 0
        const front=slice<dims[axis] ? voxels[cell] : 0
        mask[j*w+i]=back && !front ? back : front && !back ? -front : 0
      }
      for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
        const start=j*w+i, face=mask[start]
        if(!face) continue
        let du=1, dv=1
        while(i+du<w && mask[start+du]===face) du++
        rows: while(j+dv<h) {
          for(let k=0;k<du;k++) if(mask[start+dv*w+k]!==face) break rows
          dv++
        }
        for(let k=0;k<dv;k++) mask.fill(0,start+k*w,start+k*w+du)
        const hex=Math.abs(face)
        if (!palette.has(hex)) palette.set(hex,new THREE.Color(hex).toArray())
        const base=positions.length/3, n=[0,0,0]
        n[axis]=Math.sign(face)
        for(const [cx,cy] of [[0,0],[du,0],[du,dv],[0,dv]]) {
          const p=origin.slice()
          p[axis]+=slice*unit;p[u]+=(i+cx)*unit;p[v]+=(j+cy)*unit
          positions.push(...p); normals.push(...n); colors.push(...palette.get(hex))
        }
        if(face>0) indices.push(base,base+1,base+2,base,base+2,base+3)
        else indices.push(base,base+2,base+1,base,base+3,base+2)
      }
    }
  }
  const g=new THREE.BufferGeometry()
  for(const [k,data] of [['position',positions],['color',colors],['normal',normals]]) {
    g.setAttribute(k,new THREE.Float32BufferAttribute(data,3))
  }
  g.setIndex(indices)
  g.computeBoundingSphere()
  return g
}

function wheel(dx, y, side, width, radius) {
  const dy=y-radius, r=Math.hypot(dx,dy)/radius
  if(r>1 || side > width-.035*Math.max(0,(r-.84)/.16)) return 0
  if(side<width-.095) return rubber
  if(r>.80) return (Math.floor(Math.atan2(dy,dx)*12)&1) && r>.91 ? tread : rubber
  if(r>.74) return 0xafa99a
  if(r>.60) return rubber
  if(r<.16) return porcelain
  if(r>.51 || Math.cos(Math.atan2(dy,dx)*8)>.15) return chrome
  return graphite
}

function sedan(x,y,z,paint) {
  const s=Math.abs(z), end=Math.abs(x), wx=Math.abs(x)-1.32
  const wheelRadius=.455, arch=Math.hypot(wx,y-wheelRadius)
  if (s>.64 && arch<.52 && y<.99) return wheel(wx,y,s,1,wheelRadius)
  // The mirror stalk bridges the cabin and its enamel housing.
  if(x>-.84 && x<-.58 && s>.78 && s<1.075 && y>1.40 && y<1.57)
    return s<.92 || y<1.46 ? graphite : (x>-.65 ? chrome : paint)
  const taper=Math.max(0,end-1.72)
  const belt=1.36-.16*Math.max(0,-x-.84)-.10*Math.max(0,x-1.37)
  if (end<2.25 && y>.34 && y<=belt && s<1-.13*taper-.08*Math.max(0,.66-y)) {
    if(y<.51) return end>2.04 ? chrome : graphite
    if(end>2.13 && y<.71) return y>.61 ? chrome : graphite
    if(x<-2.14 && y>.77) {
      if(s>.55 && s<.93 && Math.hypot((s-.735)*1.04,y-1)<.169) return y<.93?0xd2a26a:0xf5e2ac
      if(s<.53 && y<1.08) return Math.floor(y/.067)%2 ? chrome : graphite
    }
    if(x>2.14 && y>.81 && y<1.09 && s>.45) return y<.90?0xcd793e:0xae322f
    if(end>2.18 && s<.30 && y>.66 && y<.81) return porcelain
    if(s>.79 && y>.75 && y<.81) return chrome
    if(s>.87 && x>-.88 && x<1.12) {
      if(Math.min(Math.abs(x+.85),Math.abs(x-.11),Math.abs(x-1.08))<.021 && y>.8) return graphite
      if((Math.abs(x+.04)<.10 || Math.abs(x-.95)<.10) && Math.abs(y-1.23)<.034) return chrome
    }
    return paint
  }
  if(y<1.30 || y>2.14) return 0
  const t=Math.max(0,(y-1.34)/.80), nose=-1.23+.78*t, tail=1.52-.63*t
  const width=.889-.155*t-.055*Math.max(0,Math.abs(x)-.67)
  if(x<nose || x>tail || s>width) return 0
  if(t>.92 || (t>.86 && s<width-.045)) return porcelain
  if(t<.085 || t>.86) return chrome
  if(Math.abs(x-.17)<.052 || x>tail-.135 || x<nose+.08) {
    if (s>width-.095) return paint
  }
  if (s>width-.06 && Math.abs(x+.79-.52*t)<.035) return chrome
  return t<.27 ? darkGlass : (Math.abs(x*.28+t-.72)<.095 ? 0x88aab4 : glass)
}

function delivery(x,y,z,paint) {
  // Front is +X on Maple Street.
  const s=Math.abs(z), wx=Math.abs(x)-2, r=.50, arch=Math.hypot(wx,y-r)
  if(s>.88 && arch<.58 && y<1.12) return wheel(wx,y,s,1.24,r)
  if(x>1.77 && x<2.08 && s>1.09 && s<1.39 && y>1.61 && y<1.91)
    return y<1.70 || s<1.23 ? graphite : x<1.86 ? chrome : paint
  if(y<.38 || x< -3 || x>3) return 0
  const top=x<1.10 ? 2.94 : x<1.40 ? 2.94-(x-1.1)*1.35
    : x<1.86 ? 2.54 : Math.max(1.47,2.54-(x-1.86)*1.56)
  const width=1.245-.12*Math.max(0,y-2.34)-.24*Math.max(0,Math.abs(x)-2.7)
  if(s>width || y>top-.10*Math.max(0,(s-1)/.24)) return 0
  if(y<.59) return graphite
  if(Math.abs(x)>2.86 && y<.77) return chrome
  if(x>2.84) {
    if(s>.70 && y>.94 && y<1.27) return s>1.03 ? 0xe69746 : 0xf3deb0
    if(s<.68 && y>.85 && y<1.22) return Math.floor(y/.075)%2 ? chrome : graphite
  }
  if(x< -2.91) {
    if(s>1 && y>.80 && y<1.41) return y>1.21 ? 0xcc8a42 : 0xac3932
    if(s<.031 && y>.79) return graphite
    if(s>.72 && s<.77 && (Math.abs(y-1.04)<.08 || Math.abs(y-2.30)<.08)) return chrome
  }
  if(x>1.02 && y>1.51 && y<2.47 && x<2.55) {
    if(s<width-.09 && x>1.88 || s>width-.09 && x>1.16 && x<2.35-(y-1.6)*.42)
      return y<1.75?darkGlass:glass
  }
  if(y>top-.09 && x<1.12) return porcelain
  if(s>width-.08) {
    if(x<1 && y>1.61 && y<2.43) {
      if(x> -2.28 && x<-1.54 && y<2.08+.28*Math.cos((x+1.91)*4)) return 0xa45f3a
      if(x> -1.40 && x<.35 && (Math.abs(y-2.12)<.049 || Math.abs(y-1.95)<.035 && x<-.07)) return 0x417067
      return porcelain
    }
    if(y>.86 && y<.96) return graphite
    if(Math.abs(x-.96)<.028 && y>.95 || Math.abs(x+.82)<.026 && y>1 && y<2.67) return graphite
    if(Math.abs(x-1.25)<.14 && Math.abs(y-1.39)<.047) return chrome
  }
  return paint
}

export function createMapleVehicles(group) {
  const cache=new Map()
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.10})
  return {
    add(item) {
      const key=item.kind+item.paint
      if(!cache.has(key)){
        const van=item.kind==='van', paint=paints[item.paint] ?? paints[MAT.carBlue]
        const shape=van?delivery:sedan
        cache.set(key,voxelHull(van?[6.08,3.04,2.88]:[4.56,2.20,2.24],(x,y,z)=>shape(x,y,z,paint)))
      }
      const mesh=new THREE.Mesh(cache.get(key),material)
      mesh.name=item.kind
      mesh.rotation.y=item.rotation
      mesh.position.set(item.x,item.y,item.z)
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
    },
    dispose() {
      for(const geometry of cache.values()) geometry.dispose()
      material.dispose()
    },
  }
}

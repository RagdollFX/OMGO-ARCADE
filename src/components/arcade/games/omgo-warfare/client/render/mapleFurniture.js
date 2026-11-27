import { MAT } from '../../shared/maps/builder.js'

const metal=0x425b56, edge=0x6b8176, brass=0xbfa574, white=0xe6deca
const woods=[0xae8056,0xbe9164,0xa8764d,0xb8895c]

// Parallel voxel strips make a round silhouette with a controllable step size.
function disc(b,x,y,z,r,h,c,step=.08) {
  const n=Math.max(3,Math.ceil(2*r/step)), dz=2*r/n
  for(let k=0;k<n;k++) {
    const offset=(k+.5)*dz-r
    const half=Math.max(dz/2,Math.round(Math.sqrt(r*r-offset*offset)/dz)*dz)
    b(x,y,z+offset,half*2,h,dz,c)
  }
}

export const mapleFurniture={
  parkBench(b,w) {
    for(const s of [-1,1]) {
      const x=s*(w/2-.28)
      for(const z of [-.24,.25]) {
        b(x,.05,z,.16,.09,.21,metal)
        b(x,.32,z,.09,.53,.10,metal,0,0,z*.37)
      }
      b(x,.58,0,.13,.11,.72,metal)
      b(x,.88,.27,.085,.70,.095,metal,0,0,.13)
      b(x,.72,-.19,.064,.28,.063,edge)
      b(x,.84,-.005,.09,.067,.49,metal,0,0,.05)
    }
    for(let j=0;j<5;j++) {
      const z=-.32+j*.141, y=.642+Math.abs(j-2)*.009
      b(0,y,z,w,.079,.12,woods[j%4])
      for(const s of [-1,1]) b(s*(w/2-.28),y+.042,z,.03,.009,.03,brass)
    }
    for(let j=0;j<3;j++) {
      const y=.83+j*.16,z=.277+j*.024
      b(0,y,z,w,.133,.076,woods[(j+1)%4],0,0,.13)
      b(0,y+.059,z-.043,w-.035,.012,.012,0xc49669)
      for(const s of [-1,1]) b(s*(w/2-.28),y,z-.042,.032,.032,.013,brass)
    }
  },
  picketFence(b,w) {
    for(const y of [.34,.78]) b(w/2,y,.14,w,.10,.10,0xb7a78b)
    for(let i=0;i<w;i+=.25) {
      const post=i%2===0, x=i+.11
      const h=post?1.15:.91, width=post?.19:.147
      b(x,h/2,.31,width,h,post?.17:.081,post?0xe1d8c4:0xece5d4)
      for(let k=0;k<3;k++) b(x,h+.019+k*.035,.31,width*(1-k*.27),.038,post?.18:.08,white)
      if(post) b(x,h-.06,.31,.22,.064,.20,white)
      for(const y of [.34,.78]) b(x,y,.357,.023,.023,.018,0x9b9b86)
    }
  },
  letterbox(b,w,d,paint) {
    const color=paint===MAT.carRed?0xad4b41:paint===MAT.carBlue?0x507892:metal
    b(0,.57,0,.14,1.14,.16,woods[2])
    b(0,1.06,.10,.36,.094,.56,woods[0])
    b(0,.90,.14,.08,.36,.09,woods[1],0,0,.65)
    b(0,1.26,0,.57,.31,.80,color)
    for(let i=0;i<5;i++) b(0,1.434+i*.055,0,.56*Math.sqrt(1-((i+.5)/5)**2),.058,.80,color)
    b(0,1.21,.411,.49,.15,.029,edge)
    b(0,1.42,.426,.19,.036,.038,brass)
    b(.295,1.46,.06,.035,.36,.043,0xc4553b)
    b(.295,1.62,.13,.04,.10,.17,0xc4553b)
  },
  lantern(b) {
    for(const [y,r,h,c] of [[.08,.33,.16,metal],[.24,.24,.16,edge],[.45,.17,.28,metal],[.69,.13,.2,metal],[2.51,.082,3.53,metal],[3.94,.114,.09,brass],[4.19,.11,.34,metal]])
      disc(b,0,y,0,r,h,c,.065)
    b(.50,4.34,0,1.1,.09,.10,metal)
    for(let k=0;k<6;k++) b(.08+k*.11,3.93+k*.065,0,.15,.084,.075,edge)
    b(.96,4.23,0,.07,.22,.07,metal)
    b(.96,4.07,0,.70,.086,.48,metal)
    b(.96,3.94,0,.57,.19,.35,0xf0d8a6)
    for(const x of [.69,.96,1.23]) b(x,3.94,0,.037,.21,.38,metal)
    b(.96,3.83,0,.62,.045,.39,edge)
  },
  hydrant(b) {
    for(const [y,r,h,c] of [[.07,.32,.14,metal],[.16,.26,.08,0x983b31],[.52,.197,.67,0xc0523b],[.84,.23,.12,0x9e4032],[.95,.25,.08,brass],[1.04,.21,.11,0xbe5339],[1.12,.145,.07,0xb94b36],[1.19,.068,.09,brass]])
      disc(b,0,y,0,r,h,c,.048)
    for(const s of [-1,1]) {
      b(s*.24,.63,0,.17,.20,.22,0x983d31)
      b(s*.34,.63,0,.085,.24,.24,brass)
      b(s*.397,.63,0,.053,.12,.12,metal)
    }
  },
  wheelieBin(b) {
    for(let k=0;k<5;k++) b(0,.16+k*.16,0,.71+k*.031,.164,.68+k*.032,0x4d675b)
    b(0,.92,0,.91,.095,.89,metal)
    b(0,.988,.03,.70,.05,.63,0x698173)
    for(const x of [-.32,.32]) {
      b(x,.12,.32,.16,.24,.22,0x313736)
      b(x,.47,-.365,.047,.55,.037,0x617d69)
    }
    b(0,.85,.43,.47,.042,.09,metal)
  },
  gardenTable(b) {
    for(let k=0;k<9;k++) b(0,.945,-.64+k*.16,2.42,.10,.143,woods[k%4])
    for(const x of [-.93,.93]) {
      for(const z of [-.51,.51]) b(x,.46,z,.095,.92,.095,metal,0,0,z*.18)
      b(x,.85,0,.13,.12,1.38,metal)
    }
    b(0,1.51,0,.078,3.02,.078,woods[2])
    const step=.10
    for(let i=-12;i<=12;i++) for(let j=-12;j<=12;j++) {
      const a=Math.abs(i),c=Math.abs(j), radius=Math.max(a,c)+(Math.min(a,c)*.43)
      if(radius>13) continue
      const alt=Math.floor((Math.atan2(j,i)+Math.PI)*4/Math.PI)%2
      const seam=a===c || !a || !c
      b(i*step,3.07-Math.floor(radius/2)*.072,j*step,step,
        radius>12?.13:.078,step,seam?0xd7ba86:alt?0xebd9b1:0x568c80)
    }
    disc(b,0,3.15,0,.11,.07,brass,.04)
  },
  basin(b) {
    const stone=[0xb7a790,0xcbbca3,0xa79985,0xd3c6ad]
    disc(b,0,.15,0,1.22,.30,stone[2])
    disc(b,0,.32,0,1.15,.07,0x74aaa7)
    // Individual coping stones follow a stepped circular rim.
    for(let k=0;k<36;k++) {
      const a=k*Math.PI/18
      b(Math.cos(a)*1.16,.392,Math.sin(a)*1.16,.227,.18,.184,stone[k%4],0,-a)
    }
    for(const [y,r,h,c] of [[.41,.42,.18,stone[1]],[.55,.30,.13,stone[2]],[.82,.20,.45,stone[0]],[1.07,.26,.11,stone[1]],[1.17,.37,.12,stone[2]],[1.28,.53,.10,stone[0]],[1.38,.69,.11,stone[1]],[1.46,.67,.06,0x83bab2],[1.57,.16,.20,stone[2]],[1.69,.09,.09,brass]])
      disc(b,0,y,0,r,h,c,.065)
  },
}

const cream=0xeee4ce, shadow=0xb6aa93, timber=0x805d47, slate=0x536b68
const brick=[0xb17e63,0x995f4b,0xc18a6b,0xa57157], stone=[0xaa9980,0xc5b399,0xb5a68d]

// Bricks can turn a corner without stretching the bond pattern around it.
function masonry(b, x,y,z, width, height, depth, palette) {
  const rows=Math.ceil(height/.145), h=height/rows
  b(x,y+height/2,z,width,height,depth,0x9b9181)
  for(let row=0;row<rows;row++) for(const side of [-1,1]) {
    for(const alongX of [true,false]){
      const length=alongX?width:depth,span=.37
      for(let start=-length/2-(row%2)*span/2, i=0;start<length/2;start+=span,i++){
        const a=Math.max(-length/2,start),end=Math.min(length/2,start+span)
        if(end-a<.032) continue
        const mid=(a+end)/2,c=palette[(i+row*3+(side+1))%palette.length]
        b(x+(alongX?mid:side*(width/2+.012)),y+(row+.5)*h,z+(alongX?side*(depth/2+.012):mid),
          alongX?end-a-.014:.029,h-.013,alongX?.029:end-a-.014,c)
      }
    }
  }
}

export const mapleArchitecture={
  veranda(b) {
    // Street-facing gable with a clear central passage to the front door.
    for(const x of [-1.74,1.74]) {
      masonry(b,x,0,1.73,.48,.78,.47,stone)
      b(x,.83,1.73,.55,.095,.55,cream)
      b(x,1.64,1.73,.23,1.57,.23,cream)
      for(const y of [.96,2.31,2.43]) b(x,y,1.73,.31,.07,.31,shadow)
      for(let k=0;k<5;k++) b(x-Math.sign(x)*(.095+k*.083),2.23+k*.069,1.73,.12,.09,.15,cream)
    }
    b(0,2.50,1.73,4.20,.19,.24,cream)
    b(0,2.42,1.74,4.25,.045,.28,shadow)
    for(let k=-16;k<=16;k++) {
      const x=k*.13, h=3.32-Math.abs(k)*.043
      b(x,h,1.01,.131,.102,2.26,0x8b5144)
      b(x,h-.056,2.115,.131,.105,.09,cream)
      if(k%3===0) b(x,h-.10,1.1,.084,.085,2.17,timber)
      if(Math.abs(k)<16 && k%4===0) {
        const length=h-2.60
        b(x,2.59+length/2,2.04,.075,length,.076,cream)
      }
    }
    b(0,3.36,1.01,.18,.10,2.35,0xa66a51)
    for(const x of [-1.07,1.07]) {
      b(x,1.08,.044,.105,2.16,.13,cream)
      b(x,1.05,.119,.041,2.10,.046,shadow)
    }
    b(0,2.24,.06,2.32,.16,.16,cream)
  },
  windowCase(b,w,h) {
    for(const s of [-1,1]) {
      b(s*(w/2+.057),h/2,.035,.12,h+.12,.105,cream)
      b(s*(w/2+.120),h/2,.096,.032,h+.12,.044,shadow)
    }
    b(0,h+.083,.065,w+.32,.145,.18,cream)
    b(0,h+.176,.11,w+.44,.055,.26,shadow)
    b(0,-.051,.095,w+.38,.10,.24,cream)
  },
  eaves(b,w) {
    b(0,0,0,w,.17,.19,shadow)
    b(0,.021,.083,w,.084,.078,cream)
    for(let x=-w/2+.22;x<w/2;x+=.43) {
      b(x,-.135,-.026,.082,.18,.20,timber)
      b(x,-.207,-.068,.064,.076,.14,shadow)
    }
  },
  chimney(b) {
    masonry(b,0,0,0,1,2.35,1,brick)
    for(const [y,w,c] of [[2.30,1.13,brick[1]],[2.40,1.23,brick[0]],[2.49,1.30,stone[0]]]) b(0,y,0,w,.11,w,c)
    for(const x of [-.29,.28]) {
      b(x,2.61,0,.36,.24,.43,brick[1])
      b(x,2.737,0,.26,.022,.31,0x463e39)
    }
  },
  gable(b) {
    // End wall, fascia and attic louvres below the stepped roof edge.
    for(let i=-21;i<=21;i++) {
      const h=2.66-Math.abs(i)*.12
      b(i*.25,h/2,0,.252,h,.09,i%4===0?0xbfae98:0xd7c7ac)
      b(i*.25,h+.043,.035,.257,.099,.19,cream)
    }
    b(0,1.29,.08,1.19,.80,.09,cream)
    b(0,1.29,.135,1.02,.67,.04,slate)
    for(let i=0;i<6;i++) b(0,1.02+i*.104,.164,.95,.043,.053,shadow)
  },
  bungalowEntry(b) {
    b(0,2.31,.33,2.70,.12,.74,slate)
    for(let k=0;k<7;k++) {
      const z=.10+k*.125, y=2.58-k*.047
      for(let j=0;j<11;j++) b((j-5)*.24,y,z,.242,k===6?.17:.063,.127,j%3?0xe7d7b5:0x729189)
    }
    for(const x of [-1.04,1.04]){
      for(let k=0;k<5;k++) b(x,2.00+k*.065,.10+k*.092,.07,.095,.13,slate)
      b(x,1.11,.055,.105,2.21,.12,cream)
    }
    b(0,2.23,.055,2.21,.12,.15,cream)
  },
  column(b,w,h) {
    masonry(b,0,0,0,w,.49,w,stone)
    b(0,(h+.49)/2,0,w*.68,h-.49,w*.68,cream)
    for(const y of [.52,h-.13]) b(0,y,0,w+.038,.075,w+.038,shadow)
  },
  roofVent(b) {
    b(0,.045,0,.84,.09,.74,slate)
    b(0,.19,0,.52,.23,.44,0x596163)
    for(let i=0;i<4;i++) b(0,.13+i*.057,0,.58,.025,.50,0xabb1a5)
    b(0,.34,0,.68,.075,.56,slate)
  },
  heatPump(b) {
    b(0,.52,0,.99,.96,1.45,0xb6b9ac)
    b(0,.09,0,1,.12,1.5,slate)
    b(0,1.00,0,1.02,.07,1.52,0xd2d0bf)
    for(const side of [-1,1]) {
      b(side*.50,.56,0,.025,.74,1.21,0x404951)
      for(let i=0;i<15;i++) b(side*.527,.56,-.56+i*.08,.045,.67,.026,0xa2a99f)
      for(let i=0;i<4;i++) b(side*.55,.27+i*.18,0,.018,.020,1.16,slate)
    }
  },
  floorboards(b,w,d) {
    const n=Math.ceil(d/.20), dz=d/n
    for(let i=0;i<n;i++){
      let x=-w/2, j=0
      while(x<w/2-.005){
        const length=Math.min(j===0?1.22+(i%3)*.65:2.82,w/2-x)
        b(x+length/2,.008,-d/2+(i+.5)*dz,length-.009,.015,dz-.009,[0xa47751,0xb08560,0xae805b,0x9f7451][(i+j*3)%4])
        x+=length;j++
      }
    }
  },
  stair(b) {
    // Thin tread caps follow the physical ramp to its landing.
    for(let k=0;k<21;k++){
      const z=3.5-(k+.5)/3
      b(0,(k+1)/6,z,1.97,.055,.334,0xad825e)
      b(0,(k+1)/6-.05,z+.148,1.98,.10,.043,0x8e6448)
    }
  },
}

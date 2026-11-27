// Pixel originals. Rebuild in this directory with pxl build farm-ui.px.js --out . --no-preview.
pal({
  k: '#342e29', b: '#614434', w: '#9a6747', t: '#c28b59', h: '#e2b780',
  p: '#f8e9c6', W: '#fff4dc', s: '#356653', g: '#63935c', G: '#94ba69',
  l: '#c3d780', y: '#e5ac45', Y: '#ffdf85', r: '#b45242', R: '#e18760',
  a: '#99b9b8', A: '#d4e4d7', d: '#526669', n: '#243e37',
})

// Nine-slice surfaces. The fasteners stay square as windows and controls grow.
sprite('frame', { w: 20, h: 20 },
  rect(0, 0, 20, 20, 'k'), rect(1, 1, 18, 18, 'b'), rect(1, 1, 17, 17, 't'),
  box(2, 2, 16, 16, 'w'), box(3, 3, 14, 14, 'b'), box(4, 4, 12, 12, 'h'),
  ...[[2, 2], [16, 2], [2, 16], [16, 16]].flatMap(([x, y]) =>
    [rect(x, y, 2, 2, 'b'), px(x, y, 'Y')]))

for (const [name, face, lit, side] of [
  ['button', 'h', 'p', 'w'], ['button-leaf', 's', 'g', 'n'], ['button-honey', 'y', 'Y', 't'],
]) {
  sprite(name, { w: 12, h: 12 }, rect(0, 0, 12, 12, 'k'), rect(1, 1, 10, 10, side),
    rect(1, 1, 9, 8, lit), rect(2, 2, 8, 7, face), hline(2, 9, 8, side))
}

const icons = {
  inventory: [
    '.....bbbb.....','....bhhhhbb...','....bb..bbb...','..bbbbbbbbbb..',
    '.bhhhhhhhhbtb.','.bttttttttbwb.','.bttttttttbwb.','.bwwwwwwwwbwb.',
    '.bwwbYYbwwbwb.','.btthyyhttbwb.','.bttbbbbttbwb.','.bttttttttbwb.',
    '.bwwwwwwwwbbb.','..bbbbbbbbbb..',
  ],
  shop: [
    '...bbbbbbbb...','..bWWRRWWRRb..','..bWWRRWWRRb..','.bWWRRWWRRRRb.',
    '.bpprrpprrRb.','.bbbrrbbrrbbb.',
    '..bhb....bwb..','..bhb....bwb..','..bhb.GG.bwb..','..bhbYyyRbwb..',
    '.bhhhhhhhhhhb.','.bttwttwttwwb.','.bttwttwttwwb.','.bbbbbbbbbbbb.',
  ],
  build: [
    '.......ddd....','......dAAdd...','.....dAAaadd..','.....dAaaaddd.',
    '......daaaadd.','.....bbddaadd.','....bhwbddadd.','...bhwb..ddd..',
    '..bhwb........','.bhwb.........','.bwwb.........','..bb..........',
  ],
  goals: [
    '....bbbbbb....','..bbbyYYybbb..','..bhbyyyybhb..','..bhpbbbbpwb..',
    '..bhppppppwb..','..bhpsppppwb..','..bhppspgpwb..','..bhppsgppwb..',
    '..bhppppppwb..','..bhpttttpwb..','..bhppppppwb..','..bhhhhhhhwb..',
    '..bbbbbbbbbb..',
  ],
  animals: [
    '........rr....','.......rRRr...','.......pWWp...','..p...pWWkpY..',
    '.pWp.pWWWpp...','.pWWpWWWWWp...','..pWWWWWWWp...','..pppAAWWp....',
    '...pppppp.....','....y..y......','...yy..yy.....',
  ],
  pause: ['..bbbb..bbbb..','..bYYb..bYYb..','..bYyb..bYyb..','..bYyb..bYyb..',
    '..bYyb..bYyb..','..bYyb..bYyb..','..byyb..byyb..','..bbbb..bbbb..'],
  coin: ['....bbbb....','..bbYYYYbb..','.bYyyyyyywb.','.bYyYYbyywb.',
    '.bYyyYbyywb.','.bYyyYbyywb.','.bYyYYYyywb.','.bYyyyyyywb.','..bbwwwwwbb..','....bbbb....'],
  sunny: ['......y.......','...y......y...','.....yyyy.....','....yYYYYy....',
    '...yYYYYYyy...','.y.yYYYYyyy.y.','...yyyyyyyy...','....yyyyyy....',
    '.....yyyy.....','..y.......y...','......y.......'],
  night: ['......YY......','....YYY.......','...YYY........','..YYYY.....Y..',
    '..YYYY........','..YYYYY.......','..yYYYYYY.....','...yYYYYYYYY..',
    '....yyYYYYY...','......yyyy....'],
  cloudy: ['.....YYYY.....','....YYYYYy....','...YYYYYyyy...','....yyAAAyy...',
    '.....AWWWA....','...AAWWWWWA...','..AWWWWWWWWA..','.AWWWWWWWWWWA.',
    '.AAAAAAAAAAAA.','..aaaaaaaaaa..'],
  rain: ['.....aaaa.....','....aAAAaa....','...aAAAAAaa...','..aAAAAAAAaa..',
    '.aAAAAAAAAAaa.','.aaaaaaaaaaaa.','..dddddddddd..','...a...a...a..',
    '..aa..aa..aa..','..a...a...a...'],
}
for (const [name, rows] of Object.entries(icons)) {
  const width = Math.max(...rows.map(row => row.length))
  sprite(name, { w: 16, h: 16 },
    grid(Math.floor((16 - width) / 2), Math.floor((16 - rows.length) / 2),
      rows.map(row => row.padEnd(width, '.')).join('\n')))
}

// A panorama of the homestead, drawn back to front. Keep sky on the left for the wordmark.
const field = (x, y, width, depth) => [
  poly([x,y, x+width,y-width/2, x+width+depth,y-width/2+depth/2, x+depth,y+depth/2], 'w'),
  ...Array.from({ length: depth / 4 }, (_, i) =>
    line(x+i*4+1, y+i*2, x+width+i*4, y-width/2+i*2, 'Y', 2)),
]
const pine = (x, y, size) => [
  rect(x-1, y-5, 3, 6, 'b'),
  ...[0, 3, 6].flatMap((lift, i) => {
    const half = size - i
    const base = y - 3 - lift
    return [poly([x-half,base-1,x,base-half*2,x+half,base-1,x,base+2], 's'),
      poly([x-half,base-1,x,base-half*2,x,base+1], 'g')]
  }),
]
scene('homestead', { w: 256, h: 66, bg: '#b6d6cd' },
  rect(0, 26, 256, 12, '#c8dfc8'), rect(0, 38, 256, 28, '#dfdfad'),
  rect(145, 7, 11, 11, 'Y'), rect(147, 5, 7, 15, 'Y'), rect(143, 9, 15, 7, 'Y'),
  ...[[8,10,20],[88,6,14],[125,21,10],[236,7,15]].flatMap(([x,y,w]) =>
    [rect(x,y,w,2,'A'), rect(x+4,y-2,w-8,2,'A')]),
  poly([0,52,24,44,54,48,85,35,118,44,151,27,184,39,219,20,256,33,256,66,0,66], '#90b6a0'),
  poly([0,58,43,50,68,54,101,44,136,51,167,36,193,46,231,30,256,39,256,66,0,66], '#719a81'),
  poly([0,62,48,54,86,58,124,48,156,51,202,31,256,47,256,66,0,66], 'G'),
  poly([131,66,162,52,179,52,153,66], 'h'),
  ...pine(242,38,6), ...pine(250,43,7), ...pine(149,49,5),
  ...field(197,56,26,16), ...field(221,63,24,16),
  // Barn: sunlit gable, shaded long wall, tiled roof and a cross-braced door.
  poly([159,35,170,20,183,37,183,51,170,57,159,50], 'r'),
  poly([159,35,170,25,181,37,181,50,170,55,159,49], 'R'),
  poly([181,36,204,25,204,40,181,52], 'r'),
  ...[185,190,195,200].map(x => line(x,37-(x-181)/2,x,49-(x-181)/2,'R')),
  poly([156,37,169,17,193,6,207,24,182,37,169,23,159,39], 'b'),
  poly([168,17,193,5,207,23,182,35], 'r'),
  poly([168,16,193,4,196,8,171,20], 'R'),
  line(175,25,198,14,'R'), line(180,31,203,20,'R'),
  poly([157,36,169,18,183,35,181,38,169,24,159,39], 'p'),
  poly([164,39,174,43,174,53,164,49], 'b'),
  line(165,41,173,51,'h'), line(173,44,165,48,'h'),
  rect(168,31,4,4,'b'), rect(169,31,2,2,'Y'),
  ...[187,196].flatMap((x,i) => [rect(x,33-i*4,4,5,'p'),rect(x+1,34-i*4,2,3,'d')]),
  ...pine(232,54,8), ...pine(252,62,10), ...pine(116,62,6),
  ...[91,98,105,112].flatMap((x,i) => [rect(x,59-i*2,2,6,'b'),rect(x,58-i*2,2,2,'h')]),
  line(91,62,113,55,'t'), line(91,60,113,53,'h'))

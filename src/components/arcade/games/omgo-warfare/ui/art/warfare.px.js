// Native-resolution UI artwork. Render with pxl build warfare.px.js --out . --no-preview
pal({
  k: '#101722', n: '#1d2939', b: '#314155', s: '#506680', u: '#849ab0',
  l: '#b7ccd3', w: '#fff4d9', a: '#ffc65c', o: '#dc8a39', r: '#8c4f31',
  t: '#91664b', g: '#768758', G: '#465944', q: '#67acb4', Q: '#37677b',
})

// The source corners are four pixels wide. The centre stays transparent so
// selection, hover, and disabled colours can be set on the actual control.
function frame(name, top, side, bottom, rivets) {
  sprite(name, { w: 12, h: 12 }, box(0, 0, 12, 12, 'k'),
    rect(1, 1, 10, 2, top), rect(1, 3, 1, 7, side),
    rect(10, 2, 1, 8, bottom), rect(1, 9, 9, 2, bottom),
    ...(rivets ? [px(2, 2, 'w'), px(9, 2, 'w'), px(2, 9, 's'), px(9, 9, 's')] : []))
}
frame('key-steel', 'u', 's', 'n', false)
frame('key-amber', 'w', 'a', 'r', false)
frame('window', 's', 'b', 'n', true)

sprite('helmet', { outline: 'k' }, `
  ......ssssss....
  ....suuuussbbb..
  ...suusssssbbbb.
  ..suussssssbbbnb
  .ssussbbbbbnnnnb
  sssssssnnnnnnnnb
  ..nwaaaaaoorrnsb
  ..naaoonnoorrnsb
  ..nooonbbnnnnnnb
  ...nnsssssbbnsbb
  ....bssbbbnnsbb.
  .....bbbbnnnnb..
  ......nnnnnn....`)
sprite('squad', { w: 28, h: 20 }, stamp('helmet', 10, 0, { swap: { s: 'g', u: 'l', b: 'G' } }),
  stamp('helmet', 0, 5))

sprite('pack', { outline: 'k' }, `
  .....lllll.....
  ....uu...us....
  ...ggggggggG...
  ..gllggggggGG..
  ..gggggggggGG..
  ..GGGGGGGGGGG..
  .sGgaaggggaGGs.
  .sGgooggggoGGs.
  .uGggGGGGGgGGs.
  .uGglllllugGGs.
  .sGggggggggGGs.
  ..GGggggggGGG..
  ...GGGGGGGGG...`)

sprite('case', { outline: 'k' }, `
  ......uuuuuuu......
  ....uullllllluu....
  ..uulssuuulllssuu..
  uulssuuulllssuussbb
  sssssssssssssssbbbb
  sssssssssssssssbbbb
  nnnnnaaaannnnnnnnnb
  ssssbawwasbssssbbnb
  sussbaooasbssusbbnb
  subbbssssbbbbsbbbnb
  subssssssssbbsbbbnb
  sssssssssssssssbbnb
  bbbbbbbbbbbbbbbnnnb`)
sprite('case-neon', { base: 'case', swap: { s: '#863f92', b: '#562a67', u: '#cb75ce', l: '#fca9eb' } })
sprite('case-prestige', { base: 'case', swap: { s: 'o', b: 'r', u: 'a', l: 'w' } })

sprite('settings', { outline: 'k' }, `
  ..uuu..........
  .uuluu....u....
  uuulss...uu....
  uussbs..uus....
  usssbbuulss....
  .usssuulssb....
  ..bsssussb.....
  ......ssuuss...
  .......ssuuss..
  ........ssuuss.
  .........ssoaas
  ..........saoos
  ...........sss.`)
sprite('credit', { outline: 'k' }, `
  ..aaaaaa..
  .awwwwaao.
  awaoooaaor
  awaoaaoaor
  awaoaaoaor
  awaoooaaor
  .aaaaaaorr
  ..ooooorr.`)
sprite('health', { outline: 'k' }, `
  ....lll....
  ....www....
  ....www....
  .lllwwwlll.
  .wwwwwwwww.
  .llwwwwwll.
  ....www....
  ....lll....`)

// Hand-cut condensed lettering, with a lit upper edge and a stepped extrusion.
const glyphs = {
  W: ['1100011','1100011','1100011','1101011','1101011','1111111','1111111','0110110','0110110'],
  A: ['011110','111111','110011','110011','111111','111111','110011','110011','110011'],
  R: ['111110','111111','110011','110011','111110','111100','111110','110111','110011'],
  F: ['111111','111111','110000','110000','111110','111110','110000','110000','110000'],
  E: ['111111','111111','110000','110000','111110','111110','110000','111111','111111'],
}
sprite('warfare', { w: 101, h: 23, outline: 'k', crop: true }, (c) => {
  const pixels = []
  let left = 0
  for (const letter of 'WARFARE') {
    const rows = glyphs[letter]
    rows.forEach((row, y) => Array.from(row).forEach((bit, x) => {
      if (bit === '1') pixels.push([left + x * 2, y * 2, rows[y - 1]?.[x] !== '1'])
    }))
    left += (rows[0].length + 1) * 2
  }
  for (let depth = 4; depth > 0; depth--) {
    for (const [x, y] of pixels) c.rect(x + Math.ceil(depth / 2), y + depth, 2, 2, depth > 2 ? 'b' : 'u')
  }
  for (const [x, y, upper] of pixels) {
    c.rect(x, y, 2, 2, y < 10 ? '#fff3d9' : '#e2d6ba')
    if (upper) c.rect(x, y, 2, 1, '#fffdf4')
  }
})

// Three faces share the same 2:1 projection so adjoining blocks line up.
function block(x, y, wide, deep, high, top, left, right) {
  const dx = wide / 2
  const dy = deep / 2
  return [
    poly([x, y, x+wide, y+dx, x+wide-deep, y+dx+dy, x-deep, y+dy], top),
    poly([x-deep, y+dy, x+wide-deep, y+dx+dy, x+wide-deep, y+dx+dy+high, x-deep, y+dy+high], left),
    poly([x+wide-deep, y+dx+dy, x+wide, y+dx, x+wide, y+dx+high, x+wide-deep, y+dx+dy+high], right),
  ]
}
const plinth = (top) => block(34, 13, 30, 30, 4, top, 'b', 'n')
sprite('outpost', { w: 68, h: 48 }, ...plinth('g'),
  ...block(29, 12, 14, 12, 8, 'l', 'u', 's'), ...block(28, 10, 16, 12, 2, 'g', 'G', 'b'),
  line(20, 21, 25, 23, 'b'), line(27, 24, 30, 25, 'b'),
  ...block(47, 8, 6, 6, 14, 'u', 's', 'b'), ...block(47, 5, 10, 9, 4, 'g', 'G', 'b'),
  line(40, 12, 46, 15, 'n'), line(48, 15, 54, 12, 'n'),
  ...block(19, 24, 12, 5, 5, 'o', 'r', 't'), ...block(31, 29, 10, 5, 5, 's', 'b', 'n'))
sprite('foundry', { w: 68, h: 48 }, ...plinth('s'),
  ...block(32, 13, 20, 12, 8, 'u', 't', 'r'),
  line(22, 22, 36, 29, 'Q', 2), line(27, 23, 27, 25, 't'), line(32, 26, 32, 28, 't'),
  ...block(33, 3, 4, 4, 13, 'u', 't', 'r'), ...block(33, 5, 4, 4, 2, 'l', 'l', 's'),
  ...block(43, 5, 4, 4, 13, 'u', 't', 'r'), ...block(43, 7, 4, 4, 2, 'l', 'l', 's'),
  ...block(18, 24, 15, 5, 5, 'q', 'Q', 'b'), ...block(34, 29, 13, 6, 5, 'o', 'r', 't'))
sprite('maple', { w: 68, h: 48 }, ...plinth('g'),
  ...block(42, 20, 6, 29, 1, 'u', 's', 'b'),
  ...block(29, 14, 13, 10, 7, 'w', 'l', 'u'), ...block(29, 12, 15, 12, 3, 'o', 'r', 't'),
  line(21, 23, 23, 24, 'Q', 2), line(28, 26, 28, 29, 'b', 2),
  ...block(47, 18, 3, 3, 10, 't', 'r', 'n'), ...block(47, 10, 9, 9, 6, 'a', 'o', 'r'),
  ...block(18, 25, 3, 3, 6, 't', 'r', 'n'), ...block(18, 19, 7, 7, 6, 'o', 'r', 't'))

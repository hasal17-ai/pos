import type { ReactNode } from 'react'
import type { Unit } from '../lib/money'
import { useLocalPhoto } from '../lib/photo'

/* Drawings for the sample products, and a plain one for products without a photo. */
const S = ({ w, children }: { w: number; children: ReactNode }) => <svg viewBox={`0 0 ${w} 82`} aria-hidden="true">{children}</svg>
const paper = '#fffbf3'

const sack = (bag: string, fill: string) => (
  <S w={90}>
    <path d="M14 80Q4 50 18 24Q45 12 72 24Q86 50 76 80Z" fill={bag} />
    <path d="M62 21Q72 52 64 80H76Q86 50 72 24Z" opacity=".13" />
    <path d="M18 24Q45 38 72 24Q45 12 18 24Z" fill={fill} />
    <path d="M26 24q4-5 8 0q4-6 8 0q5-6 9 0q4-5 8 0" fill="none" stroke="#000" strokeOpacity=".18" strokeWidth="2" />
    <path d="M28 50h30v16H28z" fill={paper} opacity=".9" />
  </S>
)
const box = (body: string, mark: string) => (
  <S w={70}>
    <path d="M8 8h42v72H8z" fill={body} /><path d="M50 8l12 6v62l-12 4z" fill={body} /><path d="M50 8l12 6v62l-12 4z" opacity=".25" />
    <circle cx="29" cy="34" r="14" fill={mark} /><path d="M15 58h28v5H15zM19 67h20v4H19z" fill={paper} />
  </S>
)
const packet = (body: string, mark: string) => (
  <S w={76}>
    <path d="M8 12h60l-3 6v56l3 6H8l3-6V18z" fill={body} /><path d="M56 12h12l-3 6v56l3 6H56z" opacity=".15" />
    <path d="M8 12h60l-3 6H11zM11 74h54l3 6H8z" fill="#fff" opacity=".3" />
    <path d="M18 30h38v20H18z" fill={paper} /><path d="M24 37h26v6H24zM18 56h24v5H18z" fill={mark} />
  </S>
)
const pile = (a: string, b: string, kind: 'round' | 'long') => (
  <S w={104}>
    {[[28, 62], [56, 64], [80, 62], [42, 44], [66, 44]].map(([x, y], i) => (
      <g key={i}>
        <ellipse cx={x} cy={y} rx={kind === 'round' ? 16 : 18} ry={kind === 'round' ? 16 : 14} fill={i % 2 ? a : b} />
        {kind === 'round'
          ? <path d={`M${x} ${y! - 21}q-3 5-2 7h5q0-4-3-7zM${x! - 6} ${y! - 12}q-6 12 0 25M${x! + 6} ${y! - 12}q6 12 0 25`} fill="none" stroke="#000" strokeOpacity=".22" strokeWidth="2" />
          : <path d={`M${x! - 7} ${y! - 3}h3M${x! + 5} ${y! + 4}h3M${x! + 1} ${y! - 6}h2`} stroke="#000" strokeOpacity=".3" strokeWidth="2.5" strokeLinecap="round" />}
      </g>
    ))}
  </S>
)
const tray = (fill: string, kind: 'fish' | 'powder') => (
  <S w={104}>
    {kind === 'powder' ? <path d="M18 56Q50 14 86 56Z" fill={fill} /> : [0, 1, 2, 3, 4].map(i => (
      <path key={i} d={`M${16 + i * 14} ${54 - (i % 2) * 9}q12-9 25 0l7-4v9l-7-4q-13 8-25-1z`} fill={i % 2 ? '#8fa0a8' : fill} />
    ))}
    <path d="M6 54h92l-9 26H15z" fill="#b98a4e" /><path d="M6 54h92l-2 6H8z" fill="#d1a566" />
  </S>
)

const samples: Record<string, ReactNode> = {
  rice: sack('#e3d3b4', '#fbf5e6'), redrice: sack('#cfae8c', '#a4553a'), dhal: sack('#c9a071', '#dd6b33'), sugar: sack('#a9bfc7', '#ffffff'),
  sprats: tray('#b9c6cb', 'fish'), chilli: tray('#b5301c', 'powder'),
  onion: pile('#b5526a', '#a0405a', 'round'), potato: pile('#c9a064', '#b88c4f', 'long'),
  cocomilk: box('#2f7f93', paper), milk: box('#c8352b', paper), tea: box('#1d6b4a', '#f4bd3a'), crackers: packet('#d9a02b', '#8a3b12'), noodles: packet('#c63d2b', '#1f1a14'),
  bread: (
    <S w={110}><path d="M8 80V46Q2 24 26 22H84Q108 24 102 46V80Z" fill="#c67b35" /><path d="M8 46Q2 24 26 22H84Q108 24 102 46Q55 34 8 46Z" fill="#8f4f1d" /><path d="M38 24q-7 7-2 15M58 23q-7 7-2 14M78 24q-7 7-2 15" stroke="#eab676" strokeWidth="3.5" fill="none" strokeLinecap="round" /></S>
  ),
  egg: (
    <S w={110}><path d="M10 58c0-16 7-27 14-27s14 11 14 27zM41 58c0-16 7-27 14-27s14 11 14 27zM72 58c0-16 7-27 14-27s14 11 14 27z" fill="#e5b287" /><path d="M2 52h106l-8 28H10z" fill="#8d8a80" /><path d="M2 52h106l-2 7H4z" fill="#aaa79b" /></S>
  ),
  coconut: (
    <S w={90}><circle cx="30" cy="54" r="27" fill="#7b4a26" /><circle cx="62" cy="58" r="23" fill="#915a30" /><path d="M62 35a23 23 0 0 1 0 46q14-20 0-46z" opacity=".16" /><g fill="#3e2412"><circle cx="24" cy="44" r="3" /><circle cx="33" cy="41" r="3" /><circle cx="31" cy="50" r="3" /></g></S>
  ),
  oil: (
    <S w={50}><path d="M19 0h12v9H19z" fill="#2b6d3e" /><path d="M19 9h12v9q11 6 11 17v39q0 6-6 6H14q-6 0-6-6V35q0-11 11-17z" fill="#f0cf63" /><path d="M34 21q8 6 8 14v39q0 6-6 6h-4z" opacity=".13" /><path d="M8 42h34v22H8z" fill={paper} /><circle cx="25" cy="53" r="7" fill="#2b6d3e" /></S>
  ),
  fish: (
    <S w={74}><path d="M6 32v40q31 14 62 0V32z" fill="#256a8f" /><path d="M54 38v39q9-2 14-5V32z" opacity=".2" /><ellipse cx="37" cy="32" rx="31" ry="8" fill="#c9ced0" /><ellipse cx="37" cy="32" rx="24" ry="5" fill="#e7eaeb" /><path d="M17 58q15-13 30 0l9-6v13l-9-6q-15 12-30-1z" fill={paper} /></S>
  ),
  soap: (
    <S w={100}><path d="M10 48l12-16h68l-10 16z" fill="#8fc4e8" /><path d="M10 48h70v32H10z" fill="#4f93c4" /><path d="M80 48l10-16v32L80 80z" fill="#3b779f" /><path d="M20 56h50v16H20z" fill={paper} /><path d="M26 62h38v4H26z" fill="#3b779f" /></S>
  ),
  matches: (
    <S w={100}><path d="M14 50h64v30H14z" fill="#d8a53a" /><path d="M78 50l12-8v30l-12 8z" fill="#5b2d1a" /><path d="M14 50l12-8h64l-12 8z" fill="#e9c46e" /><path d="M24 56h44v18H24z" fill="#b3241a" /><path d="M46 58q7 6 0 14q-7-6 0-14z" fill="#f4bd3a" /></S>
  ),
}
const plain: Record<'loose' | 'piece', ReactNode> = { loose: sack('#cbbd9e', '#efe6d2'), piece: box('#8c7f68', '#efe6d2') }

function Photo({ id }: { id: string }) {
  const url = useLocalPhoto(id)
  return url ? <img src={url} alt="" decoding="async" className="rounded-[4px]" /> : <svg viewBox="0 0 70 70" aria-hidden="true" />
}

export function ProductArt({ photo, unit }: { photo: string | null; unit: Unit }) {
  if (photo?.startsWith('sample:')) return <>{samples[photo.slice(7)] ?? plain.piece}</>
  if (photo?.startsWith('local:')) return <Photo id={photo.slice(6)} />
  return <>{unit === 'pcs' ? plain.piece : plain.loose}</>
}

const paths = {
  search: 'M14.5 14.5 20 20M16 9.5a6.5 6.5 0 1 1-13 0a6.5 6.5 0 0 1 13 0z',
  close: 'M5 5l12 12M17 5L5 17', minus: 'M4 11h14', camera: 'M2 7V3h4M16 3h4v4M20 15v4h-4M6 19H2v-4M6 7v8M9 7v8M12.5 7v8M16 7v8',
  back: 'M8 4h12v14H8l-6-7zM11 8.5l5 5M16 8.5l-5 5', trash: 'M3 6h16M8 6V3h6v3M5 6l1 14h10l1-14', hold: 'M7 4v14M15 4v14',
  print: 'M6 8V3h10v5M6 16H3V8h16v8h-3M6 13h10v6H6z', chat: 'M3 4h16v11H10l-4 4v-4H3z', receipt: 'M5 2v18l2-1.5L9 20l2-1.5 2 1.5 2-1.5 2 1.5V2zM8 7h6M8 11h6',
  photo: 'M2 7h4.5l2-3h5l2 3H20v11H2zM14.5 12a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0z',
  menu: 'M3 5.5h16M3 11h16M3 16.5h16', left: 'M13 4l-7 7 7 7', plus: 'M11 4v14M4 11h14', box: 'M3 7l8-4 8 4v9l-8 4-8-4zM3 7l8 4 8-4M11 11v9', sheet: 'M4 3h14v16H4zM4 8h14M4 13.5h14M10 8v11', pen: 'M4 18l1-4L15 4l3 3L8 17z', shelves: 'M3 9h16M3 18h16M6 9V4h4v5M12 9V5h4v4M6 18v-5h5v5',
  tag: 'M3 3h8l8 8-8 8-8-8zM7.5 7.5h.01', globe: 'M11 2a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM2 11h18M11 2q-5 9 0 18M11 2q5 9 0 18', up: 'M4 14l7-7 7 7', check: 'M4 12l5 5L18 6',
}
export function Icon({ name, size = 22 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none"><path d={paths[name]} /></svg>
}

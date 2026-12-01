// 马天宇的密友是 0：一笔友谊年金 — landscape cut for Bilibili (1920×1080, 30 fps, full 7:12 voice-over).
// Same pieces, narration clock and transitions as MiyouZero.tsx (vertical); every board is re-laid out for 16:9.
// Vox-collage look like TaipeiPoll2026 (flat colour
// fields, torn paper chips, dot-screen bars), but every move is continuous at 30 fps (no stepping on twos) and
// boards hand over with whip / push / wipe transitions.
// Voice: ElevenLabs (David Pang, Eleven v4), 15 segments of 口播稿 v2 joined with 0.75 s gaps into public/audio/raw/miyou/vo.mp3
// (local only); music bed: scripts/audio/miyou_bed.py → public/audio/raw/miyou/bgm.wav (local only).
// Every on-screen beat is keyed to the narration by phrase: A(seg, '…') returns the second the voice reaches that
// phrase (script text aligned to faster-whisper word times, data/miyou-timing.json).
// Data: data/miyou-data.json (ATUS, ISSP 2017, NBS 2018, WHO life table; see the article's 数据来源).
// The show screenshot and the meme are third-party pictures in public/evidence/miyou/ (git-ignored); missing → skipped.
import React from 'react';
import {AbsoluteFill, Audio, Easing, Img, Sequence, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Bgm, CollageFilters, ColorField, FilmLook, SfxTrack, VOX_COLLAGE as C, VoxCamera, loadLocalFont, type CamKey, type SfxEvent} from '../collage';
import timing from './data/miyou-timing-full.json';
import EVIDENCE from './data/miyou-evidence.json';
import data from './data/miyou-data.json';

export const MIYOU_WIDE_FPS = 30;
const FPS = MIYOU_WIDE_FPS;
export const MIYOU_WIDE_DURATION = Math.round(timing.total * FPS);
const W = 1920;
const H = 1080;

// 思源黑体 / 思源宋体 (OFL), subset to this film's characters (scripts/fonts/miyou_subset.sh)
const SANS = 'MY Sans';
loadLocalFont(SANS, 'fonts/miyou-sans-500.woff2', '500');
loadLocalFont(SANS, 'fonts/miyou-sans-700.woff2', '700');
loadLocalFont(SANS, 'fonts/miyou-sans-900.woff2', '900');
const SERIF = loadLocalFont('MY Serif', 'fonts/miyou-serif-900.woff2', '900');
const NUM = SANS; // digits from the same subset (no network font at render time)

// colours: red = friends (the subject), blue = family, grey = everyone/everything else
const RED = C.red;
const BLUE = C.blue;
const GREY = '#9A958A';
const INK = C.ink;
const PAPER = C.paper;
const RICE = C.rice;
const YEL = C.yellow;
const DARK2 = '#262626';

// ---------------------------------------------------------------- narration clock
type Seg = {seg: number; start: number; dur: number; text: string; t: number[]};
const SEGS = timing.segs as Seg[];
const SEG: Record<number, Seg> = Object.fromEntries(SEGS.map((s) => [s.seg, s]));
/** second (global) at which the voice reaches `phrase` in segment `seg`; `end` → its last character */
const A = (seg: number, phrase: string, end = false, nth = 0): number => {
  const s = SEG[seg];
  let i = -1;
  for (let k = 0; k <= nth; k++) i = s.text.indexOf(phrase, i + 1);
  if (i < 0) throw new Error(`MiyouZero: phrase not in segment ${seg}: ${phrase}`);
  return s.start + s.t[end ? i + phrase.length - 1 : i];
};
const S0 = (seg: number) => SEG[seg].start;
const HAS = (seg: number) => seg in SEG;
const S1 = (seg: number) => SEG[seg].start + SEG[seg].dur;

// ---------------------------------------------------------------- motion helpers (continuous, 30 fps)
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
const INOUT = Easing.bezier(0.65, 0, 0.35, 1);
const prog = (f: number, a: number, d: number, ease = OUT) => interpolate(f, [a, a + d], [0, 1], {...clamp, easing: ease});
/** slap-in scale: 1.32 → settles to 1 with a small undershoot */
const slap = (t: number) => (t < 0 ? 0 : 1.32 - 0.32 * spring({frame: t, fps: FPS, config: {mass: 0.5, stiffness: 210, damping: 11}}));
const pop = (t: number) => (t < 0 ? 0 : spring({frame: t, fps: FPS, config: {mass: 0.45, stiffness: 200, damping: 10}}));
const fmt = (n: number) => n.toLocaleString('en-US');

const Ctx = React.createContext({s0: 0, dur: 0});
const useB = () => {
  const f = useCurrentFrame();
  const {s0, dur} = React.useContext(Ctx);
  const T = (s: number) => Math.round((s - s0) * FPS);
  return {f, T, dur};
};

const has = (file: string) => (EVIDENCE as Record<string, boolean>)[file] === true;

const dotScreen = (ink = 'rgba(0,0,0,.2)', pitch = 13) => ({
  backgroundImage: `radial-gradient(circle, ${ink} 30%, transparent 33%)`,
  backgroundSize: `${pitch}px ${pitch}px`,
});
const shadow = (d = 12) => `drop-shadow(0 ${d * 0.8}px ${d}px rgba(0,0,0,.38))`;

// ---------------------------------------------------------------- paper pieces
type Font = 'sans' | 'serif' | 'num';
const FF: Record<Font, string> = {sans: SANS, serif: SERIF, num: NUM};

/** headline strip: torn chip with heavy type, slaps in (smooth spring), optional exit */
const Strip: React.FC<{at: number; text: React.ReactNode; x: number; y: number; size?: number; bg?: string; fg?: string; rot?: number; font?: Font; weight?: number; out?: number; center?: boolean}> = ({
  at,
  text,
  x,
  y,
  size = 52,
  bg = INK,
  fg = PAPER,
  rot = -2,
  font = 'sans',
  weight = 900,
  out,
  center = false,
}) => {
  const {f, T} = useB();
  const t = f - T(at);
  if (t < 0) return null;
  const o = Math.min(1, t / 3) * (out !== undefined ? 1 - prog(f, T(out), 8) : 1);
  return (
    <div style={{position: 'absolute', left: center ? 0 : x, right: center ? 0 : undefined, top: y, display: 'flex', justifyContent: center ? 'center' : 'flex-start', opacity: o, pointerEvents: 'none'}}>
      <div style={{position: 'relative', transform: `rotate(${rot}deg) scale(${slap(t)})`, transformOrigin: center ? '50% 50%' : '0 50%', filter: shadow(9)}}>
        <div style={{position: 'absolute', inset: 0, background: bg, clipPath: 'polygon(0.6% 3%, 99% 0%, 100% 94%, 1% 100%)'}} />
        <div style={{position: 'relative', padding: `${size * 0.1}px ${size * 0.3}px`, fontFamily: FF[font], fontWeight: weight, fontSize: size, lineHeight: 1.12, color: fg, whiteSpace: 'pre'}}>{text}</div>
      </div>
    </div>
  );
};

type ChipStyle = [string, string];
/** cut-out letters, one torn chip per character, popping in `per` frames apart */
const Letters: React.FC<{at: number; text: string; x: number; y: number; size: number; styles: ChipStyle[]; per?: number; seed?: string; font?: Font; rotRange?: number; center?: boolean; out?: number}> = ({
  at,
  text,
  x,
  y,
  size,
  styles,
  per = 3,
  seed = 'l',
  font = 'sans',
  rotRange = 6,
  center = false,
  out,
}) => {
  const {f, T} = useB();
  const chars = [...text];
  const o = out !== undefined ? 1 - prog(f, T(out), 8) : 1;
  if (f < T(at)) return null;
  return (
    <div style={{position: 'absolute', left: center ? 0 : x, right: center ? 0 : undefined, top: y, display: 'flex', justifyContent: center ? 'center' : 'flex-start', gap: size * 0.06, opacity: o}}>
      {chars.map((ch, i) => {
        const t = f - T(at) - i * per;
        if (ch === ' ') return <div key={i} style={{width: size * 0.35}} />;
        const st = styles[i % styles.length];
        const r = (random(`${seed}-r-${i}`) - 0.5) * 2 * rotRange;
        const oy = (random(`${seed}-y-${i}`) - 0.5) * size * 0.16;
        const k = (n: number) => (random(`${seed}-p-${i}-${n}`) * 6).toFixed(1);
        const clip = `polygon(${k(1)}% ${k(2)}%, ${100 - +k(3)}% ${k(4)}%, 100% ${100 - +k(5)}%, ${k(6)}% 100%)`;
        return (
          <div key={i} style={{position: 'relative', opacity: t < 0 ? 0 : Math.min(1, t / 2), transform: `translateY(${oy}px) rotate(${r}deg) scale(${slap(t)})`, filter: shadow(8)}}>
            <div style={{position: 'absolute', inset: 0, background: st[0], clipPath: clip}} />
            <div style={{position: 'relative', padding: `${size * 0.06}px ${size * 0.12}px`, fontFamily: FF[font], fontWeight: 900, fontSize: size, lineHeight: 1.05, color: st[1]}}>{ch}</div>
          </div>
        );
      })}
    </div>
  );
};

/** plain text that rises 24px and fades in */
const Txt: React.FC<{at: number; text: React.ReactNode; x: number; y: number; size?: number; color?: string; weight?: number; w?: number; align?: 'left' | 'center' | 'right'; font?: Font; out?: number; lh?: number}> = ({
  at,
  text,
  x,
  y,
  size = 36,
  color = INK,
  weight = 700,
  w,
  align = 'left',
  font = 'sans',
  out,
  lh = 1.4,
}) => {
  const {f, T} = useB();
  const p = prog(f, T(at), 14);
  if (p <= 0) return null;
  const o = p * (out !== undefined ? 1 - prog(f, T(out), 8) : 1);
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, textAlign: align, fontFamily: FF[font], fontWeight: weight, fontSize: size, lineHeight: lh, color, opacity: o, transform: `translateY(${(1 - p) * 24}px)`, whiteSpace: 'pre-line'}}>{text}</div>
  );
};

/** number on a torn chip, counting up */
const NumChip: React.FC<{at: number; value: number; digits?: number; prefix?: string; suffix?: React.ReactNode; x: number; y: number; size: number; bg?: string; fg?: string; rot?: number; dur?: number; center?: boolean; comma?: boolean; count?: boolean; out?: number}> = ({
  at,
  value,
  digits = 0,
  prefix = '',
  suffix = '',
  x,
  y,
  size,
  bg = PAPER,
  fg = INK,
  rot = -2,
  dur = 22,
  center = false,
  comma = false,
  count = true,
  out,
}) => {
  const {f, T} = useB();
  const t = f - T(at);
  if (t < 0) return null;
  const v = count ? value * prog(f, T(at), dur, Easing.out(Easing.cubic)) : value;
  const oo = out !== undefined ? 1 - prog(f, T(out), 8) : 1;
  const s = comma ? fmt(Math.round(v)) : v.toFixed(digits);
  return (
    <div style={{position: 'absolute', left: x, top: y, transform: `${center ? 'translateX(-50%) ' : ''}rotate(${rot}deg) scale(${slap(t)})`, transformOrigin: center ? '50% 50%' : '0 50%', filter: shadow(9), opacity: Math.min(1, t / 3) * oo}}>
      <div style={{position: 'absolute', inset: 0, background: bg, clipPath: 'polygon(1% 4%, 98% 0%, 100% 96%, 0% 100%)'}} />
      <div style={{position: 'relative', padding: `${size * 0.04}px ${size * 0.16}px`, fontFamily: NUM, fontWeight: 800, fontSize: size, lineHeight: 1.0, color: fg, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums'}}>
        {prefix}
        {s}
        {suffix ? <span style={{fontFamily: SANS, fontWeight: 900, fontSize: size * 0.5, marginLeft: size * 0.06}}>{suffix}</span> : null}
      </div>
    </div>
  );
};

/** paper card with torn sticker border */
const Card: React.FC<{at: number; x: number; y: number; w: number; h: number; rot?: number; color?: string; out?: number; children?: React.ReactNode}> = ({at, x, y, w, h, rot = 0, color = PAPER, out, children}) => {
  const {f, T} = useB();
  const t = f - T(at);
  if (t < 0) return null;
  const o = Math.min(1, t / 3) * (out !== undefined ? 1 - prog(f, T(out), 8) : 1);
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: h, opacity: o, transform: `rotate(${rot}deg) scale(${0.85 + 0.15 * pop(t)})`, filter: `url(#stickerTorn) ${shadow(12)}`}}>
      <div style={{position: 'absolute', inset: 0, background: color}} />
      {children}
    </div>
  );
};

/** a picture printed on paper (third-party stills stay local; skipped when missing) */
const Print: React.FC<{at: number; file: string; aspect: number; x: number; y: number; w: number; rot?: number; from?: 'drop' | 'slap'; out?: number}> = ({at, file, aspect, x, y, w, rot = -2, from = 'drop', out}) => {
  const {f, T, dur} = useB();
  if (!has(file)) return null;
  const t = f - T(at);
  if (t < 0) return null;
  const p = pop(t);
  const o = Math.min(1, t / 3) * (out !== undefined ? 1 - prog(f, T(out), 8) : 1);
  const ty = from === 'drop' ? (1 - p) * -260 : 0;
  const sc = from === 'slap' ? slap(t) : 1;
  const kb = interpolate(f, [T(at), dur], [1, 1.05], clamp);
  return (
    <div style={{position: 'absolute', left: x, top: y, padding: 14, background: '#F4EFE3', opacity: o, transform: `translateY(${ty}px) rotate(${rot + (1 - p) * 6}deg) scale(${sc})`, filter: shadow(16)}}>
      <div style={{width: w, height: w / aspect, overflow: 'hidden'}}>
        <Img src={staticFile(`evidence/miyou/${file}`)} style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${kb})`}} />
      </div>
    </div>
  );
};

/** full-frame SVG layer in frame pixels */
const Svg: React.FC<{children: React.ReactNode; style?: React.CSSProperties}> = ({children, style}) => (
  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible', ...style}}>
    {children}
  </svg>
);

/** hand-drawn marker loop around a point (SVG), drawn on over 14 frames */
const Loop: React.FC<{at: number; cx: number; cy: number; rx: number; ry: number; color?: string; w?: number; seed?: string}> = ({at, cx, cy, rx, ry, color = RED, w = 9, seed = 'loop'}) => {
  const {f, T} = useB();
  const p = prog(f, T(at), 16, Easing.bezier(0.3, 0, 0.2, 1));
  if (p <= 0) return null;
  const pts: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = -Math.PI * 0.6 + (i / 40) * Math.PI * 2.25;
    const j = 1 + (random(`${seed}-${i}`) - 0.5) * 0.06 + (i / 40) * 0.08;
    pts.push(`${cx + Math.cos(a) * rx * j},${cy + Math.sin(a) * ry * j}`);
  }
  return (
    <Svg>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />
    </Svg>
  );
};

/** title chip at the top of a board (always same place) */
const Head: React.FC<{at: number; text: string; bg?: string; fg?: string; rot?: number; y?: number; size?: number}> = ({at, text, bg = INK, fg = PAPER, rot = -2, y = 60, size = 54}) => <Strip at={at} text={text} x={64} y={y} size={size} bg={bg} fg={fg} rot={rot} />;

/** board camera: eased pushes from `keys` plus a slow drift that adds at most ~3.5 % over the whole board */
const Cam: React.FC<{keys: CamKey[]; children: React.ReactNode}> = ({keys, children}) => {
  const {f, dur} = useB();
  return (
    <VoxCamera frame={f} fps={FPS} keys={keys} drift={0.025 / Math.max(4, dur / FPS)}>
      {children}
    </VoxCamera>
  );
};

// ---------------------------------------------------------------- shared chart: Dunbar rings
const RINGS = [
  {n: 5, r: 112, word: '约 5 个人'},
  {n: 15, r: 210, word: '15 人'},
  {n: 50, r: 318, word: '50 人'},
  {n: 150, r: 430, word: '150 人'},
];
/** dot positions per ring: ring k gets (n_k − n_{k−1}) dots in its annulus, deterministic */
const ringDots = (() => {
  const out: Array<{k: number; x: number; y: number; d: number}> = [];
  let prev = 0;
  RINGS.forEach((rg, k) => {
    const inner = k === 0 ? 0 : RINGS[k - 1].r;
    const count = rg.n - prev;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + random(`rd-a-${k}-${i}`) * (k === 0 ? 0.3 : 0.9);
      const rr = k === 0 ? 58 : inner + (rg.r - inner) * (0.3 + 0.45 * random(`rd-r-${k}-${i}`));
      out.push({k, x: Math.cos(a) * rr, y: Math.sin(a) * rr, d: random(`rd-d-${k}-${i}`)});
    }
    prev = rg.n;
  });
  return out;
})();

const Rings: React.FC<{cx: number; cy: number; ringAt: number[]; dotsAt?: number[]; scale?: number; fade?: number; innerFill?: number; innerEmpty?: boolean; color?: string; dark?: boolean}> = ({
  cx,
  cy,
  ringAt,
  dotsAt,
  scale = 1,
  fade,
  innerFill,
  innerEmpty = false,
  color = INK,
  dark = false,
}) => {
  const {f, T} = useB();
  const line = dark ? PAPER : color;
  const fadeP = fade !== undefined ? prog(f, T(fade), 30) : 0;
  return (
    <Svg>
      <g transform={`translate(${cx},${cy}) scale(${scale})`}>
        {[...RINGS].reverse().map((rg, ri) => {
          const k = RINGS.length - 1 - ri;
          const p = prog(f, T(ringAt[k]), 20);
          if (p <= 0) return null;
          const fillP = k === 0 && innerFill !== undefined ? prog(f, T(innerFill), 14) : 0;
          return (
            <g key={k}>
              <circle r={rg.r * (0.7 + 0.3 * p)} fill={k === 0 ? (fillP > 0 ? RED : dark ? '#1d1d1d' : RICE) : 'none'} fillOpacity={k === 0 ? (fillP > 0 ? 0.22 + 0.2 * fillP : 0.6) : 0} stroke={line} strokeWidth={k === 0 ? 7 : 5} strokeOpacity={p * (k === 0 ? 1 : 0.75)} strokeDasharray={k === 3 ? '14 12' : undefined} />
            </g>
          );
        })}
        {dotsAt
          ? ringDots.map((d, i) => {
              if (innerEmpty && d.k === 0) return null;
              const t = f - T(dotsAt[d.k]) - Math.round(d.d * (d.k === 3 ? 24 : 12));
              if (t < 0) return null;
              const s = pop(t);
              const fadeDot = d.k === 0 ? 0 : fadeP;
              return <circle key={i} cx={d.x} cy={d.y} r={(d.k === 0 ? 22 : d.k === 1 ? 15 : d.k === 2 ? 11 : 8) * s} fill={d.k === 0 ? RED : dark ? PAPER : INK} opacity={(d.k === 0 ? 1 : 0.8) * (1 - fadeDot * 0.85)} />;
            })
          : null}
      </g>
    </Svg>
  );
};

// ---------------------------------------------------------------- boards
type Trans = 'cut' | 'whip' | 'push' | 'wipe' | 'zoom';
type Board = {seg: number; from: number; to: number; C: React.FC; dark?: boolean; trans: Trans; src?: string};

const CHIP_POP: ChipStyle[] = [[INK, PAPER], [PAPER, RED], [RED, PAPER]];
const CHIP_DARK: ChipStyle[] = [[YEL, INK], [PAPER, INK], [RED, PAPER]];

// ① 开场：节目截图 + 居然是零耶
const B0a: React.FC = () => {
  const {f, T} = useB();
  const zero = A(0, '写了一个 0');
  // screenshot: 1010×570, printed 1060 px wide at (110, 190); the drawn "0" sits at (0.555, 0.78) of the picture
  const PW = 1060;
  const PX = 110;
  const PY = 190;
  const zx = PX + 14 + PW * 0.555;
  const zy = PY + 14 + (PW / (1010 / 570)) * 0.78;
  const keys: CamKey[] = [
    {at: 0, cx: 50, cy: 50, scale: 1},
    {at: T(zero) - 18, cx: 50, cy: 50, scale: 1.02},
    {at: T(zero) + 15, cx: (zx / W) * 100, cy: (zy / H) * 100 - 6, scale: 1.45},
  ];
  return (
    <AbsoluteFill>
      <ColorField color={YEL} dots="tr" seed={1} />
      <Cam keys={keys}>
        <Print at={S0(0) + 0.1} file="show.jpg" aspect={1010 / 570} x={PX} y={PY} w={PW} rot={-1.5} />
        <Strip at={S0(0) + 0.5} text="《后会友期》" x={130} y={90} size={58} bg={INK} fg={PAPER} rot={-3} />
        <Strip at={A(0, '社交圈层图')} text="社交圈层图" x={880} y={130} size={42} bg={PAPER} fg={INK} rot={3} />
        <Loop at={zero} cx={zx} cy={zy} rx={78} ry={70} w={10} />
        <Strip at={A(0, '马天宇在')} text="马天宇" x={1300} y={420} size={72} bg={RED} fg={PAPER} rot={-2} out={zero + 0.2} />
        <Strip at={A(0, '马天宇在') + 0.5} text="最里面一圈 · 密友" x={1320} y={540} size={46} bg={INK} fg={PAPER} rot={1} out={zero + 0.2} />
      </Cam>
      <Print at={zero + 0.35} file="meme.jpg" aspect={1080 / 909} x={1260} y={150} w={540} rot={-4} from="slap" />
    </AbsoluteFill>
  );
};

/** contact list scrolling on a phone; rows dim when nobody fits; an AI chat bubble at the end */
const Phone: React.FC = () => {
  const {f, T} = useB();
  const start = A(0, '把通讯录');
  const stop = A(0, '一个能说的人');
  const ai = A(0, '最后去跟 AI');
  const sp = interpolate(f, [T(start), T(stop) + 20], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const scroll = sp * 3400;
  const dim = prog(f, T(stop), 20);
  const rows = 70;
  const px = 1080;
  const py = 120;
  const pw = 470;
  const ph = 800;
  return (
    <>
      <div style={{position: 'absolute', left: px, top: py, width: pw, height: ph, borderRadius: 56, background: '#1b1b1b', boxShadow: '0 30px 60px rgba(0,0,0,.5)', padding: 18}}>
        <div style={{position: 'relative', width: '100%', height: '100%', borderRadius: 40, background: PAPER, overflow: 'hidden'}}>
          <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: 110, background: '#EFEAE0', zIndex: 2, display: 'flex', alignItems: 'flex-end', padding: '0 30px 16px', fontFamily: SANS, fontWeight: 900, fontSize: 40, color: INK}}>通讯录</div>
          <div style={{position: 'absolute', left: 0, right: 0, top: 110 - scroll}}>
            {new Array(rows).fill(0).map((_, i) => {
              const letter = i % 6 === 0;
              if (letter)
                return (
                  <div key={i} style={{height: 50, padding: '9px 30px', fontFamily: NUM, fontWeight: 800, fontSize: 24, color: GREY, background: '#F1ECE2'}}>
                    {String.fromCharCode(65 + ((i / 6) % 26))}
                  </div>
                );
              const wv = 120 + random(`ph-${i}`) * 180;
              return (
                <div key={i} style={{height: 84, display: 'flex', alignItems: 'center', gap: 20, padding: '0 30px', borderBottom: '2px solid #E6E0D4'}}>
                  <div style={{width: 52, height: 52, borderRadius: 26, background: `hsl(${random(`ph-h-${i}`) * 360}, ${30 * (1 - dim)}%, ${70 - 6 * dim}%)`}} />
                  <div style={{width: wv, height: 20, borderRadius: 10, background: `rgba(20,20,20,${0.55 - 0.35 * dim})`}} />
                </div>
              );
            })}
          </div>
          <AbsoluteFill style={{background: `rgba(20,20,20,${0.25 * dim})`}} />
        </div>
      </div>
      <Strip at={stop + 0.4} text="一个能说的人都没找到" x={120} y={470} size={60} bg={RED} fg={PAPER} rot={-2} />
      {/* AI chat bubble */}
      {f >= T(ai) ? (
        <div style={{position: 'absolute', left: 1400, top: 640, transform: `scale(${slap(f - T(ai))}) rotate(-4deg)`, transformOrigin: '0 100%', filter: shadow(14)}}>
          <div style={{position: 'relative', background: YEL, borderRadius: 40, padding: '26px 38px', display: 'flex', alignItems: 'center', gap: 18}}>
            <div style={{fontFamily: NUM, fontWeight: 800, fontSize: 70, color: INK}}>AI</div>
            {[0, 1, 2].map((k) => (
              <div key={k} style={{width: 18, height: 18, borderRadius: 9, background: INK, opacity: 0.35 + 0.65 * Math.max(0, Math.sin((f - T(ai)) / 5 - k * 1.2))}} />
            ))}
            <div style={{position: 'absolute', left: 30, bottom: -26, width: 0, height: 0, borderLeft: '22px solid transparent', borderRight: '22px solid transparent', borderTop: `34px solid ${YEL}`, transform: 'skewX(20deg)'}} />
          </div>
        </div>
      ) : null}
    </>
  );
};

const B0b: React.FC = () => {
  return (
    <AbsoluteFill>
      <ColorField color={INK} dots="bl" seed={2} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.04}, {at: 200, cx: 50, cy: 52, scale: 1}]}>
        <Strip at={A(0, '有两次')} text="两次心情特别差" x={120} y={300} size={72} bg={YEL} fg={INK} rot={-3} />
        <Phone />
      </Cam>
    </AbsoluteFill>
  );
};

const B0c: React.FC = () => {
  const {f, T} = useB();
  const q1 = A(0, '你最里面那一圈');
  const q2 = A(0, '你和他又还能');
  const q3 = A(0, '我们来算');
  const out = q3 - 0.15;
  return (
    <AbsoluteFill>
      <ColorField color={RICE} dots="br" seed={3} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}, {at: T(q3), cx: 50, cy: 50, scale: 1}, {at: T(q3) + 24, cx: 50, cy: 47, scale: 1.06}]}>
        <div style={{position: 'absolute', inset: 0, opacity: 1 - prog(f, T(out), 10)}}>
          <Rings cx={560} cy={490} ringAt={[q1, q1 + 0.15, q1 + 0.3, q1 + 0.45]} scale={0.8} innerEmpty />
        </div>
        <Txt at={q1 + 0.4} text="?" x={460} y={415} w={200} align="center" size={120} font="num" weight={800} color={RED} out={out} />
        <Letters at={q1 + 0.2} text="你最里面那一圈" x={1020} y={250} size={80} styles={CHIP_POP} seed="q1" out={out} per={2} />
        <Strip at={q1 + 1.3} text="有几个人？" x={1040} y={380} size={68} bg={RED} fg={PAPER} rot={-2} out={out} />
        <Strip at={q2} text="还能相处多久？" x={1060} y={510} size={60} bg={INK} fg={PAPER} rot={2} out={out} />
        <Strip at={q3} text="我们来算一笔" center x={0} y={290} size={60} bg={INK} fg={PAPER} rot={-2} />
        <Letters at={A(0, '友谊年金')} text="友谊年金" x={0} y={400} size={210} styles={[[RED, PAPER], [INK, YEL], [PAPER, RED], [YEL, INK]]} center seed="title" per={4} font="serif" />
      </Cam>
    </AbsoluteFill>
  );
};

// ② 邓巴圈层
const B1a: React.FC = () => {
  const {f, T} = useB();
  const r0 = A(1, '最里面约 5');
  const at = [r0, A(1, '15 人'), A(1, '50 人'), A(1, '150 人')];
  const x3 = A(1, '乘以 3');
  const top5 = A(1, '最里面的 5 个人');
  const p40 = A(1, '40%');
  const RX = 620;
  const RY = 530;
  const RS = 0.8;
  const cam: CamKey[] = [
    {at: 0, cx: 50, cy: 50, scale: 1.0},
    {at: T(top5), cx: 50, cy: 50, scale: 1.0},
    {at: T(top5) + 30, cx: 46, cy: 50, scale: 1.05},
  ];
  return (
    <AbsoluteFill>
      <ColorField color={RICE} dots="tr" seed={4} />
      <Cam keys={cam}>
        <Head at={S0(1) + 0.2} text="罗宾·邓巴：社交圈层" />
        <Rings cx={RX} cy={RY} ringAt={at.map((a) => a - 0.25)} dotsAt={at} innerFill={top5} scale={RS} />
        {RINGS.map((rg, k) => (
          <NumChip key={k} at={at[k] + 0.1} value={rg.n} x={RX + rg.r * RS * Math.cos(-0.62)} y={RY + rg.r * RS * Math.sin(-0.62) - 40} size={k === 0 ? 66 : 52} bg={k === 0 ? RED : INK} fg={PAPER} rot={k % 2 ? 3 : -3} center dur={14} />
        ))}
        <Strip at={x3} text="每往外一圈 ×3" x={1180} y={260} size={56} bg={YEL} fg={INK} rot={3} out={p40 - 0.4} />
      </Cam>
      {/* 40 % of social time: a bar beside the rings */}
      {f >= T(p40) - 6 ? (
        <>
          <div style={{position: 'absolute', left: 1150, top: 560, width: 680, height: 80, background: GREY, opacity: prog(f, T(p40) - 6, 10), filter: `url(#torn) ${shadow(8)}`}}>
            <div style={{position: 'absolute', inset: 0, ...dotScreen()}} />
            <div style={{position: 'absolute', left: 0, top: 0, bottom: 0, width: `${40 * prog(f, T(p40), 24)}%`, background: RED}}>
              <div style={{position: 'absolute', inset: 0, ...dotScreen('rgba(0,0,0,.18)')}} />
            </div>
          </div>
          <NumChip at={p40 + 0.2} value={40} suffix="%" x={1160} y={440} size={80} bg={RED} fg={PAPER} rot={-3} dur={20} />
          <Txt at={p40 + 0.4} text="的社交时间，给了最里面这 5 个人" x={1160} y={670} size={36} color={INK} weight={900} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

const B1b: React.FC = () => {
  const {f, T} = useB();
  const s = A(1, '2016 年');
  const n = A(1, '150 到 180');
  const crisis = A(1, '但真遇到危机');
  const four = A(1, '约 4 个人');
  const collapse = prog(f, T(crisis), 36, INOUT);
  const dots = new Array(165).fill(0).map((_, i) => ({x: 140 + random(`ol-x-${i}`) * 1640, y: 300 + random(`ol-y-${i}`) * 560, d: random(`ol-d-${i}`)}));
  const keep = [3, 41, 87, 120];
  return (
    <AbsoluteFill>
      <ColorField color={BLUE} dots="bl" seed={5} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.03}, {at: T(crisis) + 40, cx: 50, cy: 48, scale: 1}]}>
        <Strip at={s} text="2016 · 3300 多名英国人" x={64} y={70} size={54} bg={PAPER} fg={INK} rot={-2} />
        <Svg>
          {dots.map((d, i) => {
            const t = f - T(n) - Math.round(d.d * 30);
            if (t < -40) return null;
            const ki = keep.indexOf(i);
            const tx = ki >= 0 ? 810 + ki * 100 : d.x;
            const ty = ki >= 0 ? 530 : d.y;
            const x = d.x + (tx - d.x) * (ki >= 0 ? collapse : 0);
            const y = d.y + (ty - d.y) * (ki >= 0 ? collapse : 0);
            const r = ki >= 0 ? 13 + 17 * collapse : 13 * (1 - collapse * 0.5);
            const o = ki >= 0 ? 1 : 1 - collapse * 0.8;
            return <circle key={i} cx={x} cy={y} r={r * pop(Math.max(0, t))} fill={ki >= 0 && collapse > 0.05 ? RED : PAPER} opacity={t < 0 ? 0 : o} />;
          })}
        </Svg>
        <Strip at={n} text="社交网络好友" x={980} y={90} size={50} bg={INK} fg={PAPER} rot={-2} out={crisis} />
        <NumChip at={n + 0.2} value={180} prefix="150–" suffix="个" x={1360} y={60} size={96} bg={YEL} fg={INK} rot={2} count={false} out={crisis} />
        <Strip at={crisis + 0.4} text="真遇到危机时，能找的" center x={0} y={330} size={56} bg={INK} fg={PAPER} rot={-2} />
        <NumChip at={four} value={4} prefix="约 " suffix="人" x={960} y={640} size={150} bg={RED} fg={PAPER} rot={-3} center dur={8} />
      </Cam>
    </AbsoluteFill>
  );
};

// ③ 交朋友要多少小时
const STAGES = [
  {lo: 40, hi: 60, label: '泛泛之交', phrase: '要 40 到 60'},
  {lo: 80, hi: 100, label: '朋友', phrase: '要 80 到 100'},
  {lo: 200, hi: 230, label: '好朋友', phrase: '要 200 小时以上'},
];
const B2a: React.FC = () => {
  const {f, T} = useB();
  const why = A(2, '为什么密友圈');
  const more = A(2, '越往里的关系');
  const hall = A(2, '堪萨斯大学');
  const X0 = 220;
  const Y0 = 860;
  const Y1 = 230;
  const yOf = (h: number) => Y0 - ((Y0 - Y1) * h) / 230;
  const at = STAGES.map((s) => A(2, s.phrase));
  const level = interpolate(f, [T(hall) + 10, T(at[0]) + 20, T(at[1]) + 20, T(at[2]) + 26], [0, 60, 100, 230], {...clamp, easing: INOUT});
  const intro = prog(f, T(hall), 14);
  return (
    <AbsoluteFill>
      <ColorField color={PAPER} dots="tr" seed={6} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.08}, {at: T(hall), cx: 50, cy: 50, scale: 1.08}, {at: T(hall) + 30, cx: 50, cy: 50, scale: 1}]}>
        <Letters at={why} text="越往里" x={0} y={270} size={160} styles={CHIP_POP} center seed="w1" out={hall - 0.2} />
        <Strip at={more} text="越花时间" center x={0} y={500} size={120} bg={RED} fg={PAPER} rot={-3} out={hall - 0.2} />
        {intro > 0 ? (
          <>
            <Head at={hall} text="从认识到好朋友，要多少小时" />
            <Txt at={hall + 0.3} text="Jeffrey Hall · 堪萨斯大学" x={70} y={160} size={30} color={GREY} />
            {/* gauge */}
            <div style={{position: 'absolute', left: X0, top: Y1, width: 140, height: Y0 - Y1, background: '#E4DED0', opacity: intro, filter: `url(#torn)`}} />
            <div style={{position: 'absolute', left: X0, top: yOf(level), width: 140, height: Y0 - yOf(level), background: RED, filter: `url(#torn)`}}>
              <div style={{position: 'absolute', inset: 0, ...dotScreen('rgba(0,0,0,.18)')}} />
            </div>
            {[0, 50, 100, 150, 200].map((h) => (
              <Txt key={h} at={hall + 0.2} text={`${h}`} x={100} y={yOf(h) - 20} w={100} align="right" size={30} font="num" weight={700} color={GREY} />
            ))}
            <Txt at={hall + 0.2} text="小时" x={X0 + 160} y={Y0 - 40} size={30} color={GREY} />
            {STAGES.map((s, i) => {
              const mid = (yOf(s.hi) + yOf(s.lo)) / 2;
              return (
                <React.Fragment key={i}>
                  <div style={{position: 'absolute', left: X0 - 10, width: 160 + 120 * prog(f, T(at[i]), 12), top: yOf(s.hi), height: Math.max(8, yOf(s.lo) - yOf(s.hi)), border: `5px solid ${INK}`, opacity: prog(f, T(at[i]), 8), borderLeft: 'none'}} />
                  <NumChip at={at[i] + 0.15} count={false} value={s.hi === 230 ? 200 : s.hi} prefix={s.hi === 230 ? '' : `${s.lo}–`} suffix={s.hi === 230 ? '小时以上' : '小时'} x={540} y={mid - 38} size={62} bg={i === 2 ? RED : INK} fg={PAPER} rot={-2} dur={14} />
                  <Strip at={at[i] + 0.45} text={s.label} x={1000} y={mid - 36} size={60} bg={i === 2 ? YEL : PAPER} fg={INK} rot={2} />
                </React.Fragment>
              );
            })}
          </>
        ) : null}
      </Cam>
    </AbsoluteFill>
  );
};

const B2b: React.FC = () => {
  const {f, T} = useB();
  const work = A(2, '一起上班');
  const play = A(2, '一起闲聊');
  const push = A(2, '往里圈推');
  const pp = prog(f, T(push), 30, INOUT);
  const RX = 1420;
  const RY = 530;
  const RS = 0.74;
  return (
    <AbsoluteFill>
      <ColorField color={PAPER} dots="bl" seed={7} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Rings cx={RX} cy={RY} ringAt={[work - 0.4, work - 0.3, work - 0.2, work - 0.1]} scale={RS} />
        <Card at={work} x={110} y={160} w={440} h={250} rot={-2} color="#E4DED0">
          <div style={{position: 'absolute', inset: 0, padding: 30, fontFamily: SANS, fontWeight: 900, fontSize: 52, lineHeight: 1.25, color: GREY}}>
            一起上班
            <br />
            一起干活
          </div>
        </Card>
        <Strip at={work + 1.2} text="帮助不大" x={150} y={450} size={50} bg={GREY} fg={PAPER} rot={2} />
        <Card at={play} x={600} y={190} w={460} h={330} rot={2} color={YEL}>
          <div style={{position: 'absolute', inset: 0, padding: 30, fontFamily: SANS, fontWeight: 900, fontSize: 52, lineHeight: 1.25, color: INK}}>
            一起闲聊
            <br />
            一起玩
            <br />
            一起看电影
          </div>
        </Card>
        {/* a red dot travels from the outer ring inward */}
        <Svg>
          {f >= T(play) ? <circle cx={RX + RS * (-380 + 380 * pp)} cy={RY + RS * (-200 + 200 * pp)} r={26 * pop(f - T(play))} fill={RED} /> : null}
          {f >= T(push) ? (
            <path d={`M 1080 420 Q 1150 520 ${RX - 120} ${RY + 10}`} fill="none" stroke={RED} strokeWidth={8} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - prog(f, T(push), 20)} markerEnd="url(#arrowRed)" />
          ) : null}
          <defs>
            <marker id="arrowRed" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={RED} />
            </marker>
          </defs>
        </Svg>
        <Strip at={push + 0.3} text="往里圈推" x={660} y={590} size={64} bg={RED} fg={PAPER} rot={-3} />
      </Cam>
    </AbsoluteFill>
  );
};

// ④ 美国：每天跟朋友面对面的分钟数，按年龄
const FM = data.friendMin as Array<[number, number]>;
const LC = {x0: 190, x1: 1190, y0: 790, y1: 250, a0: 15, a1: 80, m1: 120};
const lx = (age: number) => LC.x0 + ((age - LC.a0) / (LC.a1 - LC.a0)) * (LC.x1 - LC.x0);
const ly = (m: number) => LC.y0 - (m / LC.m1) * (LC.y0 - LC.y1);
const CALLOUTS = [
  {age: 18, phrase: '18 岁的人', dx: 24, dy: -96},
  {age: 25, phrase: '25 岁降到', dx: 30, dy: -86},
  {age: 30, phrase: '30 岁 49', dx: 30, dy: -86},
  {age: 40, phrase: '40 岁只剩', dx: 30, dy: -96},
];
const B3: React.FC = () => {
  const {f, T} = useB();
  const intro = A(3, '200 小时，听上去');
  const q = A(3, '问题是');
  const atus = A(3, '美国时间利用调查');
  const flat = A(3, '之后就一直');
  const year = A(3, '一个 40 岁的人');
  const ats = CALLOUTS.map((c) => A(3, c.phrase));
  const drawAge = interpolate(f, [T(atus) + 10, T(ats[0]), T(ats[1]), T(ats[2]), T(ats[3]), T(flat), T(flat) + 50], [15, 18, 25, 30, 40, 42, 80], {...clamp, easing: Easing.inOut(Easing.quad)});
  const pts = FM.filter(([a]) => a <= drawAge).map(([a, m]) => `${lx(a)},${ly(m)}`);
  const mAt = (age: number) => {
    const i = FM.findIndex(([a]) => a >= age);
    if (i <= 0) return FM[Math.max(0, i)][1];
    const [a0, m0] = FM[i - 1];
    const [a1, m1] = FM[i];
    return m0 + ((m1 - m0) * (age - a0)) / (a1 - a0);
  };
  const cardIn = f >= T(year);
  const v40 = FM.find(([a]) => a === 40)![1];
  const yearH = Math.round((v40 * 365) / 60);
  return (
    <AbsoluteFill>
      <ColorField color={YEL} dots="br" seed={8} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={intro} text="200 小时，听上去不算多" center x={0} y={330} size={70} bg={INK} fg={PAPER} rot={-2} out={atus - 0.1} />
        <Strip at={q} text="成年人每天真正留给朋友多少时间？" center x={0} y={470} size={52} bg={PAPER} fg={INK} rot={1} out={atus - 0.1} />
        <Head at={atus} text="每天跟朋友面对面，分钟" />
        <Txt at={atus + 0.2} text="美国，按年龄" x={760} y={84} size={34} color={INK} weight={700} />
        {f >= T(atus) ? (
          <Card at={atus} x={70} y={170} w={1200} h={730} rot={0.4} color={PAPER}>
            {null}
          </Card>
        ) : null}
        <Svg>
          {f >= T(atus) ? (
            <g opacity={prog(f, T(atus), 12)}>
              {[0, 30, 60, 90, 120].map((m) => (
                <g key={m}>
                  <line x1={LC.x0} x2={LC.x1} y1={ly(m)} y2={ly(m)} stroke={INK} strokeOpacity={m === 0 ? 0.8 : 0.15} strokeWidth={m === 0 ? 4 : 2} />
                  <text x={LC.x0 - 16} y={ly(m) + 10} textAnchor="end" fontFamily={NUM} fontWeight={700} fontSize={28} fill={GREY}>
                    {m}
                  </text>
                </g>
              ))}
              {[15, 20, 30, 40, 50, 60, 70, 80].map((a) => (
                <text key={a} x={lx(a)} y={LC.y0 + 44} textAnchor="middle" fontFamily={NUM} fontWeight={700} fontSize={28} fill={GREY}>
                  {a}
                </text>
              ))}
              <text x={LC.x1 + 40} y={LC.y0 + 44} textAnchor="end" fontFamily={SANS} fontWeight={700} fontSize={28} fill={GREY}>
                岁
              </text>
            </g>
          ) : null}
          {pts.length > 1 ? (
            <>
              <polyline points={[...pts, `${lx(drawAge)},${ly(mAt(drawAge))}`].join(' ')} fill="none" stroke={RED} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={lx(drawAge)} cy={ly(mAt(drawAge))} r={14} fill={RED} />
            </>
          ) : null}
          {CALLOUTS.map((c, i) => {
            const m = FM.find(([a]) => a === c.age)![1];
            const p = pop(f - T(ats[i]));
            return f >= T(ats[i]) ? <circle key={i} cx={lx(c.age)} cy={ly(m)} r={16 * p} fill={INK} stroke={PAPER} strokeWidth={5} /> : null;
          })}
        </Svg>
        {CALLOUTS.map((c, i) => {
          const m = FM.find(([a]) => a === c.age)![1];
          return <NumChip key={i} at={ats[i] + 0.1} value={Math.round(m)} suffix="分钟" x={lx(c.age) + c.dx} y={ly(m) + c.dy} size={54} bg={i === 3 ? RED : INK} fg={PAPER} rot={i % 2 ? 2 : -2} dur={12} />;
        })}
        <Strip at={flat + 0.3} text="之后一直停在半小时上下" x={700} y={500} size={40} bg={INK} fg={PAPER} rot={-2} />
      </Cam>
      {cardIn ? (
        <Card at={year} x={1320} y={260} w={540} h={420} rot={-1.5} color={INK}>
          <div style={{position: 'absolute', inset: 0, padding: '34px 40px', fontFamily: SANS, fontWeight: 900, color: PAPER}}>
            <div style={{fontSize: 38, lineHeight: 1.3}}>40 岁：一整年跟所有朋友</div>
            <div style={{fontSize: 96, fontFamily: NUM, fontWeight: 800, color: YEL, marginTop: 10}}>
              ≈ {Math.round(yearH * prog(f, T(year) + 10, 26))}
              <span style={{fontFamily: SANS, fontWeight: 900, fontSize: 44, marginLeft: 12}}>小时</span>
            </div>
            <div style={{fontSize: 38, lineHeight: 1.35, marginTop: 10, opacity: prog(f, T(A(3, '刚好够')), 10), whiteSpace: 'pre-line'}}>{'刚好够交一个好朋友\n（200 小时）'}</div>
          </div>
        </Card>
      ) : null}
    </AbsoluteFill>
  );
};

// ⑤ 40 岁这一天跟谁在一起（分钟）
const WHO = data.who40 as Array<[string, number]>;
const WHO_PHRASE: Record<string, string> = {孩子: '跟孩子', 伴侣: '跟伴侣', 同事: '跟同事', 独处: '自己一个人', 其他家人: '朋友排在最后', 朋友: '朋友排在最后'};
const B4: React.FC = () => {
  const {f, T} = useB();
  const max = 310;
  const RY0 = 200;
  const RH = 116;
  return (
    <AbsoluteFill>
      <ColorField color={INK} dots="tr" seed={9} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={A(4, '时间都去哪')} text="时间都去哪了？" x={64} y={60} size={58} bg={YEL} fg={INK} rot={-3} />
        <Strip at={A(4, '一个典型的')} text="美国 · 40 岁的一天，跟谁在一起" x={560} y={74} size={40} bg={PAPER} fg={INK} rot={1} />
        {WHO.map(([name, v], i) => {
          const at = A(4, WHO_PHRASE[name]) + (name === '其他家人' ? -0.3 : 0);
          const y = RY0 + i * RH;
          const p = prog(f, T(at), 22);
          const w = (v / max) * 1150 * p;
          const isF = name === '朋友';
          return (
            <React.Fragment key={name}>
              <Txt at={at - 0.1} text={name} x={60} y={y + 8} w={220} align="right" size={46} color={isF ? RED : PAPER} weight={900} />
              <div style={{position: 'absolute', left: 310, top: y + 6, width: w, height: 70, background: isF ? RED : name === '其他家人' ? '#555' : GREY, filter: `url(#torn)`, opacity: p > 0 ? 1 : 0}}>
                <div style={{position: 'absolute', inset: 0, ...dotScreen('rgba(0,0,0,.22)')}} />
              </div>
              {p > 0 ? <NumChip at={at + 0.2} value={v} suffix="分钟" x={310 + w + 20} y={y + 10} size={50} bg={isF ? RED : PAPER} fg={isF ? PAPER : INK} rot={isF ? -4 : -1} dur={16} /> : null}
            </React.Fragment>
          );
        })}
        <Loop at={A(4, '32 分钟')} cx={200} cy={RY0 + 5 * RH + 40} rx={130} ry={62} color={YEL} w={8} seed="who" />
      </Cam>
    </AbsoluteFill>
  );
};

// ⑥ 一生 1.8 万小时（累计）
const CUM = data.cum as Array<[number, number]>;
const B6: React.FC = () => {
  const {f, T} = useB();
  const x0 = 200;
  const x1 = 1260;
  const y0 = 810;
  const y1 = 230;
  const X = (a: number) => x0 + ((a - 15) / 65) * (x1 - x0);
  const Y = (h: number) => y0 - (h / 19000) * (y0 - y1);
  const add = A(6, '把每个年龄');
  const total = A(6, '1.8 万');
  const third = A(6, '其中三分之一');
  const drawAge = interpolate(f, [T(add) + 10, T(total)], [15, 80], {...clamp, easing: Easing.inOut(Easing.quad)});
  const pts = CUM.filter(([a]) => a <= drawAge);
  const area = pts.length > 1 ? `M${X(15)},${y0} ` + pts.map(([a, h]) => `L${X(a)},${Y(h)}`).join(' ') + ` L${X(pts[pts.length - 1][0])},${y0} Z` : '';
  const yp = prog(f, T(third), 20);
  const young = CUM.filter(([a]) => a <= 24);
  const youngArea = `M${X(15)},${y0} ` + young.map(([a, h]) => `L${X(a)},${Y(h)}`).join(' ') + ` L${X(24)},${y0} Z`;
  return (
    <AbsoluteFill>
      <ColorField color={RICE} dots="tl" seed={10} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Head at={add} text="一生跟朋友在一起的时间" />
        <Txt at={add + 0.3} text="15–80 岁累计，小时" x={760} y={84} size={34} color={INK} />
        <Svg>
          {[0, 5000, 10000, 15000].map((h) => (
            <g key={h} opacity={prog(f, T(add), 12)}>
              <line x1={x0} x2={x1} y1={Y(h)} y2={Y(h)} stroke={INK} strokeOpacity={h ? 0.15 : 0.8} strokeWidth={h ? 2 : 4} />
              <text x={x0 - 14} y={Y(h) + 10} textAnchor="end" fontFamily={NUM} fontWeight={700} fontSize={26} fill={GREY}>
                {h ? `${h / 10000}万` : 0}
              </text>
            </g>
          ))}
          {[15, 24, 40, 60, 80].map((a) => (
            <text key={a} x={X(a)} y={y0 + 46} textAnchor="middle" fontFamily={NUM} fontWeight={700} fontSize={30} fill={GREY} opacity={prog(f, T(add), 12)}>
              {a}
            </text>
          ))}
          {area ? <path d={area} fill={INK} fillOpacity={0.85} /> : null}
          {yp > 0 ? <path d={youngArea} fill={RED} opacity={yp} /> : null}
        </Svg>
        <NumChip at={total} value={1.8} digits={1} prefix="≈ " suffix="万小时" x={1330} y={280} size={110} bg={RED} fg={PAPER} rot={-3} dur={20} />
        <Strip at={third + 0.3} text="15–24 岁这十年：三分之一" x={1330} y={500} size={44} bg={RED} fg={PAPER} rot={-2} />
      </Cam>
    </AbsoluteFill>
  );
};

// ⑦ 中国居民：社会交往 24 分钟 / 天
const B7: React.FC = () => {
  const {f, T} = useB();
  const s = A(7, '国家统计局');
  const v = A(7, '24 分钟');
  const inc = A(7, '这里的社会交往');
  const cx = 620;
  const cy = 550;
  const R = 230;
  const sweep = prog(f, T(s), 30, INOUT);
  const slice = prog(f, T(v), 20) * ((24 / 1440) * 360);
  const arc = (deg: number, r: number) => {
    const a = (deg - 90) * (Math.PI / 180);
    return `${cx + Math.cos(a) * r},${cy + Math.sin(a) * r}`;
  };
  return (
    <AbsoluteFill>
      <ColorField color={PAPER} dots="br" seed={11} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={S0(7) + 0.1} text="那么中国呢？" x={64} y={60} size={60} bg={RED} fg={PAPER} rot={-3} />
        <Txt at={s} text="国家统计局 2018 年全国时间利用调查" x={520} y={80} size={36} color={INK} weight={900} />
        <Svg>
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="#DCD5C6" strokeWidth={110} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - sweep} transform={`rotate(-90 ${cx} ${cy})`} />
          {slice > 0 ? <path d={`M${cx},${cy} L${arc(0, R + 55)} A${R + 55},${R + 55} 0 0 1 ${arc(slice, R + 55)} Z`} fill={RED} /> : null}
          <circle cx={cx} cy={cy} r={R - 55} fill={PAPER} />
          {[0, 6, 12, 18].map((h) => (
            <text key={h} x={arc((h / 24) * 360, R + 95).split(',')[0]} y={+arc((h / 24) * 360, R + 95).split(',')[1] + 12} textAnchor="middle" fontFamily={NUM} fontWeight={700} fontSize={30} fill={GREY} opacity={sweep}>
              {h === 0 ? '24 时' : `${h}`}
            </text>
          ))}
        </Svg>
        <NumChip at={v} value={24} suffix="分钟" x={cx} y={cy - 80} size={104} bg={RED} fg={PAPER} rot={-2} center dur={18} />
        <Txt at={v + 0.3} text="社会交往" x={cx - 200} y={cy + 44} w={400} align="center" size={42} color={INK} weight={900} />
        <Txt at={s + 0.3} text="一天 1440 分钟" x={1100} y={260} size={44} color={GREY} weight={900} />
        {['见面', '打电话', '网上聊天'].map((t, i) => (
          <Strip key={t} at={inc + 0.5 + i * 0.45} text={t} x={1100 + i * 230} y={440 + (i % 2) * 30} size={50} bg={i === 0 ? INK : YEL} fg={i === 0 ? PAPER : INK} rot={i % 2 ? 3 : -3} />
        ))}
        <Strip at={A(7, '对象也不只是朋友')} text="对象也不只是朋友" x={1120} y={640} size={48} bg={PAPER} fg={RED} rot={-1} />
      </Cam>
    </AbsoluteFill>
  );
};

// ⑧ ISSP 2017：跟最亲密的朋友多久联系一次（中国大陆，按年龄）
const AGES = ['18–29', '30–44', '45–59', '60+'];
const WEEKLY = [79.9, 60.6, 42.8, 33.0];
const NOFRIEND = [0.8, 5.6, 13.0, 20.8];
const Columns: React.FC<{at: number[]; vals: number[]; color: string; x0: number; y0: number; h: number; max: number; label?: boolean; hl?: number}> = ({at, vals, color, x0, y0, h, max}) => {
  const {f, T} = useB();
  return (
    <>
      {vals.map((v, i) => {
        const p = prog(f, T(at[i]), 20);
        const ch = (v / max) * h * p;
        const x = x0 + i * 210;
        return (
          <React.Fragment key={i}>
            <div style={{position: 'absolute', left: x, top: y0 - ch, width: 140, height: ch, background: color, filter: 'url(#torn)'}}>
              <div style={{position: 'absolute', inset: 0, ...dotScreen('rgba(0,0,0,.2)')}} />
            </div>
            {p > 0 ? <NumChip at={at[i] + 0.1} value={Math.round(v)} suffix="%" x={x + 70} y={y0 - ch - 84} size={54} bg={PAPER} fg={INK} rot={i % 2 ? 2 : -2} center dur={14} /> : null}
            <Txt at={at[0] - 0.3} text={AGES[i]} x={x - 25} y={y0 + 12} w={190} align="center" size={32} font="num" color={INK} weight={800} />
          </React.Fragment>
        );
      })}
    </>
  );
};
const B8a: React.FC = () => {
  const q = A(8, '想一想');
  return (
    <AbsoluteFill>
      <ColorField color={BLUE} dots="tl" seed={12} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.05}, {at: 150, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={S0(8) + 0.1} text="ISSP 2017" x={64} y={90} size={72} bg={YEL} fg={INK} rot={-3} font="num" />
        <Txt at={S0(8) + 0.5} text="国际社会调查项目" x={74} y={220} size={44} color={PAPER} weight={900} />
        <Card at={q - 0.2} x={640} y={250} w={1100} h={460} rot={-1.5}>
          <div style={{position: 'absolute', inset: 0, padding: '50px 60px', fontFamily: SERIF, fontWeight: 900, fontSize: 64, lineHeight: 1.45, color: INK}}>
            <span style={{color: RED, fontSize: 110, lineHeight: 0.5}}>“</span>
            <br />
            想一想你联系最多的那位亲密朋友，你们多久联系一次？
          </div>
        </Card>
      </Cam>
    </AbsoluteFill>
  );
};
const B8b: React.FC = () => {
  const {f, T} = useB();
  const a = [A(8, '中国大陆 18 到 29'), A(8, '30 到 44 岁是'), A(8, '45 到 59 岁'), A(8, '60 岁以上 33')];
  const opt = A(8, '同一题里');
  const n0 = A(8, '在 18 到 29 岁里');
  const n3 = A(8, '到 60 岁以上是');
  const nf = [n0, n0 + 0.5, n3 - 0.6, n3];
  const shift = prog(f, T(opt), 24, INOUT);
  return (
    <AbsoluteFill>
      <ColorField color={PAPER} dots="tr" seed={13} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.04}, {at: T(opt), cx: 50, cy: 50, scale: 1.04}, {at: T(opt) + 30, cx: 50, cy: 50, scale: 1}]}>
        <div style={{position: 'absolute', inset: 0, transform: `translateX(${-shift * 30}px)`, opacity: 1 - 0.35 * shift}}>
          <Head at={a[0] - 0.2} text="至少每周联系一次" bg={INK} />
          <Txt at={a[0]} text="中国大陆，按年龄" x={70} y={160} size={32} color={INK} />
          <Columns at={a} vals={WEEKLY} color={INK} x0={120} y0={820} h={500} max={85} />
        </div>
        {shift > 0 ? (
          <>
            <div style={{position: 'absolute', left: 1000, top: 200, width: 6, height: 660, background: INK, opacity: 0.15 * shift}} />
            <Strip at={opt + 0.4} text="「我没有亲密朋友」" x={1060} y={70} size={56} bg={RED} fg={PAPER} rot={-2} />
            <Columns at={nf} vals={NOFRIEND} color={RED} x0={1080} y0={820} h={500} max={25} />
          </>
        ) : null}
      </Cam>
    </AbsoluteFill>
  );
};

// ⑨ 没有亲密朋友：30 个国家和地区
const NOF = data.noFriend as Array<[string, number]>;
const Ranking: React.FC<{rows: Array<[string, number]>; at: number; x: number; y: number; rowH: number; max: number; barW: number; hl: Record<string, number>; red: string; size?: number; dark?: boolean; i0?: number}> = ({rows, at, x, y, rowH, max, barW, hl, red, size = 30, dark = false, i0 = 0}) => {
  const {f, T} = useB();
  return (
    <>
      {rows.map(([name, v], j) => {
        const i = j + i0;
        const p = prog(f, T(at) + i * 2, 18);
        if (p <= 0) return null;
        const isRed = name === red;
        const hAt = hl[name];
        const hp = hAt !== undefined ? prog(f, T(hAt), 10) : 0;
        const col = isRed ? RED : hp > 0 ? YEL : dark ? '#5a5a5a' : '#BDB6A6';
        const txt = isRed ? (dark ? PAPER : RED) : hp > 0 ? (dark ? YEL : INK) : dark ? '#bbb' : '#6b665c';
        return (
          <div key={name} style={{position: 'absolute', left: x, top: y + j * rowH, height: rowH, display: 'flex', alignItems: 'center', opacity: p}}>
            <div style={{width: 200, textAlign: 'right', paddingRight: 18, fontFamily: SANS, fontWeight: isRed || hp > 0 ? 900 : 700, fontSize: size * (isRed || hp > 0 ? 1.12 : 1), color: txt}}>{name}</div>
            <div style={{width: (v / max) * barW * p, height: rowH * 0.62, background: col}} />
            <div style={{marginLeft: 12, fontFamily: NUM, fontWeight: 800, fontSize: size * (isRed || hp > 0 ? 1.12 : 0.95), color: txt}}>{v.toFixed(1)}</div>
          </div>
        );
      })}
    </>
  );
};
/** a 30-row ranking in two columns of 15 */
const Ranking2: React.FC<{rows: Array<[string, number]>; at: number; y: number; rowH: number; max: number; hl: Record<string, number>; red: string; size?: number; dark?: boolean}> = ({rows, at, y, rowH, max, hl, red, size = 30, dark = false}) => {
  const half = Math.ceil(rows.length / 2);
  return (
    <>
      <Ranking rows={rows.slice(0, half)} at={at} x={40} y={y} rowH={rowH} max={max} barW={520} hl={hl} red={red} size={size} dark={dark} />
      <Ranking rows={rows.slice(half)} at={at} i0={half} x={960} y={y} rowH={rowH} max={max} barW={520} hl={hl} red={red} size={size} dark={dark} />
    </>
  );
};
const B9: React.FC = () => {
  const {f, T} = useB();
  const s = A(9, '把 30 个');
  const cn = A(9, '中国大陆占');
  const one = A(9, '差不多每 8 个');
  const hl = {美国: A(9, '美国是'), 日本: A(9, '日本 4.6'), 中国台湾: A(9, '中国台湾 4.0')};
  const dim = prog(f, T(one), 20);
  return (
    <AbsoluteFill>
      <ColorField color={INK} dots="tr" seed={14} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={s} text="回答「我没有亲密朋友」的比例" x={64} y={60} size={48} bg={RED} fg={PAPER} rot={-2} />
        <Txt at={s + 0.3} text="ISSP 2017 · 30 个国家和地区" x={70} y={150} size={30} color={PAPER} />
        <div style={{position: 'absolute', inset: 0, opacity: 1 - dim * 0.85}}>
          <Ranking2 rows={NOF} at={s + 0.2} y={215} rowH={44} max={13} hl={hl} red="中国大陆" dark />
        </div>
        <NumChip at={cn + 0.2} value={12.8} digits={1} suffix="% · 30 个里最高" x={900} y={130} size={60} bg={RED} fg={PAPER} rot={-3} dur={16} />
      </Cam>
      {dim > 0 ? (
        <>
          <Svg>
            {new Array(8).fill(0).map((_, i) => {
              const t = f - T(one) - i * 3;
              if (t < 0) return null;
              const x = 225 + i * 210;
              const y = 520;
              const s0 = pop(t);
              const isZero = i === 5;
              return (
                <g key={i} transform={`translate(${x},${y}) scale(${s0})`}>
                  <circle cx={0} cy={-70} r={46} fill={isZero ? RED : PAPER} />
                  <path d="M -70 60 Q -70 -10 0 -10 Q 70 -10 70 60 Z" fill={isZero ? RED : PAPER} />
                  {isZero ? (
                    <text x={0} y={-48} textAnchor="middle" fontFamily={NUM} fontWeight={800} fontSize={66} fill={PAPER}>
                      0
                    </text>
                  ) : null}
                </g>
              );
            })}
          </Svg>
          <Strip at={one + 0.8} text="每 8 个人里，就有 1 个写 0" center x={0} y={700} size={64} bg={YEL} fg={INK} rot={-2} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

// ⑩ 心情低落先找谁：30 个国家和地区
const TF = data.turnFriend as Array<[string, number]>;
const B10: React.FC = () => {
  const {f, T} = useB();
  const q = A(10, '心情最不好');
  const cn = A(10, '中国大陆受访者');
  const fam = A(10, '69.8%');
  const fr = A(10, '21.9%');
  const rank = A(10, '在 30 个国家');
  const none = A(10, '还有 4.1%');
  const segs: Array<[string, number, string, number]> = [
    ['家人', 69.8, BLUE, fam],
    ['好友', 21.9, RED, fr],
    ['没有人', 4.1, INK, none],
    ['', 4.2, GREY, none],
  ];
  const up = prog(f, T(rank), 22, INOUT);
  return (
    <AbsoluteFill>
      <ColorField color={RICE} dots="bl" seed={15} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={q} text="心情最不好的时候，先找谁？" x={64} y={60} size={54} bg={INK} fg={PAPER} rot={-2} />
        <div style={{position: 'absolute', inset: 0, transform: `translateY(${-up * 80}px)`, opacity: 1 - up}}>
          <Txt at={cn} text="中国大陆" x={90} y={310} size={50} color={INK} weight={900} />
          <div style={{position: 'absolute', left: 90, top: 390, width: 1740, height: 160, display: 'flex', filter: `url(#torn) ${shadow(8)}`}}>
            {segs.map(([name, v, col, at], i) => {
              const p = prog(f, T(at), 18);
              return (
                <div key={i} style={{position: 'relative', width: `${v * p}%`, height: '100%', background: col}}>
                  <div style={{position: 'absolute', inset: 0, ...dotScreen('rgba(0,0,0,.16)')}} />
                  {name && v > 10 ? (
                    <div style={{position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', fontFamily: SANS, fontWeight: 900, fontSize: 42, color: PAPER, opacity: p}}>
                      <div>{name}</div>
                      <div style={{fontFamily: NUM, fontWeight: 800, fontSize: 50}}>{v}%</div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <Strip at={none + 0.2} text="没有人 4.1%" x={1500} y={590} size={46} bg={INK} fg={PAPER} rot={3} />
        </div>
        {up > 0 ? (
          <>
            <Txt at={rank} text="第一个找亲密朋友的比例 · 30 个国家和地区" x={70} y={150} size={30} color={GREY} weight={700} />
            <Ranking2 rows={TF} at={rank + 0.1} y={210} rowH={44} max={55} hl={{}} red="中国大陆" size={28} />
            <NumChip at={rank + 1.4} value={26} prefix="第 " suffix="位" x={1500} y={110} size={80} bg={RED} fg={PAPER} rot={-3} dur={16} />
          </>
        ) : null}
      </Cam>
    </AbsoluteFill>
  );
};

// ⑪ 先找好友 / 先找家人，按年龄（中国大陆）
const FR_AGE = [56.8, 28.8, 16.5, 9.3];
const FA_AGE = [37.4, 64.3, 75.6, 80.4];
const B11: React.FC = () => {
  const {f, T} = useB();
  const s = A(11, '中国大陆 18 到 29');
  const fam = A(11, '第一个找家人的比例');
  const young = A(11, '年轻时');
  const old = A(11, '年纪越大');
  const X = (i: number) => 280 + i * 300;
  const Y = (v: number) => 810 - (v / 90) * 600;
  const draw = (at: number, vals: number[], col: string, key: string) => {
    const p = interpolate(f, [T(at), T(at) + 50], [0, 3], {...clamp, easing: INOUT});
    const pts: string[] = [];
    for (let i = 0; i <= Math.floor(p); i++) pts.push(`${X(i)},${Y(vals[i])}`);
    const k = Math.floor(p);
    if (k < 3) {
      const fr = p - k;
      pts.push(`${X(k) + (X(k + 1) - X(k)) * fr},${Y(vals[k] + (vals[k + 1] - vals[k]) * fr)}`);
    }
    return (
      <g key={key}>
        {p > 0 ? <polyline points={pts.join(' ')} fill="none" stroke={col} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {vals.map((v, i) => (p >= i ? <circle key={i} cx={X(i)} cy={Y(v)} r={18 * pop((f - T(at)) - i * 16)} fill={col} stroke={PAPER} strokeWidth={5} /> : null))}
      </g>
    );
  };
  return (
    <AbsoluteFill>
      <ColorField color={PAPER} dots="tl" seed={16} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Head at={S0(11)} text="心情低落，第一个找谁" />
        <Txt at={S0(11) + 0.3} text="中国大陆，按年龄" x={720} y={84} size={34} color={INK} />
        <Svg>
          {[0, 20, 40, 60, 80].map((v) => (
            <g key={v} opacity={prog(f, T(S0(11)), 12)}>
              <line x1={210} x2={1250} y1={Y(v)} y2={Y(v)} stroke={INK} strokeOpacity={v ? 0.12 : 0.7} strokeWidth={v ? 2 : 4} />
              <text x={195} y={Y(v) + 10} textAnchor="end" fontFamily={NUM} fontWeight={700} fontSize={26} fill={GREY}>
                {v}%
              </text>
            </g>
          ))}
          {AGES.map((a, i) => (
            <text key={a} x={X(i)} y={Y(0) + 52} textAnchor="middle" fontFamily={NUM} fontWeight={800} fontSize={34} fill={INK} opacity={prog(f, T(S0(11)), 12)}>
              {a}
            </text>
          ))}
          {draw(s, FR_AGE, RED, 'fr')}
          {draw(fam, FA_AGE, BLUE, 'fa')}
        </Svg>
        <NumChip at={s + 0.3} value={57} suffix="%" x={X(0) - 60} y={Y(FR_AGE[0]) - 110} size={56} bg={RED} fg={PAPER} rot={-3} dur={12} />
        <NumChip at={A(11, '只有 9%')} value={9} suffix="%" x={X(3) - 40} y={Y(FR_AGE[3]) + 26} size={56} bg={RED} fg={PAPER} rot={2} dur={8} />
        <Strip at={s + 0.6} text="先找好友" x={X(0) + 90} y={Y(FR_AGE[0]) - 20} size={40} bg={RED} fg={PAPER} rot={2} />
        <NumChip at={fam + 0.2} value={37} suffix="%" x={X(0) - 60} y={Y(FA_AGE[0]) + 28} size={48} bg={BLUE} fg={PAPER} rot={2} dur={10} />
        <NumChip at={fam + 1.6} value={80} suffix="%" x={X(3) + 40} y={Y(FA_AGE[3]) - 40} size={56} bg={BLUE} fg={PAPER} rot={-2} dur={12} />
        <Strip at={fam + 0.5} text="先找家人" x={X(2) - 60} y={Y(FA_AGE[2]) - 110} size={40} bg={BLUE} fg={PAPER} rot={-2} />
        <Strip at={young} text="年轻时：心里有事先找朋友" x={1330} y={380} size={38} bg={INK} fg={PAPER} rot={-1} />
        <Strip at={old} text="年纪越大：只剩家人，或者空着" x={1290} y={480} size={38} bg={YEL} fg={INK} rot={1} />
      </Cam>
    </AbsoluteFill>
  );
};

// ⑫ 朋友要维护：英国高中毕业生（示意）+ 荷兰 7 年追踪
const B12a: React.FC = () => {
  const {f, T} = useB();
  const s = A(12, '邓巴和学生');
  const down = A(12, '跟老朋友的亲密感');
  const up = A(12, '家人这边');
  const X0 = 200;
  const X1 = 1300;
  const BY = 830;
  const pd = prog(f, T(down), 40, INOUT);
  const pu = prog(f, T(up), 40, INOUT);
  return (
    <AbsoluteFill>
      <ColorField color={YEL} dots="tr" seed={17} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Letters at={S0(12) + 0.1} text="朋友要维护" x={64} y={44} size={84} styles={CHIP_POP} seed="m1" per={3} />
        <Txt at={s} text="邓巴跟踪英国高中毕业生（示意）" x={70} y={180} size={34} color={INK} weight={900} />
        <Svg>
          <line x1={X0} x2={X1} y1={BY} y2={BY} stroke={INK} strokeWidth={4} opacity={prog(f, T(s), 10)} />
          <text x={X0} y={BY + 50} fontFamily={SANS} fontWeight={700} fontSize={32} fill={INK} opacity={prog(f, T(s), 10)}>
            高中毕业
          </text>
          <text x={X1} y={BY + 50} textAnchor="end" fontFamily={SANS} fontWeight={700} fontSize={32} fill={INK} opacity={prog(f, T(s), 10)}>
            上大学 / 开始工作
          </text>
          {pd > 0 ? <path d={`M${X0},360 C ${X0 + 400},375 ${X0 + 600},${360 + 320 * pd} ${X0 + (X1 - X0) * pd},${360 + 360 * pd}`} fill="none" stroke={RED} strokeWidth={14} strokeLinecap="round" /> : null}
          {pu > 0 ? <path d={`M${X0},540 C ${X0 + 400},532 ${X0 + 600},${540 - 190 * pu} ${X0 + (X1 - X0) * pu},${540 - 230 * pu}`} fill="none" stroke={BLUE} strokeWidth={14} strokeLinecap="round" /> : null}
        </Svg>
        <Strip at={down + 0.8} text="老朋友：亲密感往下掉" x={1340} y={680} size={42} bg={RED} fg={PAPER} rot={-2} />
        <Strip at={up + 0.6} text="家人：不降反升" x={1340} y={270} size={42} bg={BLUE} fg={PAPER} rot={2} />
      </Cam>
    </AbsoluteFill>
  );
};

const B12b: React.FC = () => {
  const {f, T} = useB();
  const s = A(12, '荷兰一项');
  const swap = A(12, '里面的人却换了');
  const p48 = A(12, '只有 48%');
  const p30 = A(12, '只有 30%');
  const year = A(12, '换算到每一年');
  const N = 100;
  // which dots stay (48) and which of those stay in place (30): deterministic shuffle
  const order = new Array(N).fill(0).map((_, i) => i).sort((a, b) => random(`nl-${a}`) - random(`nl-${b}`));
  const stay = new Set(order.slice(0, 48));
  const same = new Set(order.slice(0, 30));
  const sp = prog(f, T(swap), 40, INOUT);
  const cell = 66;
  const gx = 1400 - 4.5 * cell;
  const gy = 210;
  return (
    <AbsoluteFill>
      <ColorField color={INK} dots="bl" seed={18} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={s} text="荷兰 · 7 年后再问同一批人" x={64} y={70} size={52} bg={YEL} fg={INK} rot={-2} />
        <Txt at={s + 0.4} text="当年重要事情的商量对象和帮手" x={70} y={190} size={36} color={PAPER} />
        <Txt at={A(12, '圈子的大小几乎没变')} text="圈子大小：几乎没变" x={70} y={250} size={36} color={YEL} />
        <Svg>
          {new Array(N).fill(0).map((_, i) => {
            const x = gx + (i % 10) * cell;
            const y = gy + Math.floor(i / 10) * cell;
            const t = f - T(s) - Math.round(random(`nl-in-${i}`) * 20);
            if (t < 0) return null;
            const isStay = stay.has(i);
            const d = random(`nl-sw-${i}`) * 0.6;
            const q = Math.max(0, Math.min(1, (sp - d) / 0.4));
            const col = isStay ? RED : q > 0.5 ? '#777' : RED;
            const r = isStay ? 23 : 23 * Math.abs(1 - 2 * q);
            const p30p = prog(f, T(p30) + Math.round(random(`nl-30-${i}`) * 15), 10);
            const p48p = prog(f, T(p48), 12);
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={r * pop(t)} fill={col} opacity={isStay ? 1 : 0.9 - 0.25 * p48p} />
                {same.has(i) && p30p > 0 ? <circle cx={x} cy={y} r={31} fill="none" stroke={YEL} strokeWidth={5} opacity={p30p} /> : null}
              </g>
            );
          })}
        </Svg>
        <NumChip at={p48 + 0.2} value={48} suffix="% 还在圈子里" x={70} y={400} size={72} bg={RED} fg={PAPER} rot={-2} dur={16} />
        <NumChip at={p30 + 0.2} value={30} suffix="% 还在原来的位置" x={100} y={530} size={62} bg={YEL} fg={INK} rot={1} dur={14} />
        <Strip at={year + 0.2} text="每年约一成，悄悄淡出" x={70} y={700} size={56} bg={PAPER} fg={INK} rot={-2} />
      </Cam>
    </AbsoluteFill>
  );
};

// ⑬ 288 小时
/** 18 days × 16 waking hours = 288 cells; `lit` cells filled in order (column = day) */
const Grid288: React.FC<{x: number; y: number; cell: number; fill: number; color?: string; over?: number; overColor?: string; dimTo?: number; dimP?: number; dark?: boolean}> = ({x, y, cell, fill, color = RED, over, overColor = YEL, dimTo, dimP = 0, dark = false}) => {
  const g = cell * 0.14;
  return (
    <Svg>
      {new Array(288).fill(0).map((_, i) => {
        const d = Math.floor(i / 16);
        const h = i % 16;
        const on = i < fill;
        const partial = !on && i < fill + 1 ? fill - i : 0;
        let col = on || partial ? color : dark ? '#3a3a3a' : '#D8D1C1';
        if (on && over !== undefined && i >= over) col = overColor;
        let op = on ? 1 : partial ? partial : 1;
        if (dimTo !== undefined && dimP > 0 && i >= dimTo) {
          op = 1 - 0.85 * dimP;
        }
        return <rect key={i} x={x + d * cell + g / 2} y={y + h * cell + g / 2} width={cell - g} height={cell - g} fill={col} opacity={op} rx={3} />;
      })}
    </Svg>
  );
};
const GC = 40; // grid cell for 288 boards: 18 × 40 = 720 wide, 16 × 40 = 640 tall
const GX = 190;
const GY = 210;
const B13a: React.FC = () => {
  const {f, T} = useB();
  const train = A(13, '回到');
  const pairs = A(13, '四对老朋友');
  const days = A(13, '18 天，按每天');
  const total = A(13, '一共 288');
  const more = A(13, '比「好朋友');
  const fill = interpolate(f, [T(days) + 10, T(total) + 20], [0, 288], {...clamp, easing: Easing.inOut(Easing.quad)});
  const gridIn = prog(f, T(days) - 6, 16);
  return (
    <AbsoluteFill>
      <ColorField color={PAPER} dots="tr" seed={19} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.06}, {at: T(days), cx: 50, cy: 50, scale: 1.06}, {at: T(days) + 30, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={train} text="那趟高原列车" x={64} y={60} size={60} bg={INK} fg={PAPER} rot={-2} />
        <div style={{position: 'absolute', inset: 0, opacity: 1 - gridIn}}>
          {[0, 1, 2, 3].map((i) => {
            const t = f - T(pairs) - i * 5;
            const x = 360 + i * 400;
            const y = 420;
            return t >= 0 ? (
              <Svg key={i}>
                <g transform={`translate(${x},${y}) scale(${pop(t)})`}>
                  <circle cx={-55} cy={-40} r={40} fill={RED} />
                  <path d="M -115 90 Q -115 15 -55 15 Q 5 15 5 90 Z" fill={RED} />
                  <circle cx={55} cy={-40} r={40} fill={INK} />
                  <path d="M -5 90 Q -5 15 55 15 Q 115 15 115 90 Z" fill={INK} />
                </g>
              </Svg>
            ) : null;
          })}
          <Strip at={A(13, '有的断联两三年')} text="断联两三年" x={420} y={640} size={52} bg={YEL} fg={INK} rot={-2} />
          <Strip at={A(13, '有的将近二十年')} text="将近二十年" x={1080} y={680} size={52} bg={RED} fg={PAPER} rot={2} />
        </div>
        {gridIn > 0 ? (
          <div style={{position: 'absolute', inset: 0, opacity: gridIn}}>
            <Txt at={days} text="18 天 × 每天清醒 16 小时" x={1000} y={230} size={44} color={INK} weight={900} />
            <Grid288 x={GX} y={GY} cell={GC} fill={fill} over={f >= T(more) ? 200 : undefined} />
            <Txt at={days} text="← 18 天 →" x={GX} y={GY + 16 * GC + 8} w={18 * GC} align="center" size={30} color={GREY} />
            <NumChip at={total} value={288} suffix="小时" x={1000} y={340} size={130} bg={RED} fg={PAPER} rot={-2} dur={20} />
            <Strip at={more} text="好朋友 200 小时 ＋ 多出一截" x={1010} y={560} size={44} bg={YEL} fg={INK} rot={-1} />
          </div>
        ) : null}
      </Cam>
    </AbsoluteFill>
  );
};

const FM_AT = (age: number) => FM.find(([a]) => a === age)![1];
const TO288 = [
  {label: '18 岁', days: (288 * 60) / FM_AT(18), text: '约 5 个月', phrase: '18 岁的人'},
  {label: '30 岁', days: (288 * 60) / FM_AT(30), text: '约一年', phrase: '30 岁'},
  {label: '40 岁', days: (288 * 60) / FM_AT(40), text: '一年半', phrase: '40 岁'},
  {label: '中国平均', days: (288 * 60) / 24, text: '两年', phrase: '按中国居民'},
];
const B13b: React.FC = () => {
  const {f, T} = useB();
  const s = A(13, '如果放回平常');
  const MX = 62; // px per month
  const L = 260;
  return (
    <AbsoluteFill>
      <ColorField color={BLUE} dots="bl" seed={20} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={s} text="平常的日子里，攒满 288 小时要多久" x={50} y={60} size={48} bg={PAPER} fg={INK} rot={-2} />
        <Txt at={s + 0.3} text="按每天跟朋友相处的时间算" x={1080} y={80} size={34} color={PAPER} />
        {/* month ruler */}
        <Svg>
          {[0, 6, 12, 18, 24].map((m) => (
            <g key={m} opacity={prog(f, T(s), 12)}>
              <line x1={L + m * MX} x2={L + m * MX} y1={190} y2={850} stroke={PAPER} strokeOpacity={m ? 0.2 : 0.8} strokeWidth={m ? 2 : 4} />
              <text x={L + m * MX} y={895} textAnchor="middle" fontFamily={NUM} fontWeight={700} fontSize={30} fill={PAPER} opacity={0.75}>
                {m ? `${m / 12} 年` : 0}
              </text>
            </g>
          ))}
        </Svg>
        {TO288.map((r, i) => {
          const at = A(13, r.phrase);
          const p = prog(f, T(at), 26);
          const w = (r.days / 30.4) * MX * p;
          const y = 220 + i * 160;
          const last = i === 3;
          return (
            <React.Fragment key={i}>
              <Txt at={at - 0.2} text={r.label} x={20} y={y + 8} w={L - 40} align="right" size={42} color={last ? YEL : PAPER} weight={900} />
              <div style={{position: 'absolute', left: L, top: y, width: w, height: 90, background: last ? RED : PAPER, filter: 'url(#torn)'}}>
                <div style={{position: 'absolute', inset: 0, ...dotScreen('rgba(0,0,0,.16)')}} />
              </div>
              <Strip at={at + 0.5} text={r.text} x={Math.min(L + w + 20, 1560)} y={y + 14} size={50} bg={last ? YEL : INK} fg={last ? INK : PAPER} rot={-2} />
            </React.Fragment>
          );
        })}
      </Cam>
    </AbsoluteFill>
  );
};

const B13c: React.FC = () => {
  const {f, T} = useB();
  const s = A(13, '同样是 18 天');
  const nbs = A(13, '按国家统计局');
  const seven = A(13, '7 个多小时');
  const dp = prog(f, T(seven), 30, INOUT);
  const lit = Math.round((24 * 18) / 60 * 10) / 10; // 7.2 h
  return (
    <AbsoluteFill>
      <ColorField color={INK} dots="tr" seed={21} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={s} text="同样是 18 天" x={64} y={60} size={60} bg={YEL} fg={INK} rot={-2} />
        {/* show 288 as one block of time, then keep only 7.2 cells lit */}
        <Grid288 x={GX} y={GY} cell={GC} fill={288} dimTo={Math.ceil(lit)} dimP={dp} dark />
        <Strip at={s + 1.2} text="车上：288 小时" x={1010} y={400} size={60} bg={RED} fg={PAPER} rot={-2} out={seven - 0.1} />
        <Txt at={nbs} text="普通中国人这 18 天的社会交往" x={1010} y={240} size={42} color={PAPER} weight={900} />
        <NumChip at={seven + 0.3} value={7.2} digits={1} prefix="≈ " suffix="小时" x={1010} y={400} size={130} bg={YEL} fg={INK} rot={-2} dur={18} />
      </Cam>
    </AbsoluteFill>
  );
};

// ⑭ 一笔友谊年金
const B14a: React.FC = () => {
  const {f, T} = useB();
  const s = A(14, '保险精算师');
  const mul = A(14, '乘上这个人');
  const sum = A(14, '再一年一年加起来');
  const swap = A(14, '把钱换成时间');
  const n = 10;
  const sp = prog(f, T(sum), 36, INOUT);
  const sw = prog(f, T(swap), 16);
  return (
    <AbsoluteFill>
      <ColorField color={RICE} dots="tl" seed={22} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={s} text="精算师怎么算一份养老金" x={64} y={60} size={54} bg={INK} fg={PAPER} rot={-2} />
        {new Array(n).fill(0).map((_, i) => {
          const surv = Math.pow(0.86, i);
          const t = f - T(s) - 10 - i * 3;
          if (t < 0) return null;
          const mp = prog(f, T(mul) + i * 3, 18);
          const h0 = 300;
          const h = h0 * (1 - (1 - surv) * mp);
          const x0 = 120 + i * 95;
          const y0 = 680;
          // collect into one stack on the right when summing
          const stackY = 860 - Array.from({length: i}, (_, k) => h0 * (1 - (1 - Math.pow(0.86, k)) * 1)).reduce((a, b) => a + b, 0) * 0.14;
          const x = x0 + (1500 - x0) * sp;
          const y = y0 - h + (stackY - h * 0.14 - (y0 - h)) * sp;
          const hh = h * (1 - 0.86 * sp);
          return (
            <div key={i} style={{position: 'absolute', left: x, top: y, width: 72 + 110 * sp, height: hh, background: sw > 0.5 ? RED : YEL, border: `3px solid ${INK}`, transform: `scale(${pop(t)})`, transformOrigin: '50% 100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: SANS, fontWeight: 900, fontSize: 36, color: sw > 0.5 ? PAPER : INK}}>
              {sp < 0.3 ? (sw > 0.5 ? '时' : '¥') : ''}
            </div>
          );
        })}
        <Txt at={s + 0.6} text={'第 1 年 → 第 10 年…'} x={120} y={700} size={32} color={GREY} out={sum} />
        <Strip at={mul + 0.4} text="× 那一年还活着的概率" x={120} y={190} size={50} bg={RED} fg={PAPER} rot={-2} out={sum + 0.4} />
        <Strip at={sum + 0.5} text="一年一年加起来" x={120} y={260} size={60} bg={INK} fg={PAPER} rot={-2} />
        <div style={{position: 'absolute', left: 120, top: 400, opacity: sw}}>
          <Letters at={swap} text="钱 → 时间" x={0} y={0} size={100} styles={[[YEL, INK], [PAPER, INK], [RED, PAPER]]} seed="sw" per={3} />
        </div>
        <Strip at={A(14, '你和某一个最好的朋友还剩')} text="和某一个最好的朋友，还剩多少小时" x={120} y={600} size={46} bg={PAPER} fg={INK} rot={1} />
      </Cam>
    </AbsoluteFill>
  );
};

const B14b: React.FC = () => {
  const steps = [
    {at: A(14, '每一岁都用'), n: '①', text: '这个年龄一年见几天朋友\n× 见到的那天待多久'},
    {at: A(14, '最里面的 5 个人分走'), n: '②', text: '最里面 5 人分走约 40%\n摊到某一个人：按 8% 粗算'},
    {at: A(14, '再乘上到那一年'), n: '③', text: '× 到那一年，你和这位朋友\n都还健在的概率'},
  ];
  return (
    <AbsoluteFill>
      <ColorField color={YEL} dots="br" seed={23} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Head at={steps[0].at - 0.2} text="每一岁这样算" />
        {steps.map((s, i) => (
          <Card key={i} at={s.at} x={70 + i * 610} y={230 + (i % 2) * 40} w={560} h={520} rot={i % 2 ? 1.2 : -1.2} color={i === 2 ? INK : PAPER}>
            <div style={{position: 'absolute', left: 36, top: 26, fontFamily: NUM, fontWeight: 800, fontSize: 100, color: RED}}>{s.n}</div>
            <div style={{position: 'absolute', left: 36, top: 190, right: 30, fontFamily: SANS, fontWeight: 900, fontSize: 40, lineHeight: 1.5, color: i === 2 ? PAPER : INK, whiteSpace: 'pre-line'}}>{s.text}</div>
          </Card>
        ))}
      </Cam>
    </AbsoluteFill>
  );
};

const REM = data.remain as Array<[number, number, number]>;
const remAt = (age: number) => REM.find(([a]) => a === age)!;
const B14c: React.FC = () => {
  const {f, T} = useB();
  const rows = [
    {age: 30, at: A(14, '一个 30 岁的人'), trips: '一趟半', tAt: A(14, '一趟半')},
    {age: 40, at: A(14, '40 岁，约 315'), trips: '刚够一趟', tAt: A(14, '刚够一趟')},
    {age: 60, at: A(14, '60 岁，只剩'), trips: '只剩半趟', tAt: A(14, '只剩半趟')},
  ];
  const Y0 = 750;
  const scale = 1.0; // px per hour
  const trip = 288 * scale;
  return (
    <AbsoluteFill>
      <ColorField color={INK} dots="tl" seed={24} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Head at={rows[0].at - 0.2} text="和最好的朋友，这辈子还剩" bg={YEL} fg={INK} />
        <Txt at={rows[0].at} text="小时 · 1 趟《后会友期》= 288 小时" x={880} y={84} size={34} color={PAPER} />
        <Svg>
          <line x1={260} x2={1660} y1={Y0 - trip} y2={Y0 - trip} stroke={YEL} strokeWidth={3} strokeDasharray="14 10" opacity={0.7 * prog(f, T(rows[0].at), 12)} />
          <line x1={260} x2={1660} y1={Y0} y2={Y0} stroke={PAPER} strokeWidth={4} />
        </Svg>
        <Txt at={rows[0].at} text="1 趟 · 288" x={1500} y={Y0 - trip - 50} size={30} color={YEL} weight={900} />
        {rows.map((r, i) => {
          const v = remAt(r.age)[1];
          const p = prog(f, T(r.at), 26);
          const h = v * scale * p;
          const x = 360 + i * 440;
          return (
            <React.Fragment key={i}>
              <div style={{position: 'absolute', left: x, top: Y0 - h, width: 220, height: h, background: i === 0 ? RED : i === 1 ? '#D9534F' : '#C98A86', filter: 'url(#torn)'}}>
                <div style={{position: 'absolute', inset: 0, ...dotScreen('rgba(0,0,0,.18)')}} />
              </div>
              <Txt at={r.at} text={`${r.age} 岁`} x={x - 10} y={Y0 + 12} w={240} align="center" size={40} color={PAPER} weight={900} font="num" />
              {p > 0 ? <NumChip at={r.at + 0.2} value={v} prefix={i === 0 ? '约 ' : ''} x={x + 110} y={Y0 - h - 90} size={60} bg={PAPER} fg={INK} rot={i % 2 ? 2 : -2} center dur={18} /> : null}
              <Strip at={r.tAt} text={r.trips} x={x + 240} y={Y0 - 80} size={44} bg={YEL} fg={INK} rot={-2} />
            </React.Fragment>
          );
        })}
      </Cam>
    </AbsoluteFill>
  );
};

const B14d: React.FC = () => {
  const {f, T} = useB();
  const s = A(14, '而且这个位置上');
  const n = A(14, '还剩 88');
  const days = A(14, '按每天醒着');
  const six = A(14, '不到 6 天');
  const v = remAt(40)[2];
  const dfill = prog(f, T(days), 40, INOUT) * (v / 16);
  return (
    <AbsoluteFill>
      <ColorField color={RED} dots="br" seed={25} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.04}, {at: T(n) + 30, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={s} text="这个位置上的人会换" x={64} y={60} size={58} bg={PAPER} fg={INK} rot={-2} />
        <Txt at={A(14, '一个 40 岁的人')} text="40 岁 · 和此刻最好的那个朋友" x={74} y={180} size={40} color={PAPER} weight={900} />
        <NumChip at={n} value={v} suffix="小时" x={480} y={330} size={220} bg={PAPER} fg={RED} rot={-3} center dur={24} />
        {/* 6 day blocks of 16 waking hours */}
        {new Array(6).fill(0).map((_, i) => {
          const x = 1000 + i * 140;
          const fillI = Math.max(0, Math.min(1, dfill - i));
          return (
            <div key={i} style={{position: 'absolute', left: x, top: 290, width: 120, height: 300, background: 'rgba(0,0,0,.18)', border: `4px solid ${PAPER}`, opacity: prog(f, T(days) - 8, 10)}}>
              <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: `${fillI * 100}%`, background: PAPER}} />
              <div style={{position: 'absolute', left: -10, right: -10, top: -50, textAlign: 'center', fontFamily: SANS, fontWeight: 900, fontSize: 30, color: PAPER}}>第 {i + 1} 天</div>
            </div>
          );
        })}
        <Txt at={days} text="每天醒着 16 小时" x={1000} y={610} size={36} color={PAPER} weight={700} />
        <Strip at={six} text="不到 6 天" x={1060} y={700} size={100} bg={INK} fg={PAPER} rot={-2} />
      </Cam>
    </AbsoluteFill>
  );
};

// ⑮ 结尾
const B15a: React.FC = () => {
  const {f, T} = useB();
  const s = S0(15);
  const most = A(15, '大多数人');
  const bits = [
    {t: '一顿饭', at: A(15, '一顿饭')},
    {t: '一个下午', at: A(15, '一个下午')},
    {t: '一通很长的电话', at: A(15, '一通很长')},
  ];
  const save = A(15, '一点一点攒');
  const fade = prog(f, T(most), 24);
  return (
    <AbsoluteFill>
      <ColorField color={RICE} dots="tr" seed={26} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1}]}>
        <Strip at={s + 0.1} text="四对老朋友是幸运的" x={64} y={60} size={56} bg={INK} fg={PAPER} rot={-2} />
        <div style={{position: 'absolute', inset: 0, opacity: 1 - 0.75 * fade}}>
          <Grid288 x={GX} y={GY} cell={GC} fill={288} />
          <Strip at={A(15, '用 18 天')} text="18 天，把好几年没说的话说完" x={1000} y={300} size={44} bg={RED} fg={PAPER} rot={1} out={most} />
        </div>
        <Strip at={most} text="大多数人没有这样一趟车" x={980} y={230} size={56} bg={YEL} fg={INK} rot={-2} />
        {bits.map((b, i) => (
          <Strip key={i} at={b.at} text={b.t} x={[1010, 1360, 1080][i]} y={[380, 430, 520][i]} size={54} bg={i === 1 ? RED : PAPER} fg={i === 1 ? PAPER : INK} rot={[-3, 3, -1][i]} />
        ))}
        <Strip at={save + 0.4} text="一点一点攒出来" x={1000} y={680} size={66} bg={INK} fg={PAPER} rot={-2} />
      </Cam>
    </AbsoluteFill>
  );
};

const B15b: React.FC = () => {
  const {f, T} = useB();
  const q = A(15, '你在最里面');
  const blink = Math.floor((f - T(q)) / 16) % 2 === 0;
  const RX = 560;
  const RY = 520;
  return (
    <AbsoluteFill>
      <ColorField color={INK} dots="bl" seed={27} />
      <Cam keys={[{at: 0, cx: 50, cy: 50, scale: 1.08}, {at: 90, cx: 50, cy: 50, scale: 1}]}>
        <Rings cx={RX} cy={RY} ringAt={[q - 0.4, q - 0.3, q - 0.2, q - 0.1]} dotsAt={[q, q, q, q]} innerEmpty dark scale={0.8} />
        {f >= T(q) + 20 && blink ? <div style={{position: 'absolute', left: RX - 5, top: RY - 55, width: 10, height: 110, background: RED}} /> : null}
        <Letters at={q + 0.3} text="你在最里面那一圈" x={1000} y={330} size={74} styles={CHIP_DARK} seed="end" per={2} />
        <Strip at={A(15, '写了几个人')} text="写了几个人？" x={1040} y={470} size={96} bg={RED} fg={PAPER} rot={-2} />
      </Cam>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- board list (seconds, global)
const BOARD_DEFS: Array<{seg: number; from: () => number; C: React.FC; dark?: boolean; trans: Trans; src?: string}> = [
  {seg: 0, from: () => 0, C: B0a, trans: 'cut', src: '图：《后会友期》节目画面（芒果TV）；网络截图'},
  {seg: 0, from: () => A(0, '他说') + 0.7, C: B0b, dark: true, trans: 'whip'},
  {seg: 0, from: () => A(0, '你最里面') - 0.3, C: B0c, trans: 'push'},
  {seg: 1, from: () => S0(1) - 0.3, C: B1a, trans: 'wipe', src: 'Dunbar (1993, 2005)；最亲近 5 人约占 40%：Dunbar, British Academy'},
  {seg: 1, from: () => A(1, '即使在社交网络') - 0.2, C: B1b, dark: true, trans: 'whip', src: 'Dunbar (2016), Royal Society Open Science'},
  {seg: 2, from: () => S0(2) - 0.3, C: B2a, trans: 'push', src: 'Hall (2018), Journal of Social and Personal Relationships'},
  {seg: 2, from: () => A(2, '而且一起上班') - 0.2, C: B2b, trans: 'whip', src: 'Hall (2018)'},
  {seg: 3, from: () => S0(3) - 0.3, C: B3, trans: 'wipe', src: '美国时间利用调查（ATUS）2003–2024，按年龄平滑'},
  {seg: 4, from: () => S0(4) - 0.3, C: B4, dark: true, trans: 'push', src: 'ATUS，Our World in Data 整理；单位：分钟/天'},
  {seg: 6, from: () => S0(6) - 0.3, C: B6, trans: 'whip', src: '据 ATUS 各年龄每天跟朋友的时间累加'},
  {seg: 7, from: () => S0(7) - 0.3, C: B7, trans: 'push', src: '国家统计局《2018 年全国时间利用调查公报》'},
  {seg: 8, from: () => S0(8) - 0.3, C: B8a, dark: true, trans: 'wipe', src: 'ISSP 2017 社会网络与社会资源（GESIS ZA6980）'},
  {seg: 8, from: () => A(8, '中国大陆 18 到 29') - 0.3, C: B8b, trans: 'whip', src: 'ISSP 2017，中国大陆样本'},
  {seg: 9, from: () => S0(9) - 0.3, C: B9, dark: true, trans: 'push', src: 'ISSP 2017'},
  {seg: 10, from: () => S0(10) - 0.3, C: B10, trans: 'wipe', src: 'ISSP 2017'},
  {seg: 11, from: () => S0(11) - 0.3, C: B11, trans: 'whip', src: 'ISSP 2017，中国大陆样本'},
  {seg: 12, from: () => S0(12) - 0.3, C: B12a, trans: 'push', src: 'Roberts & Dunbar (2015), Human Nature；曲线为示意'},
  {seg: 12, from: () => A(12, '荷兰一项') - 0.2, C: B12b, dark: true, trans: 'whip', src: 'Mollenhorst, Völker & Flap (2014), Social Networks；点阵为示意'},
  {seg: 13, from: () => S0(13) - 0.3, C: B13a, trans: 'wipe', src: '18 天 × 每天清醒 16 小时'},
  {seg: 13, from: () => A(13, '如果放回平常') - 0.2, C: B13b, dark: true, trans: 'whip', src: 'ATUS；国家统计局 2018'},
  {seg: 13, from: () => A(13, '同样是 18 天') - 0.2, C: B13c, dark: true, trans: 'zoom', src: '国家统计局 2018：每天社会交往 24 分钟 × 18 天'},
  {seg: 14, from: () => S0(14) - 0.3, C: B14a, trans: 'push', src: '示意'},
  {seg: 14, from: () => A(14, '每一岁都用') - 0.2, C: B14b, trans: 'whip', src: 'Dunbar；ATUS；WHO 生命表（中国，2019）'},
  {seg: 14, from: () => A(14, '一个 30 岁的人') - 0.2, C: B14c, dark: true, trans: 'wipe', src: '本文估算：ATUS 频率与时长 × 8% × 两人都健在的概率'},
  {seg: 14, from: () => A(14, '而且这个位置上') - 0.2, C: B14d, dark: true, trans: 'push', src: '本文估算，考虑约每年一成的淡出'},
  {seg: 15, from: () => S0(15) - 0.3, C: B15a, trans: 'whip'},
  {seg: 15, from: () => A(15, '你在最里面') - 0.4, C: B15b, dark: true, trans: 'zoom'},
];
// boards of segments that are not in this cut of the voice-over are dropped; each board runs until the next one starts
const BOARDS: Board[] = (() => {
  const kept = BOARD_DEFS.filter((d) => d.seg in SEG).map(({from, ...d}) => ({...d, from: from()}));
  kept[0].from = 0;
  return kept.map((d, i) => ({...d, to: i < kept.length - 1 ? kept[i + 1].from : timing.total}));
})();

// ---------------------------------------------------------------- transitions
const TR = 16; // frames
const enterStyle = (trans: Trans, p: number): React.CSSProperties => {
  // p: 0 → 1 over the transition
  const e = INOUT(p);
  if (trans === 'whip') return {transform: `translateX(${(1 - e) * 100}%)`, filter: p < 1 ? `blur(${Math.sin(p * Math.PI) * 10}px)` : undefined};
  if (trans === 'push') return {transform: `translateY(${(1 - e) * 100}%)`};
  if (trans === 'wipe') {
    const x = (1 - e) * 130 - 15; // diagonal edge position in %
    return {clipPath: `polygon(${x}% 0%, 100% 0%, 100% 100%, ${x - 15}% 100%)`};
  }
  if (trans === 'zoom') return {transform: `scale(${0.82 + 0.18 * e})`, opacity: e};
  return {};
};
const exitStyle = (trans: Trans, p: number): React.CSSProperties => {
  const e = INOUT(p);
  if (trans === 'whip') return {transform: `translateX(${-e * 100}%)`, filter: p > 0 ? `blur(${Math.sin(p * Math.PI) * 10}px)` : undefined};
  if (trans === 'push') return {transform: `translateY(${-e * 35}%) scale(${1 - 0.06 * e})`, filter: `brightness(${1 - 0.4 * e})`};
  if (trans === 'wipe') return {transform: `translateX(${-e * 12}%)`};
  if (trans === 'zoom') return {transform: `scale(${1 + 0.6 * e})`, opacity: 1 - e};
  return {};
};

const BoardView: React.FC<{b: Board; next?: Board}> = ({b, next}) => {
  const f = useCurrentFrame();
  const dur = Math.round((b.to - b.from) * FPS);
  const C = b.C;
  const pin = b.trans === 'cut' ? 1 : Math.min(1, f / TR);
  const pout = next && next.trans !== 'cut' ? Math.max(0, Math.min(1, (f - dur) / TR)) : 0;
  const st = f < TR ? enterStyle(b.trans, pin) : pout > 0 ? exitStyle(next!.trans, pout) : {};
  return (
    <Ctx.Provider value={{s0: b.from, dur}}>
      <AbsoluteFill style={{...st, overflow: 'hidden'}}>
        <C />
      </AbsoluteFill>
    </Ctx.Provider>
  );
};

// ---------------------------------------------------------------- subtitles: script text, voice timing
type Cue = [number, number, string];
const SUB_MAX = 24; // characters per line
const visLen = (t: string) => [...t.replace(/\s/g, '')].length;
const SUBS: Cue[] = (() => {
  const out: Cue[] = [];
  for (const s of SEGS) {
    // clauses: [first char index, last char index]
    const clauses: Array<[number, number]> = [];
    let i0 = -1;
    [...s.text].forEach((ch, i) => {
      if (ch === '\n') {
        if (i0 >= 0) clauses.push([i0, i - 1]);
        i0 = -1;
        return;
      }
      if (i0 < 0) {
        if (ch === ' ') return;
        i0 = i;
      }
      if ('，。？！；：、'.includes(ch)) {
        clauses.push([i0, i]);
        i0 = -1;
      }
    });
    if (i0 >= 0) clauses.push([i0, s.text.length - 1]);
    // merge short clauses into one cue while it fits on a line; a sentence end always closes the cue
    let cur: [number, number] | null = null;
    const emit = (c: [number, number]) => {
      const txt = s.text.slice(c[0], c[1] + 1).replace(/[，。；：、]+$/u, '').trim();
      if (txt) out.push([s.start + s.t[c[0]], s.start + s.t[c[1]] + 0.3, txt]);
    };
    for (const c of clauses) {
      if (cur && visLen(s.text.slice(cur[0], c[1] + 1)) <= SUB_MAX && !'。？！'.includes(s.text[cur[1]])) cur = [cur[0], c[1]];
      else {
        if (cur) emit(cur);
        cur = c;
      }
    }
    if (cur) emit(cur);
  }
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i][1] > out[i + 1][0] - 0.02 || out[i + 1][0] - out[i][1] < 0.35) out[i][1] = out[i + 1][0] - 0.02;
  }
  return out;
})();
const breakCue = (text: string): string => {
  if (visLen(text) <= SUB_MAX) return text;
  const chars = [...text];
  const mid = chars.length / 2;
  const word = /[0-9A-Za-z.%–]/;
  let best = -1;
  let score = Infinity;
  for (let i = 2; i < chars.length - 3; i++) {
    if (word.test(chars[i]) && word.test(chars[i + 1] ?? '')) continue;
    if (chars[i + 1] === ' ' || chars[i] === '「' || chars[i + 1] === '」') continue;
    const sc = Math.abs(i + 1 - mid) - ('，、：；'.includes(chars[i]) ? 4 : 0);
    if (sc < score) {
      score = sc;
      best = i;
    }
  }
  if (best < 0) return text;
  return `${chars.slice(0, best + 1).join('').trim()}\n${breakCue(chars.slice(best + 1).join('').trim())}`;
};
const Subtitle: React.FC<{frame: number}> = ({frame}) => {
  const t = frame / FPS;
  const cue = SUBS.find(([a, b]) => t >= a - 0.05 && t < b);
  if (!cue) return null;
  const o = Math.min(1, (t - cue[0] + 0.05) * 12, (cue[1] - t) * 12);
  return (
    <div style={{position: 'absolute', left: 200, right: 200, top: 948, textAlign: 'center', opacity: o}}>
      <span style={{fontFamily: SANS, fontWeight: 700, fontSize: 40, lineHeight: 1.5, color: PAPER, background: 'rgba(14,14,14,.78)', padding: '4px 20px', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone', whiteSpace: 'pre-line'}}>{breakCue(cue[2])}</span>
    </div>
  );
};

// ---------------------------------------------------------------- chrome: brand + source line
const Chrome: React.FC<{frame: number}> = ({frame}) => {
  const t = frame / FPS;
  const b = BOARDS.find((x) => t >= x.from && t < x.to) ?? BOARDS[BOARDS.length - 1];
  const local = frame - Math.round(b.from * FPS);
  const so = interpolate(local, [TR, TR + 10], [0, 1], clamp);
  const dark = Boolean(b.dark);
  const fg = dark ? 'rgba(247,244,236,.85)' : 'rgba(20,20,20,.82)';
  return (
    <>
      <div style={{position: 'absolute', right: 56, top: 48, fontFamily: SERIF, fontWeight: 900, fontSize: 34, color: fg, letterSpacing: '0.12em'}}>一尺之棰</div>
      {b.src ? <div style={{position: 'absolute', left: 48, bottom: 22, maxWidth: 1100, fontFamily: SANS, fontWeight: 500, fontSize: 20, lineHeight: 1.35, color: dark ? 'rgba(247,244,236,.62)' : 'rgba(20,20,20,.62)', opacity: so}}>{b.src}</div> : null}
      <div style={{position: 'absolute', right: 48, bottom: 18, display: 'flex', alignItems: 'center', gap: 10}}>
        <Img src={staticFile(dark ? 'brand/zeno-mark-dark.svg' : 'brand/zeno-mark.svg')} style={{width: 34, height: 34}} />
        <span style={{fontFamily: NUM, fontWeight: 700, fontSize: 26, color: fg}}>zeno.yczc</span>
      </div>
    </>
  );
};

// ---------------------------------------------------------------- sound: transitions + key hits, quiet under the voice
const CUE_S: Array<[number, SfxEvent, number?]> = [
  ...BOARDS.slice(1).map((b) => [b.from, b.trans === 'whip' ? 'whip' : b.trans === 'push' ? 'slide' : b.trans === 'wipe' ? 'pageTurn' : 'mapFly', -20] as [number, SfxEvent, number]),
  ...(HAS(0) ? [[A(0, '写了一个 0'), 'scribble', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(0) ? [[A(0, '写了一个 0') + 0.7, 'slam', -16] as [number, SfxEvent, number]] : []),
  ...(HAS(0) ? [[A(0, '最后去跟 AI'), 'popIn', -16] as [number, SfxEvent, number]] : []),
  ...(HAS(0) ? [[A(0, '友谊年金'), 'titleHit', -14] as [number, SfxEvent, number]] : []),
  ...(HAS(1) ? [[A(1, '乘以 3'), 'slam', -20] as [number, SfxEvent, number]] : []),
  ...(HAS(1) ? [[A(1, '约 4 个人'), 'slam', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(2) ? [[A(2, '要 200 小时以上'), 'titleHit', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(3) ? [[A(3, '40 岁只剩'), 'highlight', -20] as [number, SfxEvent, number]] : []),
  ...(HAS(4) ? [[A(4, '32 分钟'), 'scribble', -20] as [number, SfxEvent, number]] : []),
  ...(HAS(6) ? [[A(6, '1.8 万'), 'titleHit', -16] as [number, SfxEvent, number]] : []),
  ...(HAS(7) ? [[A(7, '24 分钟'), 'slam', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(9) ? [[A(9, '中国大陆占'), 'slam', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(9) ? [[A(9, '差不多每 8 个'), 'shapePop', -16] as [number, SfxEvent, number]] : []),
  ...(HAS(10) ? [[A(10, '排第 26 位'), 'stamp', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(12) ? [[A(12, '只有 48%'), 'slam', -20] as [number, SfxEvent, number]] : []),
  ...(HAS(13) ? [[A(13, '一共 288'), 'titleHit', -16] as [number, SfxEvent, number]] : []),
  ...(HAS(13) ? [[A(13, '7 个多小时'), 'slam', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(14) ? [[A(14, '一趟半'), 'popIn', -18] as [number, SfxEvent, number]] : []),
  ...(HAS(14) ? [[A(14, '还剩 88'), 'titleHit', -16] as [number, SfxEvent, number]] : []),
  ...(HAS(14) ? [[A(14, '不到 6 天'), 'slam', -16] as [number, SfxEvent, number]] : []),
  ...(HAS(15) ? [[A(15, '写了几个人'), 'seal', -14] as [number, SfxEvent, number]] : []),
];
const CUES = CUE_S.map(([s, event, db]) => ({at: Math.max(0, Math.round(s * FPS)), event, db}));
const VO_RANGES = SEGS.map((s) => ({from: Math.round(s.start * FPS), to: Math.round((s.start + s.dur) * FPS)}));

export const MiyouZeroWide: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{background: INK}}>
      <CollageFilters scale={1} seed={9} />
      <Audio src={staticFile('audio/raw/miyou/vo_full.mp3')} />
      <Bgm src="audio/raw/miyou/bgm_full.wav" levelDb={-9} duck={VO_RANGES} duckDb={-6} fadeIn={20} fadeOut={60} />
      <SfxTrack cues={CUES} />
      {BOARDS.map((b, i) => {
        const from = Math.round(b.from * FPS);
        const to = Math.round(b.to * FPS);
        const next = BOARDS[i + 1];
        return (
          <Sequence key={i} from={from} durationInFrames={to - from + (next ? TR : 0)}>
            <BoardView b={b} next={next} />
          </Sequence>
        );
      })}
      <Chrome frame={frame} />
      <Subtitle frame={frame} />
      <FilmLook frame={frame} grain={0.06} vignette={0.22} />
    </AbsoluteFill>
  );
};

/** one still per board, late in the board (after its entrances) */
export const MIYOU_WIDE_KEYFRAMES = BOARDS.map((b) => Math.round((b.from + (b.to - b.from) * 0.85) * FPS));

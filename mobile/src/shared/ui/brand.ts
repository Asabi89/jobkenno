/**
 * Kenno brand mark, traced from assets/logos/1000390152.png (2172×724) in that image's pixel space:
 * yellow bear head + « KENN » in dark ink + a yellow ring « O ».
 * Single source for every logo on screen (ui.logo) and for assets/brand/*.svg + favicon.svg.
 */
const INK = '#08121A';
const YELLOW = '#FEBC06';

let uid = 0;

export type LogoVariant = 'flat' | 'gradient';

/** Bear head. `id` keeps gradient ids unique when several logos share a page. */
export function bearShapes(id: string | number) {
  return `
    <defs>
      <linearGradient id="kh${id}" x1=".85" y1="0" x2=".15" y2="1"><stop offset="0" stop-color="#FFC40C"/><stop offset="1" stop-color="#FBA912"/></linearGradient>
      <linearGradient id="km${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE9A8"/><stop offset="1" stop-color="#FFDA84"/></linearGradient>
    </defs>
    <circle cx="285" cy="239" r="77" fill="#FEBE04"/>
    <circle cx="677" cy="239" r="77" fill="#FEB60A"/>
    <circle cx="288" cy="244" r="40" fill="${INK}"/>
    <circle cx="673" cy="244" r="40" fill="${INK}"/>
    <ellipse cx="481" cy="375" rx="232" ry="217" fill="url(#kh${id})"/>
    <ellipse cx="562" cy="312" rx="132" ry="126" fill="#FFCB2E" opacity=".35"/>
    <ellipse cx="366" cy="332" rx="73" ry="80" transform="rotate(-20 366 332)" fill="${INK}"/>
    <ellipse cx="592" cy="332" rx="73" ry="80" transform="rotate(20 592 332)" fill="${INK}"/>
    <circle cx="369" cy="335" r="41" fill="#fff"/>
    <circle cx="592" cy="335" r="41" fill="#fff"/>
    <circle cx="379" cy="337" r="24.5" fill="${INK}"/>
    <circle cx="582" cy="337" r="25" fill="${INK}"/>
    <circle cx="369" cy="323" r="9" fill="#fff"/>
    <circle cx="572" cy="323" r="9" fill="#fff"/>
    <ellipse cx="480" cy="456" rx="112" ry="82" fill="url(#km${id})"/>
    <ellipse cx="481" cy="420" rx="51" ry="39" fill="${INK}"/>
    <ellipse cx="462" cy="403" rx="14" ry="8" fill="#fff"/>
    <path d="M429 477Q482 514 534 476" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>`;
}

/** « KENNO » wordmark (K with its thin diagonal cut, E with rounded left corners, N×2, yellow ring O). */
export function wordShapes(id: string | number, color = INK) {
  const n = (x: number) => `<path d="M${x} 280Q${x} 258 ${x + 22} 258H${x + 74}L${x + 167} 387V266a8 8 0 0 1 8-8H${x + 225}a8 8 0 0 1 8 8V478Q${x + 233} 502 ${x + 209} 502H${x + 160}L${x + 65} 372V494a8 8 0 0 1-8 8H${x + 8}a8 8 0 0 1-8-8Z"/>`;
  return `
    <defs><mask id="kk${id}"><rect x="780" y="240" width="300" height="280" fill="#fff"/><path d="M942 366 884 426" stroke="#000" stroke-width="6.5" stroke-linecap="round"/></mask></defs>
    <g fill="${color}">
      <path mask="url(#kk${id})" d="M797 266a8 8 0 0 1 8-8H858a8 8 0 0 1 8 8V354L944 263Q949 258 956 258H1031Q1043 258 1035 267L941 366 1043 494Q1049 502 1039 502H962Q956 502 952 497L898 424 866 444V494a8 8 0 0 1-8 8H805a8 8 0 0 1-8-8Z"/>
      <path d="M1043 286Q1043 258 1071 258H1222a8 8 0 0 1 8 8V304a8 8 0 0 1-8 8H1113V351H1212a8 8 0 0 1 8 8V397a8 8 0 0 1-8 8H1113V447H1223a8 8 0 0 1 8 8V494a8 8 0 0 1-8 8H1071Q1043 502 1043 474Z"/>
      ${n(1249)}
      ${n(1501)}
    </g>
    <path fill="${YELLOW}" fill-rule="evenodd" d="M1884.5 246.5a133 133 0 1 1 0 266a133 133 0 1 1 0-266ZM1881 318.5a61.5 61.5 0 1 0 0 123a61.5 61.5 0 1 0 0-123Z"/>`;
}

/** viewBoxes in the source image's pixel space. */
export const FULL_BOX = '200 140 1830 460';
export const MARK_BOX = '200 140 562 460';

/*
 * Gradient variant, traced from assets/logos/1000390153.png (2172×724, transparent):
 * shaded bear, K whose lower leg is a yellow wedge, 3D-looking O ring. Own pixel space.
 */
export function bearGradientShapes(id: string | number) {
  return `
    <defs>
      <linearGradient id="gh${id}" x1=".78" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#FFE00A"/><stop offset=".45" stop-color="#FDC705"/><stop offset="1" stop-color="#FD9604"/></linearGradient>
      <linearGradient id="ge${id}" x1=".8" y1="0" x2=".2" y2="1"><stop offset="0" stop-color="#FFD00A"/><stop offset="1" stop-color="#FDA904"/></linearGradient>
      <linearGradient id="gm${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF0C8"/><stop offset="1" stop-color="#FDE3A6"/></linearGradient>
      <clipPath id="gx${id}"><ellipse cx="398" cy="366" rx="275" ry="253"/></clipPath>
    </defs>
    <circle cx="182" cy="205" r="107" fill="url(#ge${id})"/>
    <circle cx="616" cy="198" r="104" fill="url(#ge${id})"/>
    <circle cx="178" cy="202" r="53" fill="${INK}"/>
    <circle cx="620" cy="198" r="52" fill="${INK}"/>
    <ellipse cx="398" cy="366" rx="275" ry="253" fill="url(#gh${id})"/>
    <ellipse cx="470" cy="250" rx="170" ry="130" fill="#FFE33A" opacity=".28" clip-path="url(#gx${id})"/>
    <ellipse cx="262" cy="315" rx="89" ry="97" transform="rotate(-14 262 315)" fill="${INK}"/>
    <ellipse cx="530" cy="310" rx="88" ry="97" transform="rotate(12 530 310)" fill="${INK}"/>
    <circle cx="261" cy="322" r="48" fill="#fff"/>
    <circle cx="530" cy="323" r="48" fill="#fff"/>
    <circle cx="272" cy="327" r="28" fill="${INK}"/>
    <circle cx="518" cy="328" r="27" fill="${INK}"/>
    <circle cx="258" cy="312" r="11" fill="#fff"/>
    <circle cx="503" cy="313" r="10" fill="#fff"/>
    <ellipse cx="395" cy="464" rx="133" ry="100" fill="url(#gm${id})"/>
    <ellipse cx="391" cy="420" rx="62" ry="48" fill="${INK}"/>
    <ellipse cx="372" cy="394" rx="17" ry="10" fill="#fff"/>
    <path d="M333 485Q394 536 456 484" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round"/>`;
}

export function wordGradientShapes(id: string | number, color = INK) {
  // N: left stem x..sr, right stem rl..rr; diagonal edges given at the top (ut) / bottom (lb) and where they meet the stems.
  const n = (x: number, sr: number, rl: number, rr: number, ut: number, um: number, lb: number, lm: number) => `<path d="M${x} 256Q${x} 235 ${x + 21} 235H${ut}L${rl} ${um}V245a10 10 0 0 1 10-10H${rr - 10}a10 10 0 0 1 10 10V502Q${rr} 526 ${rr - 24} 526H${lb}L${sr} ${lm}V516a10 10 0 0 1-10 10H${x + 10}a10 10 0 0 1-10-10Z"/>`;
  return `
    <defs>
      <linearGradient id="gk${id}" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#FFD60A"/><stop offset="1" stop-color="#F99E02"/></linearGradient>
      <linearGradient id="go${id}" x1=".15" y1=".1" x2=".85" y2=".9"><stop offset="0" stop-color="#FFDB06"/><stop offset=".5" stop-color="#FDC204"/><stop offset="1" stop-color="#FC9E03"/></linearGradient>
      <clipPath id="gc${id}"><path fill-rule="evenodd" d="M1944 223a165 165 0 1 1 0 330a165 165 0 1 1 0-330ZM1945 311a75 75 0 1 0 0 150a75 75 0 1 0 0-150Z"/></clipPath>
    </defs>
    <g fill="${color}">
      <path d="M714 245a10 10 0 0 1 10-10H784a10 10 0 0 1 10 10V334L886 240Q891 235 898 235H990Q1002 235 994 244L794 439V516a10 10 0 0 1-10 10H724a10 10 0 0 1-10-10Z"/>
      <path d="M813 419Q925 462 995 521Q996 526 988 526H900Q893 526 889 520Z"/>
      <path d="M990 280Q990 235 1035 235H1191a10 10 0 0 1 10 10V295a10 10 0 0 1-10 10H1071V339H1179a10 10 0 0 1 10 10V402a10 10 0 0 1-10 10H1071V451H1191a10 10 0 0 1 10 10V516a10 10 0 0 1-10 10H1035Q990 526 990 481Z"/>
      ${n(1218, 1294, 1405, 1485, 1310, 391, 1392, 372)}
      ${n(1502, 1580, 1686, 1770, 1590, 391, 1679, 377)}
    </g>
    <path d="M880 352 995 521Q925 462 813 419Z" fill="url(#gk${id})"/>
    <g clip-path="url(#gc${id})">
      <rect x="1770" y="215" width="350" height="345" fill="url(#go${id})"/>
      <circle cx="1990" cy="408" r="142" fill="#FB9A02" opacity=".32"/>
      <circle cx="1918" cy="372" r="136" fill="#FFE20C" opacity=".35"/>
    </g>`;
}

export const GRAD_FULL_BOX = '60 85 2060 550';
export const GRAD_MARK_BOX = '60 85 675 550';

/**
 * SVG document for react-native-svg: full logo (bear + KENNO) or the bear alone (`mark: true`), `height` in px.
 * Same geometry and sizing as the prototype's brandSvg(); `variant: 'gradient'` draws logo 1000390153.
 */
export function brandXml({ height, mark = false, variant = 'flat', wordColor }: { height: number; mark?: boolean; variant?: LogoVariant; wordColor?: string }) {
  const id = ++uid;
  const grad = variant === 'gradient';
  const box = grad ? (mark ? GRAD_MARK_BOX : GRAD_FULL_BOX) : mark ? MARK_BOX : FULL_BOX;
  const [, , w, h] = box.split(' ').map(Number);
  const body = grad
    ? bearGradientShapes(id) + (mark ? '' : wordGradientShapes(id, wordColor))
    : bearShapes(id) + (mark ? '' : wordShapes(id, wordColor));
  return {
    xml: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`,
    width: Math.round((height * w) / h),
    height,
  };
}

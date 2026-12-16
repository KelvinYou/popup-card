import type { FoilRule, GlowRule } from '../art/chroma';

/** Pattern and emblem printed on the cover, base and wax seal. */
export type Motif = 'heart' | 'star' | 'circle';
/** Shapes for the celebration burst and for things scattered on the table. */
export type ParticleShape = 'heart' | 'petal' | 'star' | 'confetti';
/**
 * What the card's date means:
 * - `since`: the day something began; {n} counts whole years since.
 * - `age`: a birth date; {n} is the age, {ord} its ordinal ("30th").
 * - `event`: a day to look forward to; before it {counter} uses `counter.upcoming`, after it counts years like `since`.
 */
export type DateMode = 'since' | 'age' | 'event';
export type GlowPreset = 'moon' | 'windows' | 'lights';

/**
 * One piece of printed art. Paint it on a flat chroma-green (#00ff00) background
 * when it is a cut-out (`keyed: true`); gold areas become metallic foil and the
 * glow rule picks which pixels light up once the card is open.
 */
export interface LayerArt {
  /** Absolute image path (files in public/ are served from the root). */
  src: string;
  keyed: boolean;
  glow?: GlowPreset | GlowRule;
  /** Emissive strength once the card is open (0 = no glow). */
  glowIntensity?: number;
}

/** The art printed on the inside of the back panel. Not keyed: it fills the panel. */
export interface BackdropLayer extends Omit<LayerArt, 'keyed'> {
  /** Twinkling points over the top half of the panel. 0 disables them. */
  stars?: number;
}

/** A pop-up layer that stands up when the card opens. */
export interface PopupLayer extends LayerArt {
  /** Distance of its fold line from the spine, in card units (card depth is 2.4). */
  depth: number;
  /** Width in card units (card width is 3.2). */
  width: number;
  /** Height cap in card units; the image aspect decides the height below it. */
  maxHeight: number;
  /** Raise the art above its fold line. */
  lift?: number;
  /** Flickers like fairy lights. */
  flicker?: boolean;
}

export interface ParticleSet {
  shape: ParticleShape;
  count: number;
  colors: string[];
  size: number;
  /** Gold-leaf metallic finish instead of matte paper. */
  metallic?: boolean;
  /** Trails of sparks while flying. */
  sparkle?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
}

export interface Theme {
  fonts: {
    display: string;
    script: string;
    body: string;
    /** Stylesheet URL that provides the families above (Google Fonts or self-hosted). */
    stylesheet?: string;
    /** Added automatically for Chinese text (see config/cjk.ts). */
    stylesheet2?: string;
  };
  motif: Motif;
  ui: {
    night: string;
    loadingGlow: string;
    rose: string;
    gold: string;
    blush: string;
    ink: string;
    button: [string, string, string];
    buttonText: string;
    paper: [string, string];
    paperInk: string;
    seal: [string, string];
    sealIcon: string;
  };
  scene: {
    background: string;
    cover: [string, string];
    coverPattern: string;
    base: [string, string];
    basePattern: string;
    table: string;
    tableBlotch: [string, string];
    tableSpeck: string;
    edge: string;
    /** Gradient stops for gold foil printed on the cover and base. */
    foil: string[];
    /** Rule that finds gold foil in the layer art. */
    foilDetect: FoilRule;
    /** Linear RGB of the dark room reflected in the foil. */
    room: [number, number, number];
    lights: {
      hemiSky: string;
      hemiGround: string;
      key: string;
      rim: string;
      inner: string;
      candle: string;
    };
  };
}

/**
 * Text fields accept {to}, {from}, {counter}, {date} and {n} placeholders.
 * {ord} is {n} as an ordinal ("30th"; plain number outside English), {days} the days left before an `event` date.
 * {counter} and {date} are empty when the card has no valid `date`.
 */
export interface CardText {
  pageTitle: string;
  loading: string;
  loadingSub: string;
  headline: string;
  subline: string;
  coverTitle: string;
  coverName: string;
  baseLine: string;
  noteTitle: string;
  noteSub: string;
  note: string;
  signature: string;
  open: string;
  readNote: string;
  encore: string;
  close: string;
  closeNote: string;
  hint: string;
  fallback: string;
  canvasLabel: string;
}

/** A guest photo on the card: `url` is the full image, `thumb` the small one (album strip, polaroid). */
export interface PhotoRef { url: string; thumb: string; w: number; h: number; caption?: string; focus?: { x: number; y: number } }

export interface CardConfig {
  id: string;
  lang: string;
  /** BCP 47 locale for the date. */
  locale: string;
  people: { to: string; from: string };
  /** What `date` means. Default `since`. */
  dateMode?: DateMode;
  /** YYYY-MM-DD: start, birth date or event day, per `dateMode`. Leave out for cards without a count. */
  date?: string;
  /** How {counter} reads for 0, 1 and n whole years; `upcoming` is for an `event` date still ahead. */
  counter: { zero: string; one: string; many: string; upcoming?: string };
  text: CardText;
  /** Photos from the creator (saved cards only); `framePhoto` indexes the one shown in the polaroid. */
  photos?: PhotoRef[];
  framePhoto?: number;
  /** Replaces text fields when there is no `date` (e.g. headlines built from {counter}). */
  textNoDate?: Partial<CardText>;
  theme: Theme;
  scene: {
    candles: boolean;
    dust: boolean;
    /** Resting on the table around the card. */
    scatter?: { shape: ParticleShape; count: number; colors: string[] };
  };
  backdrop: BackdropLayer;
  /** Ordered from the spine towards the front edge. */
  layers: PopupLayer[];
  celebration: {
    particles: ParticleSet[];
    /** Index into particles: falls gently while the card stays open. */
    rain?: number;
    /** Index into particles: spirals up when the card opens and on Encore. */
    helix?: number;
  };
}

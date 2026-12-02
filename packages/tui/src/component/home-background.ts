import {
  Renderable,
  RGBA,
  type OptimizedBuffer,
  type RenderableOptions,
  type RenderContext,
} from "@opentui/core"
import { extend } from "@opentui/solid"

type Options = RenderableOptions<HomeBackgroundRenderable> & {
  background?: RGBA
  accent?: RGBA
  star?: RGBA
  bright?: RGBA
}

const SPACE = 0x20
const DOT = 0x00b7
const PLUS = 0x002b
const STAR_DENSITY = 0.026
const BRIGHT_DENSITY = 0.0025
const GLOW_STRENGTH = 0.10

const mix = (out: RGBA, a: RGBA, b: RGBA, amount: number) => {
  const t = Math.max(0, Math.min(1, amount))
  out.r = a.r + (b.r - a.r) * t
  out.g = a.g + (b.g - a.g) * t
  out.b = a.b + (b.b - a.b) * t
  out.a = 1
  return out
}

const put = (plane: Uint16Array, offset: number, color: RGBA) => {
  const source = color.buffer
  plane[offset] = source[0]!
  plane[offset + 1] = source[1]!
  plane[offset + 2] = source[2]!
  plane[offset + 3] = source[3]!
}

// A stable per-cell value, so resizing keeps the stars that remain on screen in place.
const noise = (x: number, y: number) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * The Home backdrop: a soft blue glow behind the logo and a sparse star field. It is static, so the
 * frame is drawn once into its own buffer and reused until the size or colors change.
 */
export class HomeBackgroundRenderable extends Renderable {
  private _background = RGBA.fromInts(0, 0, 0)
  private _accent = RGBA.fromInts(29, 78, 216)
  private _star = RGBA.fromInts(80, 80, 80)
  private _bright = RGBA.fromInts(125, 211, 252)
  private readonly fg = RGBA.fromInts(0, 0, 0)
  private readonly bg = RGBA.fromInts(0, 0, 0)
  private drawnKey = ""

  constructor(ctx: RenderContext, options: Options = {}) {
    super(ctx, { ...options, buffered: true })
    if (options.background) this._background = options.background
    if (options.accent) this._accent = options.accent
    if (options.star) this._star = options.star
    if (options.bright) this._bright = options.bright
  }

  set background(value: RGBA) {
    this._background = value
    this.requestRender()
  }

  set accent(value: RGBA) {
    this._accent = value
    this.requestRender()
  }

  set star(value: RGBA) {
    this._star = value
    this.requestRender()
  }

  set bright(value: RGBA) {
    this._bright = value
    this.requestRender()
  }

  protected override renderSelf(buffer: OptimizedBuffer) {
    const width = this.width
    const height = this.height
    if (!this.visible || this.isDestroyed || width <= 0 || height <= 0) return
    if (buffer !== this.frameBuffer) return
    const key = [
      width,
      height,
      this._background.buffer.join(","),
      this._accent.buffer.join(","),
      this._star.buffer.join(","),
      this._bright.buffer.join(","),
    ].join(":")
    if (key === this.drawnKey) return
    buffer.withBuffers((cells) => {
      const stride = cells.width
      const rows = Math.min(height, cells.height)
      const cols = Math.min(width, stride)
      const { char, fg, bg, attributes } = cells
      const centerX = cols / 2
      const centerY = rows * 0.42
      const radiusX = Math.max(12, cols * 0.55)
      const radiusY = Math.max(6, radiusX * 0.5)
      for (let y = 0; y < rows; y++) {
        const dy = (y + 0.5 - centerY) / radiusY
        for (let x = 0; x < cols; x++) {
          const cell = y * stride + x
          const color = cell * 4
          const dx = (x + 0.5 - centerX) / radiusX
          const glow = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy)) ** 2
          mix(this.bg, this._background, this._accent, glow * GLOW_STRENGTH)
          // Keep the logo and the prompt clean; stars live in the space around them. The bands are
          // sized in columns so a narrow terminal still gets a clean centre.
          const inLogo =
            y >= rows * 0.26 && y <= rows * 0.48 && Math.abs(x + 0.5 - cols / 2) <= Math.min(36, cols / 2)
          const inPrompt =
            y >= rows * 0.48 && y <= rows * 0.88 && Math.abs(x + 0.5 - cols / 2) <= Math.min(40, cols / 2)
          const roll = noise(x, y)
          if (!inLogo && !inPrompt && roll < STAR_DENSITY) {
            const bright = roll < BRIGHT_DENSITY
            mix(this.fg, this._star, this._bright, bright ? 0.9 : 0.15)
            char[cell] = bright ? PLUS : DOT
            put(fg, color, this.fg)
          } else {
            char[cell] = SPACE
            put(fg, color, this.bg)
          }
          put(bg, color, this.bg)
          attributes[cell] = 0
        }
      }
    })
    this.drawnKey = key
  }
}

declare module "@opentui/solid" {
  interface OpenTUIComponents {
    home_background: typeof HomeBackgroundRenderable
  }
}

extend({ home_background: HomeBackgroundRenderable })

import { Somnium } from "./somnium.js";

export function warmFlower() {
  return Somnium.Warm().catch(() => {});
}

const FLORAL_PREFIX = "A single beautiful real blooming flower with natural petals, stem and green leaves, botanical art, ";
const FLORAL_SUFFIX = ", nature, floral subject only, no abstract shapes, no geometric shapes, no crystals, no objects, no people, no text";

const BAD_STYLE = /poly|origami|geometr|abstract|cubis|vector|pixel|voxel|isometric|glitch|cyber|robot|mecha|space|galax|sci-?fi|neon|synth|vapor|logo|icon|sticker|emoji|anime|manga|cartoon|comic|portrait|face|character|people|human|anatom|skull|horror|gothic|dark|blocks?|lego|3d|render|wireframe|circuit|tech|crystal|gem|diamond|mosaic|stained|paper ?cut|minimal|fractal|psychedelic|trippy|kaleido|steampunk|car|city|building|architect/i;

const GOOD_STYLE = /realis|photo|water ?colo|paint|oil|botanic|flor|nature|garden|dream|ethereal|fantasy|mystic|impression|illustrat|art nouveau|baroque|pastel|soft|gouache|ink|sketch|vintage|romantic|studio|macro/i;

function pickStyleOrder(styles) {
  const entries = Object.entries(styles).map(([id, v]) => ({ id, name: String(v?.name || "") }));
  const shuffle = (a) => a.sort(() => Math.random() - 0.5);
  const clean = entries.filter((e) => !BAD_STYLE.test(e.name));
  const good = shuffle(clean.filter((e) => GOOD_STYLE.test(e.name)));
  const rest = shuffle(clean.filter((e) => !GOOD_STYLE.test(e.name)));
  const order = [...good, ...rest].map((e) => e.id);
  return order.length ? order : shuffle(entries).map((e) => e.id);
}

export async function generateFlower(
  prompt,
  useRandomStyle = false,
  deadline = Infinity
) {
  try {
    const stylesData = await Somnium.Styles();

    if (
      !stylesData ||
      !stylesData.styles
    )
      throw new Error("No styles");

    const order = useRandomStyle
      ? pickStyleOrder(stylesData.styles)
      : Object.keys(stylesData.styles);

    const core = String(prompt || "").slice(0, 300).trim();
    const safePrompt = (FLORAL_PREFIX + core + FLORAL_SUFFIX).slice(0, 480);

    let first = true;
    for (const id of order) {
      if (Date.now() > deadline - 7000) break;
      try {
        const result =
          await Somnium.Generate(
            safePrompt,
            Number(id)
          );

        if (
          result &&
          result.status === 200 &&
          result.image
        ) {
          return result.image;
        }
      } catch {}
      if (first) {
        first = false;
        Somnium.Invalidate();
      }
    }

    return null;
  } catch (err) {
    console.error("Flower error:", err);
    return null;
  }
}

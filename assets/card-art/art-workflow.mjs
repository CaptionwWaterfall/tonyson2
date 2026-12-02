import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.join(root, 'manifest.json');
const endpoint = 'https://copilot-cn.bytedance.net/api/ide/v1/text_to_image';
const doc = fs.readFileSync(path.join(root, 'GPT卡图提示词.md'), 'utf8');
const prefix = `Original fantasy tactical card-game illustration, standalone art for the Island TCG web game: refined Magic the Gathering-like narrative fantasy painting with only subtle Yu-Gi-Oh-like character silhouette design, entirely original adult characters. Traditional oil paint focal subjects with translucent watercolor sea mist and sky, visible selective brushwork, luminous glazing, restrained impasto highlights, painterly lost-and-found edges, natural anatomy and material weight. NOT a photograph, NOT a glossy 3D render, NOT an anime screenshot. Maritime island world of weathered limestone, wet vegetation, distant sea and old fortifications. Sophisticated muted forest green, slate blue and warm ochre palette; dramatic but believable warm-cool lighting, layered atmospheric depth, one immediately readable focal story, elegant asymmetrical composition. Portrait 3:4 full bleed, important face, hands and object within central 70 percent, generous breathing room around weapons, readable at card thumbnail scale. No text, no letters, no numbers, no UI, no card frame, no logos, no signature, no watermark.`;
const scenes = {
  tony_infantry3: `REDRAW from a new composition. An experienced adult woman infantry veteran with black hair in a low ponytail and a weathered crimson short cloak defends a narrow broken bridge over a stormy island inlet. Three-quarter side view, head and torso dominant, her gaze fixed off-frame toward danger, NOT posing at the viewer. Solid overlapping dark iron plate armor with matte scumbled reflections, leather buckles, believable joints and practical torso proportions. Her left forearm firmly braces one broad battered kite shield in front of her body; her right gloved hand holds one modest straight shortsword close beside her right hip, entire blade visible in the central image. Grounded bent-knee stance, feet clearly supported by intact bridge stones. Sea spray dissolves into loose watercolor marks; a small warm break in storm clouds illuminates her cheek, knuckles and shield rim. Intimate heroic narrative painting, strong diagonal design, subtle Japanese fantasy facial design, mature composed expression. Avoid a front-facing fashion pose, shiny sculpted breast armor, oversized boots, giant sword, excess straps or crowded stone pillars.`,
  tony_survival: `REDRAW from a new composition. A quietly heroic field-care scene after an island battle. In the foreground center an open worn oxblood leather field satchel rests on a broad flat limestone ledge, its compartments clearly holding two rolled linen bandages, a small bronze water flask, a bundle of medicinal leaves and one compact stack of practical steel bracer plates. A single adult woman medic is visible from chest to knees in the soft midground, seated in a cream shirt and red-brown travel cloak. Only her TWO hands are visible, naturally wrapping one clean linen strip around HER OWN left forearm: left hand relaxed and clearly attached to left wrist, right hand pinches the bandage end. No third arm, no detached patient limb, no injuries or blood. The satchel and contents are the strongest focal point and occupy the central half; hands secondary and unobstructed, simple natural fingers. Ochre evening rim light, muted teal sea fog, rain-dark stone, tiny distant campfire. Lyrical oil-painted still life integrated into a believable scene, rich brushwork instead of polished product photography, no oversized fingers, no clipped bag.`,
  silica_archer3: `The same adult woman archer as earlier ranks: chestnut brown long braid, forest-green cloak, ivory undershirt, worn leather bracers; now an elite with restrained old-bronze shoulder armor. She stands sideways beside a broken coastal watchtower at late afternoon. Waist-up three-quarter profile with her calm mature face near upper center, she draws ONE finely laminated wooden war bow to her cheek, aiming slightly upward toward left. Left hand grips the bow center, right fingers draw the nocked end of ONE arrow and taut string, arrowhead at left and feather fletching only beside the right hand, accurate single shaft and two bow limbs. Whole bow fits within image. An expressive sweep of green cloth, windblown leaves, distant islands through watercolor fog. Tiny amber light at the steel arrow tip, no energy beam. Distinct elite armor but recognizable same braid, ivory linen and green cape, no modern scope or extra strings.`,
  silica_ally: `Exactly THREE distinct adult women archers cooperating in the intimate courtyard of a small island stone fort. A confident allied archer in pale moss-green and ivory stands central, three-quarter length, preparing to nock one arrow on her lowered longbow. One companion close behind her to the left and one close behind to the right, different faces and chestnut hairstyles, both watching opposing flanks with their bows held ready but not drawn. Their three separate bow silhouettes create a clear open fan composition without crossing faces. The central woman's face, hands and arrow are rendered most sharply, two flanking allies softer. Very fine warm threads of reflected magic converge from both nearby companions toward the central arrowhead, no glowing ropes. Dappled warm light through ivy, cool maritime fog beyond the courtyard, beautiful believable layered cloth, only three figures, avoid duplicate faces, extra arms or an army.`,
  silica_wall: `An adult woman earth-mage in weathered forest-green cloak and ivory sleeves raises one open hand at the left of a coastal courtyard. EXACTLY THREE separate waist-high rectangular limestone barricades rise from damp ground: one nearest right, a second at middle left, a third further back center; visible gaps between all three. Weighty chipped pale-gray blocks, moss, lifted soil, tiny earth fragments, subtle ochre seams. One adult woman archer shelters behind the middle wall; a small warm arrow passes through a faint rune-like light slit without readable glyphs, conveying friendly passage. The three physical walls are the focal subject, the mage secondary. Low oblique view with enough elevation to clearly count all three. Sunrise glancing across rough stone, watercolor sea mist, practical field fortifications not a castle, no sci-fi shield, no glowing blue glass, no extra wall segments.`,
  silica_wall2: `A refined elevated oblique view of an island field fortification being reinforced by one adult female earth-mage in green at lower left. EXACTLY SIX freestanding rectangular limestone wall segments, arranged in two staggered rows of three, separated by clear open earthen gaps so every segment can be counted. The middle segment of the back row is taller, fresh pale blocks being added above its older moss-covered base, tiny suspended chips showing construction. A single adult female archer stands behind the back row, secondary and small. Each wall has convincing thickness, gray broken edges, warm newly exposed stone, wet grass at its feet. A faint amber light runs through earth near the mage's hand. Broad view with all six walls central and in frame, two rows readable without a diagram or grid. Storm cloud opening in warm light, ocean hazy beyond, not a giant city or solid enclosure.`,
  silica_outpost: `A compact defensible stone-and-timber archer outpost perched on a windswept sea cliff. One small raised wooden firing deck tightly enclosed by thick waist-high limestone parapets, four stout timber supports, a modest sloping weathered timber canopy. One adult woman archer in forest-green cape is safely inside the parapets, visible from waist up with a simple longbow, surveying the winding island path below. Facility is the main subject, occupies the central two-thirds, clear silhouette at thumbnail scale, tiny cloth pennant without symbols. Rough mossy masonry and sturdy practical joinery in oil-painted detail, warm sun grazing wood and stone, loose pale watercolor sea and distant islands, foreground rock and grasses for depth. Not a huge castle, not an ornamental gazebo, no impossible overhanging construction.`,
  silica_poison: `Equipment card art focused on ONE elegantly crafted dark yew recurve bow and ONE poisoned arrow, resting diagonally across a weathered stone ledge at an island forest camp. The entire bow with both recurved tips and ONE taut string is visible, leather grip, understated old bronze bindings, believable useful scale. Arrow lies across the bow, its steel head near center-upper right carrying a SINGLE viscous dark emerald droplet and faint translucent vapor; feather fletching at opposite end. A tiny bundle of medicinal-toxic leaves tied to a leather quiver nearby gives context. An adult archer's one leather-gloved hand gently steadies the bow at its grip; no drawn shooting pose. Forest green cloth under the weapons, distant sea mist and foliage softly washed in watercolor. Rich oil brushwork on wood grain and steel, restrained poison color, dangerous but beautiful, no skulls, no fluorescent green flood, no text.`,
  silica_gale: `A powerful directional wind spell across a coastal stone causeway. In lower-left foreground an adult woman wind-mage in a forest-green cloak plants her feet and extends one hand toward the distance. Exactly three adult enemy infantry in muted gray-brown gear occupy the middle distance, clearly recoiling and staggering backward toward the upper right, leaning into the gale with grounded feet, cloaks streaming consistently in the same direction. Pale airborne sea spray, leaves and dust sweep in a single elegant diagonal from the caster past all three opponents toward a solid rock wall at the far end. No explosive impact, no injuries, no floating bodies. Strong cinematic perspective, readable asymmetric movement, muted teal shadows and ivory-gold wind light, oil-painted figures with watercolor wet-edge atmosphere, the wind is visible through displaced objects rather than white graphic lines.`,
  silica: `Original adult woman archer commander Silica, distinct from rank archers, mature calm face, chestnut-gold hair in a half-up long braid, deep forest-green cloak over finely crafted worn silver light armor with subtle leaf-inspired engraving. Three-quarter portrait from knees up, standing at a breach in an island limestone defense wall at dawn. Her left hand holds one elegant practical un-drawn longbow vertically at her side, whole bow visible; her right hand gently retrieves ONE small blank ancient stone ward tablet levitating above her open palm. The tablet rises from broken earth with a faint amber dust trail, no text or rune letters. Face, bow and returning tablet form a quiet triangle of focus. Two indistinct allied archers and a modest coastal outpost recede into watercolor sea fog. Leadership expressed through composed bearing, warm light on cheek and cape edge, selective oil impasto on silver edges, no crown, giant wings, glamor pose or excessive jewelry.`,
  tony_commander: `Original adult woman infantry commander Tony, mature assured face and black hair tied high, distinct from ordinary infantry, battered dark iron heavy plate with old bronze buckles, an oxblood crimson battle cloak. Three-quarter knees-up portrait beneath the broken arch of a captured island stone fort. Right gloved hand holds ONE practical straight sword lowered outward, entire blade visible; left gloved hand draws ONE small blank parchment tactic slip from a leather belt pouch. A compact antique cannon-staff is slung diagonally behind her shoulder, a wooden shaft with a small iron muzzle and leather bindings, clearly separate from sword and arms, no modern gun parts. Two small adult infantry allies cover the doorway in the background without violence or sacrifice. Face and sword receive a warm edge of light through rain clouds, sea mist and wet stone painted in translucent watercolor, powerful restrained stance, rich textured oil-painted armor not glossy plastic, no text on parchment, no oversized weapons.`
};

const cards = [...doc.matchAll(/### (\d+) · (.*?) — ([a-z0-9_]+)\n\n([\s\S]*?)(?=\n### |\n## |$)/g)].map(
  ([, number, name, id, scene]) => ({ number: Number(number), name, id, reference_scene: scene.trim() })
);
const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const save = (m) => fs.writeFileSync(manifestPath, `${JSON.stringify(m, null, 2)}\n`);
const [action, id, ...words] = process.argv.slice(2);
let manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {
  schema_version: 1,
  expected_count: 23,
  model_disclosure: 'The available image endpoint does not provide a verifiable GPT model identity. Unknown is not GPT. Inherited images have no recovered generation receipt.',
  integration: 'Asset-only handoff. Application/build/rules owned by parent task; not edited or built here.',
  cards: cards.map((card) => ({
    ...card,
    file: `${card.id}.jpg`,
    status: fs.existsSync(path.join(root, `${card.id}.jpg`)) ? 'inherited_unreviewed' : 'missing',
    source: fs.existsSync(path.join(root, `${card.id}.jpg`)) ? 'inherited_local_file' : null,
    model: null,
    actual_prompt: null,
    prompt_provenance: 'Reference scene is not proof of the exact historical generation prompt.',
    user_approval: 'pending',
    history: []
  }))
};
const card = manifest.cards.find((entry) => entry.id === id);

if (action === 'init') {
  save(manifest);
  console.log(`Initialized ${manifest.cards.length} card records.`);
} else if (action === 'generate') {
  if (!card || !scenes[id]) throw new Error(`No explicit generation scene for ${id}`);
  if (card.candidate) throw new Error('Review the existing candidate before regenerating.');
  const prompt = `${prefix}\n\n${scenes[id]}`;
  const url = `${endpoint}?prompt=${encodeURIComponent(prompt)}&image_size=portrait_4_3`;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), `card-art-${id}-`));
  const raw = path.join(scratch, 'response');
  const headers = path.join(scratch, 'headers.txt');
  console.log(`Generating ${id} sequentially via ${endpoint}; model unverified.`);
  execFileSync('curl', ['--fail-with-body', '--silent', '--show-error', '--location',
    '--max-time', '240', '--dump-header', headers, '--output', raw, url], { stdio: 'inherit' });
  const response = fs.readFileSync(raw);
  const jpeg = response[0] === 0xff && response[1] === 0xd8;
  const png = response.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!jpeg && !png) {
    console.log(response.toString('utf8').slice(0, 5000));
    throw new Error(`Endpoint returned non-image data; preserved at ${raw}`);
  }
  const candidate = path.join(root, `${id}.candidate.${jpeg ? 'jpg' : 'png'}`);
  fs.copyFileSync(raw, candidate);
  card.candidate = {
    file: path.basename(candidate),
    source: endpoint,
    request_url: url,
    model: null,
    model_status: 'not_disclosed_by_service',
    actual_prompt: prompt,
    requested_image_size: 'portrait_4_3',
    generated_at: new Date().toISOString(),
    response_headers_file: headers,
    response_headers: fs.readFileSync(headers, 'utf8'),
    sha256: digest(candidate)
  };
  card.status = 'generated_pending_visual_review';
  save(manifest);
  console.log(candidate);
} else if (action === 'accept') {
  if (!card?.candidate || !words.length) throw new Error('Candidate and actual visual review notes required.');
  const target = path.join(root, card.file);
  if (fs.existsSync(target)) {
    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-art-replaced-'));
    const backup = path.join(backupDir, card.file);
    fs.copyFileSync(target, backup);
    card.history.push({ source: card.source, model: card.model, actual_prompt: card.actual_prompt,
      sha256: digest(target), backup, reason: 'Replaced after visual review; previous version preserved.' });
  }
  const candidate = card.candidate;
  card.file = `${id}${path.extname(candidate.file)}`;
  fs.renameSync(path.join(root, candidate.file), path.join(root, card.file));
  Object.assign(card, candidate, { file: card.file });
  delete card.candidate;
  card.status = 'visually_reviewed_user_approval_pending';
  card.prompt_provenance = 'Exact submitted prompt recorded for this generation.';
  card.visual_review = { at: new Date().toISOString(), notes: words.join(' ') };
  save(manifest);
  console.log(`${id}: accepted for handoff, user approval pending.`);
} else if (action === 'review') {
  if (!card || !words.length) throw new Error('Card and review notes required.');
  card.status = 'inherited_visually_reviewed_user_approval_pending';
  card.visual_review = { at: new Date().toISOString(), notes: words.join(' ') };
  card.sha256 = digest(path.join(root, card.file));
  save(manifest);
  console.log(`${id}: review recorded.`);
} else if (action === 'reject') {
  if (!card?.candidate || !words.length) throw new Error('Candidate and rejection reason required.');
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-art-rejected-'));
  const backup = path.join(backupDir, card.candidate.file);
  fs.renameSync(path.join(root, card.candidate.file), backup);
  card.history.push({ ...card.candidate, backup, reason: words.join(' ') });
  delete card.candidate;
  card.status = 'requires_regeneration';
  save(manifest);
  console.log(`${id}: rejected, saved at ${backup}.`);
} else {
  throw new Error('Use init, generate ID, accept ID NOTES, reject ID NOTES, or review ID NOTES.');
}

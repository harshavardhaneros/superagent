/**
 * Planning brief for the shot planner (plugin agent `shot-planner`, skill `shot-list`).
 *
 * The hand-off brings the script, the breakdown and the world bible, but no shot list: the plugin plans the shots.
 * This prints, scene by scene, everything a shot card must agree with, so the agent plans from the story itself:
 * the scene's script text, the writer's own notes ([[CAMERA]], [[BLOCKING]], [[LENS]], [[TEXT]], [[STATE]],
 * [[MUST]], [[PROP]]), the cast and their looks, each prop's use and who holds it, the set's floor plan, the
 * light, and the state changes. Nothing here is specific to one film.
 *
 *   node --experimental-strip-types scripts/production/plan-context.ts --project <ID> \
 *     --handoff <02_world_bible/world_handoff.json> --breakdown-scenes <01_breakdown/scenes> [--scene SC004]
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Json = Record<string, any>;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

export function planContext(input: { handoff: Json; scenes: Json[]; only?: string }): string {
  const world = input.handoff.handoff?.world ?? input.handoff.world ?? {};
  const locations: Json[] = world.locations ?? [];
  const props: Json[] = world.props ?? [];
  const characters: Json[] = world.characters ?? [];
  const value = (field: any) => (typeof field === "string" ? field : field?.value ?? "");
  const out: string[] = [];
  for (const row of [...input.scenes].sort((a, b) => String(a.scene?.code).localeCompare(String(b.scene?.code)))) {
    const code: string = row.scene?.code;
    if (!code || (input.only && input.only !== code)) continue;
    const b: Json = row.breakdown ?? {};
    const location = locations.find((entry) => entry.code === b.location_code);
    out.push(`## ${code}: ${row.scene?.heading ?? ""}`);
    out.push(`Location ${b.location_code ?? "?"} · time ${b.time_of_day ?? row.scene?.time_of_day ?? "?"} · story day ${b.story_day ?? "?"}`);
    const text: string = String(row.text ?? "").replace(/\[\[PAGE \d+\]\]\n?|\[\[SCENE [^\]]+\]\]\n?/g, "").trim();
    out.push("", "### Script", "```", text, "```");
    const notes = [...text.matchAll(/\[\[(CAMERA|BLOCKING|LENS|TEXT|STATE|MUST|PROP|TIMING|STUNT|VFX|EXTRAS|VEHICLES|ANIMALS|MAKEUP|LIGHT|WEATHER):\s*([^\]]+)\]\]/g)].map((m) => `- ${m[1]}: ${m[2].trim()}`);
    if (notes.length) out.push("", "### Writer's notes (follow them)", ...notes);
    out.push("", "### Cast on screen");
    for (const person of b.characters ?? []) {
      const card = characters.find((entry) => entry.code === person.code);
      const look = (b.costumes ?? []).find((entry: Json) => entry.character_code === person.code);
      out.push(`- ${person.code}${person.on_screen === false ? " (NOT on screen: voice only)" : ""}${card?.appears === "unseen" ? " (unseen)" : ""}: ${look?.description ?? "look per bible"}`);
    }
    out.push("", "### Props (use → staging and placement)");
    for (const prop of b.props ?? []) {
      const card = props.find((entry) => entry.code === prop.code);
      out.push(`- ${prop.code} (${prop.name}): use "${prop.use ?? "?"}"${prop.held_by_code ? `; held by ${prop.held_by_code}` : ""}${prop.held_by_at_end ? `; at scene end: ${prop.held_by_at_end}` : ""}. Card: ${value(card?.description).slice(0, 220)}`);
    }
    for (const change of b.state_changes ?? []) out.push(`- state: ${change.item_code ?? change.item}: ${change.from} → ${change.to}`);
    for (const entry of b.screen_texts ?? []) out.push(`- SCREEN TEXT (needs a text_in_frame shot with these exact words): "${entry.text}" on ${entry.where ?? "?"}`);
    if (location) {
      out.push("", `### Set ${location.code} (${location.name}): fixed features`);
      for (const feature of location.floor_plan?.features ?? []) out.push(`- ${feature.what}: ${feature.where}`);
      const light = (location.lighting ?? []).find((entry: Json) => entry.time_of_day === (b.time_of_day ?? row.scene?.time_of_day));
      if (light) out.push(`- light: ${value(light.key)} Practicals: ${value(light.practicals)} Colour: ${value(light.colour)}`);
    }
    out.push("");
  }
  return out.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const handoffPath = arg("handoff");
  const scenesDir = arg("breakdown-scenes");
  if (!handoffPath || !scenesDir || !existsSync(handoffPath) || !existsSync(scenesDir)) {
    console.error("Usage: plan-context.ts --project <ID> --handoff <world_handoff.json> --breakdown-scenes <dir> [--scene SC00N]");
    process.exit(2);
  }
  const scenes = readdirSync(scenesDir).filter((name) => name.endsWith(".json")).map((name) => JSON.parse(readFileSync(join(scenesDir, name), "utf8")));
  console.log(planContext({ handoff: JSON.parse(readFileSync(handoffPath, "utf8")), scenes, only: arg("scene") }));
}

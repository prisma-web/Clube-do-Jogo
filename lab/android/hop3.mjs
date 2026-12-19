import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { PASSWORD } from "../lib/accounts.mjs";
import { currentLab } from "../lib/lab.mjs";
import { assertOwnStack } from "../lib/ownership.mjs";
import { assertBuiltApkInstalled, assertOwnEmulator } from "./device.mjs";
import { device } from "./ui.mjs";

const { EVIDENCE: evidence } = process.env;
if (!evidence) throw Error("EVIDENCE must be set; run through npm run lab:verify");
const lab = currentLab();
console.log(assertOwnStack(lab));
console.log(assertOwnEmulator(lab));
const flow = join(evidence, "flow");
const read = (name) => JSON.parse(readFileSync(join(flow, name), "utf8"));
const hop1 = read("hop1.json");
const hop2 = read("hop2.json");
const clubName = hop2.body.club.name;
const { appId, scheme, serial } = lab.android;
const app = device(serial);
const identity = assertBuiltApkInstalled(lab);
const open = (path) => app.shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", `${scheme}://${path}`, appId);

app.shell("pm", "clear", appId);
console.log(open("entrar"));
await app.type("E-mail", hop2.account.email);
await app.type("Senha", PASSWORD);
await app.tap("Entrar", { kind: "Button" });
await app.waitFor("Senha", { kind: "EditText", gone: true });
console.log(`signed in as ${hop2.account.email}`);
console.log(open("clubes"));
await app.tap("Entrar com código");
await app.type("Código do convite", hop1.invite.code);
await app.tap("Continuar", { kind: "Button" });
await app.waitFor(clubName);
await app.tap("Entrar no clube", { kind: "Button" });
const joined = await app.waitFor(`Você entrou em ${clubName}`);
app.screenshot(join(flow, "hop3.png"));
await sleep(1000);
const heading = await app.waitFor(clubName);
writeFileSync(
  join(flow, "hop3.json"),
  JSON.stringify(
    {
      account: hop2.account,
      code: hop1.invite.code,
      expectedClubName: clubName,
      surface: "android",
      device: { serial, avd: lab.android.avd, release: app.shell("getprop", "ro.build.version.release"), appId },
      ...identity,
      confirmation: joined.text || joined.label,
      landedOn: heading.text || heading.label,
      screenshot: "hop3.png",
    },
    null,
    2,
  ) + "\n",
);
console.log(`the app showed "${joined.text || joined.label}" on ${serial}`);

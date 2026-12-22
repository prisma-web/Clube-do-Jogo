import { WEB_SERVICE_KEY_ID_PREFIX } from "@clube-do-jogo/domain/auth";
import { exportJWK, generateKeyPair } from "jose";

const { privateKey } = await generateKeyPair("ES256", { extractable: true });
const jwk = await exportJWK(privateKey);
console.log(JSON.stringify({ ...jwk, kid: `${process.argv.includes("--web") ? WEB_SERVICE_KEY_ID_PREFIX : ""}${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`, alg: "ES256" }));

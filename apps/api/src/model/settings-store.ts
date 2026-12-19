import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { encryptContent, decryptContent, isEncryptedContent } from "../services/crypto";
import { dirname } from "node:path";

type EngineConfig = { baseUrl?: string; apiKey?: string };

/** Everything the person has chosen in settings that must survive a restart. */
export type Stored = {
  engines?: Record<string, EngineConfig>;
  selected?: { engine: string; model: string };
  mcp?: { servers: unknown[] };
  gateway?: { telegram?: unknown; discord?: unknown; slack?: unknown };
  agent?: { root?: string; level?: string; network?: boolean; backend?: import("@ergo/shared").AgentBackend };
};

export async function readStored(file: string): Promise<Stored> {
  const bytes=await readFile(file).catch((e:NodeJS.ErrnoException)=>{if(e.code==="ENOENT")return null;throw e});
  if(!bytes)return {};
  if(isEncryptedContent(bytes))return JSON.parse(decryptContent(bytes).toString("utf8")) as Stored;
  try {
    const parsed = JSON.parse(bytes.toString("utf8")) as Stored;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function writeStored(file: string, data: Stored): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const plain=Buffer.from(JSON.stringify(data,null,2));
  const sensitive=!!data.gateway||!!data.mcp||Object.values(data.engines??{}).some(e=>e.apiKey);
  await writeFile(file, sensitive&&process.env.ERGO_CONTENT_KEY?encryptContent(plain):plain, { mode: 0o600 });
  // Keys live in this file, so it stays readable by this account only.
  await chmod(file, 0o600).catch(() => undefined);
}

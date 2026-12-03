import { readFile, realpath, writeAtomic } from "@toonflow/file";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

// 仅升级与上一版内置内容一致的文件，保留用户编辑、卸载和符号链接。
const previousHashes: Record<string, string> = {
  "canvas/SKILL.md": "4e70ede4c4112449208bcd63c0d9a6374c8e951531ff03ac70af2b30c6c6f58d",
  "canvas/references/videoProduction.md": "5e55f1df9485ee24bd8b9d1932bc14e3dc4331d24fb22cdce3d11d7a96b2bcd4",
  "v118workflow/SKILL.md": "9d4a2cb89d1403187e883762b272d035b953894573f937b2e57d250b33b91928",
  "workflow/SKILL.md": "137a2b7dc4f004442a791486dba03e914bdb0c57889a48bd9a0b1637e97c8d7a",
  "workflow/old/SKILL.md": "d0da178a330ed546c8ca01660d3de6dc809b29e3026740d797d772711e43b421",
  "workflow/old/references/assets.md": "b3ada4541073f0bf86cf79f1398f3f0f00d9e47c711d9c2f98fbe29139dba19a",
  "workflow/old/references/canvasExecution.md": "65371b27b9471310a54ea52c7a5866a2506f1a9ea8189f6cdc213613c4690419",
  "workflow/references/methods/canvasAndDelivery.md": "21a71e5b4063d01257d25dbaf792304b3b802e9045b159606bfc8f1cddaadfbb",
  "workflow/references/preferences.md": "cf40144dc7362eeba302e59bc9668a6b1c2dcdb6484731dd0268810a12dfeec2",
};

export async function upgradeBundledSkills(directory: string, sourceDirectory: string) {
  const root = await realpath(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!root) return;
  for (const [name, hash] of Object.entries(previousHashes)) {
    const target = resolve(root, name);
    try {
      if (await realpath(target) !== target) continue;
      const installed = await readFile(target, "utf8");
      if (createHash("sha256").update(installed.replaceAll("\r\n", "\n")).digest("hex") !== hash) continue;
      const incoming = await readFile(resolve(sourceDirectory, name), "utf8");
      if (installed !== incoming) await writeAtomic(target, incoming);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

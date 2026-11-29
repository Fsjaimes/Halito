// Descarga los datos de la demo (JSON exportados con `make demo-data`) y los deja en public/data,
// para que Vite los copie a la web compilada. Lo usa `npm run build:demo` en Cloudflare Pages.
//
// Por defecto toma el archivo de la release «demo» del repositorio. DEMO_DATA_URL lo cambia por
// otra dirección o por una ruta local (para probar sin subir nada).
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url =
  process.env.DEMO_DATA_URL ??
  "https://github.com/Fsjaimes/Halito/releases/download/demo/halito-demo-data.tar.gz";
const target = new URL("../public/data", import.meta.url).pathname;

const work = mkdtempSync(join(tmpdir(), "halito-"));
const archive = join(work, "datos.tar.gz");

if (/^https?:/.test(url)) {
  const response = await fetch(url);
  if (!response.ok) {
    console.error(`No se pudieron descargar los datos de la demo (${response.status}): ${url}`);
    console.error("Súbelos a la release «demo» con `make demo-data` (ver docs/despliegue.md).");
    process.exit(1);
  }
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
} else if (existsSync(url)) {
  copyFileSync(url, archive);
} else {
  console.error(`No existe el archivo de datos: ${url}`);
  process.exit(1);
}
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
execFileSync("tar", ["-xzf", archive, "-C", target]);
rmSync(work, { recursive: true, force: true });
console.log(`Datos de la demo listos en public/data (desde ${url})`);

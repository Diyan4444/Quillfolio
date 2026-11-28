/**
 * Font Subsetting Script for Quillfolio
 *
 * Tooling: Uses Python `fonttools` (`pyftsubset` + `fontTools.varLib.instancer`) on Windows/macOS/Linux.
 * Prerequisite: `pip install fonttools` (verified on Windows Python 3.14.6).
 *
 * Subsets Noto Sans, Noto Serif, Lora, and Source Sans 3 (Regular, Bold, Italic, BoldItalic)
 * from official Google Fonts OFL sources to:
 * - Basic Latin (U+0020-007E)
 * - Latin-1 Supplement (U+00A0-00FF)
 * - Latin Extended-A (U+0100-017F)
 * - Latin Extended-B (U+0180-024F)
 * - Latin Extended Additional / Vietnamese (U+1E00-1EFF)
 * - General Punctuation (U+2000-206F)
 * - Currency Symbols (U+20A0-20CF)
 * - Arrows (U+2190-21FF)
 * - Additional bullet/dash/math/check glyphs (U+2212, U+25AA-25FF, U+2713)
 *
 * Preserves kerning & OpenType layout features (`--layout-features=*`).
 * Outputs `.woff` in `public/fonts/` alongside OFL license files.
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';

const FONT_DIR = path.resolve(process.cwd(), 'public/fonts');
const TMP_DIR = path.resolve(process.cwd(), 'reports/_font_src');

const UNICODE_RANGES = [
  'U+0020-007E',
  'U+00A0-00FF',
  'U+0100-017F',
  'U+0180-024F',
  'U+1E00-1EFF',
  'U+2000-206F',
  'U+20A0-20CF',
  'U+2190-21FF',
  'U+2212',
  'U+25AA-25FF',
  'U+2713',
].join(',');

const NOTO_BASES = [
  { base: 'NotoSans-Regular', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSans/NotoSans-Regular.ttf' },
  { base: 'NotoSans-Bold', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSans/NotoSans-Bold.ttf' },
  { base: 'NotoSans-Italic', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSans/NotoSans-Italic.ttf' },
  { base: 'NotoSans-BoldItalic', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSans/NotoSans-BoldItalic.ttf' },
  { base: 'NotoSerif-Regular', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSerif/NotoSerif-Regular.ttf' },
  { base: 'NotoSerif-Bold', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSerif/NotoSerif-Bold.ttf' },
  { base: 'NotoSerif-Italic', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSerif/NotoSerif-Italic.ttf' },
  { base: 'NotoSerif-BoldItalic', url: 'https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSerif/NotoSerif-BoldItalic.ttf' },
];

const VARIABLE_FAMILIES = [
  {
    prefix: 'Lora',
    licenseFile: 'Lora-OFL.txt',
    licenseUrl: 'https://raw.githubusercontent.com/google/fonts/main/ofl/lora/OFL.txt',
    uprightUrl: 'https://raw.githubusercontent.com/google/fonts/main/ofl/lora/Lora%5Bwght%5D.ttf',
    italicUrl: 'https://raw.githubusercontent.com/google/fonts/main/ofl/lora/Lora-Italic%5Bwght%5D.ttf',
  },
  {
    prefix: 'SourceSans3',
    licenseFile: 'SourceSans3-OFL.txt',
    licenseUrl: 'https://raw.githubusercontent.com/google/fonts/main/ofl/sourcesans3/OFL.txt',
    uprightUrl: 'https://raw.githubusercontent.com/google/fonts/main/ofl/sourcesans3/SourceSans3%5Bwght%5D.ttf',
    italicUrl: 'https://raw.githubusercontent.com/google/fonts/main/ofl/sourcesans3/SourceSans3-Italic%5Bwght%5D.ttf',
  },
];

function download(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const get = (u: string) => {
      https.get(u, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          get(res.headers.location);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${u}`));
          return;
        }
        const stream = fs.createWriteStream(dest);
        res.pipe(stream);
        stream.on('finish', () => {
          stream.close();
          resolve();
        });
      }).on('error', reject);
    };
    get(url);
  });
}

function subsetToTtf(srcTtf: string, outTtf: string) {
  execFileSync(
    'pyftsubset',
    [srcTtf, `--unicodes=${UNICODE_RANGES}`, '--layout-features=*', `--output-file=${outTtf}`],
    { stdio: 'pipe' }
  );
}

async function main() {
  try {
    execFileSync('pyftsubset', ['--help'], { stdio: 'pipe' });
  } catch {
    console.error('Error: `pyftsubset` (fonttools) not found on PATH.');
    process.exit(1);
  }

  fs.mkdirSync(FONT_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  console.log('| Font | Subset TTF |');
  console.log('|:---|---:|');

  for (const item of NOTO_BASES) {
    const outTtf = path.join(FONT_DIR, `${item.base}.ttf`);
    const localTtf = path.join(FONT_DIR, `${item.base}.ttf`);
    let srcTtf = localTtf;
    if (!fs.existsSync(srcTtf)) {
      srcTtf = path.join(TMP_DIR, `${item.base}.ttf`);
      if (!fs.existsSync(srcTtf)) await download(item.url, srcTtf);
    }
    subsetToTtf(srcTtf, outTtf);
    console.log(`| ${item.base} | ${(fs.statSync(outTtf).size / 1024).toFixed(1)} KB |`);
  }

  for (const fam of VARIABLE_FAMILIES) {
    const licDest = path.join(FONT_DIR, fam.licenseFile);
    await download(fam.licenseUrl, licDest);
    const licText = fs.readFileSync(licDest, 'utf8');
    if (!licText.includes('SIL OPEN FONT LICENSE')) {
      throw new Error(`Invalid OFL license in ${fam.licenseFile}`);
    }

    const varUpright = path.join(TMP_DIR, `${fam.prefix}-var.ttf`);
    const varItalic = path.join(TMP_DIR, `${fam.prefix}-Italic-var.ttf`);
    await download(fam.uprightUrl, varUpright);
    await download(fam.italicUrl, varItalic);

    const instances = [
      { name: `${fam.prefix}-Regular`, sub: 'Regular', src: varUpright, wght: 400, italic: false },
      { name: `${fam.prefix}-Bold`, sub: 'Bold', src: varUpright, wght: 700, italic: false },
      { name: `${fam.prefix}-Italic`, sub: 'Italic', src: varItalic, wght: 400, italic: true },
      { name: `${fam.prefix}-BoldItalic`, sub: 'Bold Italic', src: varItalic, wght: 700, italic: true },
    ];

    for (const inst of instances) {
      const staticTtf = path.join(TMP_DIR, `${inst.name}.ttf`);
      execFileSync(
        'python',
        ['-m', 'fontTools.varLib.instancer', inst.src, `wght=${inst.wght}`, '-o', staticTtf],
        { stdio: 'pipe' }
      );
      const fixNamesPy = [
        'from fontTools.ttLib import TTFont',
        `f = TTFont(${JSON.stringify(staticTtf)})`,
        `f['OS/2'].usWeightClass = ${inst.wght}`,
        `mac = (1 if ${inst.wght >= 700 ? 'True' : 'False'} else 0) | (2 if ${inst.italic ? 'True' : 'False'} else 0)`,
        `f['head'].macStyle = mac`,
        `nt = f['name']`,
        `ps = ${JSON.stringify(inst.name)}`,
        `sub = ${JSON.stringify(inst.sub)}`,
        `full = f"{ps.split('-')[0]} {sub}"`,
        `nt.setName(sub, 2, 3, 1, 0x409)`,
        `nt.setName(full, 4, 3, 1, 0x409)`,
        `nt.setName(ps, 6, 3, 1, 0x409)`,
        `nt.setName(sub, 2, 1, 0, 0)`,
        `nt.setName(full, 4, 1, 0, 0)`,
        `nt.setName(ps, 6, 1, 0, 0)`,
        `f.save(${JSON.stringify(staticTtf)})`,
      ].join('; ');
      execFileSync('python', ['-c', fixNamesPy], { stdio: 'pipe' });
      const outTtf = path.join(FONT_DIR, `${inst.name}.ttf`);
      subsetToTtf(staticTtf, outTtf);
      console.log(`| ${inst.name} | ${(fs.statSync(outTtf).size / 1024).toFixed(1)} KB |`);
    }
  }

  fs.rmSync(TMP_DIR, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

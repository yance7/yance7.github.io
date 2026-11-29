import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

describe('media release contracts', () => {
  it('reserves a stable responsive lightbox stage', () => {
    const components = readFileSync(resolve(root, 'src/styles/components.css'), 'utf8')
    const stage = components.match(/\.lb-stage\s*\{([^}]+)\}/u)?.[1] ?? ''
    const image = components.match(/\.lb-stage\s+img\s*\{([^}]+)\}/u)?.[1] ?? ''
    expect(stage).toContain('position: absolute;')
    expect(stage).toContain('inset: var(--lb-stage-top)')
    expect(stage).toContain('calc(var(--lb-meta-reserve) + var(--lb-stage-bottom))')
    for (const side of ['left', 'right']) {
      expect(stage).toContain(`max(var(--lb-stage-inline), env(safe-area-inset-${side}, 0px))`)
    }
    expect(image).toContain('max-width: min(100%,')
    expect(image).toContain('max-height: min(100%,')
  })

  it('reports a clean asset metadata audit without changing files', () => {
    const audit = readFileSync(resolve(root, 'scripts/audit-assets.py'), 'utf8')
    expect(audit).toContain('image.verify()')
    expect(audit).toContain('Image.open(path)')
    expect(audit).toContain('reopened.load()')
    expect(audit).toContain('reopened.seek(frame_index)')
    expect(audit).toContain('GPS metadata:')
    expect(audit).toContain('Unreadable files:')
    expect(audit).toContain('return 1 if gps_files or sensitive_metadata_files or unreadable else 0')
  })

  it('blocks sensitive EXIF, XMP, and text metadata while allowing technical fields', () => {
    const audit = readFileSync(resolve(root, 'scripts/audit-assets.py'), 'utf8')

    expect(audit).toContain('SENSITIVE_METADATA_KEYS')
    expect(audit).toContain('TECHNICAL_METADATA_KEYS')
    expect(audit).toContain('getexif()')
    expect(audit).toContain('getxmp()')
    expect(audit).toContain('image.info')
    expect(audit).toContain('image.text')
    expect(audit).toContain('Sensitive metadata:')
    expect(audit).toContain('Sensitive metadata file:')
    expect(audit).toContain('sensitive_metadata_files')
    expect(audit).toContain('relative_to(ROOT).as_posix()')
    expect(audit).toContain('return 1 if gps_files or sensitive_metadata_files or unreadable else 0')

    for (const key of [
      'xmp',
      'XML:com.adobe.xmp',
      'comment',
      'description',
      'author',
      'artist',
      'copyright',
      'creation_time',
      'date:create',
      'date:modify',
      'UserComment',
      'CameraOwnerName',
      'BodySerialNumber',
      'LensSerialNumber',
      'DateTime',
      'DateTimeOriginal',
      'DateTimeDigitized'
    ]) {
      expect(audit).toContain(`'${key}'`)
    }

    for (const key of [
      'jfif',
      'jfif_version',
      'jfif_unit',
      'jfif_density',
      'progressive',
      'progression',
      'icc_profile',
      'dpi',
      'transparency',
      'duration',
      'loop',
      'background'
    ]) {
      expect(audit).toContain(`'${key}'`)
    }
  })

  it('keeps concert poster ICC conversion compatible with the pinned Pillow API', () => {
    const processor = readFileSync(resolve(root, 'scripts/process-concert-poster.py'), 'utf8')
    expect(processor).toContain("outputMode='RGB'")
    expect(processor).not.toContain("output_mode='RGB'")
  })

  it('writes poster thumbnails beside originals under the image taxonomy', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'yance-concert-poster-'))
    const sourcePath = join(fixtureRoot, 'source.png')
    const concertRoot = join(fixtureRoot, 'public', 'assets', 'images', 'concerts')
    const processorPath = resolve(root, 'scripts/process-concert-poster.py')
    const fixtureScript = `
from importlib.util import module_from_spec, spec_from_file_location
import sys
from pathlib import Path

from PIL import Image


sys.dont_write_bytecode = True
source = Path(${JSON.stringify(sourcePath)})
Image.new('RGB', (8, 8), (12, 34, 56)).save(source)
spec = spec_from_file_location('process_concert_poster', ${JSON.stringify(processorPath)})
processor = module_from_spec(spec)
spec.loader.exec_module(processor)
processor.DEFAULT_OUTPUT_DIR = Path(${JSON.stringify(join(concertRoot, 'originals'))})
sys.argv = ['process-concert-poster.py', '--source', str(source), '--output-name', 'probe.jpg']
processor.main()
`

    try {
      execFileSync('python', ['-c', fixtureScript], { cwd: root, encoding: 'utf8' })

      expect(existsSync(join(concertRoot, 'originals', 'probe.jpg'))).toBe(true)
      expect(existsSync(join(concertRoot, 'thumbs', 'probe.webp'))).toBe(true)
      expect(existsSync(join(concertRoot, 'originals', 'thumbs', 'probe.webp'))).toBe(false)
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })

  it('publishes notices for bundled fonts and the optional system MiSans fallback', () => {
    const rights = readFileSync(resolve(root, 'docs/asset-rights.md'), 'utf8')
    const notices = readFileSync(resolve(root, 'public/assets/fonts/THIRD-PARTY-NOTICES.txt'), 'utf8')

    expect(rights).toContain('Inter, Noto Sans SC/HK, and IBM Plex Mono')
    expect(rights).toContain('MiSans system fallback')
    expect(notices).toContain('MiSans is used only when already installed on a visitor')
    expect(notices).toContain('does not bundle, serve, modify, or separately redistribute MiSans')

    for (const license of [
      'public/assets/fonts/licenses/OFL-Inter.txt',
      'public/assets/fonts/licenses/OFL-Noto-Sans-SC.txt',
      'public/assets/fonts/licenses/OFL-Noto-Sans-HK.txt',
      'public/assets/fonts/licenses/OFL-IBM-Plex-Mono.txt'
    ]) {
      expect(readFileSync(resolve(root, license), 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1')
    }
  })

  it('executes the auditor against sensitive, technical, GPS, and corrupt fixtures', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'yance-asset-audit-'))
    const scriptPath = join(fixtureRoot, 'scripts', 'audit-assets.py')
    const assetsPath = join(fixtureRoot, 'public', 'assets')
    mkdirSync(join(fixtureRoot, 'scripts'), { recursive: true })
    mkdirSync(assetsPath, { recursive: true })
    copyFileSync(resolve(root, 'scripts/audit-assets.py'), scriptPath)

    const fixtureScript = `
from pathlib import Path

from PIL import Image, PngImagePlugin


assets = Path(${JSON.stringify(assetsPath)})
image = Image.new('RGB', (4, 4), (10, 20, 30))
image.save(assets / 'clean.jpg')

exif = Image.Exif()
exif[306] = '2026:09:18 12:00:00'
exif[36867] = '2026:09:18 12:00:00'
image.save(assets / 'exif.jpg', exif=exif)

gps = Image.Exif()
gps[34853] = {1: 'N'}
image.save(assets / 'gps.jpg', exif=gps)

text = PngImagePlugin.PngInfo()
text.add_text('Comment', 'private note')
image.save(assets / 'text.png', pnginfo=text)

xmp = PngImagePlugin.PngInfo()
xmp.add_itxt('XML:com.adobe.xmp', '<x:xmpmeta>private note</x:xmpmeta>')
image.save(assets / 'xmp.png', pnginfo=xmp)

frame = Image.new('RGB', (4, 4), (40, 50, 60))
image.save(assets / 'technical.gif', save_all=True, append_images=[frame], duration=10, loop=0)
(assets / 'corrupt.jpg').write_bytes(b'not an image')
`

    try {
      execFileSync('python', ['-c', fixtureScript], { cwd: fixtureRoot })
      const result = spawnSync('python', [scriptPath], {
        cwd: fixtureRoot,
        encoding: 'utf8'
      })
      const output = `${result.stdout}${result.stderr}`

      expect(result.status).toBe(1)
      expect(output).toContain('Image files: 7')
      expect(output).toContain('GPS metadata: 1')
      expect(output).toContain('Sensitive metadata: 4')
      expect(output).toContain('Unreadable files: 1')
      expect(output).toMatch(/Sensitive metadata file: public[\\/]assets[\\/]exif\.jpg .*DateTimeOriginal/)
      expect(output).toMatch(/Sensitive metadata file: public[\\/]assets[\\/]gps\.jpg .*GPSInfo/)
      expect(output).toMatch(/Sensitive metadata file: public[\\/]assets[\\/]text\.png .*Comment/)
      expect(output).toMatch(/Sensitive metadata file: public[\\/]assets[\\/]xmp\.png .*XML:com\.adobe\.xmp/)
      expect(output).toContain('Unreadable file: public/assets/corrupt.jpg')
      expect(output).not.toContain('clean.jpg')
      expect(output).not.toContain('technical.gif')
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })
})

# Test fixtures

Pictures the tests read as uploads, and the certificate of the tests' mail server. sharp creates JPEG, PNG and WebP
pictures inside the tests; only HEIC needs a file, because sharp's prebuilt binaries cannot write HEVC.

| File                                       | What it is                                                                                    | Used by                                                                               |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `photo.heic`                               | 400 × 200 HEIC, rotated 90° on display (200 × 400 upright), EXIF with `Make: TestCam` and GPS | `src/recipes/pictures.server.test.ts`, `src/recipes/heic-decoder.server.test.ts`, e2e |
| `over-64-megapixels.heic`                  | 8001 × 8000 HEIC of one colour, just over `MAX_PIXELS`                                        | `src/recipes/pictures.server.test.ts`, `src/recipes/heic-decoder.server.test.ts`      |
| `smtp-localhost.crt`, `smtp-localhost.key` | Self-signed certificate for `localhost` and its private key                                   | `test/smtp-server.ts`                                                                 |

## Rebuilding the HEIC files

`heif-enc` comes with libheif's example tools (`sudo apt-get install -y libheif-examples` on Debian). Run from the
repository root, so that `node` finds sharp in `node_modules`:

```bash
dir=$(mktemp -d)

node -e "
const sharp = require('sharp');
sharp({ create: { width: 400, height: 200, channels: 3, background: { r: 30, g: 120, b: 200 } } })
    .jpeg()
    .withExif({
        IFD0: { Make: 'TestCam' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 8/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '17/1 6/1 0/1' }
    })
    .toFile('$dir/photo.jpg');
sharp({ create: { width: 8001, height: 8000, channels: 3, background: { r: 30, g: 120, b: 200 } } })
    .jpeg()
    .toFile('$dir/over-64-megapixels.jpg');
"
heif-enc -q 30 --rotate-cw 90 "$dir/photo.jpg" -o test/fixtures/photo.heic
heif-enc -q 10 "$dir/over-64-megapixels.jpg" -o test/fixtures/over-64-megapixels.heic
```

`heif-enc` copies the JPEG's EXIF into the HEIC, so `photo.heic` carries the metadata the upload must strip. Its
`--rotate-cw 90` stores the rotation as a HEIF transformation, which the decoder applies.

## Rebuilding the mail server certificate

`smtp-localhost.crt` is self-signed for `localhost` and valid for 100 years; `smtp-localhost.key` is its private key,
used only by the tests' mail server (`test/smtp-server.ts`). Run from the repository root:

```bash
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 36500 \
    -subj /CN=localhost -addext subjectAltName=DNS:localhost \
    -keyout test/fixtures/smtp-localhost.key -out test/fixtures/smtp-localhost.crt
```

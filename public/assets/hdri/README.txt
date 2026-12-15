PORTSYNC v2.4 — Optional HDRI Environment Drop-In Directory
==========================================================

Place an equirectangular HDRI file with the exact name below into
`public/assets/hdri/` and reload the page:

Expected filename:
- coastal_daylight.hdr

When present, PortScene3D automatically loads `/assets/hdri/coastal_daylight.hdr`
into `<Environment files="/assets/hdri/coastal_daylight.hdr" background environmentIntensity={0.75} />`.
When absent, it falls back seamlessly to warm golden-hour coastal sky + preset environment lighting.

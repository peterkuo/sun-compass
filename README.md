# Sun Compass

A brass drafting solar compass for iPhone, iPad, Android phones and tablets, and desktop browsers. Point the top lubber line toward a window to preview Vernal/Autumn Equinox, Summer Solstice, and Winter Solstice sun paths, direct sunlight hours, and afternoon west-sun exposure.

**Live app:** https://peterkuo.github.io/sun-compass/

**Catalog:** https://peterkuo.github.io/webApps/

## Key features

- **Equinox & solstice projection**: Pure offline NOAA/Meeus astronomy plots summer solstice, equinox, and winter solstice paths on an azimuthal equidistant compass dial.
- **Direct sunlight & west-sun check**: Calculates exact direct-light entry windows (05:00–19:00 timeline) and afternoon west-sun glare level for your window facing angle.
- **Sensor + manual override**: Supports live `DeviceOrientation` heading (with iOS permission prompt and optional magnetic declination offset) plus smooth manual dial dragging and `−5° / +5°` nudge buttons to avoid indoor steel/rebar interference.
- **Location presets & custom coordinates**: One-tap Taipei, Taichung, Kaohsiung, or manual latitude/longitude input.
- **Window preferences**: Adjust window opening angle (`60° / 110° / 150°`), obstacle horizon cutoff (`0° / 10° / 20°`), and magnetic declination inside **?**.
- **18 languages & RTL support**: Automatic browser primary-language detection with English fallback and manual override.

## Privacy & offline use

All solar calculations run locally in your browser with zero uploads and zero external CDN dependencies. Settings stay in `localStorage`. Share links store heading and location after `#` in the URL fragment, never sent to a server.

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/sun-compass/` with a fixed title and random cache buster, excluding URL parameters, fragments, coordinates, and user actions. Local previews, offline launches, and downloaded HTML files skip counting.

## Updates and offline HTML

Browser tabs check for a new release when opened or reloaded. Installed home-screen apps keep a separate copy; open **? → Check for updates and install** to upgrade. Download a fixed standalone copy anytime via **Ctrl+S**, **⌘S**, or **? → Download offline HTML**.

- **iPhone / iPad**: Open in Safari → Share → Add to Home Screen → Add.
- **Android**: Open in Chrome → ⋮ menu → Install or Add to Home screen.

## Version history

Open **?** and expand **Version history** while online to open or download archived older releases with isolated storage.

## Development

Requires Node.js 22.15+ (or 24+) and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Preview at `http://127.0.0.1:4173/`.

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)

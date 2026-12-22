<p align="right"><a href="README.md">Česky</a> · <strong>English</strong></p>

# Tahák

An unofficial Bakaláři app for iPhone and Android, based on [Baka](https://github.com/ItsTesy/baka) by tesy. *Tahák* is Czech for a crib sheet.

What's different:

- **Today** puts your latest mark, next homework, unread Komens and the subject closest to its absence limit right under the next lesson.
- **Minimal Teal** is the default look: black, mint and JetBrains Mono.
- Its own icon and name.

## iPhone

[GitHub Actions](https://github.com/Kryspe/tahak/actions/workflows/ios.yml) builds an unsigned IPA. On Linux, [xtool](https://github.com/xtool-org/xtool) signs and installs it over USB, with no Xcode or Mac:

```sh
xtool auth login
xtool install baka.ipa
```

With a free Apple account the signature lasts 7 days, then install again. Deleting the app deletes local notes. Enter your school password only in the app.

## Browser demo

Run `./dev/demo.sh` (or add `parent` / `teacher`) and open <http://127.0.0.1:8795/>. All data is fictional.

## Development

```sh
node --test dev/*.test.js
cargo test --locked --manifest-path core/Cargo.toml --features dev
```

`build.sh` builds the APK. Android keeps Baka's package ID with a different signature, so it can't be installed beside or over it. To write a mod, see [docs/mods.md](docs/mods.md).

## Licences

Code: [MIT](LICENSE), © 2026 tesy. Source Sans 3, Daybook Sans and JetBrains Mono: [SIL OFL 1.1](assets/licenses/OFL.txt). [Tabler Icons](assets/licenses/tabler-icons-MIT.txt): MIT. The optional icons using the Bakaláři logo or Natsuki from *Doki Doki Literature Club!* (© Team Salvato) aren't covered by the MIT licence. Not affiliated with BAKALÁŘI software s.r.o.

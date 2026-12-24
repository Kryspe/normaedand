**English** · [Česky](README.cs.md)

# Normædand

An unofficial Bakaláři app for iPhone and Android, based on [Baka](https://github.com/ItsTesy/baka) by tesy.

It keeps everything Baka has: [48 mods](https://github.com/ItsTesy/baka/blob/main/README.en.md#mods), six interface styles, and English, Czech, Ukrainian and Vietnamese.

What's different:

- **Today** opens with the current lesson and the rest of the day, then your latest marks. Upcoming tests, homework, unread messages and absence appear only when there is something to see.
- **Week** fits every day on an upright phone without sideways scrolling, and a swipe turns the week. If you're offline and that week isn't saved, you see the permanent timetable, marked as such.
- **Your own homework and tests** can be added to the school's. They stay on the phone and don't send reminders.
- **Face ID lock** is at the top of Settings and offered once after sign-in.
- **Works offline**: messages, read receipts, confirmations and homework ticks wait on the phone and go out once you're connected with the app open. A message the school may already have is never resent by itself. The **Offline** page saves your timetable, marks, latest messages and homework in one tap and shows what's still waiting.
- Rarely used sections, such as lesson topics and events, are folded away at the bottom of **School**.
- Unexcused lessons open a ready-made excuse with the date filled in.
- **Minimal Teal** is the default look: black, mint and JetBrains Mono.
- Its own icon and name.

## iPhone

Needs iOS 17 or later. It isn't in the App Store, so you sign it with your own Apple account.

**Mac or Windows:** set up [AltStore Classic](https://faq.altstore.io/) (not PAL), open **Browse → Sources → +** and add:

```
https://raw.githubusercontent.com/Kryspe/normaedand/main/altstore.json
```

**Linux:** download [baka.ipa](https://github.com/Kryspe/normaedand/releases/latest/download/baka.ipa). [xtool](https://github.com/xtool-org/xtool) signs and installs it over USB, with no Xcode or Mac:

```sh
xtool auth login
xtool install --usb baka.ipa
```

With a free Apple account the signature lasts 7 days. Refresh it in AltStore, or install again over the app. Deleting the app deletes local notes. Enter your school password only in the app.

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

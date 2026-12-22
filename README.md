<p align="right"><strong>Česky</strong> · <a href="README.en.md">English</a></p>

# Tahák

Neoficiální aplikace pro Bakaláře na iPhone a Android. Vychází z projektu [Baka](https://github.com/ItsTesy/baka) od tesy.

Co je tu jinak:

- **Dnes** ukazuje hned pod příští hodinou poslední známku, nejbližší úkol, nepřečtený Komens a předmět, který je nejblíž limitu absence.
- Výchozí vzhled **Minimal Teal**: černá, mátová, JetBrains Mono.
- Vlastní ikona a název.

## iPhone

IPA staví [GitHub Actions](https://github.com/Kryspe/tahak/actions/workflows/ios.yml) a není podepsaná. Na Linuxu ji podepíše a nainstaluje [xtool](https://github.com/xtool-org/xtool) přes USB, Xcode ani Mac nejsou potřeba:

```sh
xtool auth login
xtool install baka.ipa
```

S bezplatným Apple účtem platí podpis 7 dní, potom instalaci zopakujte. Smazáním aplikace přijdete o místní poznámky. Heslo do Bakalářů zadávejte jen v aplikaci.

## Ukázka v prohlížeči

`./dev/demo.sh` (nebo `parent`, `teacher`) a potom <http://127.0.0.1:8795/>. Data jsou smyšlená.

## Vývoj

```sh
node --test dev/*.test.js
cargo test --locked --manifest-path core/Cargo.toml --features dev
```

APK sestaví `build.sh`. Android má stejné ID balíčku jako Baka, ale jiný podpis, proto nejde nainstalovat vedle ní ani přes ni. Jak napsat úpravu: [docs/mods.md](docs/mods.md).

## Licence

Kód: [MIT](LICENSE), © 2026 tesy. Source Sans 3, Daybook Sans a JetBrains Mono: [SIL OFL 1.1](assets/licenses/OFL.txt). [Tabler Icons](assets/licenses/tabler-icons-MIT.txt): MIT. Volitelné ikony s logem Bakaláři a s postavou Natsuki z *Doki Doki Literature Club!* (© Team Salvato) licence MIT nepokrývá. Aplikace nemá nic společného s BAKALÁŘI software s.r.o.

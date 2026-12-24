[English](README.md) · **Česky**

# Normædand

Neoficiální aplikace pro Bakaláře na iPhone a Android. Vychází z aplikace [Baka](https://github.com/ItsTesy/baka) od tesy.

Zachovává všechno, co umí Baka: [48 modů](https://github.com/ItsTesy/baka#mody), šest stylů rozhraní a češtinu, angličtinu, ukrajinštinu a vietnamštinu. Jazyk změníte na přihlašovací obrazovce nebo v Nastavení.

V čem se liší:

- **Dnes** začíná právě probíhající hodinou a zbytkem dne, pak následují poslední známky. Úkoly, nepřečtené zprávy a absence se ukážou, jen když je co ukázat.
- **Týden** se na výšku vejde celý, bez posouvání do stran.
- **Zámek Face ID** je v Nastavení úplně nahoře a aplikace ho jednou nabídne po přihlášení.
- **Funguje offline**: zprávy a odškrtnuté úkoly počkají v telefonu a odejdou, až budete připojeni a aplikace bude otevřená. Zprávu, která už mohla do školy dorazit, aplikace sama znovu nepošle.
- U neomluvených hodin otevřete jedním klepnutím omluvenku s vyplněným datem.
- Méně používané části, třeba probraná látka a akce, jsou sbalené dole v záložce **Škola**.
- Výchozí vzhled je **Minimal Teal**: černá, mátová a písmo JetBrains Mono.
- Vlastní ikona a název.

## iPhone

[GitHub Actions](https://github.com/Kryspe/normaedand/actions/workflows/ios.yml) sestaví nepodepsaný soubor IPA. Na Linuxu ho podepíše a přes USB nainstaluje [xtool](https://github.com/xtool-org/xtool), bez Xcode i Macu:

```sh
xtool auth login
xtool install baka.ipa
```

S bezplatným účtem Apple platí podpis 7 dní, potom aplikaci nainstalujte znovu. Pokud ji smažete, přijdete o místní poznámky. Školní heslo zadávejte jen v aplikaci.

## Ukázka v prohlížeči

Spusťte `./dev/demo.sh` (případně s `parent` nebo `teacher`) a otevřete <http://127.0.0.1:8795/>. Všechna data jsou vymyšlená.

## Licence

Kód: [MIT](LICENSE), © 2026 tesy. Písma Source Sans 3, Daybook Sans a JetBrains Mono: [SIL OFL 1.1](assets/licenses/OFL.txt). [Tabler Icons](assets/licenses/tabler-icons-MIT.txt): MIT. Na volitelné ikony s logem Bakalářů nebo s Natsuki z *Doki Doki Literature Club!* (© Team Salvato) se licence MIT nevztahuje. Projekt nemá nic společného se společností BAKALÁŘI software s.r.o.

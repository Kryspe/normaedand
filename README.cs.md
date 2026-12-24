[English](README.md) · **Česky**

# Normædand

Neoficiální aplikace pro Bakaláře na iPhone a Android. Vychází z aplikace [Baka](https://github.com/ItsTesy/baka) od tesy.

Zachovává všechno, co umí Baka: [48 modů](https://github.com/ItsTesy/baka#mody), šest stylů rozhraní a češtinu, angličtinu, ukrajinštinu a vietnamštinu. Jazyk změníte na přihlašovací obrazovce nebo v Nastavení.

V čem se liší:

- **Dnes** začíná právě probíhající hodinou a zbytkem dne, pak následují poslední známky. Nejbližší písemky, úkoly, nepřečtené zprávy a absence se ukážou, jen když je co ukázat.
- **Týden** se na výšku vejde celý, bez posouvání do stran, a mezi týdny přejedete prstem. Když jste offline a týden není uložený, ukáže se stálý rozvrh s upozorněním.
- **Vlastní úkoly a písemky** si můžete přidat ke školním. Zůstanou jen v telefonu a aplikace na ně neupozorňuje.
- **Zámek Face ID** je v Nastavení úplně nahoře a aplikace ho jednou nabídne po přihlášení.
- **Funguje offline**: zprávy, jejich přečtení a potvrzení i odškrtnuté úkoly počkají v telefonu a odejdou, až budete připojeni a aplikace bude otevřená. Zprávu, která už mohla do školy dorazit, aplikace sama znovu nepošle. Stránka **Offline** uloží jedním klepnutím rozvrh, známky, nejnovější zprávy a úkoly a ukáže, co ještě čeká na odeslání.
- U neomluvených hodin otevřete jedním klepnutím omluvenku s vyplněným datem.
- Méně používané části, třeba probraná látka a akce, jsou sbalené dole v záložce **Škola**.
- Výchozí vzhled je **Minimal Teal**: černá, mátová a písmo JetBrains Mono.
- Vlastní ikona a název.

## iPhone

Potřebujete iOS 17 nebo novější. Aplikace není v App Storu, podepisujete ji vlastním účtem Apple.

**Mac nebo Windows:** nastavte [AltStore Classic](https://faq.altstore.io/) (ne PAL), otevřete **Browse → Sources → +** a vložte adresu:

```
https://raw.githubusercontent.com/Kryspe/normaedand/main/altstore.json
```

**Linux:** stáhněte si [baka.ipa](https://github.com/Kryspe/normaedand/releases/latest/download/baka.ipa). Podepíše ho a přes USB nainstaluje [xtool](https://github.com/xtool-org/xtool), bez Xcode i Macu:

```sh
xtool auth login
xtool install --usb baka.ipa
```

S bezplatným účtem Apple platí podpis 7 dní. Obnovte ho v AltStore, nebo aplikaci nainstalujte znovu přes tu stávající. Pokud ji smažete, přijdete o místní poznámky. Školní heslo zadávejte jen v aplikaci.

## Ukázka v prohlížeči

Spusťte `./dev/demo.sh` (případně s `parent` nebo `teacher`) a otevřete <http://127.0.0.1:8795/>. Všechna data jsou vymyšlená.

## Licence

Kód: [MIT](LICENSE), © 2026 tesy. Písma Source Sans 3, Daybook Sans a JetBrains Mono: [SIL OFL 1.1](assets/licenses/OFL.txt). [Tabler Icons](assets/licenses/tabler-icons-MIT.txt): MIT. Na volitelné ikony s logem Bakalářů nebo s Natsuki z *Doki Doki Literature Club!* (© Team Salvato) se licence MIT nevztahuje. Projekt nemá nic společného se společností BAKALÁŘI software s.r.o.

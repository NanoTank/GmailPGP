(() => {
  const {difference, comparableArmor, canonical} = PGPComposeText;
  const check = (condition, name) => { if (!condition) throw new Error(name); };
  const armour = "-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\nDemo 🙂\n-----BEGIN PGP SIGNATURE-----\n\nAA==\n-----END PGP SIGNATURE-----";
  check(comparableArmor(armour.replaceAll("\n", "\r\n") + "\r\n\r\n") === armour, "line endings");
  check(comparableArmor(armour.replace("Demo 🙂", "Demo 🙂 \t")) === armour, "ASCII trailing whitespace");
  check(comparableArmor(armour.replace("Demo ", "Demo\u00a0")) !== armour, "NBSP rejected");
  check(comparableArmor(armour.replace("Demo 🙂\n", "Demo 🙂\r")) !== armour, "bare CR rejected");
  check(comparableArmor(armour.replace("Demo ", "Demo  ")) !== armour, "internal space rejected");
  check(comparableArmor(armour.replace("AA==", "AA== ")) !== armour, "signature armor unchanged");
  check(comparableArmor(armour + "\nextra") !== armour, "unsigned suffix rejected");
  check(canonical("demo \r\n\r\n") === "demo\n", "covered trailing whitespace");
  const report = difference("A🙂 \r\n", "A🙂\u00a0\n\n");
  check(report.expected.characters === 5 && report.expected.utf8Bytes === 8, "UTF-8 vs characters");
  check(report.expected.crlf === 1 && report.actual.lf === 2, "line ending counts");
  check(report.actual.lines === 3 && report.actual.trailingNewlines === 2, "trailing line endings");
  check(report.actual.nbsp === 1, "NBSP count");
  check(report.firstDifference.position === 3 && report.firstDifference.expected === "SPACE" &&
    report.firstDifference.actual === "NBSP", "position and category");
  check(difference("Demo", "Demo\n").firstDifference.expected === "END", "unexpected suffix");
  check(difference("Demo", "Demo").firstDifference === null, "exact match");
  check(!JSON.stringify(report).includes("🙂"), "no text in diagnostic");
})();
